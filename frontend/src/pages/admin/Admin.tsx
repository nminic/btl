import { Navigate } from 'react-router'
import { useI18n } from '../../i18n/useI18n'
import { useRole } from '../../roles/useRole'
import { usePermittedEntities } from './mayOpen'
import { Panel } from './panel/Panel'
import { useQueueCounts, whereAdministrationOpens } from './useQueueCounts'
import '../member/Member.css'

/**
 * What „Administracija” opens: the panel for the administrator (PDL, 27.12.2026, „Početni panel administracije se pravi po
 * nacrtu”), and for a moderator the first row that has something waiting, as before (O1, owner, 28.11.2026).
 */
export function Admin() {
  const { role } = useRole()

  return role === 'superadmin' ? <Panel /> : <WayIn />
}

/**
 * The way in of a moderator, with nothing on it (owner, 06.08.2026: „Naslovna administracije nema sadržaj"): it only sends
 * on.
 *
 * It waits for every file the numbers come from, because a file still on its way counts as
 * nought and would send everybody to the members on a morning full of work. A file that
 * failed counts as nought as the numbers beside the queues do, and the strip says the
 * numbers are short (MY reasoning: nothing written says what this way in does then).
 *
 * Until it knows, the name, unseen, because a page with no name at all is one a screen
 * reader cannot announce and one the browser tab cannot title.
 */
function WayIn() {
  const { locale, t } = useI18n()
  const { counted, answered } = useQueueCounts()
  const entities = usePermittedEntities()

  if (!answered) {
    return (
      <div className="member">
        <h1 className="visually-hidden">{t('admin.title')}</h1>
      </div>
    )
  }

  /* There is always a screen to name: the door of this address lets in only whoever may open one (`needs.ts`, `anything`), and
     sends everybody else to the front page. */
  return <Navigate to={`/${locale}/${whereAdministrationOpens(counted, entities)}`} replace />
}
