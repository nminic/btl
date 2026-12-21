import { Navigate, useLocation } from 'react-router'
import { useI18n } from '../../i18n/useI18n'
import { addressWithChoice, TEAM_TABLE_PATH, TEAM_TASKS } from './teamTableList'

/**
 * THE TWO OLD ADDRESSES THAT LEAD TO THE SCREEN „TIMOVI” SINCE PHASE 3 (the plan of 20.12.2026, „Faza 3: prelaz”;
 * the owner, PDL, „Timovi faza 1, PR 938”, (a): until phase 3 the screen stands at `administracija/timovi-pregled`,
 * and then it takes over `administracija/timovi`).
 *
 * <p>Both send on with `replace`, so that a bookmark and a link in a message do not end up in an empty page, and the
 * address that was left does not stay in the history to be walked back into. Neither is a screen: the queue „Novi
 * timovi” is gone with the old screens, and what it held is the view „Zahteva akciju” of the new one.
 */

/**
 * The row „Novi timovi” of the verification (`QUEUE.teams.path`) leads to the view „Zahteva akciju”.
 *
 * The view is written into the address, which is what makes it win over the remembered choice (`choiceInAddress`): a
 * link to „Novi timovi” means the work waiting, whatever the reader looked at last.
 */
export function TheOldQueueOfTeams() {
  const { locale } = useI18n()

  return (
    <Navigate
      to={`/${locale}/${TEAM_TABLE_PATH}?${addressWithChoice(new URLSearchParams(), 'action', new Set(TEAM_TASKS)).toString()}`}
      replace
    />
  )
}

/** The address of phases 1 and 2, `administracija/timovi-pregled`, with whatever the reader had chosen in it. */
export function TheProvisionalAddressOfTeams() {
  const { locale } = useI18n()
  const { search } = useLocation()

  return <Navigate to={`/${locale}/${TEAM_TABLE_PATH}${search}`} replace />
}
