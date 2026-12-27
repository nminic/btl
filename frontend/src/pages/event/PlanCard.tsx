import { useId, useRef, useState, type ReactNode } from 'react'
import { PersonIcon } from '../../app/icons'
import { Portrait } from '../../components/Portrait'
import { raceKind } from '../../data/raceKind'
import type { Race } from '../../data/types'
import { useCompetitors } from '../../data/useResource'
import { formatDistance, formatDuration, pointsSaid } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { colourOf, type Course } from './courseChoice'
import { onTheLine, placedOver, planAfter, type EarlierRunner } from './earlierRunners'
import { facing } from './GoingToEvent'
import { pointsOfPlan, reachOf, reachRound, toStep } from './planned'
import { useWidthInLetters } from './widthInLetters'

/** Five figures under the line, from one end to the other. */
const TICKS = [0, 0.25, 0.5, 0.75, 1]

/**
 * Every other of them where the letters are so big that five would stand on one another: a line of under twelve `rem`.
 * The figures of a limit are kilometres with a tenth, and a time with its hours and its seconds („1:27:40") is wider
 * still than the „3:00" of a long course, so on a line under 5.75 `rem` three of either would stand on one another as
 * well, and only the two ends are written.
 *
 * @param written what is written at a place of the line
 */
const ticksOn = (line: number, timed: boolean, written: (at: number) => string) => {
  if (line === 0 || line >= 12) {
    return TICKS
  }

  const three = TICKS.filter((_, at) => at % 2 === 0)

  return line < 5.75 && (timed || three.some((at) => written(at).length > 5)) ? [0, 1] : three
}

/**
 * „KOLIKO BODOVA OČEKUJEŠ?": the reader drags his own circle to the time he plans, or to the kilometres on a race to a limit, and
 * reads what it would bring by the formula of the league (owner, 25.12.2026, the approved draft).
 *
 * The control is the browser's own slider laid over the drawing, so the pointer, a finger, the arrows, Home and End are all
 * the browser's: to the right is always the better run. It says its value in words, and the figures over it are the same
 * two for the eye; they are not announced as well, or every press of an arrow would be read twice.
 *
 * His circle is the one he has everywhere else, his picture or his initials (owner, 26.12.2026: „Nemoj da piše Ti, nego isti
 * šablon kao za ostale učesnike"), and somebody the portal does not know is a person with no name.
 *
 * Over the line stand our members who ran this course before, each where his time or his kilometres stopped (the same
 * draft). For a member who has run anything the circle opens on what his runs say he will do here, and the line is round
 * that (`expected.ts`), so those of them stand on it who ran about as he does. For everybody else it opens on the mean of
 * theirs without the slowest ones (`planAfter`), and follows them until he moves it, since they are read after the page is
 * drawn.
 */
export function PlanCard({
  course,
  choice,
  before,
  slowest,
  expected,
  last,
  onMove,
}: {
  course: Course
  /** The buttons of its own course, or nothing where there is one and only its measure is said. */
  choice: ReactNode
  before: EarlierRunner[]
  /** The slowest run of this course in an earlier year, which the line reaches (`slowestBefore`). */
  slowest: number | null
  /** What the reader's own runs say he will do on it (`expectedOn`), or nothing where he has none or is not signed in. */
  expected: number | null
  /** What he covered the last time he ran to this limit (`lastOnLimit`), which the line holds beside what is expected. */
  last: number | null
  /** That the reader has dragged his circle, so this course is now the one he chose (`RacesAhead.tsx`). */
  onMove: () => void
}) {
  const { locale, t } = useI18n()
  const { memberNumber } = useSession()
  const competitors = useCompetitors()
  const title = useId()
  const hint = useId()
  const race = course.race
  const timed = raceKind(race.kind) === 'time'
  const reach = expected === null ? reachOf(race, slowest) : reachRound(race, expected, last)
  const axis = useRef<HTMLDivElement>(null)
  const line = useWidthInLetters(axis)
  const [moved, setMoved] = useState<number | null>(null)
  const opening = expected === null ? planAfter(before, memberNumber, reach, reachOf(race)) : toStep(expected, reach.step)
  /* Held to the line that is drawn: the line can change under a circle already dragged, when results that could not be
     read are read at last, and a race of a hundred metres can be expected in less than the first stop of its line. */
  const plan = Math.min(reach.high, Math.max(reach.low, moved ?? opening))
  const me =
    competitors.status === 'ready' ? competitors.data.find((one) => one.memberNumber === memberNumber) : undefined

  /* The slider runs from the left end to the right one whatever it measures, and on a length the better run is the shorter
     time, so there it is read from the other end. Its own opposite: the same sum turns the one into the other. */
  const turned = (value: number) => (timed ? value : reach.low + reach.high - value)
  const along = (value: number) => (turned(value) - reach.low) / (reach.high - reach.low)
  const percent = (part: number) => `${(part * 100).toFixed(2)}%`
  const place = (value: number) => percent(along(value))
  const inWords = (value: number) => (timed ? formatDistance(value, locale, reach.step < 1 ? 1 : 0) : formatDuration(value))
  const others = placedOver(onTheLine(before, reach), along, line)
  const rows = Math.max(0, ...others.map((one) => one.row + 1))

  const said = inWords(plan)
  /* A limit is written under the line as it is over it, so an end says what the circle on it says. */
  const valueAt = (at: number) => reach.low + (reach.high - reach.low) * at
  const written = (at: number) => (timed ? inWords(valueAt(at)) : tickOf(race, valueAt(at)))
  const worth = pointsSaid(pointsOfPlan(race, plan), locale)

  return (
    <section className="profile__card event-plan" aria-labelledby={title}>
      <div className="event-page__box-head">
        <h2 className="profile__card-title" id={title}>
          {t('event.plan.title')}
        </h2>
        {choice || <b>{course.measure}</b>}
      </div>

      <p className="event-page__note">{t(timed ? 'event.plan.dragKilometres' : 'event.plan.dragTime')}</p>

      <p className="event-plan__out">
        <b>{said}</b> <span>{t('event.plan.brings')}</span> <b className="event-plan__points">{worth.value}</b>{' '}
        <span>{t('units.pointsWord', worth)}</span>
      </p>

      <div
        ref={axis}
        className="event-plan__axis"
        style={{ '--lane': colourOf(race), '--at': place(plan), '--rows': rows }}
      >
        <span className="event-plan__line" />
        {others.length > 0 && (
          <ul className="event-plan__others" aria-label={t('event.plan.before')}>
            {others.map(({ runner, at, row }) => (
              <li key={runner.memberNumber} className="event-plan__other" style={{ '--at': percent(at), '--row': row }}>
                {runner.member === undefined ? (
                  <span className="face-circle portrait" aria-hidden="true">
                    {runner.firstName.slice(0, 1)}
                    {runner.lastName.slice(0, 1)}
                  </span>
                ) : (
                  <Portrait competitor={facing(runner.member)} />
                )}
                <span className="event-plan__who">{`${runner.firstName} ${runner.lastName.slice(0, 1)}.`}</span>
                <span className="visually-hidden">{` ${inWords(runner.value)}`}</span>
              </li>
            ))}
          </ul>
        )}
        <input
          type="range"
          min={reach.low}
          max={reach.high}
          step={reach.step}
          value={turned(plan)}
          aria-label={t(timed ? 'event.plan.kilometresOn' : 'event.plan.timeOn', { race: course.label })}
          aria-valuetext={t('event.plan.value', { ...worth, plan: said, points: worth.value })}
          aria-describedby={hint}
          onChange={(event) => {
            setMoved(toStep(turned(Number(event.target.value)), reach.step))
            onMove()
          }}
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
        {ticksOn(line, timed, written).map((at) => (
          <span key={at} className="event-plan__tick" aria-hidden="true" style={{ '--at': place(valueAt(at)) }}>
            {written(at)}
          </span>
        ))}
      </div>

      {others.length > 0 && (
        <p className="event-page__note">{t(timed ? 'event.plan.paleKilometres' : 'event.plan.paleTime')}</p>
      )}

      <p id={hint} className="visually-hidden">
        {t(timed ? 'event.plan.hintKilometres' : 'event.plan.hintTime')}
      </p>
    </section>
  )
}

/** A time under the line, as short as it can be: hours and minutes on a course over 15 km. */
function tickOf(race: Race, value: number): string {
  if (race.distanceKm > 15) {
    return `${Math.floor(value / 3600)}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}`
  }

  return formatDuration(value)
}
