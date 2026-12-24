import { isListOf, isNullOr, isNumber, isOneOf, isRecordOf, isText, type Of } from '../data/shape'

/** THE THREE PAGES WHOSE VERSIONS ARE SHOWN TO EVERYBODY (the plan of 23.12.2026, accepted whole): the ones a member agrees
 *  to. The word of the president is not one of them, and the server answers its history with 404. */
export const WITH_EARLIER_VERSIONS: readonly string[] = ['pravilnik', 'uslovi-koriscenja', 'politika-privatnosti']

/* What `GET /api/page-history/{slug}` says of a version; the first version of a page has no day of its own, because it is the
   text the portal had before there were versions. */
const STANDS = {
  number: isNumber,
  standing: isOneOf(['announced', 'inForce', 'past']),
  inForceFrom: isNullOr(isText),
  replacedOn: isNullOr(isText),
}

export const isHistory = isListOf(isRecordOf(STANDS))
export const isEarlierText = isRecordOf({
  ...STANDS,
  title: isText,
  language: isText,
  sections: isListOf(
    isRecordOf({ heading: isText, body: isText, gallery: isNullOr(isOneOf(['prices', 'ducats'])) }),
  ),
})

export type EarlierText = Of<typeof isEarlierText>
export type InHistory = Of<typeof isHistory>[number]

export const theHistoryOf = (slug: string): string => `/api/page-history/${encodeURIComponent(slug)}`

export const theTextOf = (slug: string, number: string, language: string): string =>
  `/api/page-versions/${encodeURIComponent(slug)}/${encodeURIComponent(number)}?lang=${language}`

/** The address of the list of the versions of a page, and of one of them. */
export const theVersionsAt = (locale: string, slug: string): string => `/${locale}/ranije-verzije/${slug}`
export const theVersionAt = (locale: string, slug: string, number: number): string =>
  `${theVersionsAt(locale, slug)}/${String(number)}`
