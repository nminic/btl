import { monthDays, monthDrawing } from './derive'
import type { BtlEvent, Race } from './types'

/** An event of more than one day, as one bar over the days of ONE week. */
export type Bar = {
  event: BtlEvent
  /** The whole range of the event, also where the week or the month holds only a part of it. */
  from: string
  to: string
  /** The line it lies in, counted from nought, the same in every day it crosses. */
  lane: number
  /** How many days of this week it covers. */
  across: number
}

export type DayOfWeek = {
  day: number
  date: string
  /** One on a Monday, seven on a Sunday. */
  column: number
  weekend: boolean
  /** The bars that begin in this day, or carry on into it from another week or another month. */
  bars: Bar[]
  /** How many lines of the week lie over the day's own events: the bars that cross it, and a line held empty between them. */
  over: number
  /** The events run on this day and no other, by the moment of their start. */
  singles: BtlEvent[]
  /** How many events did not fit and are on the page of the day. */
  hidden: number
}

/** A week of the month: only the days that are the month's own. */
export type Week = { days: DayOfWeek[]; lanes: number }

/**
 * THE MONTH AS ITS WEEKS, for the grid of the calendar (owner, 27.12.2026, PDL P10, „nov izgled strane Kalendar").
 *
 * What a day holds and what does not fit in it is `monthDrawing`'s answer and is not worked out again here; this only
 * says it a week at a time, because a bar over two days is one tile on the screen and a tile stands in a row of days.
 */
export function monthWeeks(
  events: BtlEvent[],
  races: readonly Race[],
  year: number,
  month: number,
  perDay: number,
): Week[] {
  const { offset } = monthDays(year, month)
  const weeks: Week[] = []

  for (const { day, drawn, hidden } of monthDrawing(events, [...races], year, month, perDay)) {
    const column = ((offset + day - 1) % 7) + 1
    const bars: Bar[] = []
    const singles: BtlEvent[] = []

    for (const [lane, one] of drawn.entries()) {
      if (one.at === 'chip') {
        singles.push(one.event)
      } else if (one.at === 'scale' && one.opens) {
        bars.push({ event: one.event, from: one.from, to: one.to, lane, across: one.across })
      }
    }

    const over = drawn.length - singles.length
    const here = {
      day,
      date: `${String(year)}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      column,
      weekend: column > 5,
      bars,
      over,
      singles,
      hidden,
    }
    const week = weeks.at(-1)

    if (week === undefined || column === 1) {
      weeks.push({ days: [here], lanes: over })
    } else {
      week.days.push(here)
      week.lanes = Math.max(week.lanes, over)
    }
  }

  return weeks
}
