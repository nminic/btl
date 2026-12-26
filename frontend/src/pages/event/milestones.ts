import { raceKind } from '../../data/raceKind'
import type { Race, Result } from '../../data/types'
import { RECORD_LENGTHS } from '../profile/barsAndLines'
import { runsOfMember, sameMeasure, type Run } from './runs'
import type { Edition } from '../../data/servedEditions'

/**
 * WHAT IS WORTH REMEMBERING OF ONE RUN (owner, 25. and 26.12.2026, PDL „strana događaja pre i posle trke", the card
 * „Vredi zapamtiti"): one thing about it, the rarest there is.
 */
export type Milestone =
  | { what: 'record'; faster: number }
  | { what: 'firstMarathon' | 'firstHalf' | 'mostPoints' }
  | { what: 'fasterHere'; faster: number; year: string }
  | { what: 'fartherHere'; farther: number; year: string }
  | { what: 'mostPointsOfYear'; year: string }
  | { what: 'visit'; nth: number }

/** The lower, the higher on the card. The first visit is the most ordinary thing that can be said of a run. */
export function weightOf(milestone: Milestone): number {
  switch (milestone.what) {
    case 'record':
      return 1
    case 'firstMarathon':
    case 'firstHalf':
      return 2
    case 'fasterHere':
    case 'fartherHere':
      return 3
    case 'mostPoints':
    case 'mostPointsOfYear':
      return 4
    case 'visit':
      return milestone.nth === 1 ? 20 : Math.max(5, 17 - milestone.nth)
  }
}

const earlier = (one: { date: string; id: number }, than: { date: string; id: number }): boolean =>
  one.date < than.date || (one.date === than.date && one.id < than.id)

export const yearOf = (one: { date: string }): string => one.date.slice(0, 4)

/**
 * @param run     the run; of somebody with no number nothing can be said, because no other run is known to be his
 * @param history every running of the race, or null where they could not be read, and then nothing is said that
 *                needs them
 * @param scored  every scored run of the league
 * @param races   every race of the league, for the kind of the ones a record may be set on
 */
export function milestoneOf(
  run: Run,
  history: readonly Edition[] | null,
  scored: readonly Result[],
  races: ReadonlyMap<number, Race>,
): Milestone | null {
  if (run.result.memberNumber === null) {
    return null
  }

  /* His own scored runs, this one among them. A race the league does not score sets no record and has no points. */
  const his = scored.filter((one) => one.memberNumber === run.result.memberNumber)
  const counts = his.some((one) => one.id === run.result.id)

  return (
    (counts ? ofTheLeague(run.result, his, races) : null) ??
    (history === null ? null : ofTheRace(run, history)) ??
    (counts ? ofItsYear(run.result, his) : null) ??
    (history === null
      ? null
      : { what: 'visit', nth: new Set(visitsBefore(run, history).map((one) => one.edition.id)).size + 1 })
  )
}

/** What a run was among everything its member had run until that day. */
function ofTheLeague(run: Result, his: readonly Result[], races: ReadonlyMap<number, Race>): Milestone | null {
  const before = his.filter((one) => earlier(one, run))
  /* The records are kept the way the server keeps them (`CompetitorStandingApi`): four lengths to the metre, and
     never on a race against the clock. */
  const setsRecords = (one: Result) =>
    one.distanceKm === run.distanceKm && raceKind(races.get(one.raceId)?.kind ?? 'length') !== 'time'
  const same = before.filter(setsRecords).map((one) => one.seconds)
  const best = Math.min(...same)
  const { category } = run

  if (
    RECORD_LENGTHS.some((one) => one.km === run.distanceKm) &&
    setsRecords(run) &&
    same.length > 0 &&
    run.seconds < best
  ) {
    return { what: 'record', faster: best - run.seconds }
  }

  if ((category === 'marathon' || category === 'half') && before.every((one) => one.category !== category)) {
    return { what: category === 'marathon' ? 'firstMarathon' : 'firstHalf' }
  }

  return before.length > 0 && before.every((one) => one.points < run.points) ? { what: 'mostPoints' } : null
}

/** What it was against the last time he ran the same length here. */
function ofTheRace(run: Run, history: readonly Edition[]): Milestone | null {
  const last = visitsBefore(run, history).findLast((one) => sameMeasure(one.race, run.race))

  if (last === undefined) {
    return null
  }

  const year = yearOf(last.edition)

  if (raceKind(run.race.kind) === 'time') {
    const farther = run.result.distanceKm - last.result.distanceKm

    return farther > 0 ? { what: 'fartherHere', farther, year } : null
  }

  const faster = last.result.seconds - run.result.seconds

  return faster > 0 ? { what: 'fasterHere', faster, year } : null
}

/** His runs on the runnings before the one this run was in. A later running is a running he had not been to yet. */
export function visitsBefore(run: Run, history: readonly Edition[]): Run[] {
  return runsOfMember(history, run.result.memberNumber).filter((one) => earlier(one.edition, run.edition))
}

/** Whether it brought him more points than any other run of its year, the ones after it among them. */
function ofItsYear(run: Result, his: readonly Result[]): Milestone | null {
  const year = yearOf(run)
  const others = his.filter((one) => yearOf(one) === year && one.id !== run.id)

  return others.length > 0 && others.every((one) => one.points < run.points)
    ? { what: 'mostPointsOfYear', year }
    : null
}
