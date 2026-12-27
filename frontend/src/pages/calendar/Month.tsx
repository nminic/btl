import { useMemo } from 'react'
import { Link } from 'react-router'
import { eventsOnDay, monthDays, monthNumbers, eventSpan } from '../../data/derive'
import { monthWeeks } from '../../data/monthWeeks'
import type { DayOfWeek } from '../../data/monthWeeks'
import type { BtlEvent, Race } from '../../data/types'
import { formatDate, formatDayInSentence, formatShortDate } from '../../i18n/format'
import type { Locale } from '../../i18n/config'
import type { Translate } from '../../i18n/context'
import { useI18n } from '../../i18n/useI18n'
import { EVENTS } from '../admin/entityForms'
import { EVENT_TABLE_PATH } from '../admin/eventTableList'
import { useMay } from '../admin/rights'
import { MonthTile } from './MonthTile'
import { DayTimetable, EventTimetable } from './Timetable'
import { useTimetableBox } from './TimetableBox'
import type { Held } from './TimetableBox'
import './Month.css'

/* How many events a day shows before the rest go to the day's own page (owner, 31.07.2026). In the grid it is five LINES
 * (PDL P35, 21.09.2026): a line held empty between two bars counts as one, so no day is taller than it was chosen to be.
 * In the list of days there are no lines to hold and it is five events. */
const EVENTS_PER_DAY = 5

type MonthOf = {
  /** „2027-04". */
  month: string
  today: string
  events: BtlEvent[]
  races: Race[]
}

/** The races of each event, gathered once for the month instead of once for every tile. */
function useRacesOf(races: Race[]): (event: BtlEvent) => Race[] {
  return useMemo(() => {
    const byEvent = new Map<number, Race[]>()

    for (const race of races) {
      byEvent.set(race.eventId, [...(byEvent.get(race.eventId) ?? []), race])
    }

    return (event: BtlEvent) => byEvent.get(event.id) ?? []
  }, [races])
}

/** The days of an event that has more than one, for whoever does not see how far its bar reaches (PDL P35, 21.09.2026). */
function rangeOf(from: string, to: string, t: Translate, locale: Locale): string {
  return from === to
    ? ''
    : t('calendar.spanDays', { from: formatDayInSentence(from, locale), to: formatDayInSentence(to, locale) })
}

/**
 * A way into the form with this day already in it (owner, 12.08.2026), for whoever builds the calendar and nobody else:
 * the right that opens the screen it leads to, so the two cannot disagree (PDL P10, P28a). Its name carries the day,
 * because thirty of them stand on one screen (WCAG 2.2 SC 2.4.6).
 */
function AddOnDay({ date }: { date: string }) {
  const { locale, t } = useI18n()

  return (
    <Link
      className="day__add"
      to={`/${locale}/${EVENT_TABLE_PATH}?nov=${date}`}
      aria-label={t('calendar.addOnDay', { date: formatShortDate(date, locale) })}
    >
      <span aria-hidden="true">{'+'}</span>
    </Link>
  )
}

/** To the page of the day, with how many of its events are only there. */
function MoreOnDay({ date, hidden, held }: { date: string; hidden: number; held: Held }) {
  const { locale, t } = useI18n()

  return (
    <Link {...held} className="day__more" to={`/${locale}/kalendar/dan/${date}`}>
      {t('calendar.more', { count: hidden })}
      <span className="visually-hidden">, {formatDate(date, locale)}</span>
    </Link>
  )
}

/** What a day is besides its number, in words: a ring and a gold number are not the only way to know it (SC 1.4.1). */
function DayMarks({ today, weekend }: { today: boolean; weekend: boolean }) {
  const { t } = useI18n()

  return (
    <span className="visually-hidden">
      {today && `, ${t('calendar.today')}`}
      {weekend && `, ${t('calendar.weekend')}`}
    </span>
  )
}

/**
 * THE MONTH AS A GRID OF WEEKS (owner, 27.12.2026, the approved draft „Mreža, sređena").
 *
 * A day has no box of its own, only a line over its week, so what is seen is what is on. An event of more than one day is
 * one bar over its days, one link and one name in each week it is run in; every other event stands in its own day. The
 * rows of the bars are the week's, and under them each day keeps its own column, so a long name in one day does not
 * open a gap in the next.
 *
 * Read day by day: a bar is met in the day it begins, before the events of that day.
 */
export function MonthGrid({ month, today, events, races }: MonthOf) {
  const { locale, t } = useI18n()
  const may = useMay()
  const racesOf = useRacesOf(races)
  const { hold, box } = useTimetableBox()
  const { year, index } = monthNumbers(month)
  const weeks = useMemo(
    () => monthWeeks(events, races, year, index, EVENTS_PER_DAY),
    [events, races, year, index],
  )

  const ofEvent = (event: BtlEvent, date: string) =>
    hold(`${String(event.id)}@${date}`, () => <EventTimetable event={event} races={racesOf(event)} />)

  const ofDay = ({ day, date, column, weekend, bars, over, singles, hidden }: DayOfWeek) => (
    <div
      key={day}
      className={[
        'day',
        date === today && 'day--today',
        date < today && 'day--past',
        weekend && 'day--weekend',
        over + singles.length > 0 && 'day--held',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ '--column': column, '--over': over }}
    >
      <span className="day__ground" />
      <span className="day__number">
        {day}
        <DayMarks today={date === today} weekend={weekend} />
      </span>
      {may(`entity:${EVENTS.id}`) && <AddOnDay date={date} />}

      {bars.map(({ event, from, to, lane, across }) => (
        <div key={event.id} className="month__bar" style={{ '--lane': lane, '--across': across }}>
          <MonthTile
            event={event}
            races={racesOf(event)}
            day={from}
            whole
            range={rangeOf(from, to, t, locale)}
            held={ofEvent(event, date)}
          />
        </div>
      ))}

      {(singles.length > 0 || hidden > 0) && (
        <div className="day__events">
          {singles.map((event) => (
            <MonthTile
              key={event.id}
              event={event}
              races={racesOf(event)}
              day={date}
              whole
              held={ofEvent(event, date)}
            />
          ))}
          {hidden > 0 && (
            <MoreOnDay
              date={date}
              hidden={hidden}
              held={hold(date, () => (
                <DayTimetable day={date} events={eventsOnDay(events, races, date)} racesOf={racesOf} />
              ))}
            />
          )}
        </div>
      )}
    </div>
  )

  return (
    <div className="month">
      <div className="month__weekdays">
        {[1, 2, 3, 4, 5, 6, 7].map((weekday) => (
          <div key={weekday} className="month__weekday">
            {t(`calendar.weekdays.${String(weekday)}`)}
          </div>
        ))}
      </div>
      {weeks.map(({ days, lanes }) => (
        <div key={days[0]?.day} className="month__week" style={{ '--lanes': Math.max(lanes, 1) }}>
          {days.map(ofDay)}
        </div>
      ))}
      {box}
    </div>
  )
}

/**
 * THE MONTH AS A LIST OF DAYS, where there is no room for seven of them side by side (owner, 27.12.2026, the approved draft).
 *
 * Only the days that hold something and today, because a list of empty days is what the reader had to scroll through; for
 * whoever may add an event every day, because an empty day is where he adds one. An event of two days stands in each of
 * them with the hour and the lengths of THAT day. A Saturday and a Sunday share one ground, so the weekends are seen first.
 *
 * In the order they are run in on that day (owner, 27.12.2026, `startOrder.ts`), as the page of the day has them: with no
 * bar to keep in its line, nothing stands before an event that starts earlier.
 */
export function MonthAgenda({ month, today, events, races }: MonthOf) {
  const { locale, t } = useI18n()
  const adds = useMay()(`entity:${EVENTS.id}`)
  const racesOf = useRacesOf(races)
  const { hold, box } = useTimetableBox()
  const { year, index } = monthNumbers(month)
  const { days, offset } = monthDays(year, index)

  const shown = days
    .map((day) => {
      const date = `${month}-${String(day).padStart(2, '0')}`
      const column = ((offset + day - 1) % 7) + 1

      return { day, date, column, weekend: column > 5, held: eventsOnDay(events, races, date) }
    })
    .filter(({ date, held }) => held.length > 0 || date === today || adds)

  /* The days of one weekend under one ground, every other day on its own. */
  const groups: (typeof shown)[] = []

  for (const one of shown) {
    const last = groups.at(-1)

    if (one.column === 7 && last?.[0]?.column === 6 && last[0].day === one.day - 1) {
      last.push(one)
    } else {
      groups.push([one])
    }
  }

  return (
    <div className="agenda">
      {groups.map((group) => (
        <div key={group[0]?.day} className={group[0]?.weekend === true ? 'agenda__weekend' : 'agenda__group'}>
          {group.map(({ day, date, column, weekend, held }) => (
            <div
              key={day}
              className={['agenda__day', date === today && 'agenda__day--today', weekend && 'agenda__day--weekend']
                .filter(Boolean)
                .join(' ')}
            >
              <span className="agenda__date">
                {t(`calendar.weekdays.${String(column)}`)} <b className="agenda__number">{`${String(day)}.`}</b>
                <DayMarks today={date === today} weekend={weekend} />
              </span>
              <div className="day__events">
                {held.length === 0 && date === today && (
                  <span className="agenda__today" aria-hidden="true">
                    {t('calendar.today')}
                  </span>
                )}
                {held.slice(0, EVENTS_PER_DAY).map((event) => {
                  const its = racesOf(event)
                  const { from, to } = eventSpan(event, its)

                  return (
                    <MonthTile
                      key={event.id}
                      event={event}
                      races={its}
                      day={date}
                      whole={false}
                      range={rangeOf(from, to, t, locale)}
                      held={hold(`${String(event.id)}@${date}`, () => (
                        <EventTimetable event={event} races={its} />
                      ))}
                    />
                  )
                })}
                {held.length > EVENTS_PER_DAY && (
                  <MoreOnDay
                    date={date}
                    hidden={held.length - EVENTS_PER_DAY}
                    held={hold(date, () => (
                      <DayTimetable day={date} events={held} racesOf={racesOf} />
                    ))}
                  />
                )}
              </div>
              {adds && <AddOnDay date={date} />}
            </div>
          ))}
        </div>
      ))}
      {box}
    </div>
  )
}
