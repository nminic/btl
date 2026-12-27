import { FIRST_SEASON } from '../../data/season'
import { shiftDate } from '../../forms/dateField'
import type { VisitDay, VisitPost, Visits } from './visitsRead'

/**
 * WHAT THE SCREEN „POSETE” MAKES OF THE NUMBERS THE SERVER COUNTED: the periods it asks for, the bars of its charts, and
 * the shares. The server answers with sums and never with a share (the contract, item 8), so every division is here.
 */

/** Two days, both counted. */
export type Period = { from: string; to: string }

export const SPANS = ['week', 'month', 'season'] as const
export type Span = (typeof SPANS)[number]

/** How many days a span has back from today; the season has as many as have passed. */
const DAYS: Record<Exclude<Span, 'season'>, number> = { week: 7, month: 30 }

/** A season is a calendar year. Before the first one the span is the year all the same, and the screen says the days and
 *  names no season (`seasonNamed`). */
export function periodOf(span: Span, today: string): Period {
  return {
    from: span === 'season' ? `${today.slice(0, 4)}-01-01` : shiftDate(today, 1 - DAYS[span]),
    to: today,
  }
}

/** The season the days of the span belong to, or nothing where there is none. */
export function seasonNamed(span: Span, to: string): number | null {
  const year = Number(to.slice(0, 4))

  return span === 'season' && year >= FIRST_SEASON ? year : null
}

/** The first day that was counted at all: a day before the counting was switched on is no day without a visit. */
export function countedFrom(visits: Pick<Visits, 'from' | 'since'>): string {
  return visits.since !== null && visits.since > visits.from ? visits.since : visits.from
}

/**
 * The days that are averaged: whole ones, so neither today, which every period here ends with, nor the day the counting was
 * switched on (owner, 27.12.2026, PDL „Strana Posete poredi samo završene dane, do juče”). `VisitsApi` compares and counts
 * the hours by the same two edges.
 */
export function wholeDaysOf({ days, since, to }: Pick<Visits, 'days' | 'since' | 'to'>): VisitDay[] {
  return days.filter((one) => since !== null && one.day > since && one.day < to)
}

/** One part of another, in percent, or nothing where there is nothing to be a part of. */
export function shareOf(part: number, whole: number): number | null {
  return whole === 0 ? null : (100 * part) / whole
}

/** How much a number moved against the one before it, in whole percent. */
export function movedBy(now: number, before: number): number | null {
  const share = shareOf(now - before, before)

  return share === null ? null : Math.round(share)
}

/** One bar: a day, or the days of one week. */
export type Bucket = {
  from: string
  to: string
  visits: number
  facebook: number
  signedIn: number
  signedOut: number
  posts: VisitPost[]
}

const isSunday = (day: string) => new Date(day).getUTCDay() === 0

/** The days as bars, one each, or one for every week from Monday to Sunday, where the first and the last may be shorter. */
export function bucketsOf(days: readonly VisitDay[], posts: readonly VisitPost[], byWeek: boolean): Bucket[] {
  const buckets: Bucket[] = []
  let open: Bucket | null = null

  for (const one of days) {
    open ??= { from: one.day, to: one.day, visits: 0, facebook: 0, signedIn: 0, signedOut: 0, posts: [] }
    open.to = one.day
    open.visits += one.visits
    open.facebook += one.facebook
    open.signedIn += one.signedIn.visits
    open.signedOut += one.signedOut.visits
    open.posts.push(...posts.filter((post) => post.day === one.day))

    if (!byWeek || isSunday(one.day)) {
      buckets.push(open)
      open = null
    }
  }

  return open === null ? buckets : [...buckets, open]
}

/** The average of a day with a post and of a day without one, or nothing where the period has only one kind of the two. */
export function averagesByPost(days: readonly VisitDay[], posts: readonly VisitPost[]): { posted: number; others: number } | null {
  const posted = days.filter((one) => posts.some((post) => post.day === one.day))
  const others = days.filter((one) => !posted.includes(one))

  return posted.length === 0 || others.length === 0 ? null : { posted: averageOf(posted), others: averageOf(others) }
}

/** The average of a day, in whole visits. The days are never none where this is asked. */
export function averageOf(days: readonly VisitDay[]): number {
  return Math.round(days.reduce((sum, one) => sum + one.visits, 0) / days.length)
}

/**
 * Which post of its day a mark is: `270314` the first, `270314b` the second. The marks are the date and, for another one
 * of the same day, a letter from „b” on (the contract).
 */
export function placeInItsDay(post: string): number {
  return post.length > 6 ? post.charCodeAt(6) - 'a'.charCodeAt(0) + 1 : 1
}

/** The kinds of page the table names, by their code; every other kind is one row together. */
export const NAMED_PAGES = [
  'home',
  'calendar',
  'event',
  'table',
  'competitors',
  'competitor',
  'topBoards',
  'teams',
  'leagues',
  'rulebook',
  'register',
] as const

export type PageRow = { page: (typeof NAMED_PAGES)[number] | 'others'; opened: number; started: number; left: number }

/** The rows of „Šta gledaju”, the most opened first and the rest of the portal last. */
export function pageRows(pages: Visits['pages']): PageRow[] {
  const rows: PageRow[] = []
  const others: PageRow = { page: 'others', opened: 0, started: 0, left: 0 }

  for (const one of pages) {
    const named = NAMED_PAGES.find((name) => name === one.page)

    if (named === undefined) {
      others.opened += one.opened
      others.started += one.started
      others.left += one.left
    } else {
      rows.push({ page: named, opened: one.opened, started: one.started, left: one.left })
    }
  }

  rows.sort((one, other) => other.opened - one.opened)

  return others.opened + others.started === 0 ? rows : [...rows, others]
}

/** Three hours to a column. */
export const HOURS_IN_A_BLOCK = 3
export const BLOCKS = [0, 1, 2, 3, 4, 5, 6, 7] as const

/** The average number of visits of every day of the week (Monday first) in every block of three hours, and nothing for a day
 *  of the week no whole day of the period was. */
export function blocksOf(visits: Pick<Visits, 'hours' | 'daysOfTheWeek'>): (number | null)[][] {
  return visits.daysOfTheWeek.map((days, at) =>
    BLOCKS.map((block) => {
      const came = visits.hours
        .filter((one) => one.weekday === at + 1 && Math.floor(one.hour / HOURS_IN_A_BLOCK) === block)
        .reduce((sum, one) => sum + one.visits, 0)

      return days === 0 ? null : came / days
    }),
  )
}

/** The lines of a chart: at most five of them over the ground, on a step a reader counts in, and always whole numbers. */
export function scaleOf(highest: number): { step: number; top: number } {
  let step = 1

  for (let ten = 1; highest / step > MOST_STEPS; ten *= 10) {
    step = [1, 2, 5].map((one) => one * ten).find((one) => highest / one <= MOST_STEPS) ?? ten * 10
  }

  return { step, top: Math.max(1, Math.ceil(highest / step)) * step }
}

const MOST_STEPS = 4.2
