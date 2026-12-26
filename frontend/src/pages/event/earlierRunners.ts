import { raceKind } from '../../data/raceKind'
import type { Edition } from '../../data/servedEditions'
import type { BtlEvent, Competitor, Race, Result } from '../../data/types'
import { openingPlan, toStep, type Reach } from './planned'

/** One member's own result on this course from an earlier running, on the line of „Koliko bodova očekuješ?". */
export type EarlierRunner = {
  memberNumber: string
  firstName: string
  lastName: string
  /** Him in the list of members, where his face is; nobody where the list has him no more. */
  member: Competitor | undefined
  /** Seconds on a length, kilometres on a limit, as the plan is (`planned.ts`). */
  value: number
}

/**
 * WHO OF OUR MEMBERS HAS RUN THIS COURSE BEFORE, each with his latest run of it, the newest first (the approved draft,
 * 26.12.2026). A course is the same one from year to year where its length is the same to sixty metres, or its limit is
 * the same: names change with sponsors and lengths do not.
 *
 * He is named by the list of members, and by the name his result carries where the list has him no more (his fee has run
 * out, PDL P11, 03.10.2026: „Ime ide uz stari rezultat člana kome je istekla članarina."). A run by somebody with no
 * number carries no name either, so it is not here.
 */
export function earlierRunnersOf(
  editions: readonly Edition[],
  event: Pick<BtlEvent, 'date'>,
  race: Race,
  members: readonly Competitor[],
): EarlierRunner[] {
  const seen = new Map<string, EarlierRunner>()

  for (const result of runsBefore(editions, event, race)) {
    const runner = asRunner(result, race, members)

    if (runner !== null && !seen.has(runner.memberNumber)) {
      seen.set(runner.memberNumber, runner)
    }
  }

  return [...seen.values()]
}

/** Every run of this course in the years before this one, the newest year first. */
function runsBefore(editions: readonly Edition[], event: Pick<BtlEvent, 'date'>, race: Race): Result[] {
  return editions
    .filter((one) => one.date < event.date)
    .toSorted((left, right) => right.date.localeCompare(left.date))
    .flatMap((edition) => {
      const same = new Set(edition.races.filter((one) => sameCourse(one, race)).map((one) => one.id))

      return edition.results.filter((one) => same.has(one.raceId))
    })
}

/**
 * THE SLOWEST RUN OF THIS COURSE IN AN EARLIER YEAR, the most seconds on a length and the fewest kilometres on a limit,
 * which is how far the line of the plan has to reach (`planned.ts`); nothing where nobody ran it.
 *
 * Every run of every one of them, not the latest of each as the circles have it, and one that carries no name as well:
 * a time somebody of ours ran is on the course whether or not he can be drawn.
 */
export function slowestBefore(editions: readonly Edition[], event: Pick<BtlEvent, 'date'>, race: Race): number | null {
  const timed = raceKind(race.kind) === 'time'
  const all = runsBefore(editions, event, race).map((one) => figureOf(one, race))

  if (all.length === 0) {
    return null
  }

  return all.reduce((slowest, one) => (timed ? Math.min(slowest, one) : Math.max(slowest, one)))
}

/** What a run is on the line: seconds on a length, kilometres on a limit. */
function figureOf(result: Result, race: Race): number {
  return raceKind(race.kind) === 'time' ? result.distanceKm : result.seconds
}

function sameCourse(one: Race, race: Race): boolean {
  if (raceKind(race.kind) === 'time') {
    return raceKind(one.kind) === 'time' && one.limitSeconds === race.limitSeconds
  }

  return raceKind(one.kind) === 'length' && Math.abs(one.distanceKm - race.distanceKm) < 0.06
}

function asRunner(result: Result, race: Race, members: readonly Competitor[]): EarlierRunner | null {
  const member = members.find((one) => one.memberNumber === result.memberNumber)
  const who = member ?? result.runner

  if (result.memberNumber === null || who === null) {
    return null
  }

  return {
    memberNumber: result.memberNumber,
    firstName: who.firstName,
    lastName: who.lastName,
    member,
    value: figureOf(result, race),
  }
}

/** Those who stand on the line: a run off its ends has no place on it. */
export function onTheLine(runners: readonly EarlierRunner[], reach: Reach): EarlierRunner[] {
  return runners.filter((one) => one.value >= reach.low && one.value <= reach.high)
}

/**
 * WHERE THE CIRCLE STANDS BEFORE ANYBODY HAS TOUCHED IT: on the reader's own last run of this course, or on the mean of
 * those who ran it before him, or where a course nobody ran opens (`openingPlan`).
 *
 * His own run is held to the line that is drawn. For everybody else the mean and the opening are those of the line as it
 * is without our slow runs, so one very slow run does not open the page for all of them (owner, 26.12.2026, one of the
 * offered outcomes: „Prosek bez najsporijih").
 *
 * @param usual the line of this course before it was made longer for a slow run (`reachOf` without one)
 */
export function planAfter(runners: readonly EarlierRunner[], me: string | null, reach: Reach, usual: Reach): number {
  const mine = me === null ? undefined : runners.find((one) => one.memberNumber === me)

  if (mine !== undefined) {
    return toStep(Math.min(reach.high, Math.max(reach.low, mine.value)), reach.step)
  }

  const counted = onTheLine(runners, usual)

  return counted.length === 0
    ? openingPlan(usual)
    : toStep(counted.reduce((sum, one) => sum + one.value, 0) / counted.length, usual.step)
}

/** How wide a face with a short name under it is, in `rem`: two of them closer than this stand one over the other. */
const A_FACE_REM = 5.4

/** A line this wide, in `rem`, has room for seven of them, and a narrower one for four. */
const ROOM_FOR_SEVEN_REM = 26

/**
 * WHERE EACH OF THEM STANDS: how far along the line, from nought to one, and in which row over it. The first row that is
 * free at that place takes him, so nobody stands on anybody's name; a wide line draws the seven latest and a narrow one
 * the four.
 */
export function placedOver(
  runners: readonly EarlierRunner[],
  placeOf: (value: number) => number,
  lineRem: number,
): { runner: EarlierRunner; at: number; row: number }[] {
  const ends: number[] = []

  return runners
    .slice(0, lineRem >= ROOM_FOR_SEVEN_REM ? 7 : 4)
    .map((runner) => ({ runner, at: placeOf(runner.value) }))
    .toSorted((left, right) => left.at - right.at)
    .map(({ runner, at }) => {
      const free = ends.findIndex((end) => (at - end) * lineRem >= A_FACE_REM)
      const row = free === -1 ? ends.length : free

      ends[row] = at

      return { runner, at, row }
    })
}
