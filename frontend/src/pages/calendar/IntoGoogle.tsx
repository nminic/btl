import { Link } from 'react-router'
import { GOOGLE_CALENDAR_ADDRESS } from '../../app/routes'
import { useI18n } from '../../i18n/useI18n'
import { readMyGoogleCalendar } from '../member/googleCalendarRead'
import { useHeldRead } from '../member/useHeldRead'

/**
 * The way from the calendar of the portal to the page that puts it on a member's Google account (`member/GoogleCalendar.tsx`).
 * By the owner's name for it, „Dodaj u Google kalendar” (26.12.2026), until he has it; then by the name of the page.
 * Drawn once the server says it can be offered, and not before: a way to a page the portal does not have is not a way.
 */
export function IntoGoogle({ reader }: { reader: string }) {
  const { locale, t } = useI18n()
  const heard = useHeldRead(readMyGoogleCalendar, reader, 'Whether a calendar can be put on Google could not be read')

  return heard.status === 'ready' && heard.data.available ? (
    <p className="calendar__google">
      <Link className="button button--secondary button--compact" to={`/${locale}/${GOOGLE_CALENDAR_ADDRESS}`}>
        <svg
          viewBox="0 0 24 24"
          width="17"
          height="17"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M8 3v4M16 3v4M3 10h18M12 13v5M9.5 15.5h5" />
        </svg>
        <span>{t(heard.data.state === 'none' ? 'googleCalendar.add' : 'googleCalendar.title')}</span>
      </Link>
    </p>
  ) : null
}
