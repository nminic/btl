import { raceKind } from '../../data/raceKind'
import type { Race } from '../../data/types'

/** The least climb that is drawn as stairs. Under it a course is as good as flat, and nought is also what a race says
 *  whose climb nobody entered. */
const A_CLIMB_M = 15

/** One floor of a building, in metres of climb. */
const A_FLOOR_M = 3

/** One lap of an athletics track, in kilometres. */
const A_LAP_KM = 0.4

/** How many races of one length it takes before one of them can be called flat or hilly among them. */
const ENOUGH_TO_COMPARE = 10

export function hasAClimb(race: Race): boolean {
  return raceKind(race.kind) === 'length' && race.ascentM >= A_CLIMB_M
}

export function floorsOf(race: Race): number {
  return Math.round(race.ascentM / A_FLOOR_M)
}

/** How high each stair is drawn, in percent: a step for every three floors, never fewer than six nor more than twenty four. */
export function stairsOf(floors: number): number[] {
  const count = Math.min(24, Math.max(6, Math.round(floors / 3)))

  return Array.from({ length: count }, (_, at) => Math.round(8 + (at / (count - 1)) * 92))
}

/** How many laps of the track the length is: to the half of a lap under twenty of them, and never none. */
export function lapsOf(race: Race): number {
  const laps = race.distanceKm / A_LAP_KM

  return laps < 20 ? Math.max(0.5, Math.round(laps * 2) / 2) : Math.round(laps)
}

/**
 * WHERE A COURSE STANDS FROM THE FLATTER TO THE HILLIER ONES OF ITS OWN LENGTH, in percent, among every race of the portal
 * whose climb is known; `null` where there are too few of them to say.
 *
 * Only the place is drawn: how many of them climb more is not said in words, on the owner's word of 25.12.2026 („Bez
 * ovog podatka").
 */
export function hillinessOf(race: Race, all: readonly Race[]): number | null {
  const alike = all.filter(
    (one) => raceKind(one.kind) === 'length' && one.ascentM > 0 && Math.abs(one.distanceKm - race.distanceKm) < 0.06,
  )

  if (alike.length < ENOUGH_TO_COMPARE) {
    return null
  }

  const hillier = alike.filter((one) => one.ascentM > race.ascentM).length

  return Math.round(((alike.length - hillier) / alike.length) * 100)
}
