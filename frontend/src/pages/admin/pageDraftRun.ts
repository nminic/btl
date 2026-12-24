import { readAs } from '../../data/shape'
import { askTheServer, type Answer } from '../account/askTheServer'
import { isDraft, isProposal, type Draft } from './pageAnswers'
import {
  after,
  begun,
  isReading,
  isUnsaved,
  maySend,
  toSend,
  type DraftEvent,
  type DraftState,
  type ProposalSaid,
  type Refusal,
  type Saving,
} from './pageDraftState'
import { theDraftAt, theDraftOf, theDraftsHaveChanged, theTranslationOf } from './pageWrites'

/** How long after the last key the draft is saved. */
export const SAVES_AFTER = 1500

/** How long after a save that did not get through it is tried again. */
export const TRIES_AGAIN_AFTER = 5000

/** Whether nobody can say if the save was taken: no answer, or a word of whoever stands before the portal. */
const mayStand = (answer: Refusal): boolean => answer.got === 'nothing' || (answer.got === 'wrong' && answer.status >= 500)

/** A refusal that will not go away by asking again: the words have to change first, or the right to come back. */
const isFinal = (answer: Refusal): boolean => answer.got === 'refused' || (answer.got === 'wrong' && answer.status === 404)

/**
 * WHO ASKS THE SERVER FOR `pageDraftState.ts`: the draft saved by itself a moment after the last key, one save at a time,
 * and never at the price of what was typed. It waits and it asks; what an answer means is worked out there.
 *
 * <p><b>One save at a time.</b> The server takes a save only over the revision it knows, so two on their way would refuse
 * each other. What is typed while one is out goes with the next.
 */
export function runTheDraft(slug: string, first: Draft) {
  let state = begun(first)
  let out: Promise<Draft | null> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let gone = false
  let asked = 0
  const listeners = new Set<() => void>()

  const tell = (event: DraftEvent): void => {
    state = after(state, event)
    listeners.forEach((one) => one())
  }

  /** One save; whether the loop below may go on. */
  async function put(basedOn: number): Promise<boolean> {
    const sent = toSend(state)
    const { sections } = sent
    const { title } = sent.words

    tell({ what: 'sending' })

    const answer = await askTheServer(theDraftOf(slug), { revision: state.draft.revision, basedOn, title, sections }, 'PUT')

    if (answer.got === 'done' && isDraft(answer.body)) {
      tell({ what: 'saved', sent, said: answer.body })
      theDraftsHaveChanged()

      return true
    }

    const refusal: Refusal = answer.got === 'done' ? { got: 'nothing' } : answer

    if (refusal.got === 'refused' && refusal.reason === 'theDraftHasMovedOn') {
      tell({ what: 'overtaken' })
      tell({ what: 'otherRead', by: await readAs(theDraftOf(slug), isDraft) })
      theDraftsHaveChanged()

      return maySend(state)
    }

    const saving: Saving = mayStand(refusal) ? { at: 'notSaved' } : { at: 'refused', answer: refusal }

    tell({ what: 'failed', sent, saving, mayStand: mayStand(refusal) })

    /* A window that is gone tries once and no more: its later tries would go over a draft that is written elsewhere. */
    if (!gone && !isFinal(refusal)) {
      /* What was typed during this save set its own timer, and only one may be left for the way out to stop. */
      clearTimeout(timer)
      timer = setTimeout(() => void flush(), TRIES_AGAIN_AFTER)
    }

    return false
  }

  /** Saves until nothing is left to save, or until the server says no. */
  async function send(rebase: boolean): Promise<Draft | null> {
    let onTheLatest = rebase

    while (maySend(state) && (onTheLatest || isUnsaved(state))) {
      if (!(await put(onTheLatest ? state.draft.latest : state.draft.basedOn))) {
        return null
      }

      onTheLatest = false
    }

    if (!maySend(state)) {
      return null
    }

    tell({ what: 'nothingToSave' })

    return state.draft
  }

  /** Sends what has not been sent; the draft as it is saved, or null where it could not be. */
  async function flush(rebase = false): Promise<Draft | null> {
    clearTimeout(timer)

    /* One already out is waited for, and what it left behind is sent after it. */
    while (out !== null) {
      await out
    }

    clearTimeout(timer)
    out = send(rebase)

    const said = await out

    out = null

    return said
  }

  const soon = (): void => {
    clearTimeout(timer)

    if (maySend(state)) {
      timer = setTimeout(() => void flush(), SAVES_AFTER)
    }
  }

  return {
    slug,
    now: (): DraftState => state,
    listen: (one: () => void) => {
      listeners.add(one)

      return () => void listeners.delete(one)
    },
    /** Whether something typed is not saved, for whoever asks outside of a drawing. */
    unsaved: {
      get current(): boolean {
        return isUnsaved(state) && !state.paused
      },
    },

    /** Something the writer did to the words. */
    does: (event: DraftEvent) => {
      tell(event)
      soon()
    },
    flush: () => flush(),
    /** The draft measured against the latest version instead of the one it was begun from. */
    compareWithTheLatest: () => flush(true),
    /** Asks what the draft is measured against now, without touching the words. */
    readAgain: async () => {
      const said = await readAs(theDraftOf(slug), isDraft)

      if (said !== null) {
        tell({ what: 'said', said })
      }
    },
    /** He pressed or chose something: a saved draft that is still being read does not come over it. */
    goesOn: () => tell({ what: 'wentOn' }),
    /** Goes to look at the page as it is saved: a proposal still on its way does not come under it. */
    look: () => tell({ what: 'looking' }),

    /** His words over the draft somebody else saved. */
    overwrite: () => {
      tell({ what: 'overwritten' })
      void flush()
    },
    /** The draft somebody else saved over his words, read once more where nobody could read it. False where nobody can now
     *  either, and null where he went on meanwhile or chose the other: in both his words stay. */
    load: async (said: Draft | null | undefined): Promise<boolean | null> => {
      const id = (asked += 1)

      tell({ what: 'reading', id })

      const by = said ?? (await readAs(theDraftOf(slug), isDraft))
      const stands = isReading(state, id)

      tell(by === null ? { what: 'notLoaded', id } : { what: 'loaded', id, by })

      return stands ? by !== null : null
    },

    /** Asks for the English of a section, made of the saved draft; what stops the saving is said by the saving. */
    propose: async (key: string) => {
      const id = (asked += 1)
      const end = (said: ProposalSaid | null) => tell({ what: 'notProposed', key, id, said })

      tell({ what: 'asked', key, id })

      const saved = await flush()

      if (saved === null) {
        end(null)

        return
      }

      tell({ what: 'askedOver', key, id })

      /* The window has let it go while the draft was being saved. */
      if (state.proposing[key]?.asking?.id !== id) {
        return
      }

      const answer = await askTheServer(theTranslationOf(slug), { revision: saved.revision, section: key })

      if (answer.got === 'done' && isProposal(answer.body)) {
        tell({ what: 'proposed', key, id, proposal: answer.body })
        soon()

        return
      }

      end({ at: 'refused', answer: answer.got === 'done' ? { got: 'nothing' } : answer })
      theDraftsHaveChanged()
    },

    /** Throws the draft away on the server, after whatever is on its way; the writing waits until it is known whether it was. */
    discard: async (): Promise<Answer> => {
      tell({ what: 'paused' })
      clearTimeout(timer)

      while (out !== null) {
        await out
      }

      const answer = await askTheServer(theDraftAt(slug, state.draft.revision), {}, 'DELETE')

      if (answer.got !== 'done') {
        tell({ what: 'resumed' })
        soon()
      }

      return answer
    },
    /** Leaves what is not saved behind, because the writer said so or the draft is no more. */
    abandon: () => {
      clearTimeout(timer)
      tell({ what: 'paused' })
    },

    /** The window is here; what it returns is the window going away, which sends what nobody chose to throw away. */
    open: () => {
      gone = false

      return () => {
        gone = true
        clearTimeout(timer)
        tell({ what: 'looking' })

        if (isUnsaved(state) && maySend(state)) {
          void flush()
        }
      }
    },
  }
}

export type DraftRun = ReturnType<typeof runTheDraft>
