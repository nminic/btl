import { inEventOrder } from '../../data/raceOrder'
import type { Race, Result } from '../../data/types'

/**
 * THE ORDER OF THE RUNS ON THE PAGE: by points at a scored race, the order that means something in this league, and at an
 * unscored one, where nothing is scored, by race and then by time. PDL, 15.11.2026, the owner on the questions of the
 * author of steps 2b and 3: „Na strani nebodovanog događaja rezultati idu po trci, redom kojim trke stoje na događaju, a
 * unutar trke od najbržeg vremena”. The races in the order they stand on the event are `inEventOrder`'s, the one place
 * that order is decided.
 */
export function inTheOrderOfThePage(ran: Result[], scored: boolean, races: Race[]): Result[] {
  if (scored) {
    return ran.toSorted((left, right) => right.points - left.points)
  }

  const order = inEventOrder(races).map((race) => race.id)

  return ran.toSorted(
    (left, right) => order.indexOf(left.raceId) - order.indexOf(right.raceId) || left.seconds - right.seconds,
  )
}
