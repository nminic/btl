import type { Edition } from '../../data/servedEditions'
import type { WhoRanIt } from '../../data/types'
import { runsOf, type Run } from './runs'

/** The members a card of the club shows before it is asked for all of them (owner, 26.12.2026: „prvih sedam"). */
export const FIRST_OF_THE_CLUB = 7

/** The runnings a telephone has room for beside a name; the ones before them are counted in „Ranije". */
const ON_A_TELEPHONE = 4

/** How many runnings stand in half of the page: over that both cards take the whole of it, one under the other
 *  (owner, 26.12.2026: „ako predje taj broj da ne moze lepo da stane, razvuci"). */
const IN_HALF_OF_THE_PAGE = { desk: 7, tablet: 5 }

export type Band = 'phone' | 'tablet' | 'desk'

export type LoyalMember = {
  memberNumber: string
  runner: WhoRanIt
  /** His run on each running he came to, by the key of the running. */
  runs: ReadonlyMap<number, Run>
}

/** The runnings somebody of ours came to, and this one. A training between two races is not a running to show. */
export function runningsShown(editions: readonly Edition[], here: number): Edition[] {
  return editions.filter((one) => one.id === here || one.results.length > 0)
}

/** Whether the race has a past to show at all: our members came to two runnings of it at least. */
export function hasAPast(editions: readonly Edition[]): boolean {
  return editions.filter((one) => one.results.length > 0).length > 1
}

export function takesTheWholePage(shown: number, band: Band): boolean {
  return band !== 'phone' && shown > IN_HALF_OF_THE_PAGE[band]
}

/** The runnings that get a column, and the ones before them that a telephone counts together. */
export function columnsOf(shown: readonly Edition[], band: Band): { before: Edition[]; columns: Edition[] } {
  const cut = band === 'phone' && shown.length > ON_A_TELEPHONE + 1 ? shown.length - ON_A_TELEPHONE : 0

  return { before: shown.slice(0, cut), columns: shown.slice(cut) }
}

/**
 * EVERYBODY WHO EVER CAME, the most faithful first (owner, 26.12.2026: „Svi koji su ikad trcali"): by how many
 * runnings he came to, then by the last of them, then by the name. A run without a member number belongs to nobody
 * that can be told from the others, so it is in no row.
 */
export function theClub(shown: readonly Edition[]): LoyalMember[] {
  const members = new Map<string, { runner: WhoRanIt; runs: Map<number, Run> }>()

  for (const run of shown.flatMap(runsOf)) {
    const { memberNumber, runner } = run.result

    if (memberNumber !== null && runner !== null) {
      const known = members.get(memberNumber) ?? { runner, runs: new Map<number, Run>() }
      const that = known.runs.get(run.edition.id)

      /* Of two runs on one running, the one with more points, and where neither has any the longer. */
      if (
        that === undefined ||
        run.result.points > that.result.points ||
        (run.result.points === that.result.points && run.result.distanceKm > that.result.distanceKm)
      ) {
        known.runs.set(run.edition.id, run)
      }

      members.set(memberNumber, { runs: known.runs, runner })
    }
  }

  const last = (one: LoyalMember) => shown.findLastIndex((edition) => one.runs.has(edition.id))
  const name = (one: LoyalMember) => `${one.runner.firstName} ${one.runner.lastName}`

  return [...members]
    .map(([memberNumber, { runner, runs }]) => ({ memberNumber, runner, runs }))
    .toSorted(
      (left, right) =>
        right.runs.size - left.runs.size || last(right) - last(left) || name(left).localeCompare(name(right), 'sr-Latn'),
    )
}

