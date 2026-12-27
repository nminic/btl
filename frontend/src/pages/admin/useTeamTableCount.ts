import { combinePair, useTeamsForTheCount, type ResourceState } from '../../data/useResource'
import { useSession } from '../../session/useSession'
import { useMayOpen } from './mayOpen'
import { usePendingForTheCount, waitingIn } from './pending'
import { countsOf, linesOf, TEAM_TABLE_PATH, TEAM_TASKS, type TeamTaskKind } from './teamTableList'
import { waitingWorkOf, worked, type WaitingWork } from './waitingWork'

/** The work list of „Timovi” by kind, which the number below and the panel (`panel/WaitingBlock.tsx`) both read. */
export function useTeamTableWork(): ResourceState<WaitingWork<TeamTaskKind>> {
  const { decisions } = useSession()
  const mayOpen = useMayOpen()(TEAM_TABLE_PATH)
  const both = combinePair(useTeamsForTheCount(mayOpen), usePendingForTheCount(mayOpen))

  return worked(both, ([teams, items]) => {
    const lines = linesOf(teams, [], waitingIn(items, decisions, 'teams'))

    return waitingWorkOf(
      TEAM_TASKS,
      countsOf(lines),
      lines.flatMap((line) => line.tasks.map(({ kind, item }) => ({ kind, since: item.date }))),
    )
  })
}

/**
 * HOW MANY ROWS THE VIEW „ZAHTEVA AKCIJU” OF THE SCREEN „TIMOVI” HOLDS, for the navigation, and nothing for a reader
 * who may not open the screen (the plan of 20.12.2026: „Faza 2: navigacija i adrese. Broj uz „Timovi” bez nule”).
 * Rows and not items, as the screen counts them (`countsOf`): a team with an edit and a logo waiting is one.
 *
 * It is read off the same two answers the screen draws from, and through the same two functions
 * (`linesOf`, `countsOf`), so the number beside the entry and the number beside the view cannot part. The members
 * are not asked for: which rows wait does not depend on who stands in a team.
 *
 * It IS the number the header carries for teams (`app/Shell`, `useWaiting`): the header is the sum of the numbers the strip
 * draws (owner, 21.12.2026, „Timovi faza 3 (PR 946)", (c)), so the rows counted here stand in the header once and the items of
 * the queue of teams, which the strip no longer names, do not.
 *
 * **Both answers or no number** (the plan of 20.12.2026, „Stanja ekrana”: „brojevi uz prikaze i u navigaciji se ne pišu
 * dok nisu poznati”), the way the screen itself waits for its lists (`combinePair`, as `TeamTable.tsx` reads them). Counted over
 * the one answer that has arrived and an empty list for the other, an edit or a logo finds no team to join and every item
 * becomes a row of its own: four items in three rows would say four, beside a screen that says it could not read.
 *
 * @returns the number of rows with a task waiting, or `undefined` for a reader who may not open the screen and for
 *          one whose two answers have not both arrived (no number is drawn beside the entry then)
 */
export function useTeamTableCount(): number | undefined {
  const mayOpen = useMayOpen()(TEAM_TABLE_PATH)
  const work = useTeamTableWork()

  return mayOpen && work.status === 'ready' ? work.data.total : undefined
}
