import type { Edition } from '../data/servedEditions'
import type { BtlEvent, Race, Result } from '../data/types'

/**
 * WHAT `GET /api/events/{slug}/editions` ANSWERS, given what the four doors it is put together out of answer: the
 * runnings joined by `copiedFrom` in either direction, from the oldest to the newest (the contract of the route).
 * Read off the lists a case already hands in, so no case can give the page of an event one history and the rest of
 * the portal another.
 *
 * @returns the runnings, or null where no event has that address
 */
export function editionsFrom(
  slug: string,
  events: BtlEvent[],
  races: Race[],
  results: Result[],
  unscored: Result[],
): Edition[] | null {
  const asked = events.find((one) => one.slug === slug)

  if (asked === undefined) {
    return null
  }

  const joined = new Set([asked.id])

  for (let before = 0; before !== joined.size; ) {
    before = joined.size

    for (const one of events) {
      if (one.copiedFrom !== null && (joined.has(one.id) || joined.has(one.copiedFrom))) {
        joined.add(one.id)
        joined.add(one.copiedFrom)
      }
    }
  }

  return events
    .filter((one) => joined.has(one.id))
    .toSorted((left, right) => left.date.localeCompare(right.date) || left.id - right.id)
    .map(({ id, slug: at, name, date, city, country, kind, copiedFrom }) => ({
      id,
      slug: at,
      name,
      date,
      city,
      country,
      kind,
      copiedFrom,
      races: races.filter((race) => race.eventId === id).map((race) => ({ ...race, scored: kind !== 'unscored' })),
      results: [...results, ...unscored].filter((one) => one.eventSlug === at),
    }))
}
