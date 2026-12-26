import { raceKind } from '../../data/raceKind'
import type { Race } from '../../data/types'

/** What a course is measured by: a race of the calendar has it, and so does a run. */
type Measures = Pick<Race, 'distanceKm' | 'ascentM'>

/** A length written the same: 21,1 and 21,14. */
const THE_SAME_LENGTH_KM = 0.06

/** How far a length may move in a year, and how far its climb: the greater of the two for a course of little climb, where
 *  fifteen hundredths are a few metres. */
const A_LENGTH_MOVES = 0.02
const A_CLIMB_MOVES = 0.15
const A_CLIMB_MOVES_M = 50

/** How far a length and its climb stand from those of `race`, each against how much of it may move: up to one is as near as
 *  the same course measured again. */
function moved(one: Measures, race: Measures): { length: number; climb: number } {
  return {
    length: Math.abs(one.distanceKm - race.distanceKm) / (A_LENGTH_MOVES * race.distanceKm),
    climb: Math.abs(one.ascentM - race.ascentM) / Math.max(A_CLIMB_MOVES_M, A_CLIMB_MOVES * race.ascentM),
  }
}

/** Whether a length is this one measured again: up to two hundredths away, with about the same climb. */
export function measuredAgain(one: Measures, race: Measures): boolean {
  const { length, climb } = moved(one, race)

  return length <= 1 && climb <= 1
}

/**
 * WHETHER A RACE OF AN EARLIER YEAR WAS RUN OVER THIS COURSE. Names change with sponsors, so it is asked of the measures: the
 * same limit; the same length; or a length measured again (owner, 26.12.2026, of a race of 107,41 km that is 108,2 km this
 * year: „Ja imam vremena na ovoj stazi koja nisu ni u rangu skale"; the hundredths are my working out).
 *
 * The climb is not asked of a length that is the same: a course on the road has a climb one year and nought the next, only
 * because nobody entered it, and asked of all of them it lost 336 of the 743 runs the page knew (measured 26.12.2026).
 *
 * Of several lengths of this year it is the nearest one, so no run stands on two of them.
 *
 * @param thisYear every race of the event the page is about, `race` among them
 */
export function sameCourse(one: Race, race: Race, thisYear: readonly Race[]): boolean {
  if (raceKind(race.kind) === 'time') {
    return raceKind(one.kind) === 'time' && one.limitSeconds === race.limitSeconds
  }

  const away = apart(one, race)

  return (
    raceKind(one.kind) === 'length' &&
    away !== null &&
    thisYear.filter((other) => raceKind(other.kind) === 'length').every((other) => away <= (apart(one, other) ?? away))
  )
}

/** How far apart two lengths are; nothing where they are two courses. */
function apart(one: Race, race: Race): number | null {
  const { length, climb } = moved(one, race)
  /* Nought is what a race says whose climb nobody entered (`courseFigures.ts`), so it is as near as any. */
  const climbed = one.ascentM > 0 && race.ascentM > 0 ? climb : 0
  const same = Math.abs(one.distanceKm - race.distanceKm) < THE_SAME_LENGTH_KM

  return same || (length <= 1 && climbed <= 1) ? length + climbed : null
}
