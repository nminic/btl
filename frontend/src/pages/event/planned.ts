import { raceKind } from '../../data/raceKind'
import { effectiveLengthKm, pointsOf, referenceSeconds } from '../../data/scoring'
import type { Race } from '../../data/types'

/** What a member can plan on a course: seconds on a length, kilometres on a limit. From the least good to the best on a
 *  limit, and from the best to the least good on a length, since fewer seconds are the better run. */
export type Reach = { low: number; high: number; step: number }

const HOUR = 3600

/** How far past the slowest run of ours the line goes, so that his circle does not stand on the very end of it. */
const A_LITTLE_PAST = 0.05

/**
 * BETWEEN WHAT AND WHAT THE CIRCLE CAN BE DRAGGED (the approved draft, 26.12.2026). On a length: from a little over the
 * reference time of the league to a pace of 8:30 to 8:45 a kilometre, with two seconds more for every metre of climb, by
 * ten seconds and by half a minute over 15 km. On a limit: what is covered in that many hours, from a walk to a very good
 * run, by a whole kilometre and by a tenth of one where the race lasts no more than three hours.
 *
 * Both ends stand on the step, so every stop between them is a round figure and the slider can be read from either end.
 * **The slower end gives way to our own runs** (owner, 26.12.2026, one of the offered outcomes): the line reaches the
 * slowest run of this course in an earlier year and a little past it, which on an ordinary race changes next to nothing.
 * That is the high end on a length, and the low end on a limit, where the slower run is the shorter one. It only ever
 * moves towards the slower.
 *
 * The better end of a length is never nought, which a children's race of a hundred metres would round to: a time of
 * time of nought would bring points without end.
 *
 * @param slowest the slowest run of this course in an earlier year (`slowestBefore`), or nothing where there is none
 */
export function reachOf(race: Race, slowest: number | null = null): Reach {
  if (raceKind(race.kind) === 'time') {
    const hours = race.limitSeconds / HOUR

    const tenthsOrWhole = stepOf(race)
    const walk = Math.round(4 * hours ** 0.8)
    const past =
      slowest === null ? walk : toStep(Math.floor((slowest * (1 - A_LITTLE_PAST)) / tenthsOrWhole) * tenthsOrWhole, tenthsOrWhole)

    return {
      low: Math.max(tenthsOrWhole, Math.min(walk, past)),
      high: Math.round(17 * hours ** 0.86),
      step: tenthsOrWhole,
    }
  }

  const step = stepOf(race)
  const onStep = (seconds: number) => Math.round(seconds / step) * step
  const best = referenceSeconds(effectiveLengthKm(race.distanceKm, race.ascentM, race.descentM)) * 1.15
  const paced = onStep(race.distanceKm * (race.distanceKm > 30 ? 525 : 510) + race.ascentM * 2)
  const past = slowest === null ? paced : Math.ceil((slowest * (1 + A_LITTLE_PAST)) / step) * step

  return { low: Math.max(step, onStep(best)), high: Math.max(paced, past), step }
}

/** The stops of the line: half a minute over 15 km and ten seconds to there; a whole kilometre, or a tenth of one on a limit
 *  of up to three hours. */
function stepOf(race: Race): number {
  if (raceKind(race.kind) === 'time') {
    return race.limitSeconds > 3 * HOUR ? 1 : 0.1
  }

  return race.distanceKm > 15 ? 30 : 10
}

/** How much less and how much more than expected the line of a member holds: of our runs, 95 of a hundred of a length were
 *  within it and 80 of a hundred to a limit (measured 26.12.2026). */
const LESS = 0.75
const MORE = 1.3

/**
 * THE LINE OF A MEMBER WHOSE RUNS SAY WHAT HE WILL DO (`expected.ts`): round that and nothing else, so it is neither held to
 * the usual ends nor stretched for the runs of others (owner, 26.12.2026: „skala i njegova pozicija treba da budu u skladu
 * sa nekim njegovim prethodnim rezultatima").
 *
 * Never less than one stop wide, nor begun at nought.
 *
 * **On a limit he has run before, both figures stand on the line** (owner, 26.12.2026: „Smesti skalu tako da se poslednji
 * rezultat nađe na četvrtini skale sa jedne strane, a očekivani na četvrtini skale sa druge strane"): the line is twice as
 * wide as what parts them, round the middle of the two. Where they are close that would be a narrow line, so it is never
 * narrower than the one above, round the same middle. Where the start of it would fall under the first stop it begins
 * there, and ends no sooner than it would have.
 *
 * @param last what he covered the last time he ran to this limit (`lastOnLimit`), or nothing
 */
export function reachRound(race: Race, expected: number, last: number | null = null): Reach {
  const step = stepOf(race)
  const low = toStep(Math.max(step, Math.floor((expected * LESS) / step) * step), step)
  const high = toStep(Math.max(low + step, Math.ceil((expected * MORE) / step) * step), step)

  if (last === null) {
    return { low, high, step }
  }

  const half = Math.max(Math.abs(expected - last), (high - low) / 2)
  const middle = (expected + last) / 2
  /* Whole stops, forgiving the tail a tenth leaves in a division. */
  const from = toStep(Math.max(step, Math.floor((middle - half) / step + TAIL) * step), step)
  const to = Math.ceil((middle + half) / step - TAIL) * step

  return { low: from, high: toStep(Math.max(from + (high - low), to), step), step }
}

/** Far less than a stop, and far more than what is lost in a division. */
const TAIL = 1e-6

/** Where the circle stands before anybody has touched it: a little past the middle on the better side. */
export function openingPlan({ low, high, step }: Reach): number {
  return toStep(low + (high - low) * 0.42, step)
}

/** On the nearest stop, without the tail a tenth leaves in a sum. */
export function toStep(value: number, step: number): number {
  return Number((Math.round(value / step) * step).toFixed(1))
}

/** What the plan would bring, by the formula of the league (`data/scoring.ts`). */
export function pointsOfPlan(race: Race, value: number): number {
  return raceKind(race.kind) === 'time'
    ? pointsOf(value, 0, 0, race.limitSeconds, 'time')
    : pointsOf(race.distanceKm, race.ascentM, race.descentM, value, 'length')
}
