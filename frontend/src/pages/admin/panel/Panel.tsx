import { useI18n } from '../../../i18n/useI18n'
import { HealthBlock } from './HealthBlock'
import { MailBlock } from './MailBlock'
import { NotesBlock } from './NotesBlock'
import { SeasonBlock } from './SeasonBlock'
import { WaitingBlock } from './WaitingBlock'
import './Panel.css'

/**
 * THE PANEL OF THE ADMINISTRATION, which „Administracija” opens for the administrator and for nobody else (PDL,
 * 27.12.2026, „Početni panel administracije se pravi po nacrtu”; a moderator is sent on, `../Admin.tsx`).
 *
 * <p>Every block stands on its own: it asks its own route, and where that has not answered it says so in its own place
 * while the others work. A block that is not built yet leaves no empty space.
 */
export function Panel() {
  const { t } = useI18n()

  return (
    <div className="panel">
      <h1 className="visually-hidden">{t('admin.title')}</h1>
      <WaitingBlock />
      <SeasonBlock />
      <MailBlock />
      <HealthBlock />
      <NotesBlock />
    </div>
  )
}
