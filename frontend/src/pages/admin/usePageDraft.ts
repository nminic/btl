import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { readAs } from '../../data/shape'
import { askTheServer, type Answer } from '../account/askTheServer'
import { isDraft, type Draft, type PageWords, type Section } from './pageAnswers'
import { theDraftAt, theDraftOf, theDraftsHaveChanged } from './pageWrites'

/** How long after the last key the draft is saved. */
export const SAVES_AFTER = 1500

/** How long after a save that did not get through it is tried again. */
export const TRIES_AGAIN_AFTER = 5000

type Refusal = Exclude<Answer, { got: 'done' }>

/** What stands between the words in the window and the draft on the server. */
export type Saving =
  | { at: 'saved' }
  /** Typed and not sent yet, or on its way. */
  | { at: 'saving' }
  /** Nothing got through, and it is tried again by itself. */
  | { at: 'notSaved' }
  /** The server would not take it, and said why; the next change is tried again. */
  | { at: 'refused'; answer: Refusal }
  /** Somebody else saved the draft, or it is gone (`by` is then a draft at revision nought, or nothing where it could not
   *  be read). Nothing is sent until the writer chooses whose words stay. */
  | { at: 'moved'; by: Draft | null }

/** On its way, unless the window is saying why the last save did not take: that stays until one does. */
const onItsWay = (was: Saving): Saving => (was.at === 'saved' || was.at === 'moved' ? { at: 'saving' } : was)

/** A refusal that will not go away by asking again: the words have to change first, or the right to come back. */
const isFinal = (answer: Refusal): boolean => answer.got === 'refused' || (answer.got === 'wrong' && answer.status === 404)

/** The words in the window with what the server worked out about every section it was sent as it still stands: whether its
 *  English has been read. A section changed since is told about by the next save. */
function withTheMarks(now: PageWords, sent: PageWords, said: Draft): PageWords {
  const was = new Map(sent.sections.map((one) => [one.key, one]))
  const marks = new Map(said.sections.map((one) => [one.key, one.englishReviewed]))
  const marked = (one: Section): Section => {
    const englishReviewed = marks.get(one.key)

    return was.get(one.key) !== one || englishReviewed === undefined || englishReviewed === one.englishReviewed
      ? one
      : { ...one, englishReviewed }
  }

  return { ...now, sections: now.sections.map(marked) }
}

export type PageDraft = {
  /** The draft as the server said it last: what is previewed, what is published and what the marks are read from. */
  draft: Draft
  /** The words as they stand in the window. */
  words: PageWords
  saving: Saving
  change: (how: (was: PageWords) => PageWords) => void
  /** Sends what has not been sent; the draft as it is saved, or null where it could not be. */
  flush: () => Promise<Draft | null>
  /** The draft measured against the latest version instead of the one it was begun from. */
  compareWithTheLatest: () => Promise<Draft | null>
  /** Asks what the draft is measured against now, without touching the words. */
  readAgain: () => Promise<void>
  /** His words over the draft somebody else saved. */
  overwrite: () => void
  /** The draft somebody else saved over his words. */
  load: () => void
  /** Throws the draft away on the server, after whatever is on its way; refused, the writing goes on. */
  discard: () => Promise<Answer>
  /** Leaves what is not saved behind, because the writer said so. */
  abandon: () => void
  /** Whether something typed is not saved, for whoever asks outside of a drawing. */
  unsaved: RefObject<boolean>
  /** The proposals of English that were taken and that no save has carried yet, by the section. */
  taken: RefObject<Set<string>>
  /** How many times another person's draft took the place of the words: what was said of the words before is said of nothing. */
  loads: number
}

/**
 * THE DRAFT OF A PAGE WHILE SOMEBODY WRITES IT: saved by itself a moment after the last key, one save at a time, and
 * never at the price of what was typed.
 *
 * <p><b>One save at a time.</b> The server takes a save only over the revision it knows, so two on their way would refuse
 * each other. What is typed while one is out goes with the next.
 *
 * <p><b>The words in the window are the writer's and only he throws them away.</b> A save that did not get through is
 * tried again; one that was refused says why; and one refused because the draft was saved from elsewhere stops everything
 * until he chooses (`overwrite` or `load`).
 */
export function usePageDraft(slug: string, first: Draft): PageDraft {
  const [draft, setDraft] = useState(first)
  const [words, setWords] = useState<PageWords>(first)
  const [saving, setSaving] = useState<Saving>({ at: 'saved' })
  /* What the loop below works from: a state is a drawing old by the time an answer comes. */
  const server = useRef(first)
  const now = useRef<PageWords>(first)
  const kept = useRef<PageWords>(first)
  const out = useRef<Promise<Draft | null> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const held = useRef(false)
  const unsaved = useRef(false)
  const taken = useRef(new Set<string>())
  const [loads, setLoads] = useState(0)
  const gone = useRef(false)

  const put = useCallback(async (basedOn: number): Promise<Refusal | null> => {
    const sent = now.current
    const carried = [...taken.current]
    const { title, sections } = sent
    const answer = await askTheServer(theDraftOf(slug), { revision: server.current.revision, basedOn, title, sections }, 'PUT')

    if (answer.got !== 'done') {
      return answer
    }

    if (!isDraft(answer.body)) {
      return { got: 'nothing' }
    }

    const stood = now.current === sent

    /* One taken while this save was out is not in it, and waits for the next. */
    carried.forEach((key) => taken.current.delete(key))

    server.current = answer.body
    now.current = withTheMarks(now.current, sent, answer.body)
    kept.current = stood ? now.current : sent
    unsaved.current = !stood
    setDraft(answer.body)
    setWords(now.current)
    theDraftsHaveChanged()

    return null
  }, [slug])

  /** Saves until nothing is left to save, or until the server says no. */
  const send = useCallback(
    async (rebase: boolean): Promise<Draft | null> => {
      let first = rebase

      while (first || now.current !== kept.current) {
        if (held.current) {
          return null
        }

        setSaving(onItsWay)

        const refusal = await put(first ? server.current.latest : server.current.basedOn)

        first = false

        if (refusal !== null) {
          if (refusal.got === 'refused' && refusal.reason === 'theDraftHasMovedOn') {
            held.current = true
            setSaving({ at: 'moved', by: await readAs(theDraftOf(slug), isDraft) })
          } else if (refusal.got === 'nothing' || (refusal.got === 'wrong' && refusal.status >= 500)) {
            setSaving({ at: 'notSaved' })
          } else {
            setSaving({ at: 'refused', answer: refusal })
          }

          /* A window that is gone tries once and no more: its later tries would go over a draft that is written elsewhere. */
          if (!held.current && !gone.current && !isFinal(refusal)) {
            /* What was typed during this save set its own timer, and only one may be left for the way out to stop. */
            clearTimeout(timer.current)
            timer.current = setTimeout(() => void flushed.current(false), TRIES_AGAIN_AFTER)
          }

          return null
        }
      }

      setSaving({ at: 'saved' })

      return server.current
    },
    [put, slug],
  )

  const flush = useCallback(
    async (rebase: boolean): Promise<Draft | null> => {
      clearTimeout(timer.current)

      /* One already out is waited for, and what it left behind is sent after it. */
      while (out.current !== null) {
        await out.current
      }

      clearTimeout(timer.current)
      out.current = send(rebase)

      const said = await out.current

      out.current = null

      return said
    },
    [send],
  )
  const flushed = useRef(flush)

  const soon = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void flush(false), SAVES_AFTER)
  }, [flush])

  const change = useCallback(
    (how: (was: PageWords) => PageWords) => {
      now.current = how(now.current)
      unsaved.current = true
      setWords(now.current)

      if (!held.current) {
        setSaving(onItsWay)
        soon()
      }
    },
    [soon],
  )

  /* THE WINDOW GOES AWAY WITH SOMETHING UNSAVED: it is sent on the way out, where nobody chose to throw it away. */
  useEffect(() => {
    gone.current = false

    return () => {
      gone.current = true
      clearTimeout(timer.current)

      if (unsaved.current && !held.current) {
        void flush(false)
      }
    }
  }, [flush])

  /* Closing the tab over words that are not saved is asked about by the browser. */
  useEffect(() => {
    const ask = (leaving: BeforeUnloadEvent) => {
      if (unsaved.current) {
        leaving.preventDefault()
      }
    }

    window.addEventListener('beforeunload', ask)

    return () => window.removeEventListener('beforeunload', ask)
  }, [])

  const take = useCallback((said: Draft) => {
    server.current = said
    setDraft(said)
  }, [])

  return {
    draft,
    words,
    saving,
    change,
    unsaved,
    taken,
    loads,
    flush: useCallback(() => flush(false), [flush]),
    compareWithTheLatest: useCallback(() => flush(true), [flush]),
    readAgain: useCallback(async () => {
      const said = await readAs(theDraftOf(slug), isDraft)

      if (said !== null && said.revision === server.current.revision) {
        take(said)
      }
    }, [slug, take]),
    overwrite: () => {
      held.current = false

      if (saving.at === 'moved' && saving.by !== null) {
        take(saving.by)
      }

      now.current = { ...now.current }
      void flush(false)
    },
    load: () => {
      if (saving.at === 'moved' && saving.by !== null) {
        held.current = false
        now.current = saving.by
        kept.current = saving.by
        unsaved.current = false
        taken.current.clear()
        take(saving.by)
        setWords(saving.by)
        setLoads((was) => was + 1)
        setSaving({ at: 'saved' })
      }
    },
    discard: async () => {
      held.current = true
      clearTimeout(timer.current)

      while (out.current !== null) {
        await out.current
      }

      const answer = await askTheServer(theDraftAt(slug, server.current.revision), {}, 'DELETE')

      if (answer.got === 'done') {
        unsaved.current = false
        theDraftsHaveChanged()
      } else {
        held.current = false
        soon()
      }

      return answer
    },
    abandon: () => {
      held.current = true
      unsaved.current = false
    },
  }
}
