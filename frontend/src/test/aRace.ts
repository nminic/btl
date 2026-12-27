import type { Race } from '../data/types'

/** A race of a case that is about races and about no event of the file: a half marathon on a Sunday, but for what the case
 *  says otherwise. */
export function aRace(over: Partial<Race> = {}): Race {
  return {
    id: 1,
    eventId: 10,
    name: 'Trka',
    renamed: false,
    date: '2027-04-18',
    kind: 'length',
    limitSeconds: 0,
    startTime: '',
    cutoffSeconds: 0,
    endsAt: '',
    startsAt: '',
    distanceKm: 21.1,
    ascentM: 0,
    descentM: 0,
    category: 'half',
    dots: [],
    ...over,
  }
}
