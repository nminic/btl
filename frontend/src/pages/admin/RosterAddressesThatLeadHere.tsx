import { Navigate } from 'react-router'
import type { RosterTaskKind } from '../../data/types'
import { ROSTER_TASKS } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { addressWithChoice, ROSTER_PATH, type Operational } from './rosterList'

/**
 * THE FOUR OLD ADDRESSES THAT LEAD TO THE SCREEN „TAKMIČARI” SINCE PHASE 5D, when the screens „Članovi”, „Uplate” and
 * „Trkački profil” went (the draft of phase 5 the owner accepted on 21.12.2026, „Stare adrese vode na novi ekran”), so that a
 * bookmark and a link in a message do not end up in an empty page.
 *
 * <p>Each sends on with `replace`, the shape of `EventAddressesThatLeadHere.tsx`, so the address that was left does not
 * stay in the history to be walked back into. The filter and the kinds are written into the address, which is what makes
 * them win over whatever the reader chose last (`rosterList.ts#choiceOf`). Whatever stood in the query of the old address
 * is left behind: none of the three screens ever read a parameter.
 */
function To({ operational, kinds }: { operational: Operational; kinds: readonly RosterTaskKind[] }) {
  const { locale } = useI18n()
  const search = addressWithChoice(new URLSearchParams(), operational, new Set(kinds))

  return <Navigate to={`/${locale}/${ROSTER_PATH}?${search.toString()}`} replace />
}

/** „Članovi” leads to „Svi takmičari”. */
export function TheOldScreenOfMembers() {
  return <To operational="all" kinds={ROSTER_TASKS} />
}

/** „Uplate” leads to „Zahteva akciju” with the kind of the payments (owner, Q2: „Stara adresa ekrana Uplate vodi kako
 *  nacrt kaže, na „Zahteva akciju, vrsta Uplate”; dužnike administracija nalazi filterom „Članstvo” u panelu Filteri.”). */
export function TheOldScreenOfPayments() {
  return <To operational="action" kinds={['payment']} />
}

/** „Trkački profil” leads to „Zahteva akciju” with the two kinds its queue held, the biographies and the photographs. */
export function TheOldQueueOfProfiles() {
  return <To operational="action" kinds={['bio', 'photo']} />
}

/**
 * „Verifikacija” leads to the screen itself, with nothing chosen (owner, Q1: „Sekcija „Verifikacija” nestaje iz trake kad u
 * njoj ne ostane nijedna stavka, a stara adresa `administracija/verifikacija` vodi na ekran Takmičari.”), so it opens as
 * the screen opens anywhere else.
 */
export function TheOldSectionOfVerification() {
  const { locale } = useI18n()

  return <Navigate to={`/${locale}/${ROSTER_PATH}`} replace />
}
