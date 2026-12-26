import type { Result } from '../data/types'

/** A run of a case that is about runs and about no result of the file: a flat half marathon, but for what the case says
 *  otherwise. */
export function aRun(over: Partial<Result> = {}): Result {
  return {
    id: 1,
    memberNumber: '000007',
    raceId: 1,
    raceName: 'Trka',
    eventName: 'Naša trka',
    eventSlug: 'nasa-trka-2026',
    date: '2026-04-19',
    distanceKm: 21.1,
    ascentM: 0,
    descentM: 0,
    seconds: 7200,
    points: 10,
    category: 'half',
    inItsSeason: false,
    inItsStanding: false,
    runner: null,
    ...over,
  }
}
