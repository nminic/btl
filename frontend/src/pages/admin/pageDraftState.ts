import { blocksOf } from '../../components/markdownText'
import type { Answer } from '../account/askTheServer'
import type { Draft, Language, PageWords, Proposal, Section, Words } from './pageAnswers'

/**
 * THE DRAFT OF A PAGE WHILE SOMEBODY WRITES IT, as a state and what happens to it (the review of PR 985): nothing here
 * draws, waits or asks. `after(state, event)` is the whole of it, so every order of the events can be tried, and the
 * windows over it only draw what it says.
 *
 * <p>Four things hold in it whatever the order:
 * <ul>
 * <li>the words are the writer's: only his own press takes them away;
 * <li>once another person's draft is met, nothing says „saved” and nothing takes that notice down until he chooses;
 * <li>an English is „reviewed” only by what he said, or the server knew, of the Serbian that stands now: every letter of
 *     Serbian takes it back;
 * <li>a proposal takes the place of the English only over the very words it was made of.
 * </ul>
 */

export type Refusal = Exclude<Answer, { got: 'done' }>

/** What stands between the words in the window and the draft on the server. */
export type Saving =
  | { at: 'saved' }
  /** Typed and not sent yet, or on its way. */
  | { at: 'saving' }
  /** Nothing got through, and it is tried again by itself. */
  | { at: 'notSaved' }
  /** The server would not take it, and said why; the next change is tried again. */
  | { at: 'refused'; answer: Refusal }
  /** Somebody else saved the draft, or it is gone (`by` is then a draft at revision nought), or what stands could not be
   *  read (null) or is being read (undefined). Nothing is sent until the writer chooses whose words stay. */
  | { at: 'moved'; by: Draft | null | undefined }

/** A row a proposal changes, and where its new words come from. */
export type Row = { was: string; now: string; from: 'translated' | 'person' | 'version' | 'machine' | 'serbian' | 'dropped' }

/** What became of the last proposal asked for, where it did not take its place. */
export type ProposalSaid = { at: 'nothing' } | { at: 'late' } | { at: 'refused'; answer: Refusal }

export type Proposing = {
  /** The one on its way: `over` is the section it is made of, once the draft it is made of is saved. */
  asking: { id: number; over: Section | null } | null
  said: ProposalSaid | null
  /** The one that stands in the box until it is read: the section as it was before, and what the proposal was made of. */
  taken: { old: Section; rows: Row[]; sr: Words; en: Words } | null
}

/** A save as it was sent: the words of the window it was made of, the words that went, and the proposals no save had
 *  carried before it. */
export type Sent = { of: PageWords; words: PageWords; carries: readonly string[] }

export type DraftState = {
  /** The draft as the server said it last. */
  draft: Draft
  /** The words as they stand in the window. */
  words: PageWords
  /** The words the server is known to hold; the very same object as `words` where there is nothing to save. */
  kept: PageWords
  saving: Saving
  /** Saves that got no answer since the last that did: any of them may have been taken. */
  lost: readonly Sent[]
  /** The proposals taken that no save has carried yet, whose English is a machine's whatever is typed into it. */
  uncarried: readonly string[]
  /** The sections whose English he typed over the Serbian that stands: the only ones the server may call read unasked. */
  written: readonly string[]
  proposing: Readonly<Record<string, Proposing>>
  /** The draft is being thrown away, or the window was left without it: nothing is sent. */
  paused: boolean
}

export type DraftEvent =
  | { what: 'titled'; language: Language; title: string }
  | { what: 'typed'; key: string; language: Language; words: Partial<Words> }
  | { what: 'reviewed'; key: string }
  | { what: 'keptTheOld'; key: string; old: Section }
  | { what: 'takenBack'; key: string; section: Section }
  | { what: 'added'; key: string }
  | { what: 'movedTo'; key: string; place: number }
  | { what: 'removed'; key: string }
  | { what: 'sending' }
  | { what: 'saved'; sent: Sent; said: Draft }
  | { what: 'failed'; sent: Sent; saving: Saving; mayStand: boolean }
  | { what: 'nothingToSave' }
  | { what: 'overtaken' }
  | { what: 'otherRead'; by: Draft | null }
  | { what: 'overwritten' }
  | { what: 'loaded'; by: Draft }
  | { what: 'said'; said: Draft }
  | { what: 'asked'; key: string; id: number }
  | { what: 'askedOver'; key: string; id: number }
  | { what: 'proposed'; key: string; id: number; proposal: Proposal }
  | { what: 'notProposed'; key: string; id: number; said: ProposalSaid | null }
  | { what: 'looking' }
  | { what: 'paused' }
  | { what: 'resumed' }

const EMPTY = { heading: '', body: '' }
const NOBODY: Proposing = { asking: null, said: null, taken: null }

export const begun = (first: Draft): DraftState => ({
  draft: first,
  words: first,
  kept: first,
  saving: { at: 'saved' },
  lost: [],
  uncarried: [],
  written: [],
  proposing: {},
  paused: false,
})

export const isUnsaved = ({ words, kept }: DraftState): boolean => words !== kept

/** Whether anything may be sent now: not while another person's draft waits for the writer's word. */
export const maySend = ({ saving, paused }: DraftState): boolean => saving.at !== 'moved' && !paused

const sameWords = (one: Words, other: Words): boolean => one.heading === other.heading && one.body === other.body

const sectionOf = (words: PageWords, key: string): Section | undefined => words.sections.find((one) => one.key === key)

/** What of a page is written by hand, for asking whether two of them are one text. */
const textOf = ({ title, sections }: PageWords): string =>
  JSON.stringify([title.sr, title.en, sections.map(({ key, gallery, sr, en }) => [key, gallery, sr.heading, sr.body, en.heading, en.body])])

const less = (all: readonly string[], key: string): string[] => all.filter((one) => one !== key)
const without = <T,>(all: Readonly<Record<string, T>>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(all).filter(([one]) => one !== key))

/** On its way, unless the window is saying why the last save did not take: that stays until one does. */
const onItsWay = (was: Saving): Saving => (was.at === 'saved' ? { at: 'saving' } : was)

/** The writer changed something. */
const changed = (was: DraftState, words: PageWords): DraftState => ({ ...was, words, saving: onItsWay(was.saving) })

const withSection = (was: DraftState, key: string, how: (section: Section) => Section): DraftState =>
  changed(was, { ...was.words, sections: was.words.sections.map((one) => (one.key === key ? how(one) : one)) })

/** The proposals once what they were made of is there no more: one on its way is late, and the rest are of nothing. */
const letGo = (all: Readonly<Record<string, Proposing>>, only?: string): Record<string, Proposing> =>
  Object.fromEntries(
    Object.entries(all).flatMap(([key, one]) =>
      only !== undefined && key !== only ? [[key, one]] : one.asking === null ? [] : [[key, { ...NOBODY, said: { at: 'late' } }]],
    ),
  )

const withProposing = (was: DraftState, key: string, now: Partial<Proposing>): DraftState => ({
  ...was,
  proposing: { ...was.proposing, [key]: { ...(was.proposing[key] ?? NOBODY), ...now } },
})

/** The one on its way under that number, or nothing where the window has let it go. */
const askingOf = (was: DraftState, key: string, id: number) => {
  const asking = was.proposing[key]?.asking

  return asking?.id === id ? asking : null
}

/**
 * THE NEXT SAVE. „Pregledano” over a Serbian the server has not heard of yet is not sent with it: the server takes no word
 * about an English in the save that changes the Serbian under it (PR 982). It goes with the save after, and the writer does
 * not press twice.
 */
export function toSend({ words, kept, uncarried }: DraftState): Sent {
  const sections = words.sections.map((one) => {
    const known = sectionOf(kept, one.key)

    return known !== undefined && !sameWords(known.sr, one.sr) && sameWords(known.en, one.en)
      ? { ...one, englishReviewed: false }
      : one
  })

  return { of: words, words: { ...words, sections }, carries: uncarried }
}

/** A save the server took, with what it worked out about every section: whether its English has been read. A section changed
 *  since is told about by the next save, and so is a word of the writer's the server could not take with this one. */
function saved(was: DraftState, { of, words: sent, carries }: Sent, said: Draft): DraftState {
  const marks = new Map(said.sections.map((one) => [one.key, one.englishReviewed]))
  let owed = false
  const sections = was.words.sections.map((one) => {
    const mark = marks.get(one.key) ?? one.englishReviewed

    if (sectionOf(of, one.key) !== one || mark === one.englishReviewed) {
      return one
    }

    const went = sectionOf(sent, one.key)
    const known = sectionOf(was.kept, one.key)
    /* He said that he has read it, and it was held back. */
    const heldBack = went?.englishReviewed !== one.englishReviewed
    /* The server counts every English that a person changed as read, and cannot know that the Serbian was typed after it, or
       that it only went back over the one another person had written. */
    const overcounted = mark && !was.written.includes(one.key) && (known === undefined || !sameWords(known.en, one.en))

    if (heldBack || overcounted) {
      owed = true

      return one
    }

    return { ...one, englishReviewed: mark }
  })
  const words = { ...was.words, sections }
  const stood = was.words === of && !owed

  return {
    ...was,
    draft: said,
    words,
    kept: stood ? words : sent,
    saving: { at: stood ? 'saved' : 'saving' },
    lost: [],
    /* One taken while this save was out is not in it, and waits for the next. */
    uncarried: was.uncarried.filter((key) => !carries.includes(key)),
  }
}

/** A row of a text as it reads by itself: one of a table is its cells, as the page reads them. */
function readable(row: string): string {
  const [block] = blocksOf(row)

  return block !== undefined && 'rows' in block
    ? block.rows
        .flat()
        .filter((cell) => cell !== '')
        .join(' · ')
    : row
}

/** Everything a proposal changes in the English of the draft: the heading, the rows with other words, and the ones that go. */
export function rowsOf({ en, headingChanged, changed: rows, dropped }: Proposal): Row[] {
  const lines = en.body.split('\n')

  return [
    ...(headingChanged === null ? [] : [{ was: headingChanged.was ?? '', now: en.heading, from: headingChanged.from }]),
    ...rows.map(({ line, from, was }) => ({ was: readable(was ?? ''), now: readable(String(lines[line - 1])), from })),
    ...dropped.map((gone): Row => ({ was: readable(gone), now: '', from: 'dropped' })),
  ]
}

function proposed(was: DraftState, key: string, over: Section | null, proposal: Proposal): DraftState {
  const section = sectionOf(was.words, key)

  /* NOT OVER WORDS IT WAS NOT MADE OF: the Serbian or the English went on while it was on its way. */
  if (section === undefined || over === null || !sameWords(over.sr, section.sr) || !sameWords(over.en, section.en)) {
    return withProposing(was, key, { asking: null, said: { at: 'late' } })
  }

  const rows = rowsOf(proposal)

  if (rows.length === 0) {
    return withProposing(was, key, { asking: null, said: { at: 'nothing' } })
  }

  const { en, englishOrigin } = proposal
  const before = was.proposing[key]?.taken
  /* A second one over a first that nobody corrected: what he can go back to is still the English from before both. */
  const old = before != null && sameWords(before.en, section.en) ? before.old : section

  return {
    ...withProposing(
      withSection(was, key, (one) => ({ ...one, en, englishOrigin, englishReviewed: false })),
      key,
      { asking: null, said: null, taken: { old, rows, sr: section.sr, en } },
    ),
    uncarried: [...less(was.uncarried, key), key],
    written: less(was.written, key),
  }
}

export function after(was: DraftState, event: DraftEvent): DraftState {
  switch (event.what) {
    case 'titled':
      return changed(was, { ...was.words, title: { ...was.words.title, [event.language]: event.title } })

    /* WHAT A SAVE SAYS OF THE ENGLISH IT CARRIES (the contract with the server, 23.12.2026). The save that takes a proposal
       there says whose the proposal is, also where the writer corrected it before it went; every later word of his is a
       person's, and the server knows which lines nobody has read. And whatever was known of the English was known of the
       Serbian that stood then, so a letter of Serbian takes it back. */
    case 'typed':
      return event.language === 'sr'
        ? {
            ...withSection(was, event.key, (one) => ({ ...one, sr: { ...one.sr, ...event.words }, englishReviewed: false })),
            written: less(was.written, event.key),
          }
        : {
            ...withSection(was, event.key, (one) => ({
              ...one,
              en: { ...one.en, ...event.words },
              englishOrigin: was.uncarried.includes(one.key) ? one.englishOrigin : 'person',
            })),
            written: [...less(was.written, event.key), event.key],
          }

    case 'reviewed':
      return {
        ...withSection(was, event.key, (one) => ({ ...one, englishReviewed: true })),
        proposing: without(was.proposing, event.key),
        written: less(was.written, event.key),
      }

    case 'keptTheOld': {
      const { en, englishOrigin } = event.old

      return {
        ...withSection(was, event.key, (one) => ({ ...one, en, englishOrigin, englishReviewed: true })),
        proposing: without(was.proposing, event.key),
        uncarried: less(was.uncarried, event.key),
        written: less(was.written, event.key),
      }
    }

    case 'takenBack':
      return {
        ...withSection(was, event.key, () => event.section),
        proposing: letGo(was.proposing, event.key),
        uncarried: less(was.uncarried, event.key),
        written: less(was.written, event.key),
      }

    case 'added':
      return changed(was, {
        ...was.words,
        sections: [...was.words.sections, { key: event.key, gallery: null, sr: EMPTY, en: EMPTY, englishReviewed: true, englishOrigin: 'person' }],
      })

    case 'movedTo': {
      const others = was.words.sections.filter((one) => one.key !== event.key)
      const it = was.words.sections.filter((one) => one.key === event.key)

      return changed(was, { ...was.words, sections: [...others.slice(0, event.place), ...it, ...others.slice(event.place)] })
    }

    case 'removed':
      return {
        ...changed(was, { ...was.words, sections: was.words.sections.filter((one) => one.key !== event.key) }),
        proposing: without(was.proposing, event.key),
        uncarried: less(was.uncarried, event.key),
        written: less(was.written, event.key),
      }

    case 'sending':
      return { ...was, saving: onItsWay(was.saving) }

    case 'saved':
      return saved(was, event.sent, event.said)

    case 'failed':
      return { ...was, saving: event.saving, lost: event.mayStand ? [...was.lost, event.sent] : was.lost }

    case 'nothingToSave':
      return { ...was, saving: { at: 'saved' } }

    case 'overtaken':
      return { ...was, saving: { at: 'moved', by: undefined } }

    case 'otherRead': {
      const { by } = event
      /* THE „OTHER” DRAFT MAY BE HIS OWN: a save whose answer was lost, which the server took. */
      const own = by === null ? undefined : was.lost.find(({ words }) => textOf(words) === textOf(by))

      return own === undefined || by === null ? { ...was, saving: { at: 'moved', by } } : saved(was, own, by)
    }

    case 'overwritten':
    case 'loaded':
      /* CHOSEN ONCE: a second press of „Učitaj sačuvano” comes back after the first, over what he typed since. */
      if (was.saving.at !== 'moved') {
        return was
      }

      return event.what === 'loaded'
        ? { ...begun(event.by), proposing: letGo(was.proposing) }
        : {
            ...was,
            draft: was.saving.by ?? was.draft,
            /* What the server holds now, and never the very same words: his go over them also where they are alike. */
            kept: was.saving.by ?? was.kept,
            words: { ...was.words },
            saving: { at: 'saving' },
            lost: [],
          }

    case 'said':
      return maySend(was) && event.said.revision === was.draft.revision ? { ...was, draft: event.said } : was

    case 'asked':
      return withProposing(was, event.key, { asking: { id: event.id, over: null }, said: null })

    case 'askedOver': {
      const over = sectionOf(was.words, event.key) ?? null

      return askingOf(was, event.key, event.id) === null ? was : withProposing(was, event.key, { asking: { id: event.id, over } })
    }

    case 'proposed': {
      const asking = askingOf(was, event.key, event.id)

      return asking === null ? was : proposed(was, event.key, asking.over, event.proposal)
    }

    case 'notProposed':
      return askingOf(was, event.key, event.id) === null
        ? was
        : withProposing(was, event.key, { asking: null, said: event.said })

    /* The page is looked at as it is saved, and nothing may change under that. A proposal already taken still waits to be
       read when he comes back. */
    case 'looking':
      return {
        ...was,
        proposing: Object.fromEntries(
          Object.entries(was.proposing).map(([key, one]) => [key, one.asking === null ? one : { ...one, asking: null, said: { at: 'late' } }]),
        ),
      }

    case 'paused':
      return { ...was, paused: true }

    case 'resumed':
      return { ...was, paused: false }
  }
}
