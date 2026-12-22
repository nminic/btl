import { Navigate, useLocation } from 'react-router'
import { useI18n } from '../../i18n/useI18n'
import { EVENT_TABLE_PATH } from './eventTableList'
import { addressWithView, EVENT_TASKS, type EventTaskKind, type EventView } from './eventWork'

/**
 * THE FOUR OLD ADDRESSES THAT LEAD TO THE SCREEN „DOGAĐAJI” SINCE PHASE 4 (the plan of 20.12.2026, „Faza 4: prelaz.
 * Preusmerenje tri stare adrese”, and „Adrese. Stare adrese ekrana Rezultati i Komentari vode na novi ekran, na „Zahteva
 * akciju” sa izabranom svojom vrstom, a adresa ekrana Unos rezultata na novi ekran, da obeleživač i veza iz poruke ne
 * završe u praznom.”; the fourth is the address the screen stood at in phases 1 to 3, owner, 20.12.2026, PDL „Događaji
 * faza 1, PR 941”, (a)).
 *
 * <p>Each sends on with `replace`, the shape of `TeamAddressesThatLeadHere.tsx`, so the address that was left does not
 * stay in the history to be walked back into. The view and the kinds are written into the address, which is what makes
 * them win over whatever the reader chose last.
 */
function To({ search }: { search: URLSearchParams }) {
  const { locale } = useI18n()

  return <Navigate to={`/${locale}/${EVENT_TABLE_PATH}?${search.toString()}`} replace />
}

/** The address of a view with these kinds chosen. */
function viewOf(view: EventView, kinds: readonly EventTaskKind[]): URLSearchParams {
  return addressWithView(new URLSearchParams(), view, new Set(kinds))
}

/** „Rezultati” leads to „Zahteva akciju” with the three kinds its queue held: the reports, the corrections and the new
 *  races (the plan, „Spisak prijava koje čekaju … „Zahteva akciju”, vrste Prijave, Ispravke, Nove trke”). */
export function TheOldQueueOfResults() {
  return <To search={viewOf('action', ['report', 'correction', 'newRace'])} />
}

/** „Komentari” leads to „Zahteva akciju” with its own kind. */
export function TheOldQueueOfComments() {
  return <To search={viewOf('action', ['comment'])} />
}

/** „Unos rezultata za događaj” leads to the view „Događaji”, where a result is entered under its race („+ Rezultat”). */
export function TheOldEntryOfResults() {
  return <To search={viewOf('events', EVENT_TASKS)} />
}

/** The address of phases 1 to 3, `administracija/dogadjaji-pregled`, with whatever the reader had chosen in it. */
export function TheProvisionalAddressOfEvents() {
  const { locale } = useI18n()
  const { search } = useLocation()

  return <Navigate to={`/${locale}/${EVENT_TABLE_PATH}${search}`} replace />
}
