import type { ReactNode } from 'react'
import { countryName } from '../../data/countryName'
import type { EventDays, EventMoment } from '../../data/eventDays'
import { outsideLink } from '../../data/outsideLink'
import type { BtlEvent, Result } from '../../data/types'
import { daysBetween } from '../../forms/dateField'
import { formatDayInSentence, formatWeekday } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { CalendarLeaf } from './CalendarLeaf'
import { OverallMark } from './OverallMark'

/**
 * THE HEAD OF AN EVENT, in the one shape it has before the race, on its day and after it (owner, 26.12.2026, the
 * approved draft): the leaf of the calendar, the name with what can be done about it, one line with the town, the
 * country, the day of the week and the organiser's page, and on the right the one figure of the moment.
 *
 * The date and the town came back on 26.12.2026, the owner's word, after they were taken off on 06.08.2026; the status
 * stays off.
 */
export function EventHead({
  event,
  days,
  moment,
  today,
  results,
  children,
}: {
  event: BtlEvent
  days: EventDays
  moment: EventMoment
  today: string
  /** Every run on the portal once it has been read, and `null` until then. */
  results: readonly Result[] | null
  /** What this reader can do with the event (`EventActions.tsx`). */
  children: ReactNode
}) {
  const { locale, t } = useI18n()
  const link = outsideLink(event.link)
  const several = days.last !== days.first

  /* Read out in full, and drawn only as the day of the week: the leaf beside it is the date for the eye. */
  const said = several
    ? t(daysBetween(days.first, days.last) === 1 ? 'event.head.twoDays' : 'event.head.moreDays', {
        first: formatDayInSentence(days.first, locale),
        last: formatDayInSentence(days.last, locale),
      })
    : formatDayInSentence(days.first, locale)
  const weekday = several
    ? t(daysBetween(days.first, days.last) === 1 ? 'event.head.twoWeekdays' : 'event.head.moreWeekdays', {
        first: formatWeekday(days.first, locale),
        last: formatWeekday(days.last, locale),
      })
    : formatWeekday(days.first, locale)

  return (
    <header className="event-head">
      <CalendarLeaf days={days} />

      <div className="event-head__words">
        <div className="event-head__title">
          <h1>{event.name}</h1>
          {/* What everybody thought of this race, in one place and only here (owner, 11.08.2026). It draws nothing
              until it has something to say, so it never moves the name under the reader's eye. */}
          <OverallMark eventId={event.id} />
          {children}
        </div>

        <p className="event-head__meta">
          <b>{event.city}</b>
          {event.country !== '' && `, ${countryName(event.country)}`}
          {' · '}
          <span className="visually-hidden">{said}, </span>
          {weekday}
          {/* The words and nothing beside them (owner, 03.10.2026: „Nije potrebno da postoji i ispisan link
              organizatora, dovoljno je da postoji linkovan tekst „Strana organizatora"."). The address is asked of
              `outsideLink` again rather than taken on trust from the form that stored it: anything that is not an
              address this portal hands a browser draws nothing, as an event that carries none does. */}
          {link !== undefined && (
            <>
              {' '}
              <a className="event-head__link" href={link} rel="noreferrer noopener" target="_blank">
                {t('event.organiserPage')}
              </a>
            </>
          )}
        </p>
      </div>

      <TheFigure event={event} days={days} moment={moment} today={today} results={results} />
    </header>
  )
}

/**
 * THE ONE FIGURE OF THE MOMENT: how many days are left, that it is today, or how many members ran.
 *
 * Nothing after the event where nobody ran, or until the results are in: a nought would say that somebody looked and
 * found nobody while the answer is still on its way.
 */
function TheFigure({
  event,
  days,
  moment,
  today,
  results,
}: {
  event: BtlEvent
  days: EventDays
  moment: EventMoment
  today: string
  results: readonly Result[] | null
}) {
  const { t } = useI18n()

  if (moment === 'before') {
    const left = daysBetween(today, days.first)

    return (
      <p className="event-count">
        <b>{left}</b>{' '}
        <span>
          {t(
            event.kind === 'training'
              ? 'event.head.daysToTraining'
              : event.kind === 'gathering'
                ? 'event.head.daysToGathering'
                : 'event.head.daysToStart',
            { count: left },
          )}
        </span>
      </p>
    )
  }

  if (moment === 'during') {
    return (
      <p className="event-count">
        <b className="event-count__word">{t('event.head.today')}</b> <span>{t(whichDay(event.kind, days, today), nthDay(days, today))}</span>
      </p>
    )
  }

  const members = new Set(
    (results ?? [])
      .filter((one) => one.eventSlug === event.slug && one.memberNumber !== null)
      .map((one) => one.memberNumber),
  ).size

  if (members === 0) {
    return null
  }

  return (
    <p className="event-count">
      <b>{members}</b>{' '}
      <span>
        {/* A swim, a ride and a triathlon are not run: an event the league does not score says that members took
            part in it. */}
        {t(event.kind === 'unscored' ? 'event.head.tookPart' : 'event.head.ran', { count: members })}
      </span>
    </p>
  )
}

/** Which day of the event today is, counted by the calendar, so a day with no race in the middle is still a day of it. */
function nthDay(days: EventDays, today: string): { day: number } {
  return { day: daysBetween(days.first, today) + 1 }
}

function whichDay(kind: BtlEvent['kind'], days: EventDays, today: string): string {
  if (days.first === days.last) {
    return kind === 'training' ? 'event.head.trainingDay' : kind === 'gathering' ? 'event.head.gatheringDay' : 'event.head.raceDay'
  }

  if (today !== days.last) {
    return today === days.first ? 'event.head.firstDay' : 'event.head.nthDay'
  }

  return daysBetween(days.first, days.last) === 1 ? 'event.head.secondDay' : 'event.head.lastDay'
}
