import type { SeasonStanding } from '../../data/hisStanding'
import type { Result } from '../../data/types'

/* What the three cards of `Progress.tsx` draw, worked out apart from the drawing. All of it follows the
   approved drawing (owner, 25.12.2026, PDL „profil takmičara"), number for number. */

/** The lengths a personal record is kept for, with the group of lengths each belongs to (owner, 25.12.2026:
 *  „Okrugo 5, 10, 21.1, 42.2"). Which run is the record is the server's answer (`data/hisStanding.ts`). */
export const RECORD_LENGTHS = [
  { km: 5, category: 'short' },
  { km: 10, category: 'short' },
  { km: 21.1, category: 'half' },
  { km: 42.2, category: 'marathon' },
] as const

export const MONTHS_IN_A_YEAR = 12

/** One dot of a line: the end of one month, in one of the two standings. */
export type Dot = {
  line: 'overall' | 'category'
  month: number
  place: number
  /** Where it stands in the box of the lines, in hundredths of its width and height. */
  x: number
  y: number
  /** How far its number stands aside, in pixels, so that a steep line does not run through it. */
  aside: number
  /** The two places are one number, so the smaller dot stands inside the larger. */
  shared: boolean
  /** The last dot, which is where he stands now or how the season ended. */
  last: boolean
  /** Every second dot counted from the last: without its number where the box is narrow and places have three digits. */
  other: boolean
}

export type Lines = {
  dots: Dot[]
  /** The `d` of the two paths, in a box of 100 by 100. */
  overall: string
  category: string
  /** The places a line across the box is drawn at, the first always among them. */
  ticks: { place: number; y: number }[]
  /** Some place has three digits. */
  hundreds: boolean
}

/** The lowest place the box reaches is never above the fifth, so a leader's line does not fill the whole height. */
const LEAST_BOTTOM = 5

const STEPS = [2, 5, 10, 20, 50, 100, 200, 500]

/** The two lines of a season: the first place is on top, and a place lower is lower. */
export function linesOf(season: SeasonStanding): Lines {
  const { months } = season
  const bottom = Math.max(LEAST_BOTTOM, ...months.map((one) => Math.max(one.overall, one.category)))
  const x = (month: number) => ((month - 0.5) / MONTHS_IN_A_YEAR) * 100
  const y = (place: number) => ((place - 1) / (bottom - 1)) * 100
  /* About four lines across the box, whatever the lowest place is. */
  const step = STEPS.find((one) => bottom / one <= 4) ?? 1000
  const ticks = [1]

  for (let place = step; place <= bottom; place += step) {
    /* A line too near the first would write its number over the first one's. */
    if (y(place) > 14) {
      ticks.push(place)
    }
  }

  const placesOf = (line: Dot['line']) => months.map((one) => one[line])
  const path = (line: Dot['line']) =>
    months
      .map((one, at) => `${at === 0 ? 'M' : 'L'}${x(one.month).toFixed(2)} ${y(one[line]).toFixed(2)}`)
      .join('')

  /* The number of the general standing stands under its dot and that of the category over it, so a line that
     leaves the dot towards the number on one side pushes the number to the other. */
  const aside = (line: Dot['line'], at: number): number => {
    const places = placesOf(line)
    const towardsTheNumber = (neighbour: number | undefined): boolean =>
      neighbour !== undefined && (y(neighbour) - y(places[at] ?? 1)) * (line === 'overall' ? 1 : -1) > 6
    const before = towardsTheNumber(places[at - 1])
    const after = towardsTheNumber(places[at + 1])
    const away = before === after ? 0 : before ? 5 : -5

    /* The last number is larger, and the line before it ends at it. */
    return away + (at === months.length - 1 && at > 0 ? 3 : 0)
  }

  const dots = (line: Dot['line']): Dot[] =>
    months.map((one, at) => ({
      line,
      month: one.month,
      place: one[line],
      x: x(one.month),
      y: y(one[line]),
      aside: aside(line, at),
      shared: one.overall === one.category,
      last: at === months.length - 1,
      other: (months.length - 1 - at) % 2 === 1,
    }))

  return {
    dots: [...dots('overall'), ...dots('category')],
    overall: path('overall'),
    category: path('category'),
    ticks: ticks.map((place) => ({ place, y: y(place) })),
    hundreds: bottom > 99,
  }
}

/** One bar: a month of a year, or a year. */
export type Bar = {
  /** 1 to 12 of a month, or the year. */
  of: number
  races: number
  points: number
  kilometers: number
  /** The month has not come yet. */
  ahead: boolean
}

function barOf(of: number, runs: readonly Result[], ahead = false): Bar {
  return {
    of,
    races: runs.length,
    points: runs.reduce((sum, run) => sum + run.points, 0),
    kilometers: runs.reduce((sum, run) => sum + run.distanceKm, 0),
    ahead,
  }
}

/** The twelve months of one year; `today` says which of them have not come. */
export function monthsOf(runs: readonly Result[], year: number, today: string): Bar[] {
  return Array.from({ length: MONTHS_IN_A_YEAR }, (_, at) => {
    const month = `${year}-${String(at + 1).padStart(2, '0')}`

    return barOf(
      at + 1,
      runs.filter((run) => run.date.startsWith(month)),
      month > today.slice(0, 7),
    )
  })
}

/** Every year from the first he ran in to the one that is running, the years without a run among them. */
export function yearsOf(runs: readonly Result[], years: readonly number[], today: string): Bar[] {
  const first = Math.min(...years)
  const last = Math.max(...years, Number(today.slice(0, 4)))

  return Array.from({ length: last - first + 1 }, (_, at) =>
    barOf(
      first + at,
      runs.filter((run) => run.date.startsWith(`${first + at}-`)),
    ),
  )
}
