import type { BtlEvent, EventKind, Race } from '../data/types'
import { anEvent } from './anEventPage'
import { aRace } from './aRace'

/**
 * ONE DAY OF SIX EVENTS WHOSE ORDER NO OTHER KEY GIVES: not the numbers, not the names, not either of them backwards, and
 * not the clock faces. The London one starts at ten, which is after the two that start in Belgrade at half past ten; two
 * start at one moment, and two have no hour.
 *
 * Handed over by the number, the way the server answers a day.
 */
const STARTS: [id: number, name: string, startsAt: string, country: string][] = [
  [1, 'Avala', '2027-05-09T09:00:00Z', 'GB'],
  [2, 'Cer', '2027-05-09T08:30:00Z', 'RS'],
  [3, 'Bizon', '2027-05-09T05:00:00Z', 'RS'],
  [4, 'Zlatar', '', 'RS'],
  [5, 'Ada', '', 'RS'],
  [6, 'Arena', '2027-05-09T08:30:00Z', 'RS'],
]

export const THE_DAY = '2027-05-09'

export const FROM_THE_FIRST = ['Bizon', 'Arena', 'Cer', 'Avala', 'Ada', 'Zlatar']

/** From the last, and the two that nobody knows the hour of at the end all the same. */
export const FROM_THE_LAST = ['Avala', 'Arena', 'Cer', 'Bizon', 'Ada', 'Zlatar']

export function aDayOfStarts(date = THE_DAY, kind: EventKind = 'race'): BtlEvent[] {
  return STARTS.map(([id, name, startsAt, country]) =>
    anEvent({ id, slug: `d-${String(id)}`, name, date, kind, country, startsAt: startsAt.replace(THE_DAY, date) }),
  )
}

/** One race under each of them, at the hour of its event. Its number goes against the event's. */
export function theRacesOf(events: readonly BtlEvent[]): Race[] {
  return events.map((event) =>
    aRace({ id: 100 - event.id, eventId: event.id, name: event.name, date: event.date, startsAt: event.startsAt, dots: ['half'] }),
  )
}
