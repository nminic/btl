import type { Edition } from '../../data/servedEditions'
import type { BtlEvent, Race, RaceCategory, Result } from '../../data/types'
import { raceKind } from '../../data/raceKind'

/** One run of a member, with the race and the running it was in. */
export type Run = { result: Result; race: Race; edition: Edition }

/**
 * THE RUNNINGS AS THIS PAGE DRAWS THEM: what the server answered about the others, and about THIS one the runs the
 * page itself holds (`useResults`, `useUnscoredResults`), which know of a run deleted on this page a moment ago.
 * So of the two homes a run of this event has, the page's own decides, and of every other running the server's.
 *
 * Where the runnings could not be read this one stands alone.
 */
export function runningsOf(served: readonly Edition[], event: BtlEvent, races: Race[], results: Result[]): Edition[] {
  const { id, slug, name, date, city, country, kind, copiedFrom } = event
  const scored = kind !== 'unscored'
  const here: Edition = {
    id,
    slug,
    name,
    date,
    city,
    country,
    kind,
    copiedFrom,
    races: races.filter((race) => race.eventId === id).map((race) => ({ ...race, scored })),
    results: results.filter((one) => one.eventSlug === slug),
  }
  const known = served.some((one) => one.id === id)

  return known ? served.map((one) => (one.id === id ? here : one)) : [here]
}

/** Every run of a running whose race it names, in the order the server has them. */
export function runsOf(edition: Edition): Run[] {
  return edition.results.flatMap((result) => {
    const race = edition.races.find((one) => one.id === result.raceId)

    return race === undefined ? [] : [{ result, race, edition }]
  })
}

/**
 * Whether two races measure the same thing, so that one figure may be set against the other („poređenje vremena samo
 * na istoj dužini"): the same length to fifty metres, or the same limit. A free race measures nothing.
 */
export function sameMeasure(one: Race, other: Race): boolean {
  const kind = raceKind(one.kind)

  if (kind === 'free' || kind !== raceKind(other.kind)) {
    return false
  }

  return kind === 'time' ? one.limitSeconds === other.limitSeconds : Math.abs(one.distanceKm - other.distanceKm) < 0.06
}

/** The colour and the word a run goes under: the group of its length, and one of its own where the race fixes none. */
export type Group = RaceCategory | 'timed' | 'free'

export function groupOf(race: Race): Group {
  const kind = raceKind(race.kind)

  return kind === 'length' ? race.category : kind === 'time' ? 'timed' : 'free'
}

export const GROUPS: readonly Group[] = ['short', 'half', 'long', 'marathon', 'ultra', 'timed', 'free']

/* The two that fix no length share the colour the calendar gives them. */
const COLOUR: Record<Group, string> = {
  short: 'var(--length-short)',
  half: 'var(--length-half)',
  long: 'var(--length-long)',
  marathon: 'var(--length-marathon)',
  ultra: 'var(--length-ultra)',
  timed: 'var(--length-unmeasured)',
  free: 'var(--length-unmeasured)',
}

export function lengthColour(group: Group): string {
  return COLOUR[group]
}

/**
 * THE GROUPS THAT ARE THERE, in the order of the lengths, for the key beside a card.
 */
export function groupsIn(runs: readonly Run[]): Group[] {
  return GROUPS.filter((group) => runs.some((run) => groupOf(run.race) === group))
}

/** The runs of one member across the runnings, from the oldest. Somebody with no number has none: two such runs are not
 *  known to be one person's. */
export function runsOfMember(editions: readonly Edition[], memberNumber: string | null): Run[] {
  return memberNumber === null ? [] : editions.flatMap(runsOf).filter((run) => run.result.memberNumber === memberNumber)
}
