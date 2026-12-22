import { Navigate } from 'react-router'
import { useI18n } from '../../i18n/useI18n'
import { usePermittedEntities } from './mayOpen'
import { useQueueCounts, whereAdministrationOpens } from './useQueueCounts'
import '../member/Member.css'

/**
 * The address administration answers at, and nothing on it (owner, 06.08.2026: „Naslovna
 * administracije nema sadržaj"): it only sends on, and that decision stands with O1.
 *
 * It waits for every file the numbers come from, because a file still on its way counts as
 * nought and would send everybody to the members on a morning full of work. A file that
 * failed counts as nought as the numbers beside the queues do, and the strip says the
 * numbers are short (MY reasoning: nothing written says what this way in does then).
 *
 * Until it knows, the name, unseen, because a page with no name at all is one a screen
 * reader cannot announce and one the browser tab cannot title.
 */
export function Admin() {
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

  const screen = whereAdministrationOpens(counted, entities)

  /* The front page is `/sr`, the address every closed door answers with (`Guard.tsx`), and not `/sr/`. */
  return <Navigate to={screen === '' ? `/${locale}` : `/${locale}/${screen}`} replace />
}
