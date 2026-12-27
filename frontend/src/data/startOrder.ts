import type { BtlEvent, Race } from './types'

/** What the order needs of an event or of a race: its day, the moment it starts at, what it is called, and the key that
 *  settles the rest. */
export type Starting = Pick<BtlEvent, 'id' | 'name' | 'date' | 'startsAt'>

/** From this day on every race of the calendar has its hour (owner, 27.12.2026: „Počev od 1.1.2027, sve trke u kalendaru će
 *  imati vreme starta"). No race before it was ever asked for one. */
const HOURS_ARE_WRITTEN_FROM = '2027-01-01'

/**
 * WHAT IS RUN FIRST STANDS FIRST, AND THE ONE PLACE THAT ORDER IS DECIDED, for every list that goes by the day.
 *
 * The owner, 27.12.2026 (PDL P6, „redosled po satu starta"): „sve trke u kalendaru će imati vreme starta. Samim tim, u
 * kalendaru treba da budu sortirane (kao i u widgetu priprema pozor sad i gde još misliš da treba) hronološki od prve do
 * poslednje”. By the day, and inside one day by the MOMENT of the start and not by its clock face, so ten in the morning in
 * London stands after half past ten in Belgrade. The moment is the server's (`CalendarApi`, `startsAt`): it knows the
 * clock of a country and no screen does.
 *
 * **What has no moment stands at the end of its day**, whichever way the list goes: nobody knows when it is, which is not
 * the same as late.
 *
 * **Not the order of the races of one event**, which is the owner's of 18.10.2026 and goes by the length (`raceOrder.ts`).
 *
 * @param direction -1 where a list goes from the newest to the oldest, and then its days are read from the evening too
 * @returns nought where the day and the moment part nothing
 */
export function byTheMoment(one: Starting, other: Starting, direction: 1 | -1 = 1): number {
  return (
    direction * one.date.localeCompare(other.date) ||
    Number(one.startsAt === '') - Number(other.startsAt === '') ||
    direction * one.startsAt.localeCompare(other.startsAt)
  )
}

/**
 * The same, and two events nothing parts go by their names and then by their keys.
 *
 * Nought for two of a day before the hours were written: those keep the order their list always had, which is the list's
 * own to say.
 */
export function byStart(one: Starting, other: Starting, direction: 1 | -1 = 1): number {
  return (
    byTheMoment(one, other, direction) ||
    (one.date < HOURS_ARE_WRITTEN_FROM ? 0 : one.name.localeCompare(other.name, 'sr-Latn') || one.id - other.id)
  )
}

/**
 * An event as it stands on ONE of its days: on the Sunday of a weekend it goes by the first start of the Sunday.
 *
 * On the day the event begins that is the event's own answer. On any other it is asked of its races, and a day between two
 * mornings, on which nothing is run, has none.
 */
export function onTheDay(
  event: Starting,
  races: readonly Pick<Race, 'eventId' | 'date' | 'startsAt'>[],
  day: string,
): Starting {
  const { id, name } = event

  if (day === event.date) {
    return { id, name, date: day, startsAt: event.startsAt }
  }

  const [first = ''] = races
    .filter((race) => race.eventId === id && race.date === day && race.startsAt !== '')
    .map((race) => race.startsAt)
    .sort()

  return { id, name, date: day, startsAt: first }
}
