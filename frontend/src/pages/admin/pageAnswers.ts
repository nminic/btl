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

const isSection = isRecordOf({
  key: isText,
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

export const isDraft = isRecordOf({
  revision: isNumber,
  basedOn: isNumber,
  latest: isNumber,
  /* The day the window of publishing offers. */
  suggestedFrom: isNullOr(isText),
  savedAt: isNullOr(isText),
  savedBy: isNullOr(isText),
  title: isPair,
  sections: isListOf(isSection),
  changes: isListOf(isChange),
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

export const isWholeVersion = isRecordOf({ version: isVersion, title: isPair, sections: isListOf(isSection) })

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
export type Section = Of<typeof isSection>

/**
 * WHAT A SAVE SAYS OF AN ENGLISH, section by section (the contract with PR 982, 24.12.2026). `said`: the writer said that he
 * has read it as it stands here; `written`: he typed in it after the last letter of the Serbian, and says nothing beside
 * that; `no`: nobody has read it for this Serbian, or nothing happened. Whether the section is reviewed is the server's word
 * and is never sent.
 */
export type EnglishRead = 'said' | 'written' | 'no'

/** A section as a save carries it. */
export type SentSection = Omit<Section, 'englishReviewed'> & { englishRead: EnglishRead }
export type Change = Of<typeof isChange>
export type Finding = Of<typeof isFinding>
export type Draft = Of<typeof isDraft>
export type Version = Of<typeof isVersion>
export type WholeVersion = Of<typeof isWholeVersion>
export type Proposal = Of<typeof isProposal>

/** The words of a page in both of its languages: what a draft and a version have in common. */
export type PageWords = { title: { sr: string; en: string }; sections: Section[] }
