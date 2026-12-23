import { clearResourceCache } from '../../data/client'
import { LOCALES } from '../../i18n/config'

/** The rulebook, which alone has a season it may not change in, a contents and direct links to its sections. */
export const THE_RULEBOOK = 'pravilnik'

/**
 * THE PAGES THAT PROMISE A LETTER BEFORE A SIGNIFICANT CHANGE COMES INTO FORCE. The letter is a later increment (the plan
 * of 23.12.2026, S4); until it is, the window of publishing says that it has to be sent by hand, and only over these two.
 */
export const PROMISES_A_LETTER: readonly string[] = ['uslovi-koriscenja', 'politika-privatnosti']

/* THE LIMITS OF A DRAFT, the server's own (`PageWriteApi`), held to it by `pageWrites.test.ts`. */
export const HEADING_AT_MOST = 150
export const SECTION_AT_MOST = 20_000
export const SECTIONS_AT_MOST = 60
export const NOTE_AT_MOST = 300

const at = (slug: string): string => `/api/pages/${encodeURIComponent(slug)}`

/** Where a draft is read and saved. */
export const theDraftOf = (slug: string): string => `${at(slug)}/draft`

/** Where a draft is read with the day the writer is thinking of, which one of its warnings depends on. */
export const theDraftFor = (slug: string, day: string): string => `${theDraftOf(slug)}?validFrom=${day}`

/** Where a draft of that revision is thrown away. */
export const theDraftAt = (slug: string, revision: number): string => `${theDraftOf(slug)}/${revision}`

/** Where a draft is made out of an earlier version. */
export const theRestoredOf = (slug: string): string => `${theDraftOf(slug)}/restored`

/** Where the English of one section of the saved draft is proposed. */
export const theTranslationOf = (slug: string): string => `${theDraftOf(slug)}/translated`

/** Where the versions are read and a draft is published. */
export const theVersionsOf = (slug: string): string => `${at(slug)}/versions`

/** Where one version is read whole, and withdrawn. */
export const theVersion = (slug: string, number: number): string => `${theVersionsOf(slug)}/${number}`

/** THE LIST OF THE PAGES IS OUT OF DATE: a draft was saved, thrown away or made of a version. No visitor sees a draft. */
export function theDraftsHaveChanged(): void {
  clearResourceCache('pages/standing')
}

/** THE PAGES THEMSELVES ARE OUT OF DATE TOO: a version was published or withdrawn, so what every visitor reads, in both
 *  languages, and the days under it have changed. */
export function theVersionsHaveChanged(): void {
  theDraftsHaveChanged()
  clearResourceCache('page-days')

  for (const locale of LOCALES) {
    clearResourceCache('pages', locale)
  }
}

/** What a bare 404 of these routes says: what was asked for is gone, or the right is (ADL A8 tells the two apart to nobody). */
export const WHEN_IT_IS_GONE: Record<number, string> = { 404: 'pageRefused.away' }

/** The same while somebody is writing, where what matters is his text. */
export const WHEN_THE_RIGHT_IS_GONE: Record<number, string> = { 404: 'pageEditor.away' }

/** What `PageWriteApi` refuses a draft for. `theDraftHasMovedOn` is answered by the window itself, which keeps the text. */
export const WHEN_SAVING_A_DRAFT: Record<string, string> = {
  theFormIsNotComplete: 'pageRefused.theFormIsNotComplete',
  theHeadingIsTooLong: 'pageRefused.theHeadingIsTooLong',
  theSectionIsTooLong: 'pageRefused.theSectionIsTooLong',
  thereAreTooManySections: 'pageRefused.thereAreTooManySections',
  thePageIsTooLong: 'pageRefused.thePageIsTooLong',
}

/** What it refuses throwing a draft away or making one of a version for. */
export const WHEN_REPLACING_A_DRAFT: Record<string, string> = {
  theFormIsNotComplete: 'pageRefused.theFormIsNotComplete',
  theDraftHasMovedOn: 'pageRefused.theDraftHasMovedOn',
}

/** What it refuses a publication for. */
export const WHEN_PUBLISHING: Record<string, string> = {
  theFormIsNotComplete: 'pageRefused.theFormIsNotComplete',
  theNoteIsTooLong: 'pageRefused.theNoteIsTooLong',
  theDirectionOfTheTextIsTurned: 'pageRefused.theDirectionOfTheTextIsTurned',
  theDraftHasMovedOn: 'pageRefused.theDraftHasMovedOn',
  thereIsAnotherLatestVersion: 'pageRefused.thereIsAnotherLatestVersion',
  theDayHasPassed: 'pageRefused.theDayHasPassed',
  theDayIsTooFar: 'pageRefused.theDayIsTooFar',
  aLaterVersionIsScheduled: 'pageRefused.aLaterVersionIsScheduled',
  theDraftCannotBePublished: 'pageRefused.theDraftCannotBePublished',
  nothingIsDifferent: 'pageRefused.nothingIsDifferent',
  /* The same words the window says before it sends anything, because it is the same question. */
  theRulebookNeedsAReason: 'pagePublish.noteNeeded',
}

/** What it refuses a withdrawal for. The same `aLaterVersionIsScheduled` means another thing here: not „choose another
 *  day” but „another version stands after this one”. */
export const WHEN_WITHDRAWING: Record<string, string> = {
  theVersionIsInForce: 'pageRefused.theVersionIsInForce',
  aLaterVersionIsScheduled: 'pageRefused.anotherVersionStandsAfterIt',
}

/** What the route of the proposed English refuses, all of it over a draft that is saved. */
export const WHEN_PROPOSING: Record<string, string> = {
  theFormIsNotComplete: 'pageRefused.theFormIsNotComplete',
  theDraftHasMovedOn: 'pageRefused.theDraftHasMovedOn',
  thereIsNothingToTranslate: 'pageRefused.thereIsNothingToTranslate',
  thereIsTooMuchToTranslate: 'pageRefused.thereIsTooMuchToTranslate',
  theTranslatorDidNotAnswer: 'pageRefused.theTranslatorDidNotAnswer',
  tooManyAttempts: 'pageRefused.tooManyProposals',
  theTranslationQuotaIsSpent: 'pageRefused.theTranslationQuotaIsSpent',
  theTranslationCannotBeUsed: 'pageRefused.theTranslationCannotBeUsed',
}
