import { Link } from 'react-router'
import { SETTINGS_ADDRESS } from '../../app/routes'
import { useI18n } from '../../i18n/useI18n'
import { GOOGLE_CALENDAR_BOX, readMyGoogleCalendar } from '../member/googleCalendarRead'
import { useHeldRead } from '../member/useHeldRead'

/**
 * The way from the calendar of the portal to the box of the settings that puts it on a member's Google account
 * (`member/GoogleCalendar.tsx`): a small link and not a button (PDL, 26.12.2026). By the owner's name for it, „Dodaj u Google
 * kalendar”, until he has it; then by the name of the box. Drawn once the server says it can be offered, and not before: a
 * way to a box the settings do not draw is not a way.
 */
export function IntoGoogle({ reader }: { reader: string }) {
  const { locale, t } = useI18n()
  const heard = useHeldRead(readMyGoogleCalendar, reader, 'Whether a calendar can be put on Google could not be read')

  return heard.status === 'ready' && heard.data.available ? (
    <p className="calendar__google">
      <Link to={`/${locale}/${SETTINGS_ADDRESS}#${GOOGLE_CALENDAR_BOX}`}>
        {t(heard.data.state === 'none' ? 'googleCalendar.add' : 'googleCalendar.title')}
      </Link>
    </p>
  ) : null
}
