import { useResource, type ResourceState } from './useResource'

/** One of his runs that is a personal record: the length, and the key of the run on his own results. */
export type PersonalRecord = { distanceKm: number; result: number }

/** His two places at the end of a month, or today in the month that is running. */
export type MonthsPlaces = { month: number; overall: number; category: number }

/**
 * One season he stands in. `months` runs from the month of his first scored run on, one after another; of a
 * FROZEN season it is December alone, because the places of the months before it are written nowhere and are
 * never worked out again (`CompetitorStandingApi`, PDL P12: „konstante koje se nikad ne preračunavaju").
 */
export type SeasonStanding = {
  season: number
  frozen: boolean
  /** The code of his category in that season (`data/categories.ts`). */
  category: string
  overallOf: number
  categoryOf: number
  months: MonthsPlaces[]
}

/** `GET /api/competitors/{memberNumber}/standing`: what the profile cannot work out from his own runs. */
export type HisStanding = { records: PersonalRecord[]; seasons: SeasonStanding[] }

/**
 * WHERE ONE MEMBER STANDS AND WHICH OF HIS RUNS ARE HIS RECORDS (owner, 25.12.2026, PDL „profil takmičara").
 *
 * <p>Asked of the server and not worked out on the screen, because a place needs the runs of everybody and
 * the profile stopped reading those on 22.11.2026 (`data/hisResults.ts`). Kept for the visit and dropped
 * with the results (`client.ts`, `GO_WITH`).
 */
export const useHisStanding = (memberNumber: string): ResourceState<HisStanding> =>
  useResource<HisStanding>('standing', { member: memberNumber })
