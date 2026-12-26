import type { Race } from './types'

/** The first and the last day an event is run on. One and the same for an event of one morning. */
export type EventDays = { first: string; last: string }

/**
 * THE DAYS OF AN EVENT, READ OFF ITS RACES: a race carries its own day (owner, 10.08.2026), and the event only the day
 * it begins. An event with no race (a training, a gathering, or one whose races nobody has entered yet) is run on the
 * day it carries itself.
 */
export function daysOf(event: { id: number; date: string }, races: readonly Race[]): EventDays {
  const days = races
    .filter((race) => race.eventId === event.id)
    .map((race) => race.date)
    .sort()

  return { first: days[0] ?? event.date, last: days.at(-1) ?? event.date }
}

/** Which of the three pages an event has: the one before it, the one of its own days, and the one after it. */
export type EventMoment = 'before' | 'during' | 'after'

/** By the days themselves and Belgrade's day (`clock/context.ts`): the last day is still a day of the event. */
export function momentOf(days: EventDays, today: string): EventMoment {
  if (today < days.first) {
    return 'before'
  }

  return today > days.last ? 'after' : 'during'
}
