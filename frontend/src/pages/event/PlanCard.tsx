import { useId, useState } from 'react'
import { PersonIcon } from '../../app/icons'
import { Portrait } from '../../components/Portrait'
import { raceKind } from '../../data/raceKind'
import type { Race } from '../../data/types'
import { useCompetitors } from '../../data/useResource'
import { formatDistance, formatDuration, formatNumber, formatPoints } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import type { Course } from './courseChoice'
import { facing } from './GoingToEvent'
import { openingPlan, pointsOfPlan, reachOf, toStep } from './planned'

/** Five figures under the line, from one end to the other. */
const TICKS = [0, 0.25, 0.5, 0.75, 1]

/**
 * „KOLIKO BI TI DONELA?": the reader drags his own circle to the time he plans, or to the kilometres on a race to a limit, and
 * reads what it would bring by the formula of the league (owner, 25.12.2026, the approved draft).
 *
 * The control is the browser's own slider laid over the drawing, so the pointer, a finger, the arrows, Home and End are all
 * the browser's: to the right is always the better run. It says its value in words, and the figures over it are the same
 * two for the eye; they are not announced as well, or every press of an arrow would be read twice.
 *
 * His circle is the one he has everywhere else, his picture or his initials (owner, 26.12.2026: „Nemoj da piše Ti, nego isti
 * šablon kao za ostale učesnike"), and somebody the portal does not know is a person with no name.
 */
export function PlanCard({ course, several }: { course: Course; several: boolean }) {
  const { locale, t } = useI18n()
  const { memberNumber } = useSession()
  const competitors = useCompetitors()
  const title = useId()
  const hint = useId()
  const race = course.race
  const timed = raceKind(race.kind) === 'time'
  const reach = reachOf(race)
  const [plan, setPlan] = useState(() => openingPlan(reach))
  const me =
    competitors.status === 'ready' ? competitors.data.find((one) => one.memberNumber === memberNumber) : undefined

  /* The slider runs from the left end to the right one whatever it measures, and on a length the better run is the shorter
     time, so there it is read from the other end. Its own opposite: the same sum turns the one into the other. */
  const turned = (value: number) => (timed ? value : reach.low + reach.high - value)
  const place = (value: number) => `${(((turned(value) - reach.low) / (reach.high - reach.low)) * 100).toFixed(2)}%`

  const said = timed
    ? formatDistance(plan, locale, reach.step < 1 ? 1 : 0)
    : formatDuration(plan)
  const points = formatPoints(pointsOfPlan(race, plan), locale)

  return (
    <section className="profile__card event-plan" aria-labelledby={title}>
      <div className="event-page__box-head">
        <h2 className="profile__card-title" id={title}>
          {t('event.plan.title')}
        </h2>
        {several && <b>{course.measure}</b>}
      </div>

      <p className="event-page__note">{t(timed ? 'event.plan.dragKilometres' : 'event.plan.dragTime')}</p>

      <p className="event-plan__out">
        <b>{said}</b> <span>{t('event.plan.brings')}</span> <b className="event-plan__points">{points}</b>{' '}
        <span>{t('event.plan.points')}</span>
      </p>

      <div
        className="event-plan__axis"
        style={{ '--lane': `var(--length-${timed ? 'unmeasured' : race.category})`, '--at': place(plan) }}
      >
        <span className="event-plan__line" />
        <input
          type="range"
          min={reach.low}
          max={reach.high}
          step={reach.step}
          value={turned(plan)}
          aria-label={t(timed ? 'event.plan.kilometresOn' : 'event.plan.timeOn', { race: course.label })}
          aria-valuetext={t('event.plan.value', { plan: said, points })}
          aria-describedby={hint}
          onChange={(event) => setPlan(toStep(turned(Number(event.target.value)), reach.step))}
        />
        <span className="event-plan__me event-face event-face--me" aria-hidden="true">
          {me === undefined ? (
            <span className="face-circle portrait">
              <PersonIcon className="event-plan__nobody" />
            </span>
          ) : (
            <Portrait competitor={facing(me)} />
          )}
        </span>
        {TICKS.map((at) => {
          const value = reach.low + (reach.high - reach.low) * at

          return (
            <span key={at} className="event-plan__tick" aria-hidden="true" style={{ '--at': place(value) }}>
              {tickOf(race, value, locale)}
            </span>
          )
        })}
      </div>

      <p id={hint} className="visually-hidden">
        {t(timed ? 'event.plan.hintKilometres' : 'event.plan.hintTime')}
      </p>
    </section>
  )
}

/** A figure under the line, as short as it can be: hours and minutes on a course over 15 km, whole kilometres on a limit. */
function tickOf(race: Race, value: number, locale: string): string {
  if (raceKind(race.kind) === 'time') {
    return `${formatNumber(value, locale)} km`
  }

  if (race.distanceKm > 15) {
    return `${Math.floor(value / 3600)}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}`
  }

  return formatDuration(value)
}
