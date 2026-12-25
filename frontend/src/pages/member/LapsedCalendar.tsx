import { useI18n } from '../../i18n/useI18n'
import { whatTheServerSaysOfMyCalendar } from './calendarInThePhone'
import { useHeldRead } from './useHeldRead'

/**
 * What became of the calendar in his phone, told to a member whose fee has lapsed beside the state of his fee
 * (`kalendar-telefon-v1.html`, owner, 25.12.2026).
 *
 * <p>Only to one who has a calendar, which is the server's to know: it answers him 404 where he never made one, and
 * then there is nothing to say. A server that could not be heard is nothing to say either, because this is one
 * sentence of a page about something else.
 */
export function LapsedCalendar({ reader }: { reader: string }) {
  const { t } = useI18n()
  const heard = useHeldRead(whatTheServerSaysOfMyCalendar, reader, 'His calendar could not be read')

  return heard.status === 'ready' && heard.data.calendar?.active === false ? (
    <p className="member__note">{t('phoneCalendar.emptied')}</p>
  ) : null
}
