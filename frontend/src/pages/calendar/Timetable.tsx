import { countryName } from '../../data/countryName'
import { dotsAt, eventSpan } from '../../data/derive'
import { raceMeasure } from '../../data/raceLabel'
import { raceNameWithin } from '../../data/raceNameWithin'
import { inEventOrder } from '../../data/raceOrder'
import { startClock } from '../../data/startClock'
import { townShown } from '../../data/townShown'
import { byTheMoment } from '../../data/startOrder'
import type { BtlEvent, Race } from '../../data/types'
import { formatClock, formatDate, formatWeekday } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { daysInWords } from '../event/daysInWords'
import { GoingTick, PersonMark } from './marks'
import { useWhoGoes } from './MembersGoing'
/* For the colours of `.length-dot` (ADL A7). */
import '../../styles/table.css'

/** The town and its country in full, whichever of the two the event has. */
function placeOf(event: BtlEvent, locale: string): string {
  return [townShown(event.city, event.country, locale), event.country === '' ? '' : countryName(event.country)].filter(Boolean).join(', ')
}

function Dots({ event, races }: { event: BtlEvent; races: readonly Race[] }) {
  return (
    <span className="timetable__dots" aria-hidden="true">
      {dotsAt(event, races).map((one) => (
        <span key={one} className={`length-dot length-dot--${one}`} />
      ))}
    </span>
  )
}

/** Everything the calendar knows of one event: its days, its place, how many are going, and every race by its start. */
export function EventTimetable({ event, races }: { event: BtlEvent; races: readonly Race[] }) {
  const { locale, t } = useI18n()
  const { counts, races: his } = useWhoGoes()
  const { from, to } = eventSpan(event, [...races])
  const { said, weekday } = daysInWords({ first: from, last: to }, t, locale)
  const going = counts.get(event.id) ?? 0
  const days = [...new Set(races.map((race) => race.date))].sort()
  const inOrder = inEventOrder(races).sort(byTheMoment)
  const at = formatClock(startClock(event, races, from))
  const kind = t(`event.kind.${event.kind}`)

  return (
    <>
      <strong className="timetable__name">{event.name}</strong>
      <span className="timetable__said">{`${weekday}, ${said}`}</span>
      <span className="timetable__said">{placeOf(event, locale)}</span>
      {going > 0 && (
        <span className="timetable__going">
          <PersonMark />
          <span className="timetable__sentence">{t('calendar.membersGoing', { count: going })}</span>
        </span>
      )}
      {days.length === 0 ? (
        <span className="timetable__said">{at === '' ? kind : t('calendar.kindAt', { kind, at })}</span>
      ) : (
        <span className="timetable__rows">
          {days.map((day) => (
            <span key={day} className="timetable__day">
              {days.length > 1 && (
                <strong className="timetable__weekday">{`${formatWeekday(day, locale)}, ${formatDate(day, locale)}`}</strong>
              )}
              {inOrder
                .filter((race) => race.date === day)
                .map((race) => (
                  <span key={race.id} className="timetable__row">
                    <b className="timetable__at">{formatClock(race.startTime)}</b>{' '}
                    <Dots event={event} races={[race]} />
                    <span className="timetable__measure">
                      {raceMeasure(race, locale, 2, 0) || t('event.lanes.free')}
                    </span>{' '}
                    <span>
                      {raceNameWithin(event.name, race)}
                      {his.has(race.id) && (
                        <>
                          <GoingTick />
                          <span className="visually-hidden">, {t('calendar.mine')}</span>
                        </>
                      )}
                    </span>
                  </span>
                ))}
            </span>
          ))}
        </span>
      )}
    </>
  )
}

/** Every event of one day by its start, for the link that says how many did not fit. */
export function DayTimetable({
  day,
  events,
  racesOf,
}: {
  day: string
  events: readonly BtlEvent[]
  racesOf: (event: BtlEvent) => readonly Race[]
}) {
  const { locale } = useI18n()

  return (
    <>
      <strong className="timetable__name">{`${formatWeekday(day, locale)}, ${formatDate(day, locale)}`}</strong>
      <span className="timetable__rows timetable__rows--day">
        {events.map((event) => {
          const races = racesOf(event)

          return (
            <span key={event.id} className="timetable__row">
              <b className="timetable__at">{formatClock(startClock(event, races, day))}</b>{' '}
              <span>
                <b>{event.name}</b> <span className="timetable__said">{placeOf(event, locale)}</span>
              </span>{' '}
              <Dots event={event} races={races.filter((race) => race.date === day)} />
            </span>
          )
        })}
      </span>
    </>
  )
}
