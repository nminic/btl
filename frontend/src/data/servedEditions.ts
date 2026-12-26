import { ONE_EVENTS_DOOR } from './client'
import type { BtlEvent, Race, Result } from './types'
import { useResource, type ResourceState } from './useResource'

/**
 * One running of a race, with its races and the runs of our members on it. The runs are the rows of `/api/results`
 * (or of `/api/unscored-results`), so whose name may be read and whose number is served is decided there.
 */
export type Edition = Pick<
  BtlEvent,
  'id' | 'slug' | 'name' | 'date' | 'city' | 'country' | 'kind' | 'copiedFrom'
> & {
  races: (Race & { scored: boolean })[]
  results: Result[]
}

/**
 * EVERY RUNNING OF THE RACE AN EVENT IS A RUNNING OF, from the oldest to the newest, the event itself among them
 * (`GET /api/events/{slug}/editions`; owner, 25.12.2026, PDL „strana događaja pre i posle trke").
 *
 * <p>Asked of the server and not walked on the screen, because the chain is read in both directions: the page of
 * 2024 shows who came in 2026 as well, and `editionsOf` walks backwards only.
 *
 * <p>THE YEAR IS NOT THE KEY OF A RUNNING. The training on Wednesdays has 62 of them in two years.
 */
export const useEditions = (slug: string): ResourceState<Edition[]> =>
  useResource<Edition[]>(ONE_EVENTS_DOOR, { event: slug })
