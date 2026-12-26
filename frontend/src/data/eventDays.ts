import type { Race, Result } from './types'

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

/**
 * Whether a run is in on a race of the LAST day of the event, anybody's. A run of an earlier day of a weekend says nothing
 * about the races still to be run, so it is not one.
 */
export function ranOnTheLastDay(
  event: { id: number },
  days: EventDays,
  races: readonly Race[],
  results: readonly Pick<Result, 'raceId'>[],
): boolean {
  const last = new Set(races.filter((race) => race.eventId === event.id && race.date === days.last).map((race) => race.id))

  return results.some((one) => last.has(one.raceId))
}

/**
 * By the days themselves and Belgrade's day (`clock/context.ts`): the last day is still a day of the event, until a run of
 * that day is in (owner, 26.12.2026: „Čim mi je uneto vreme to znači da se događaj završio!").
 *
 * @param ran whether a run of the last day is in (`ranOnTheLastDay`); it moves nothing on any other day
 */
export function momentOf(days: EventDays, today: string, ran: boolean): EventMoment {
  if (today < days.first) {
    return 'before'
  }

  return today > days.last || (ran && today === days.last) ? 'after' : 'during'
}
