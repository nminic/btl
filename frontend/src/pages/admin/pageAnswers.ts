import { isFlag, isListOf, isNullOr, isNumber, isOneOf, isRecordOf, isText, type Of } from '../../data/shape'

/**
 * WHAT THE ROUTES OF THE WRITTEN PAGES ANSWER (`PageWriteApi`, `PageTranslationApi`), narrowed before a window draws it.
 * Only what a window reads is asked for: a field the server adds is no reason to refuse its answer.
 */
export const LANGUAGES = ['sr', 'en'] as const

export type Language = (typeof LANGUAGES)[number]

const isWords = isRecordOf({ heading: isText, body: isText })

const isPair = isRecordOf({ sr: isText, en: isText })

const isDrawing = isOneOf(['prices', 'ducats'])

/** A section of a page put together: its number, its articles and the signature are in its words, as a reader is given them. */
const isSection = isRecordOf({ key: isText, gallery: isNullOr(isDrawing), sr: isWords, en: isWords })

/**
 * ONE BOX OF A PAGE AS IT IS WRITTEN (owner, 25.12.2026: „Članovi treba da se podrazumevaju po naslovima i numerišu redom”):
 * a section, or an article of the last section before it. Its heading has no number in it, and what it refers to stands in
 * its body as a key (`components/references.ts`).
 */
const isBox = isRecordOf({
  key: isText,
  level: isOneOf(['section', 'article']),
  /* The number it has where it stands: of a version, the one its readers saw. */
  number: isNullOr(isNumber),
  gallery: isNullOr(isDrawing),
  sr: isWords,
  en: isWords,
  englishReviewed: isFlag,
  englishOrigin: isOneOf(['person', 'machine']),
})

const isChange = isRecordOf({
  section: isNullOr(isText),
  heading: isText,
  what: isOneOf(['title', 'new', 'changed', 'moved', 'drawing', 'deleted']),
  languages: isListOf(isText),
})

const isFinding = isRecordOf({
  what: isText,
  section: isNullOr(isText),
  language: isNullOr(isText),
  detail: isNullOr(isText),
})

/** What the portal numbers otherwise by itself. It is no change of any box, so it is said beside the changes. */
const isRenumbered = isRecordOf({
  boxes: isListOf(isRecordOf({ key: isText, was: isNumber, is: isNumber })),
  references: isListOf(isRecordOf({ section: isText, language: isOneOf(LANGUAGES), to: isText, was: isNumber, is: isNumber })),
})

export const isDraft = isRecordOf({
  slug: isText,
  revision: isNumber,
  basedOn: isNumber,
  latest: isNumber,
  /* The day the window of publishing offers. */
  suggestedFrom: isNullOr(isText),
  savedAt: isNullOr(isText),
  savedBy: isNullOr(isText),
  title: isPair,
  boxes: isListOf(isBox),
  /* The page these boxes make, for looking at it before it is published. */
  sections: isListOf(isSection),
  changes: isListOf(isChange),
  renumbered: isRenumbered,
  refusals: isListOf(isFinding),
  refusalsInAll: isNumber,
  warnings: isListOf(isFinding),
  warningsInAll: isNumber,
})

const isVersion = isRecordOf({
  number: isNumber,
  standing: isOneOf(['inForce', 'scheduled', 'past', 'withdrawn']),
  publishedAt: isText,
  publishedBy: isNullOr(isText),
  validFrom: isNullOr(isText),
  note: isNullOr(isText),
  withdrawnAt: isNullOr(isText),
})

export const isVersions = isListOf(isVersion)

/** A version box by box, to be compared and gone back to. */
export const isWholeVersion = isRecordOf({ version: isVersion, title: isPair, boxes: isListOf(isBox) })

/** The same version as it was published, to be looked at. */
export const isVersionAsRead = isRecordOf({ version: isVersion, title: isPair, sections: isListOf(isSection) })

export const isPublished = isRecordOf({ number: isNumber, validFrom: isText })

/** Where a changed row of the proposed English comes from, and what stood in its place. */
const COMES = { from: isOneOf(['translated', 'person', 'version', 'machine', 'serbian']), was: isNullOr(isText) }

export const isProposal = isRecordOf({
  section: isText,
  en: isWords,
  englishOrigin: isOneOf(['person', 'machine']),
  /* What the English of the draft becomes, so that a person reads every row of it that is not what he left there. */
  headingChanged: isNullOr(isRecordOf(COMES)),
  changed: isListOf(isRecordOf({ line: isNumber, ...COMES })),
  dropped: isListOf(isText),
})

export type Words = Of<typeof isWords>
export type Box = Of<typeof isBox>
export type Renumbered = Of<typeof isRenumbered>

/**
 * WHAT A SAVE SAYS OF AN ENGLISH, box by box (the contract with PR 982; PDL, 24.12.2026). `said`: the writer pressed
 * that he has read it, over the very Serbian and the very English this save carries; `no`: he did not. Whether the box
 * is reviewed is the server's word and is never sent.
 */
export type EnglishRead = 'said' | 'no'

/** A box as a save carries it. The number is the portal's, so it is never sent. */
export type SentBox = Omit<Box, 'number' | 'englishReviewed'> & { englishRead: EnglishRead }
export type Change = Of<typeof isChange>
export type Finding = Of<typeof isFinding>
export type Draft = Of<typeof isDraft>
export type Version = Of<typeof isVersion>
export type WholeVersion = Of<typeof isWholeVersion>
export type Proposal = Of<typeof isProposal>

/** The words of a page in both of its languages: what a draft and a version have in common. */
export type PageWords = { title: { sr: string; en: string }; boxes: Box[] }

/** The page as a reader is given it: what a draft and a version looked at have in common. */
export type PageRead = { title: { sr: string; en: string }; sections: Of<typeof isSection>[] }
