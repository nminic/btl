import { SHIRT_SIZES, type Gender, type RosterRow, type RosterShirt, type RosterShirtFile, type ShirtSize } from '../../data/types'
import { heldIn } from './rosterList'

/**
 * THE SHIRTS OF A SEASON ON THE SCREEN „TAKMIČARI”, with no screen in it (owner, 27.12.2026: „Evidencija majica moze”,
 * and 28.12.2026: „vidim koliko muških i ženskih majica ide po narudžini”).
 *
 * <p><b>Only a member of the season has one</b>, so somebody who does not hold it is counted nowhere, whatever is written
 * of him: a season cancelled after the shirt was ordered takes him out of the count, and gives him back when it is given
 * back.
 */

/** A shirt he was given, which was therefore ordered. */
type GivenShirt = RosterShirt & { givenOn: string }

/** Where a member of the season stands with its shirt, `gender` being whose it is to be or was ordered as, and nothing for whoever does not hold the season. */
export type ShirtStanding =
  | { state: 'none'; size: ShirtSize; gender: Gender }
  /** `size` is the one that was ordered, and `now` his size of today, which he may have changed since. */
  | { state: 'ordered'; size: ShirtSize; gender: Gender; now: ShirtSize; shirt: RosterShirt }
  | { state: 'given'; size: ShirtSize; gender: Gender; now: ShirtSize; shirt: GivenShirt }

export function shirtIn(row: RosterRow, season: number): ShirtStanding | null {
  if (row.shirtSize === undefined || heldIn(row, season) === undefined) {
    return null
  }

  const shirt = row.shirts?.find((one) => one.season === season)

  if (shirt === undefined) {
    return { state: 'none', size: row.shirtSize, gender: row.gender }
  }

  return shirt.givenOn === undefined
    ? { state: 'ordered', size: shirt.size, gender: shirt.gender, now: row.shirtSize, shirt }
    : { state: 'given', size: shirt.size, gender: shirt.gender, now: row.shirtSize, shirt }
}

/** One line of the count: how many men's and women's shirts of this size wait to be ordered and were ordered. */
export type ShirtsOfASize = {
  size: ShirtSize
  waiting: Record<Gender, number>
  /** The given ones among them. */
  ordered: Record<Gender, number>
  given: number
}

/**
 * HOW MANY OF EVERY SIZE, all seven in their order, over the whole list and never over what a filter leaves: it is what the
 * shirts are ordered by. One that was ordered counts under the size and the sex that were ordered.
 */
export function shirtsBySize(rows: readonly RosterRow[], season: number): ShirtsOfASize[] {
  const members = rows.flatMap((row) => {
    const standing = shirtIn(row, season)

    return standing === null ? [] : [standing]
  })

  return SHIRT_SIZES.map((size) => {
    const his = members.filter((one) => one.size === size)
    const waiting = his.filter((one) => one.state === 'none')
    const ordered = his.filter((one) => one.state !== 'none')
    const by = (some: typeof his): Record<Gender, number> => ({
      M: some.filter((one) => one.gender === 'M').length,
      F: some.filter((one) => one.gender === 'F').length,
    })

    return { size, waiting: by(waiting), ordered: by(ordered), given: his.filter((one) => one.state === 'given').length }
  })
}

/** The two columns of the Excel file, each the seven sizes in their order: what it is written out of and compared by. */
export function columnsOfTheFile(sizes: readonly ShirtsOfASize[]): { men: number[]; women: number[] } {
  return { men: sizes.map((one) => one.waiting.M), women: sizes.map((one) => one.waiting.F) }
}

/** Every number of the file that is another one now, by the sizes and the men's before the women's of each. */
export function changedSinceTheFile(
  file: RosterShirtFile,
  sizes: readonly ShirtsOfASize[],
): { size: ShirtSize; whose: Gender; before: number; now: number }[] {
  return sizes.flatMap(({ size, waiting }, place) =>
    [
      { size, whose: 'M' as const, before: file.men[place] ?? 0, now: waiting.M },
      { size, whose: 'F' as const, before: file.women[place] ?? 0, now: waiting.F },
    ].filter((one) => one.before !== one.now),
  )
}

/** Everybody whose shirt waits to be ordered, in the size and under the sex he is counted in: exactly whom an order names. */
export function waitingForAShirt(
  rows: readonly RosterRow[],
  season: number,
): { competitorId: number; size: ShirtSize; gender: Gender }[] {
  return rows.flatMap((row) => {
    const standing = shirtIn(row, season)

    return standing?.state === 'none' ? [{ competitorId: row.competitorId, size: standing.size, gender: standing.gender }] : []
  })
}

/** What a press of one of the two boxes asks for. */
export type ShirtChange = { ordered: boolean } | { given: boolean }

/** When an order was written down (`RosterShirtApi.Written`), or nothing where the answer does not say. */
export function writtenAt(body: unknown): string | null {
  const at: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'at') : null

  return typeof at === 'string' ? at : null
}

/** How many an order taken back made not ordered (`RosterShirtApi.TakenBack`). */
export function takenBackIn(body: unknown): number | null {
  const shirts: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'shirts') : null

  return typeof shirts === 'number' ? shirts : null
}

/** What the routes of the shirts refuse (`RosterShirtApi`). */
export const WHEN_GIVING_A_SHIRT: Record<string, string> = {
  notAMemberOfTheSeason: 'rosterScreen.shirt.refused.notAMemberOfTheSeason',
  theFormIsNotComplete: 'rosterScreen.shirt.refused.theFormIsNotComplete',
  theShirtIsGiven: 'rosterScreen.shirt.refused.theShirtIsGiven',
  theCountHasMoved: 'rosterScreen.shirt.refused.theCountHasMoved',
}
