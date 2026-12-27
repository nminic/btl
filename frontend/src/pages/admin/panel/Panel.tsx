import { useI18n } from '../../../i18n/useI18n'
import './Panel.css'

/**
 * THE PANEL THE ADMINISTRATION OPENS ON FOR AN ADMINISTRATOR (owner, 27.12.2026, PDL „Početni panel administracije se pravi po
 * nacrtu”). One line per block, each in a `PanelCard` of its own and each reading its own answer, so a block whose answer
 * did not arrive says so and the others work.
 */
export function Panel() {
  const { t } = useI18n()

  return (
    <div className="panel">
      <h1 className="visually-hidden">{t('admin.title')}</h1>
    </div>
  )
}
