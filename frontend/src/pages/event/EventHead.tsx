import { useState, type ReactNode } from 'react'
import { useSecondsTo } from '../../clock/useSecondsTo'
import { countryName } from '../../data/countryName'
import { townShown } from '../../data/townShown'
import type { EventDays, EventMoment } from '../../data/eventDays'
import { outsideLink } from '../../data/outsideLink'
import type { BtlEvent, Result } from '../../data/types'
import { daysBetween } from '../../forms/dateField'
import { formatClock } from '../../i18n/format'
import type { Translate } from '../../i18n/context'
import { useI18n } from '../../i18n/useI18n'
import { CalendarLeaf } from './CalendarLeaf'
import { Countdown, CountdownFigure } from './Countdown'
import { daysInWords } from './daysInWords'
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
  held = false,
  daysAwaited = false,
  figureAwaited = false,
  actionsAwaited = false,
  refused = false,
  children,
}: {
  event: BtlEvent
  days: EventDays
  moment: EventMoment
  today: string
  /** Every run on the portal once it has been read, and `null` until then. */
  results: readonly Result[] | null
  /** Whether the figure of the moment and what can be done with the event only keep their place: the page is waited for,
   *  and may yet have others. */
  held?: boolean
  /** Whether the races are still on their way, so only the first day of the event is known. */
  daysAwaited?: boolean
  /** Whether the results are still on their way, so how many ran is not known. */
  figureAwaited?: boolean
  /** Whether what can be done with the event only keeps its place, for want of what it acts on. */
  actionsAwaited?: boolean
  /** Whether what they act on could not be read, and only their room is left. */
  refused?: boolean
  /** What this reader can do with the event (`EventActions.tsx`). */
  children: ReactNode
}) {
  const { locale, t } = useI18n()
  const link = outsideLink(event.link)
  const { said, weekday } = daysInWords(days, t, locale)
  const at = formatClock(event.startTime)
  /* The hour of a training or a gathering stands beside its day (owner, 26.12.2026), until the page takes the
     look it has afterwards. An event of races has none of its own. */
  const day = at === '' || moment === 'after' ? weekday : t('event.head.at', { day: weekday, at })

  return (
    <header
      className={[
        'event-head',
        held && 'event-head--held',
        actionsAwaited && 'event-head--awaiting',
        refused && 'event-head--refused',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <CalendarLeaf days={days} awaited={daysAwaited} />

      <div className="event-head__words">
        <div className="event-head__title">
          <h1>{event.name}</h1>
          {/* What everybody thought of this race, in one place and only here (owner, 11.08.2026). It draws nothing
              until it has something to say, so it never moves the name under the reader's eye. */}
          <OverallMark eventId={event.id} />
          {children}
        </div>

        <p className="event-head__meta">
          <b>{townShown(event.city, event.country, locale)}</b>
          {event.country !== '' && `, ${countryName(event.country)}`}
          {daysAwaited ? (
            /* The dot goes with the day it separates: it keeps its room and is not left at the end of the line. */
            <span className="event-head__awaited">
              {' · '}
              {day}
            </span>
          ) : (
            <>
              {' · '}
              <span className="visually-hidden">{said}, </span>
              {day}
            </>
          )}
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

      <TheFigure
        event={event}
        days={days}
        moment={moment}
        today={today}
        results={results}
        awaited={figureAwaited}
        held={held}
      />
    </header>
  )
}

/**
 * THE ONE FIGURE OF THE MOMENT: how long there is to the start, that it is today, or how many members ran.
 *
 * TO THE FIRST START OF THE EVENT, by the clock of its place, which the server says (`startsAt`), for as long as that has
 * not come, on the day of the race as before it (owner, 27.12.2026). Then it is the day of the race and the figure says so,
 * as it says which day it is on every other day of a weekend. An event nobody wrote an hour for, or whose clock the portal
 * does not know, says the days alone, as it did before.
 *
 * Nothing after the event where nobody ran, or until the results are in: a nought would say that somebody looked and
 * found nobody while the answer is still on its way. While it is, the figure keeps its place, neither seen nor heard.
 */
function TheFigure({
  event,
  days,
  moment,
  today,
  results,
  awaited,
  held,
}: {
  event: BtlEvent
  days: EventDays
  moment: EventMoment
  today: string
  results: readonly Result[] | null
  awaited: boolean
  held: boolean
}) {
  const { t } = useI18n()
  /* Whether the head was drawn before what the figure says was known: while the page is waited for, or after the day
     of the event with the runs still on their way. It then keeps one room for whatever the figure turns out to be, so
     the name beside it keeps its width. On a day of the event whose page is not waited for the figure says the day,
     which no run changes. */
  const [waitedFor] = useState(held || (today > event.date && awaited))
  const left = useSecondsTo(event.startsAt)
  const started = left !== null && left <= 0
  /* A countdown that was there when the head was drawn keeps its own room, waited for or not: it ends while somebody is
     looking, and the name must not move then either. */
  const [counted] = useState(left !== null && !started)
  const inItsRoom = (figure: ReactNode) =>
    waitedFor || counted ? (
      <div className="event-count-room">
        {figure}
        {(waitedFor ? roomsOfTheFigure(event, today, t) : []).map(([big, words]) => (
          <span key={words} className="event-count event-count--room" aria-hidden="true" data-big={big} data-words={words} />
        ))}
        {counted && (
          <span className="event-count event-count--room countdown" aria-hidden="true">
            <CountdownFigure left={1} />
            <span>{t(toThe(event.kind))}</span>
          </span>
        )}
      </div>
    ) : (
      figure
    )

  /* East of here a race may have started while it is still the day before in Belgrade: it is the day of the race there. */
  if (moment === 'before' && !started) {
    const nights = daysBetween(today, days.first)
    const words = t(
      event.kind === 'training'
        ? 'event.head.daysToTraining'
        : event.kind === 'gathering'
          ? 'event.head.daysToGathering'
          : 'event.head.daysToStart',
      { count: nights },
    )

    return left === null ? (
      <p className="event-count">
        <b>{nights}</b> <span>{words}</span>
      </p>
    ) : (
      <Countdown left={left} said={`${String(nights)} ${words}`} to={t(toThe(event.kind))} />
    )
  }

  if (moment !== 'after') {
    const day = moment === 'before' ? days.first : today
    const which = t(whichDay(event.kind, days, day), nthDay(days, day))

    return inItsRoom(
      left === null || started ? (
        <p className="event-count">
          <b className="event-count__word">{t('event.head.today')}</b> <span>{which}</span>
        </p>
      ) : (
        <Countdown left={left} said={`${t('event.head.today')} ${which}`} to={t(toThe(event.kind))} />
      ),
    )
  }

  const members = new Set(
    (results ?? [])
      .filter((one) => one.eventSlug === event.slug && one.memberNumber !== null)
      .map((one) => one.memberNumber),
  ).size

  /* Nobody of ours ran, and the room was already given out: it is kept, with no height of its own, so the name does
     not move and no empty row is left under it. While the page is still waited for it keeps its height, so the circle and
     what stands over it do not move when the runs come. */
  if (members === 0 && !awaited && !waitedFor) {
    return null
  }

  const unsaid = awaited || members === 0

  return inItsRoom(
    <p
      className={['event-count', awaited && 'event-count--awaited', !awaited && !held && members === 0 && 'event-count--nobody']
        .filter(Boolean)
        .join(' ')}
      aria-hidden={unsaid || undefined}
    >
      {/* While there is nothing to say, the room of two figures and of the words after them. */}
      <b>{unsaid ? '00' : members}</b>{' '}
      <span>
        {/* A swim, a ride and a triathlon are not run: an event the league does not score says that members took
            part in it. */}
        {t(event.kind === 'unscored' ? 'event.head.tookPart' : 'event.head.ran', { count: members })}
      </span>
    </p>,
  )
}

/** What the figure counts down to, in words. */
function toThe(kind: BtlEvent['kind']): string {
  return kind === 'training' ? 'event.head.toTraining' : kind === 'gathering' ? 'event.head.toGathering' : 'event.head.toStart'
}

/**
 * EVERYTHING A FIGURE THAT WAS WAITED FOR CAN TURN OUT TO SAY, drawn unseen under it: how many ran, in each form the
 * words take, and which day of the event today is, where the races may yet say that it has not ended.
 * Read off the event and the day alone, so the room is the same before and after anything is read.
 */
function roomsOfTheFigure(event: BtlEvent, today: string, t: Translate): [string, string][] {
  const said = event.kind === 'unscored' ? 'event.head.tookPart' : 'event.head.ran'
  const day = daysBetween(event.date, today) + 1
  /* On the first day it is the one day of the event or the first of several. */
  const days =
    day === 1
      ? ['event.head.raceDay', 'event.head.firstDay']
      : [day === 2 ? 'event.head.secondDay' : 'event.head.lastDay', 'event.head.nthDay']

  return [
    /* One, a few and many: the three forms a count takes. */
    ...[1, 2, 5].map((count): [string, string] => ['00', t(said, { count })]),
    ...days.map((key): [string, string] => [t('event.head.today'), t(key, { day })]),
  ]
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
