import { dataOr, useRosterForTheCount } from '../../data/useResource'
import { useMayOpen } from './mayOpen'
import { countsOf, ROSTER_PATH } from './rosterList'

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
  const roster = useRosterForTheCount(mayOpen)

  if (!mayOpen) {
    return undefined
  }

  return countsOf(dataOr(roster, { seasonOnSale: 0, competitors: [] }).competitors).action
}
