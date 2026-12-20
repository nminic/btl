import { dataOr, useTeamsForTheCount } from '../../data/useResource'
import { useSession } from '../../session/useSession'
import { useMayOpen } from './mayOpen'
import { usePendingForTheCount, waitingIn } from './pending'
import { countsOf, linesOf, TEAM_TABLE_PATH } from './teamTableList'

/**
 * HOW MANY ROWS THE VIEW „ZAHTEVA AKCIJU” OF THE SCREEN „TIMOVI” HOLDS, for the navigation, and nothing for a reader
 * who may not open the screen (the plan of 20.12.2026: „Faza 2: navigacija i adrese. Broj uz „Timovi” bez nule”).
 * Rows and not items, as the screen counts them (`countsOf`): a team with an edit and a logo waiting is one.
 *
 * It is read off the same two answers the screen draws from, and through the same two functions
 * (`linesOf`, `countsOf`), so the number beside the entry and the number beside the view cannot part. The members
 * are not asked for: which rows wait does not depend on who stands in a team.
 *
 * It is NOT added to the number in the header: the items it counts are the ones „Novi timovi” already counts there,
 * and a second count of them would be a number standing in two places that adds up wrong.
 *
 * @returns the number of rows with a task waiting, or `undefined` for a reader who may not open the screen
 */
export function useTeamTableCount(): number | undefined {
  const { decisions } = useSession()
  const mayOpen = useMayOpen()(TEAM_TABLE_PATH)
  const teams = useTeamsForTheCount(mayOpen)
  const items = usePendingForTheCount(mayOpen)

  if (!mayOpen) {
    return undefined
  }

  return countsOf(linesOf(dataOr(teams, []), [], waitingIn(dataOr(items, []), decisions, 'teams'))).action
}
