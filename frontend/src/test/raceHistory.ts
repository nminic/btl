import type { Edition } from '../data/servedEditions'
import type { BtlEvent, Race, Result, WhoRanIt } from '../data/types'
import type { Run } from '../pages/event/runs'

/* THE SMALLEST EVENT, RACE AND RUN A CASE ABOUT THE PAGE OF AN EVENT NEEDS, each whole, so that a case writes only what
   it is about. Every one of them is a different member, race and day unless the case says otherwise. */

export const aRunner = (firstName: string, lastName = 'Petrović'): WhoRanIt => ({
  firstName,
  lastName,
  gender: 'M',
  ageBand: null,
  beginner: null,
})

export const anEvent = (id: number, date: string, more: Partial<BtlEvent> = {}): BtlEvent => ({
  id,
  slug: `trka-${String(id)}`,
  name: 'Bokeški maraton',
  date,
  city: 'Tivat',
  country: 'ME',
  kind: 'race',
  copiedFrom: null,
  startTime: '',
  startsAt: '',
  featured: false,
  highlighted: false,
  description: '',
  link: '',
  ...more,
})

export const aRace = (id: number, event: BtlEvent, more: Partial<Race> = {}): Race => ({
  id,
  eventId: event.id,
  name: 'Bokeški polumaraton',
  renamed: true,
  date: event.date,
  kind: 'length',
  limitSeconds: 0,
  startTime: '',
  cutoffSeconds: 0,
  endsAt: '',
  startsAt: '',
  distanceKm: 21.1,
  ascentM: 71,
  descentM: 70,
  category: 'half',
  dots: ['half'],
  ...more,
})

export const aResult = (
  id: number,
  race: Race,
  event: BtlEvent,
  memberNumber: string | null,
  more: Partial<Result> = {},
): Result => ({
  id,
  memberNumber,
  raceId: race.id,
  raceName: race.name,
  eventName: event.name,
  eventSlug: event.slug,
  date: race.date,
  distanceKm: race.distanceKm,
  ascentM: race.ascentM,
  descentM: race.descentM,
  seconds: 6000,
  points: 15,
  category: race.category,
  inItsSeason: true,
  inItsStanding: true,
  runner: memberNumber === null ? null : aRunner(`Ime${memberNumber}`),
  ...more,
})

/** One running of a race, out of the event, its races and its runs. */
export const aRunning = (event: BtlEvent, races: Race[], results: Result[]): Edition => ({
  id: event.id,
  slug: event.slug,
  name: event.name,
  date: event.date,
  city: event.city,
  country: event.country,
  kind: event.kind,
  copiedFrom: event.copiedFrom,
  races: races.map((race) => ({ ...race, scored: event.kind !== 'unscored' })),
  results,
})

/** The run of a member on a running, for a case that asks about the run itself. */
export function theRun(edition: Edition, resultId: number): Run {
  const result = edition.results.find((one) => one.id === resultId)
  const race = edition.races.find((one) => one.id === result?.raceId)

  if (result === undefined || race === undefined) {
    throw new Error(`no run ${String(resultId)} on ${edition.slug}`)
  }

  return { result, race, edition }
}
