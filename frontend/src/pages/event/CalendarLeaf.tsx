import type { EventDays } from '../../data/eventDays'
import { formatShortMonth } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'

/**
 * THE DAY OF AN EVENT AS A LEAF OF A WALL CALENDAR: the month and the year over the day, and over both days where the
 * event has more than one („12–13").
 *
 * It is drawn to be looked at and is hidden from a screen reader, so whoever draws it says the date in words beside it
 * (`EventHead.tsx` writes it before the day of the week). Two leaves of an event that runs over a turn of the month
 * carry the month of the first day, which the words beside it say in full.
 */
export function CalendarLeaf({
  days,
  small = false,
  awaited = false,
}: {
  days: EventDays
  small?: boolean
  /** Whether the days are not all known yet: the leaf keeps its place and says no number. */
  awaited?: boolean
}) {
  const { locale } = useI18n()
  const day = (iso: string) => String(Number(iso.slice(8)))
  const several = days.last !== days.first

  return (
    <span
      className={[
        'event-leaf',
        several && 'event-leaf--several',
        small && 'event-leaf--small',
        awaited && 'event-leaf--awaited',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      <b>{`${formatShortMonth(days.first, locale)} ${days.first.slice(0, 4)}`}</b>
      <span>{several ? `${day(days.first)}–${day(days.last)}` : day(days.first)}</span>
    </span>
  )
}
