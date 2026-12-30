import { dictionaryLocale, type Locale } from './config'
import { intlTag } from './intlTag'

/* Formatting of the numbers this portal is made of: race times, distances,
 * elevation and BTL points. Kept apart from translation because these follow
 * the locale, not the dictionary.
 */

/* An Intl formatter is expensive to build and free to use again, and this portal
 * formats per row: a ranking table formats six numbers on every row it draws,
 * and the list of events a race can belong to formats twelve hundred dates every
 * time that screen draws. Building one per value made drawing those screens cost
 * more than everything else on them put together.
 *
 * There are as many formatters as there are shapes, which is a handful, so they
 * are kept for the life of the page rather than counted or evicted. Nothing here
 * depends on the values, so the same formatter always gives the same answer.
 */
const numbers = new Map<string, Intl.NumberFormat>()
const dates = new Map<string, Intl.DateTimeFormat>()

function kept<T>(cache: Map<string, T>, key: string, build: () => T): T {
  const found = cache.get(key)

  if (found !== undefined) {
    return found
  }

  const made = build()
  cache.set(key, made)

  return made
}

/** The shapes of date this portal shows, named rather than repeated. A
 *  name and not a string, so a fifth one cannot be asked for by typo. */
type DateShape = 'long' | 'short' | 'monthYear' | 'year' | 'weekday' | 'weekdayAndDay' | 'monthShort' | 'month' | 'dayAndMonth' | 'dayAndMonthShort'

/**
 * **Every one of them reads its date in UTC, and that is not a detail.**
 *
 * Everything this portal calls a date is a calendar day and not a moment: a race
 * is run on the fourteenth, not at an instant. Those days arrive as „2019-01-05",
 * which the browser reads as midnight UTC, and a formatter left on the reader's own
 * zone then writes whatever day that instant fell on **there**. West of Greenwich
 * that is the day before, every time and not on an edge.
 *
 * Measured by a review on 29.08.2026 in Chrome with the zone forced to
 * `America/New_York`: the league grid wrote „2018." over races of 2019, all
 * fourteen columns of one competition, while the same element's title said „4. 1.
 * 2019." over a race run on the fifth. Pinned here rather than at each of the
 * four, because it is one fact about what a date **is** on this portal and every
 * shape reads the same instants.
 */
const DATE_SHAPES: Record<DateShape, Intl.DateTimeFormatOptions> = {
  long: { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' },
  short: { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' },
  monthYear: { month: 'long', year: 'numeric', timeZone: 'UTC' },
  /* A year on its own is still a date rather than a number: Serbian writes
     "2027." with the full stop that makes it an ordinal, English writes "2027".
     Formatted rather than printed, so neither language has to be special. */
  year: { year: 'numeric', timeZone: 'UTC' },
  /* The three the page of an event writes (26.12.2026): „subota" in its head, „sub 12." beside a race of an event of
     more than one day, and „dec" on the leaf of the calendar. */
  weekday: { weekday: 'long', timeZone: 'UTC' },
  weekdayAndDay: { weekday: 'short', day: 'numeric', timeZone: 'UTC' },
  monthShort: { month: 'short', timeZone: 'UTC' },
  /* „17. april", the day of an event in its title, which carries the year beside the name (27.12.2026). */
  dayAndMonth: { day: 'numeric', month: 'long', timeZone: 'UTC' },
  /* „decembar”, a month in a table of months of one year (the panel of the administration, 27.12.2026). */
  month: { month: 'long', timeZone: 'UTC' },
  /* „14. mar”, under the bars of the charts of the screen „Posete” (27.12.2026). */
  dayAndMonthShort: { day: 'numeric', month: 'short', timeZone: 'UTC' },
}

/** What the shapes are, for a guard that has to say every one of them still
 *  reads its date the same way whoever is looking. */
export const DATE_SHAPE_OPTIONS: Readonly<Record<string, Intl.DateTimeFormatOptions>> = DATE_SHAPES

function numberFormat(
  locale: string,
  fractionDigits: number,
  fewest = fractionDigits,
): Intl.NumberFormat {
  const tag = intlTag(locale)

  return kept(
    numbers,
    `${tag}|${fractionDigits}|${fewest}`,
    () =>
      new Intl.NumberFormat(tag, {
        minimumFractionDigits: fewest,
        maximumFractionDigits: fractionDigits,
      }),
  )
}

function dateFormat(locale: string, shape: DateShape): Intl.DateTimeFormat {
  const tag = intlTag(locale)

  return kept(dates, `${tag}|${shape}`, () => new Intl.DateTimeFormat(tag, DATE_SHAPES[shape]))
}

export function formatNumber(value: number, locale: string, fractionDigits = 0): string {
  return numberFormat(locale, fractionDigits).format(value)
}

/**
 * An amount of money as it stands, whole or not.
 *
 * `formatNumber` rounds to whole numbers unless told otherwise, and an amount is
 * not always whole: the price list took any number until 10.10.2026 (an administrator
 * who set 5,5 saw the price list say 5,5 and the membership screen promise „6 EUR",
 * which is a different promise from the one the terms point at), and since then what
 * is TYPED is whole (PDL, ODLUKA 02.10.2026, „Iznosi se unose kao celi brojevi", for
 * what is typed confirmed on 10.10.2026) but a balance is worked out, and converting
 * at the rate of 120 gives it two decimals (650 RSD is 5,42 EUR). Two decimals where
 * there are any, none where there are not, so the common case stays „600 RSD" rather
 * than „600,00 RSD".
 *
 * Here rather than beside one of the screens that needs it, because both of them
 * do: the price list writes the amounts an administrator sets and the membership
 * screen writes the same amounts back to the member. The euro figure used to go
 * out raw beside a formatted dinar one, so a Serbian sentence read „35.5 EUR, a
 * iz Srbije 4.200 RSD" with the decimal point of another language in it.
 */
export function money(amount: number, locale: string): string {
  return formatNumber(amount, locale, Number.isInteger(amount) ? 0 : 2)
}

/** BTL points are always shown with two decimals (see CLAUDE.md, domain). */
const POINTS_DECIMALS = 2

export function formatPoints(value: number, locale: string): string {
  return formatNumber(value, locale, POINTS_DECIMALS)
}

/**
 * A number of points as a sentence with a noun beside it takes it: the figure as it is written, and what the
 * noun is chosen by, which is that number with the decimals it is written with („2,23 boda", „1,05 bodova").
 * One answer for both, so the figure and the word cannot part (`translate.ts`).
 */
export function pointsSaid(value: number, locale: string) {
  return { value: formatPoints(value, locale), count: value, decimals: POINTS_DECIMALS }
}

/**
 * A length as the portal writes one: the number and the unit.
 *
 * One decimal unless the caller asks for more, which is the rough reading a name of
 * a race uses. The table of races on an event asks the same question at two
 * (`data/raceLabel.ts`, `raceMeasure`), and it is that difference `raceLabel` leans
 * on when it parts two races of one name by the finer reading, so the two had to be
 * one answer asked twice rather than two.
 *
 * `fewest` is how many of those decimals are written even when they are zeros, and it
 * is all of them unless the caller says otherwise. The list of events of a competition
 * says nought (owner, 03.11.2026: „skraćuje se sve što može od nula nakon decimalnog
 * zareza"), so 12 km rather than 12,0 km, and asks for every decimal there is, so 7,03 km
 * stays 7,03 km.
 */
export function formatDistance(
  kilometers: number,
  locale: string,
  decimals = 1,
  fewest = decimals,
): string {
  return `${numberFormat(locale, decimals, fewest).format(kilometers)} km`
}

export function formatElevation(meters: number, locale: string): string {
  return `${formatNumber(meters, locale)} m`
}

/**
 * Seconds to race time. Hours appear only when the race lasted that long, so a
 * 21 minute result reads 21:04 and an ultra reads 14:02:37. Minutes and
 * seconds are always two digits, which keeps the column aligned.
 */
export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  const padded = `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`

  return hours > 0 ? `${hours}:${padded}` : padded
}

/** Several things in one sentence, with the word of the language before the last: „slika i komentar". */
export function formatList(things: string[], locale: string): string {
  return new Intl.ListFormat(intlTag(locale), { type: 'conjunction' }).format(things)
}

/** How long one kilometre took, „5:00": the minutes as they are said, never with a nought in front, and past an hour still
 *  minutes, which is how a pace is spoken. */
export function formatPace(totalSeconds: number, kilometers: number): string {
  const seconds = Math.round(totalSeconds / kilometers)

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

/* Time on the course, in the shape the owner asked for: 299 h 49' 43''. Not the
 * same as a race time, which is a clock reading and stays hh:mm:ss; this is a
 * quantity of time, and the marks say so. */
export function formatCourseTime(totalSeconds: number, locale: string): string {
  const seconds = Math.max(0, Math.round(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60

  /* The hours go through the formatter like every other figure of the tiles: 8872 hours are „8.872 h"
     and in English „8,872 h" (owner, 20.11.2026, a fault that was there). */
  return `${formatNumber(hours, locale)} h ${String(minutes).padStart(2, '0')}' ${String(rest).padStart(2, '0')}''`
}

/** An hour of a day as the portal writes one in both languages, „9:00" and „16:30" (owner, 27.12.2026: „ne treba da bude
 *  sa tačkom npr 9.00, nego sa dvotačkom"), out of the „09:00" the server keeps; nothing of no hour. */
export function formatClock(clock: string): string {
  return clock === '' ? '' : `${String(Number(clock.slice(0, 2)))}:${clock.slice(3, 5)}`
}

/**
 * A timed race's own limit, for the brackets its name is written with: „24 h" for
 * the twenty four hour ultra the owner named on 29.08.2026, „6 h" for the six.
 *
 * The same vocabulary `formatCourseTime` uses, because a limit is a quantity of
 * time and not a clock reading, and the marks are what say so. What differs is
 * that a limit is written as short as it can be written without leaving anything
 * out: „24 h" and not „24 h 00' 00''", since a limit set in whole hours is what a
 * timed race almost always has, and three parts of which two are zero is noise in
 * a name that already carries a race and a year.
 *
 * **Only the ends are dropped, never a part in the middle.** An hour and thirty
 * seconds is „1 h 00' 30''": dropping the empty minutes would leave „1 h 30''",
 * which anybody skimming reads as an hour and a half. Nothing is rounded either,
 * so no limit is ever written as a length of time it is not.
 */
export function formatLimit(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds))
  const parts = [
    `${Math.floor(seconds / 3600)} h`,
    `${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}'`,
    `${String(seconds % 60).padStart(2, '0')}''`,
  ]
  const held = [seconds >= 3600, seconds % 3600 >= 60, seconds % 60 > 0]
  const first = held.indexOf(true)

  /* Nothing at all is a limit of zero, which no timed race has and this still has
     to answer for: a race whose limit was left empty reads „0 h" rather than as a
     race with no brackets, which is what a free race is. */
  return first === -1 ? '0 h' : parts.slice(first, held.lastIndexOf(true) + 1).join(' ')
}

export function formatDate(isoDate: string, locale: string): string {
  return dateFormat(locale, 'long').format(new Date(isoDate))
}

/**
 * The same day, written the way a Serbian sentence takes it: „1. oktobra 2026."
 *
 * **Why this exists at all.** `formatDate` answers „1. oktobar 2026.", which is the
 * nominative. That is right where a date stands as a value — „Trke, 1. oktobar 2026." —
 * and wrong the moment a verb governs it: „Učlanjenje se otvara 1. oktobar 2026." is not
 * Serbian. Measured 05.09.2026, twice on live screens: the registration screen said it to
 * everybody between 15 and 30 September, and the inbox said it in the message every member
 * starts with. `Intl` has no option that gives the other case, so it is made here.
 *
 * **Made by rule and not by a list of twelve.** Serbian writes the genitive of every month
 * name one of two ways: the four that end in „bar" become „bra" (septembar → septembra),
 * and the other eight simply take an „a" (mart → marta). Written as a rule over the very
 * string `formatDate` returns, so the two cannot drift apart and there is no table of
 * month names to keep in step with the formatter. All twelve are measured in
 * `format.test.ts`.
 *
 * **It reads the language of the sentence, not the language of the address**, and that
 * distinction is the whole of what this function has to get right. It used to matter
 * because `/en` drew the Serbian dictionary, so a sentence there was Serbian while
 * `formatDate(d, 'en')` answered „1 October 2026"; written with the address's language,
 * the rule below made „Octobera 1, 2026" of it, a word in no language at all (review,
 * 05.09.2026). `dictionaryLocale` is the portal's own name for that difference.
 *
 * **It still matters, for the opposite reason, since 26.09.2026.** English now has a
 * dictionary of its own (`i18n/config.ts`), so the two languages have parted and the
 * rule is applied to Serbian and to nothing else. Measured on the day the dictionaries
 * were wired: with the rule applied to whatever `formatDate` returns, `/en` answered
 * **„Octobera 1, 2026"**, exactly the word the note above says is in no language.
 * English needs no rule at all here — „it opens on 1 October 2026" is already the form
 * a verb governs — so what a third language needs is a decision for the day it arrives
 * and not a guess made now.
 *
 * The language is asked **once** and both the formatter and the rule read that one
 * answer, so an address whose words are in another language cannot get one language's
 * month with the other language's grammar.
 */
export function formatDayInSentence(isoDate: string, locale: Locale): string {
  const written = dictionaryLocale(locale)
  const day = formatDate(isoDate, written)

  if (written !== 'sr') {
    return day
  }

  return day.replace(/\p{L}+/u, (month) =>
    month.endsWith('bar') ? `${month.slice(0, -3)}bra` : `${month}a`,
  )
}

/** „subota", the day of the week on its own. */
export function formatWeekday(isoDate: string, locale: string): string {
  return dateFormat(locale, 'weekday').format(new Date(isoDate))
}

/** „sub 12.", a day told apart from the other days of one event. */
export function formatWeekdayAndDay(isoDate: string, locale: string): string {
  return dateFormat(locale, 'weekdayAndDay').format(new Date(isoDate))
}

/** „17. april" and „17 April", a day with no year. */
export function formatDayAndMonth(isoDate: string, locale: string): string {
  return dateFormat(locale, 'dayAndMonth').format(new Date(isoDate))
}

/** „dec", the month as a leaf of a calendar has it. */
export function formatShortMonth(isoDate: string, locale: string): string {
  return dateFormat(locale, 'monthShort').format(new Date(isoDate))
}

/** „14. mar", a day where there is no room for more. */
export function formatDayAndShortMonth(isoDate: string, locale: string): string {
  return dateFormat(locale, 'dayAndMonthShort').format(new Date(isoDate))
}

export function formatShortDate(isoDate: string, locale: string): string {
  return dateFormat(locale, 'short').format(new Date(isoDate))
}

/**
 * "12.09." from "2027-09-12": the day and the month and nothing else, which is
 * the shape the owner asked for by name, twice (31.07.2026).
 *
 * No year, at any time of year. It was written out for a while, on the reasoning
 * that the next six events in the calendar are in the season after the one being
 * read; the owner asked for the plain form back, and the full date is on the
 * element anyway, in `datetime`, for anything that needs to know.
 *
 * Cut from the string rather than formatted through Intl, because this is a
 * fixed numeric shape. Intl is still what writes a date anywhere the words
 * matter.
 */
export function formatDayMonth(isoDate: string): string {
  return `${isoDate.slice(8, 10)}.${isoDate.slice(5, 7)}.`
}

/**
 * "19.04.2026." from "2026-04-19", which is the shape the owner named twice for
 * the list under the name of an event (23.08.2026: „Dakle naziv dogadjaja -
 * DD.MM.YYYY. - Distanca").
 *
 * The only place on the portal that writes a date this way. Everywhere else a
 * date is written through Intl, where the words matter and the language decides;
 * this is a fixed numeric shape asked for by name, and it is cut from the string
 * for the same reason `formatDayMonth` above is.
 */
export function formatNumericDate(isoDate: string): string {
  return `${isoDate.slice(8, 10)}.${isoDate.slice(5, 7)}.${isoDate.slice(0, 4)}.`
}

/* THE MOMENT IN THE LEAGUE'S ZONE, built once with the zone written out (`clock/context.ts` gives the reason). */
const A_MOMENT_IN_BELGRADE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Belgrade',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/**
 * "17.12.2026. 13:00" from an instant, in Belgrade: when a letter last went, in the window before the next one and
 * in the box over the age of a registration (owner, 19.12.2026: „Vreme poslednjeg slanja stoji u prozoru pre
 * slanja”). The numeric shape of {@link formatNumericDate} with the hour after it, the same in both languages.
 */
export function formatMoment(instant: string): string {
  const part = Object.fromEntries(
    A_MOMENT_IN_BELGRADE.formatToParts(new Date(instant)).map(({ type, value }) => [type, value]),
  )

  return `${part.day}.${part.month}.${part.year}. ${part.hour}:${part.minute}`
}

/**
 * "2019." from "2019-01-05", the year of a day and nothing else.
 *
 * A year on its own is still a date rather than a number, which is why it goes
 * through Intl like every other date whose words matter: Serbian writes the full
 * stop that makes it an ordinal and English does not, and neither language has to
 * be named here for that to come out right.
 *
 * Takes a whole day and not a year, because both of its readers hold a day and
 * one of them would otherwise cut the year out of the string itself, which is the
 * second home this exists to prevent.
 */
export function formatYear(isoDate: string, locale: string): string {
  return dateFormat(locale, 'year').format(new Date(`${isoDate.slice(0, 4)}-01-01T00:00:00Z`))
}

/** "maj 2027." from "2027-05", for a calendar heading. */
export function formatMonth(month: string, locale: string): string {
  return dateFormat(locale, 'monthYear').format(new Date(`${month}-01T00:00:00Z`))
}

/** The same without the year, where everything around it says which one it is: „31. oktobra”, "31 October". */
export function formatDayOfTheYearInSentence(isoDate: string, locale: Locale): string {
  return formatDayInSentence(isoDate, locale).replace(/,?\s\d{4}\.?$/, '')
}

/** "decembar" from "2026-12", where the year is said by everything around it. */
export function formatMonthAlone(month: string, locale: string): string {
  return dateFormat(locale, 'month').format(new Date(`${month}-01T00:00:00Z`))
}

/** How many days a month has, which is the only thing that says whether a range
 *  ends on the last of it. Day nought of the next month is the last of this one. */
function lastDayOf(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/**
 * A range of dates written as the whole period it covers, or null where it
 * covers no whole period and has to be read out from one date to the other
 * (PDL P28a, 30.07.2026, "Ispis vremenskog opsega").
 *
 * A range that describes a period is not spelled out as one. "od 1. jula do 31.
 * jula 2027" is a sentence a reader has to decode into "jul"; the ducats screen
 * was worse than that and put the two ISO strings on a public page.
 *
 * Three shapes, and the order they are tried in is part of the rule rather than
 * an implementation detail:
 *
 *   1. The same date at both ends, which is one day and is written as that day.
 *      First, because the first to the first of February is one day and would
 *      otherwise be read as an attempt at a month and come back as "februar".
 *   2. The first to the last of one month, which is that month.
 *   3. The first of January to the last of December, which is that year.
 *
 * Everything else is null, and the caller says "from X to Y" in its own words
 * with the two dates written for the reader.
 *
 * General rather than the ducats' own, because a range is a range wherever one
 * is shown. Both dates are given: a half-open range describes no period.
 */
export function wholePeriod(from: string, to: string, locale: string): string | null {
  if (from === to) {
    return formatShortDate(from, locale)
  }

  const year = to.slice(0, 4)
  const month = to.slice(0, 7)

  if (from === `${month}-01` && Number(to.slice(8)) === lastDayOf(Number(year), Number(to.slice(5, 7)))) {
    return formatMonth(month, locale)
  }

  if (from === `${year}-01-01` && to === `${year}-12-31`) {
    return formatYear(to, locale)
  }

  return null
}
