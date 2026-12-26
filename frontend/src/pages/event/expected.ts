import { raceKind } from '../../data/raceKind'
import { effectiveLengthKm, referenceKm, referenceSeconds } from '../../data/scoring'
import type { Race, Result } from '../../data/types'
import { daysBetween } from '../../forms/dateField'
import { measuredAgain } from './sameCourse'

/**
 * HIS SCORED RUNS OF A LENGTH BEFORE THE DAY OF A RACE, on whatever event he ran them: what his plan is worked out from.
 *
 * @param results the results the league scores (`/api/results`), which a swim or a ride is not among
 * @param races every race of the portal, for whether a run was of a length or to a limit
 */
export function hisRunsBefore(
  results: readonly Result[],
  races: readonly Race[],
  memberNumber: string,
  day: string,
): Result[] {
  const lengths = new Set(races.filter((one) => raceKind(one.kind) === 'length').map((one) => one.id))

  return results.filter((one) => one.memberNumber === memberNumber && one.date < day && lengths.has(one.raceId))
}

/**
 * WHAT HE COVERED THE LAST TIME HE RAN TO THE LIMIT OF THIS RACE, on whatever event, on a day before the day of this race:
 * the newest such run and not the best one. Nothing for a race of a length, and nothing where he has not run to this limit.
 *
 * @param results the results the league scores, as for {@link hisRunsBefore}
 * @param races every race of the portal, for the limit a run was run to
 */
export function lastOnLimit(
  results: readonly Result[],
  races: readonly Race[],
  memberNumber: string,
  race: Race,
): number | null {
  /* A race of a length has no limit, so it finds no race to the same one. */
  const same = new Set(
    races.filter((one) => raceKind(one.kind) === 'time' && one.limitSeconds === race.limitSeconds).map((one) => one.id),
  )
  const [last] = results
    .filter((one) => one.memberNumber === memberNumber && one.date < race.date && same.has(one.raceId))
    .toSorted((left, right) => right.date.localeCompare(left.date))

  return last?.distanceKm ?? null
}

const DAYS_OF_A_YEAR = 365.25

/** From this many metres of climb in a kilometre a course is a hill of its own, and who ran it once will run it alike. */
const A_HILL_M = 20

/** A run counts half as much for every year behind it, and one of this same hill for every two, four times over. */
const HALVES_IN_YEARS = 1
const THE_SAME_HILL = { halvesInYears: 2, times: 4 }

/** How far from this race a run still says much about it: in the logarithm of the length, and in hundredths of climb. */
const NEAR_IN_LENGTH = 0.5
const NEAR_IN_CLIMB = 1

/** What every run weighs at the least, so that somebody whose every run is far from this race is still told by them. */
const THE_LEAST = 1e-9

/** How steep a course is, in hundredths: metres of climb over metres of length. */
const steepness = (ascentM: number, distanceKm: number) => ascentM / distanceKm / 10

/**
 * WHAT HE WILL PROBABLY DO ON THIS RACE, worked out from all of his runs (owner, 26.12.2026: „imaš kompletan istorijat mojih
 * rezultata, je l zaista nisi mogao da nađeš pametniji algoritam kolika skala treba da bude i gde treba ja da se nađem?"):
 * seconds on a length, kilometres on a limit; nothing where he has no run to be told by.
 *
 * His form in a run is his time against the reference time of the league over the same effective length. The form he is
 * given here is the mean of them, where a run weighs the more the newer it is and the nearer this race in length and in
 * climb. The numbers were measured on the results of the portal (26.12.2026): of 3 626 runs, each told by the earlier ones
 * of its runner alone, a half was missed by less than 5,7 hundredths; of 94 runs to a limit, by less than 7,1 of the
 * kilometres.
 *
 * On a limit the length he is measured against is the one the reference runs in it, and what he will do is the length whose
 * reference time is the limit against his form.
 */
export function expectedOn(race: Race, runs: readonly Result[]): number | null {
  if (runs.length === 0) {
    return null
  }

  if (raceKind(race.kind) === 'time') {
    return referenceKm(race.limitSeconds / formAt(runs, race.date, referenceKm(race.limitSeconds), 0, () => false))
  }

  const length = effectiveLengthKm(race.distanceKm, race.ascentM, race.descentM)
  const hill = (run: Result) => run.ascentM / run.distanceKm >= A_HILL_M && measuredAgain(run, race)

  return referenceSeconds(length) * formAt(runs, race.date, length, steepness(race.ascentM, race.distanceKm), hill)
}

/** His time against the reference, one being the reference itself and two twice as long. */
function formAt(
  runs: readonly Result[],
  day: string,
  length: number,
  steep: number,
  sameHill: (run: Result) => boolean,
): number {
  let forms = 0
  let weights = 0

  for (const run of runs) {
    const his = effectiveLengthKm(run.distanceKm, run.ascentM, run.descentM)
    const hill = sameHill(run)
    const years = daysBetween(run.date, day) / DAYS_OF_A_YEAR
    const byAge = 0.5 ** (years / (hill ? THE_SAME_HILL.halvesInYears : HALVES_IN_YEARS))
    const byLength = Math.exp(-0.5 * (Math.log(his / length) / NEAR_IN_LENGTH) ** 2)
    const byClimb = Math.exp(-0.5 * ((steepness(run.ascentM, run.distanceKm) - steep) / NEAR_IN_CLIMB) ** 2)
    const weight = byAge * byLength * byClimb * (hill ? THE_SAME_HILL.times : 1) + THE_LEAST

    forms += weight * Math.log(run.seconds / referenceSeconds(his))
    weights += weight
  }

  return Math.exp(forms / weights)
}
