import { useId, type ReactNode } from 'react'
import { raceKind } from '../../data/raceKind'
import type { Race } from '../../data/types'
import { formatElevation, formatLimit, formatNumber } from '../../i18n/format'
import { Sentence } from '../../i18n/Sentence'
import { useI18n } from '../../i18n/useI18n'
import type { Course } from './courseChoice'
import { floorsOf, hasAClimb, hillinessOf, lapsOf, stairsOf } from './courseFigures'

/**
 * „STAZA": what one course is like, told by something everybody knows (owner, 25.12.2026, the approved draft). A climb is
 * floors of a building; a course with no climb entered is laps of an athletics track, and a timed race is that track with
 * no number of laps.
 */
export function CourseCard({
  course,
  all,
  compared,
  choice,
}: {
  course: Course
  all: readonly Race[]
  /** Whether the course is set against the others of its length: those of a swim or a ride are not the league's. */
  compared: boolean
  choice: ReactNode
}) {
  const { t } = useI18n()
  const title = useId()

  return (
    <section className="profile__card event-course" aria-labelledby={title}>
      <div className="event-page__box-head">
        <h2 className="profile__card-title" id={title}>
          {t('event.course.title')}
        </h2>
        {choice}
      </div>

      <p className="event-course__what">
        <b>{course.measure}</b> <span>{course.name}</span>
      </p>

      {hasAClimb(course.race) ? (
        <Climb race={course.race} hilliness={compared ? hillinessOf(course.race, all) : null} />
      ) : (
        <Track race={course.race} />
      )}
    </section>
  )
}

function Climb({ race, hilliness }: { race: Race; hilliness: number | null }) {
  const { locale, t } = useI18n()
  const floors = floorsOf(race)

  return (
    <>
      <div className="event-course__stairs" aria-hidden="true">
        {stairsOf(floors).map((height) => (
          <i key={height} style={{ '--height': `${height}%` }} />
        ))}
      </div>

      <p className="event-course__words">
        <Sentence text={t('event.course.climb', { count: floors, floors: formatNumber(floors, locale) })} slot="ascent">
          <b>{formatElevation(race.ascentM, locale)}</b>
        </Sentence>
      </p>

      {hilliness !== null && (
        <div className="event-course__scale">
          <div
            className="event-course__bar"
            role="img"
            aria-label={t('event.course.scale', { percent: hilliness })}
            style={{ '--at': `${hilliness}%` }}
          />
          <div className="event-course__ends" aria-hidden="true">
            <span>{t('event.course.flatter')}</span>
            <span>{t('event.course.hillier')}</span>
          </div>
        </div>
      )}
    </>
  )
}

/** The lanes of the track, from the outer edge in. */
const LANES = [0, 1, 2, 3, 4]

function Track({ race }: { race: Race }) {
  const { locale, t } = useI18n()
  const hours = race.limitSeconds / 3600
  const laps = lapsOf(race)

  return (
    <>
      <svg className="event-course__track" viewBox="8 8 304 134" preserveAspectRatio="xMinYMid" aria-hidden="true">
        {LANES.map((lane) => (
          <rect
            key={lane}
            x={8 + lane * 8}
            y={8 + lane * 8}
            width={304 - lane * 16}
            height={134 - lane * 16}
            rx={67 - lane * 8}
          />
        ))}
        <path d="M160 110V142" />
        <circle cx="132" cy="126" r="8" />
      </svg>

      <p className="event-course__words">
        {raceKind(race.kind) === 'time' ? (
          <Sentence text={t('event.course.limit')} slot="limit">
            <b>{Number.isInteger(hours) ? t('event.course.hours', { count: hours }) : formatLimit(race.limitSeconds)}</b>
          </Sentence>
        ) : (
          <Sentence text={t('event.course.laps', { count: laps })} slot="laps">
            <b>{formatNumber(laps, locale, Number.isInteger(laps) ? 0 : 1)}</b>
          </Sentence>
        )}
      </p>
    </>
  )
}
