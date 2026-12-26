import { blocksOf } from '../../components/markdownText'
import type { Answer } from '../account/askTheServer'
import type { Box, Draft, Language, PageWords, Proposal, SentBox, Words } from './pageAnswers'
import { leftWithout, movedTo, newBox, putIn, type Level } from './pageBoxes'

/**
 * THE DRAFT OF A PAGE WHILE SOMEBODY WRITES IT, as a state and what happens to it (the review of PR 985): nothing here
 * draws, waits or asks. `after(state, event)` is the whole of it, so every order of the events can be tried, and the
 * windows over it only draw what it says.
 *
 * <p>Four things hold in it whatever the order:
 * <ul>
 * <li>the words are the writer's: only his own press takes them away;
 * <li>once another person's draft is met, nothing says „saved” and nothing takes that notice down until he chooses;
 * <li>an English is „reviewed” only over the very words, Serbian and English, somebody pressed that he has read (PDL,
 *     24.12.2026): every letter in either takes it back, and nothing is worked out of who typed what after what;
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
   *  read (null) or is being read (undefined). Nothing is sent until the writer chooses whose words stay. `reading` is his
   *  press on „Učitaj sačuvano” while the draft is read for it: anything he writes or presses after it takes it back. */
  | { at: 'moved'; by: Draft | null | undefined; reading?: number }

/** A row a proposal changes, and where its new words come from. */
export type Row = { was: string; now: string; from: 'translated' | 'person' | 'version' | 'machine' | 'serbian' | 'dropped' }

/** What became of the last proposal asked for, where it did not take its place. */
export type ProposalSaid = { at: 'nothing' } | { at: 'late' } | { at: 'refused'; answer: Refusal }

/** A box in both of its languages, word for word. */
type Pair = { sr: Words; en: Words }

export type Proposing = {
  /** The one on its way: `over` is the box it is made of, once the draft it is made of is saved. */
  asking: { id: number; over: Box | null } | null
  said: ProposalSaid | null
  /** The one that stands in the box until it is read: the box as it was before, and what the proposal was made of. */
  taken: { old: Box; rows: Row[]; sr: Words; en: Words } | null
}

/** A save as it was sent: the words of the window, and their boxes as they went. */
export type Sent = { words: PageWords; boxes: readonly SentBox[] }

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
  /** The boxes whose English he pressed that he has read in this window, as they stood under his press. */
  pressed: readonly Box[]
  proposing: Readonly<Record<string, Proposing>>
  /** The draft is being thrown away, or the window was left without it: nothing is sent. */
  paused: boolean
}

export type DraftEvent =
  | { what: 'titled'; language: Language; title: string }
  | { what: 'typed'; key: string; language: Language; words: Partial<Words> }
  | { what: 'reviewed'; key: string }
  | { what: 'keptTheOld'; key: string; old: Box }
  | { what: 'takenBack'; key: string; box: Box }
  /* `place` is where in the whole list of the boxes, and for one that moves where in the list the others make. */
  | { what: 'added'; key: string; level: Level; place: number }
  | { what: 'movedTo'; key: string; place: number }
  | { what: 'removed'; key: string }
  | { what: 'putBack'; boxes: readonly Box[]; place: number }
  | { what: 'sending' }
  | { what: 'saved'; sent: Sent; said: Draft }
  | { what: 'failed'; sent: Sent; saving: Saving; mayStand: boolean }
  | { what: 'nothingToSave' }
  | { what: 'overtaken' }
  | { what: 'otherRead'; by: Draft | null }
  | { what: 'overwritten' }
  | { what: 'reading'; id: number }
  | { what: 'wentOn' }
  | { what: 'loaded'; id: number; by: Draft }
  | { what: 'notLoaded'; id: number }
  | { what: 'said'; said: Draft }
  | { what: 'asked'; key: string; id: number }
  | { what: 'askedOver'; key: string; id: number }
  | { what: 'proposed'; key: string; id: number; proposal: Proposal }
  | { what: 'notProposed'; key: string; id: number; said: ProposalSaid | null }
  | { what: 'looking' }
  | { what: 'paused' }
  | { what: 'resumed' }

const NOBODY: Proposing = { asking: null, said: null, taken: null }

export const begun = (first: Draft): DraftState => ({
  draft: first,
  words: first,
  kept: first,
  saving: { at: 'saved' },
  lost: [],
  pressed: [],
  proposing: {},
  paused: false,
})

export const isUnsaved = ({ words, kept }: DraftState): boolean => words !== kept

/** Whether that press on „Učitaj sačuvano” still stands. */
export const isReading = ({ saving }: DraftState, id: number): boolean => saving.at === 'moved' && saving.reading === id

/** Whether anything may be sent now: not while another person's draft waits for the writer's word. */
export const maySend = ({ saving, paused }: DraftState): boolean => saving.at !== 'moved' && !paused

const sameWords = (one: Words, other: Words): boolean => one.heading === other.heading && one.body === other.body

const samePair = (one: Pair, other: Pair): boolean => sameWords(one.sr, other.sr) && sameWords(one.en, other.en)

const boxOf = (words: PageWords, key: string): Box | undefined => words.boxes.find((one) => one.key === key)

/** What of a page is written by hand, for asking whether two of them are one text. */
const textOf = ({ title, boxes }: PageWords): string =>
  JSON.stringify([
    title.sr,
    title.en,
    boxes.map(({ key, level, gallery, sr, en }) => [key, level, gallery, sr.heading, sr.body, en.heading, en.body]),
  ])

const without = <T,>(all: Readonly<Record<string, T>>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(all).filter(([one]) => one !== key))

/** On its way, unless the window is saying why the last save did not take: that stays until one does. */
const onItsWay = (was: Saving): Saving => (was.at === 'saved' ? { at: 'saving' } : was)

/** He went on after „Učitaj sačuvano”, so what it is still reading is not to come over that. */
const notLoading = (was: Saving): Saving => (was.at === 'moved' && was.reading !== undefined ? { at: 'moved', by: was.by } : was)

/** The writer changed something. */
const changed = (was: DraftState, words: PageWords): DraftState => ({ ...was, words, saving: notLoading(onItsWay(was.saving)) })

const withBox = (was: DraftState, key: string, how: (box: Box) => Box): DraftState =>
  changed(was, { ...was.words, boxes: was.words.boxes.map((one) => (one.key === key ? how(one) : one)) })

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

/** Whether he pressed that he has read this English beside this Serbian. */
const isPressed = ({ pressed }: DraftState, one: Box): boolean => pressed.some((its) => its.key === one.key && samePair(its, one))
const letGoOf = (pressed: readonly Box[], key: string): Box[] => pressed.filter((one) => one.key !== key)

/** He pressed it over the box as it stands now. */
const pressedOver = (was: DraftState, key: string): DraftState => {
  const now = withBox(was, key, (one) => ({ ...one, englishReviewed: true }))

  return {
    ...now,
    proposing: without(now.proposing, key),
    pressed: [...letGoOf(now.pressed, key), ...now.words.boxes.filter((one) => one.key === key)],
  }
}

/** THE NEXT SAVE: the words as they stand, and of every English whether he pressed that he has read it as it stands. Said
 *  again in every save while the words are the same, so one that did not get through loses nothing of it. */
export const toSend = (was: DraftState): Sent => ({
  words: was.words,
  boxes: was.words.boxes.map((one) => {
    const { key, level, gallery, sr, en, englishOrigin } = one

    return { key, level, gallery, sr, en, englishOrigin, englishRead: isPressed(was, one) ? 'said' : 'no' }
  }),
})

/** A save the server took, with what it says of every box: whether its English is reviewed, and whose it is. A box
 *  changed since is told about by the next save. */
function saved(was: DraftState, sent: Sent, said: Draft): DraftState {
  const boxes = was.words.boxes.map((one) => {
    const now = boxOf(said, one.key)

    return now === undefined ||
      boxOf(sent.words, one.key) !== one ||
      (one.englishReviewed === now.englishReviewed && one.englishOrigin === now.englishOrigin)
      ? one
      : { ...one, englishReviewed: now.englishReviewed, englishOrigin: now.englishOrigin }
  })
  const words = { ...was.words, boxes }
  const stood = was.words === sent.words

  return { ...was, draft: said, words, kept: stood ? words : sent.words, saving: { at: stood ? 'saved' : 'saving' }, lost: [] }
}

/**
 * HIS WORDS OVER THE DRAFT SOMEBODY ELSE SAVED, or over none. What was known of his English went with the draft it was known
 * in, so what stays is what he pressed in this window; of the rest the server is asked.
 *
 * <p>THE DRAFT GOES ON FROM THE VERSION HIS WORDS COME FROM (the review of PR 985, S2). It took the other's, so his text began
 * with a version somebody published meanwhile without a word of it, and publishing it put that version back unasked.
 */
const overwritten = (was: DraftState, by: Draft | null | undefined): DraftState => ({
  ...was,
  draft: by == null ? was.draft : { ...by, basedOn: was.draft.basedOn },
  /* What the server holds now, and never the very same words: his go over them also where they are alike. */
  kept: by ?? was.kept,
  words: { ...was.words, boxes: was.words.boxes.map((one) => ({ ...one, englishReviewed: isPressed(was, one) })) },
  saving: { at: 'saving' },
  lost: [],
})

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

function proposed(was: DraftState, key: string, over: Box | null, proposal: Proposal): DraftState {
  const box = boxOf(was.words, key)

  /* NOT OVER WORDS IT WAS NOT MADE OF: the Serbian or the English went on while it was on its way. */
  if (box === undefined || over === null || !sameWords(over.sr, box.sr) || !sameWords(over.en, box.en)) {
    return withProposing(was, key, { asking: null, said: { at: 'late' } })
  }

  const rows = rowsOf(proposal)

  if (rows.length === 0) {
    return withProposing(was, key, { asking: null, said: { at: 'nothing' } })
  }

  const { en, englishOrigin } = proposal
  const before = was.proposing[key]?.taken
  /* A second one over a first that nobody corrected: what he can go back to is still the English from before both. */
  const old = before != null && sameWords(before.en, box.en) ? before.old : box

  return withProposing(
    withBox(was, key, (one) => ({ ...one, en, englishOrigin, englishReviewed: false })),
    key,
    { asking: null, said: null, taken: { old, rows, sr: box.sr, en } },
  )
}

export function after(was: DraftState, event: DraftEvent): DraftState {
  switch (event.what) {
    case 'titled':
      return changed(was, { ...was.words, title: { ...was.words.title, [event.language]: event.title } })

    /* WHATEVER WAS KNOWN OF THE ENGLISH was known of the words that stood then, so a letter in either takes it back, his own
       press along with it. */
    case 'typed':
      return {
        ...withBox(was, event.key, (one) => ({
          ...one,
          [event.language]: { ...one[event.language], ...event.words },
          englishReviewed: false,
          englishOrigin: event.language === 'en' ? 'person' : one.englishOrigin,
        })),
        pressed: letGoOf(was.pressed, event.key),
      }

    case 'reviewed':
      return pressedOver(was, event.key)

    case 'keptTheOld': {
      const { en, englishOrigin } = event.old

      return pressedOver(withBox(was, event.key, (one) => ({ ...one, en, englishOrigin })), event.key)
    }

    case 'takenBack':
      return { ...withBox(was, event.key, () => event.box), proposing: letGo(was.proposing, event.key) }

    case 'added':
      return changed(was, { ...was.words, boxes: putIn(was.words.boxes, [newBox(event.key, event.level)], event.place) })

    case 'movedTo':
      return changed(was, { ...was.words, boxes: movedTo(was.words.boxes, event.key, event.place) })

    /* A section goes with its articles, and so do the proposals for any of them. */
    case 'removed': {
      const boxes = leftWithout(was.words.boxes, event.key)
      const left = new Set(boxes.map((one) => one.key))

      return {
        ...changed(was, { ...was.words, boxes }),
        proposing: Object.fromEntries(Object.entries(was.proposing).filter(([key]) => left.has(key))),
      }
    }

    case 'putBack':
      return changed(was, { ...was.words, boxes: putIn(was.words.boxes, event.boxes, event.place) })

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

    /* CHOSEN ONCE: whichever of the two comes second finds nothing to choose about. */
    case 'overwritten':
      return was.saving.at === 'moved' ? overwritten(was, was.saving.by) : was

    case 'reading':
      return was.saving.at === 'moved' ? { ...was, saving: { ...was.saving, reading: event.id } } : was

    case 'wentOn': {
      const saving = notLoading(was.saving)

      return saving === was.saving ? was : { ...was, saving }
    }

    case 'notLoaded':
      return isReading(was, event.id) ? { ...was, saving: notLoading(was.saving) } : was

    case 'loaded':
      return isReading(was, event.id) ? { ...begun(event.by), proposing: letGo(was.proposing) } : was

    case 'said':
      return maySend(was) && event.said.revision === was.draft.revision ? { ...was, draft: event.said } : was

    case 'asked':
      return withProposing(was, event.key, { asking: { id: event.id, over: null }, said: null })

    case 'askedOver': {
      const over = boxOf(was.words, event.key) ?? null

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
      return { ...was, saving: notLoading(was.saving), paused: true }

    case 'resumed':
      return { ...was, paused: false }
  }
}
