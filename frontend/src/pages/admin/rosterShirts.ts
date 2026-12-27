import { SHIRT_SIZES, type RosterRow, type RosterShirt, type ShirtSize } from '../../data/types'
import { heldIn } from './rosterList'

/**
 * THE SHIRTS OF A SEASON ON THE SCREEN „TAKMIČARI”, with no screen in it (owner, 27.12.2026: „Evidencija majica moze”).
 *
 * <p><b>Only a member of the season is given one</b>, so somebody who does not hold it is neither among those who have a
 * shirt nor among those who wait for it, whatever is written of him: a season cancelled after the shirt was handed over
 * takes him out of both, and gives him back when it is given back.
 */

/** Where a member of the season stands with its shirt, and nothing for whoever does not hold the season. */
export type ShirtStanding =
  /** `size` is the one he was given, which is not his size of today when he has changed it since. */
  | { given: true; size: ShirtSize; shirt: RosterShirt }
  | { given: false; size: ShirtSize }

export function shirtIn(row: RosterRow, season: number): ShirtStanding | null {
  if (row.shirtSize === undefined || heldIn(row, season) === undefined) {
    return null
  }

  const shirt = row.shirts?.find((one) => one.season === season)

  return shirt === undefined ? { given: false, size: row.shirtSize } : { given: true, size: shirt.size, shirt }
}

/** One line of the count: how many members of the season take this size, and how many of them have it. */
export type ShirtsOfASize = { size: ShirtSize; members: number; given: number }

/**
 * HOW MANY OF EVERY SIZE, all seven in their order, over the whole list and never over what a filter leaves: it is what the
 * shirts are ordered by. A shirt that was given counts under the size that left the box.
 */
export function shirtsBySize(rows: readonly RosterRow[], season: number): ShirtsOfASize[] {
  const standings = rows.map((row) => shirtIn(row, season)).filter((one) => one !== null)

  return SHIRT_SIZES.map((size) => {
    const his = standings.filter((one) => one.size === size)

    return { size, members: his.length, given: his.filter((one) => one.given).length }
  })
}

/** What `PUT /api/roster/{competitorId}/shirt` refuses (`RosterShirtApi`). */
export const WHEN_GIVING_A_SHIRT: Record<string, string> = {
  notAMemberOfTheSeason: 'rosterScreen.shirt.refused.notAMemberOfTheSeason',
  theFormIsNotComplete: 'rosterScreen.shirt.refused.theFormIsNotComplete',
}
