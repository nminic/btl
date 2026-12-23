import type { PriceStandingRow } from '../../data/types'
import { cena } from '../../forms/definitions'
import { isWhole } from '../../forms/numberField'
import type { FieldError } from '../../forms/types'
import { validateField } from '../../forms/validate'
import type { Translate } from '../../i18n/context'
import { money } from '../../i18n/format'

/** The three boxes of the window, by the names the route knows them by. */
export const BOXES = ['label', 'eur', 'rsd'] as const

export type Box = (typeof BOXES)[number]

/** What stands in the boxes. */
export type Typed = Record<Box, string>

/** What is in the boxes of a row nobody has typed into. */
export const asTyped = (row: PriceStandingRow): Typed => ({
  label: row.label,
  eur: String(row.eur),
  rsd: row.rsd === null ? '' : String(row.rsd),
})

/** An amount as written, or nothing where it is not a whole number: „4.800” is refused aloud and never read as 4,8 (owner,
 *  02.10.2026, „Iznosi se unose bez tačaka i zareza!”). */
export const amountIn = (typed: string): number | null => (isWhole(typed) ? Number(typed) : null)

/** What is wrong with a box, or nothing. The limits stand in `admin-cena.form.json` and nowhere else: the server is held to
 *  the same file. A row with a price in dinars cannot be left without one, and the form cannot know that. */
export function wrongWith(box: Box, typed: Typed, row: PriceStandingRow): FieldError | null {
  const [wrong] = cena.fields
    .filter((one) => one.name === box)
    .map((one) => validateField({ ...one, required: box !== 'rsd' || row.rsd !== null }, typed[box]))

  return wrong ?? null
}

/** WHICH BOXES SAY SOMETHING ELSE THAN THE ROW DOES. The spaces around a name are nothing, as the route reads them. */
export function movedIn(typed: Typed, row: PriceStandingRow): Record<Box, boolean> {
  const was = asTyped(row)

  return {
    label: typed.label.trim() !== was.label,
    eur: typed.eur.trim() !== was.eur && amountIn(typed.eur) !== row.eur,
    rsd: typed.rsd.trim() !== was.rsd && amountIn(typed.rsd) !== row.rsd,
  }
}

/** Whether two readings of a row are the same price under the same name. */
export const isTheSame = (one: PriceStandingRow, other: PriceStandingRow): boolean =>
  one.label === other.label && one.eur === other.eur && one.rsd === other.rsd

/** The months as a name of a period writes them, in the nominative or the genitive. */
const MONTHS = [
  'januara?',
  'februara?',
  'marta?',
  'aprila?',
  'maja?',
  'juna?',
  'jula?',
  'avgusta?',
  'septemb(?:ar|ra)',
  'oktob(?:ar|ra)',
  'novemb(?:ar|ra)',
  'decemb(?:ar|ra)',
].map((month) => new RegExp(`(?<!\\p{L})${month}(?!\\p{L})`, 'iu'))

/**
 * WHETHER THE NAME OF A PERIOD SAYS A DAY OR A MONTH THAT IS NOT AMONG ITS DAYS. The name is free text and never moves the
 * days of a row, so „1. do 30. novembra” over a row that begins on the 21st would tell every member a wrong day. A warning
 * and never a refusal: a name may say a number that is not a day.
 */
export function namesOtherDays(label: string, row: PriceStandingRow): boolean {
  if (row.from === null || row.to === null) {
    return false
  }

  const its = [row.from, row.to].flatMap((day) => day.split('-').map(Number))
  const months = [row.from, row.to].map((day) => Number(day.slice(0, 2)))
  const numbers = (label.match(/(?<!\d)\d{1,2}(?!\d)/g) ?? []).map(Number)

  return (
    numbers.some((one) => !its.includes(one)) || MONTHS.some((month, at) => month.test(label) && !months.includes(at + 1))
  )
}

/** The amounts of a row in words, the dinars first as the plan draws them, and „besplatno” where there is nothing to pay. */
export function amountsOf({ eur, rsd }: { eur: number; rsd: number | null }, t: Translate, locale: string): string[] {
  if (eur === 0) {
    return [t('priceTable.free')]
  }

  return [...(rsd === null ? [] : [`${money(rsd, locale)} RSD`]), `${money(eur, locale)} EUR`]
}
