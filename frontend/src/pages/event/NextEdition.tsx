import { Link } from 'react-router'
import { useToday } from '../../clock/useClock'
import { daysOf } from '../../data/eventDays'
import type { Edition } from '../../data/servedEditions'
import { daysBetween } from '../../forms/dateField'
import { useI18n } from '../../i18n/useI18n'
import { townShown } from '../../data/townShown'
import { CalendarLeaf } from './CalendarLeaf'
import { daysInWords } from './daysInWords'
import { EventCard } from './EventCard'

/** The first running of the race that is still ahead, if the calendar has one. */
export function nextOf(editions: readonly Edition[], than: { date: string }, today: string): Edition | undefined {
  return editions.find((one) => one.date > today && one.date > than.date)
}

/**
 * „VIDIMO SE OPET" (owner, 26.12.2026, of the draft before the last: „Ovo je jezivo prelamanje", „alignment mora da bude
 * pod konac"): the name of the race and the number of days on one line, the place and what the number counts on the one
 * under it, and in a box too narrow for that the number under the place.
 */
export function NextEdition({ edition }: { edition: Edition }) {
  const { locale, t } = useI18n()
  const days = daysOf(edition, edition.races)
  const { said, weekday } = daysInWords(days, t, locale)
  const left = daysBetween(useToday(), days.first)

  return (
    <EventCard title={t('event.after.again.title')} className="again">
      <div className="again__row">
        <CalendarLeaf days={days} small />
        <Link className="again__name" to={`/${locale}/kalendar/${edition.slug}`}>
          {edition.name}
        </Link>
        <p className="again__place">
          <span className="visually-hidden">{`${said}, `}</span>
          <b>{townShown(edition.city, edition.country, locale)}</b>
          {` · ${weekday}`}
        </p>
        <p className="again__count">
          <b>{left}</b> <span>{t('event.head.daysToStart', { count: left })}</span>
        </p>
      </div>
    </EventCard>
  )
}
