import { Navigate } from 'react-router'
import { useI18n } from '../../i18n/useI18n'
import { useMayOpen } from './mayOpen'
import { PendingQueue } from './PendingQueue'
import { QUEUE } from './queues'
import { addressWithChoice, TEAM_TABLE_PATH, TEAM_TASKS } from './teamTableList'

/**
 * THE OLD ADDRESS OF THE ROW „NOVI TIMOVI” (`QUEUE.teams.path`) LEADS TO THE NEW SCREEN, to its view „Zahteva akciju”
 * (the plan of 20.12.2026: „Faza 2: navigacija i adrese. … stara adresa reda „Novi timovi” vodi na novi ekran, na
 * „Zahteva akciju”, da obeleživač i veza iz poruke ne završe u praznom”), for whoever may open the new screen.
 * For everybody else it is the queue it always was, so the door that is open to a reader is never one that leads
 * nowhere.
 *
 * The view is written into the address, which is what makes it win over the remembered choice
 * (`choiceInAddress`): a link to „Novi timovi” means the work waiting, whatever the reader looked at last.
 */
export function TeamsQueueOrTable() {
  const { locale } = useI18n()
  const mayOpenTheTable = useMayOpen()(TEAM_TABLE_PATH)

  return mayOpenTheTable ? (
    <Navigate
      to={`/${locale}/${TEAM_TABLE_PATH}?${addressWithChoice(new URLSearchParams(), 'action', new Set(TEAM_TASKS)).toString()}`}
      replace
    />
  ) : (
    <PendingQueue queue={QUEUE.teams} />
  )
}
