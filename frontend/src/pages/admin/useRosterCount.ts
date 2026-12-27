import { ROSTER_TASKS, type RosterTaskKind } from '../../data/types'
import { dataOr, useRosterForTheCount, type ResourceState } from '../../data/useResource'
import { useMayOpen } from './mayOpen'
import { countsOf, ROSTER_PATH } from './rosterList'
import { waitingWorkOf, worked, type WaitingWork } from './waitingWork'

/** The work list of „Takmičari” by kind, which the number below and the panel (`panel/WaitingBlock.tsx`) both read. */
export function useRosterWork(): ResourceState<WaitingWork<RosterTaskKind>> {
  const roster = useRosterForTheCount(useMayOpen()(ROSTER_PATH))

  return worked(roster, ({ competitors }) =>
    waitingWorkOf(
      ROSTER_TASKS,
      countsOf(competitors),
      competitors.flatMap((row) => row.tasks),
    ),
  )
}

/**
 * HOW MANY COMPETITORS THE WORK LIST OF THE SCREEN „TAKMIČARI” HOLDS, for the navigation and the header, and
 * nothing for a reader who may not open the screen (owner's log, 19.12.2026, derived and told: „U navigaciji
 * stavka „Takmičari” nosi broj takmičara u „Zahteva akciju”; zaglavlje „Administracija N” ostaje zbir brojeva
 * svih stavki.”). The list is asked for only by whoever may open the screen, so nobody else pays for it.
 *
 * @returns the number of people with a task the reader's rights let him see, the reminders among them since phase 4
 *          (owner, 19.12.2026: „Vrsta „Podsetnici” se ne prikazuje do faze 4”) (the server takes the others
 *          out), or `undefined` for a reader who may not open the screen
 */
export function useRosterCount(): number | undefined {
  const mayOpen = useMayOpen()(ROSTER_PATH)
  const work = useRosterWork()

  if (!mayOpen) {
    return undefined
  }

  return dataOr(work, { total: 0, kinds: [] }).total
}
