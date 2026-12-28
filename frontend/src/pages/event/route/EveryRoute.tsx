import { useMemo } from 'react'
import type { CourseLine, EventCourses } from '../../../data/courses'
import { formatDistance, formatNumber } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import type { Course } from '../courseChoice'
import { oneOf, pathOf, type XY } from './geometry'
import { AllRoutesMap, type Shown } from './RouteMap'
import { coloursOf, type Routed } from './routes'
import './Route.css'
import { useScreen } from './useScreen'

const MINI = { width: 300, height: 41 }

/**
 * „SVE STAZE": every course of the event on one map and under one another in one scale, so that they are compared at a
 * glance (the approved draft). Each is the way to its own.
 */
export function EveryRoute({ routed, map, onOpen }: { routed: readonly Routed[]; map: EventCourses['map']; onOpen: (key: string) => void }) {
  const { locale, t } = useI18n()
  const narrow = useScreen() === 'phone'
  const shown = useMemo((): Shown[] => {
    const colours = coloursOf(routed.map((one) => one.course))

    return routed.map(({ course, line }, at) => ({ line, colour: oneOf(colours, at), short: shortOf(course, line, locale) }))
  }, [routed, locale])
  const lengths = routed.map(lengthOf)
  const longest = Math.max(...routed.map((one) => one.line.lengthKm))
  const heights = routed.flatMap(({ line }) => (line.heights ? line.line.map((place) => place.ele) : []))
  const low = Math.min(...heights)
  const rise = Math.max(Math.max(...heights) - low, 100)

  return (
    <>
      <p className="event-course__what route-what">
        <b>{t('event.route.many', { count: routed.length, figure: formatNumber(routed.length, locale) })}</b>
        <span className="route-what__name">
          {t('event.route.fromTo', { from: formatNumber(Math.min(...lengths), locale, 1), to: formatDistance(Math.max(...lengths), locale, 1) })}
        </span>
      </p>

      <div className="route">
        <AllRoutesMap shown={shown} maps={map.all} places={map.places} label={t('event.route.allOnOneMap')} narrow={narrow} />
        <div className="route__side">
          <p className="route-together">{t('event.route.beside')}</p>
          <ol className="route-points route-points--all">
            {routed.map(({ course, line }, at) => {
              const ground = line.line.map(({ km, ele }): XY => [(km / longest) * MINI.width, MINI.height - 1 - ((ele - low) / rise) * (MINI.height - 3)])

              return (
                <li key={course.key} style={{ '--lane': oneOf(shown, at).colour }}>
                  <button type="button" className="route-points__one" onClick={() => onOpen(course.key)}>
                    <i className="route-points__colour" aria-hidden="true" />
                    <span>{course.name || course.measure}</span>
                    <span className="route-points__km">
                      {formatNumber(oneOf(lengths, at), locale, 1)} <small>km</small>
                    </span>
                    {line.heights && (
                      <svg className="route-points__mini" viewBox={`0 0 ${MINI.width} ${MINI.height}`} preserveAspectRatio="none" aria-hidden="true">
                        <path d={`${pathOf([[0, MINI.height], ...ground, [(line.lengthKm / longest) * MINI.width, MINI.height]])}Z`} />
                        <path d={pathOf(ground)} />
                      </svg>
                    )}
                  </button>
                </li>
              )
            })}
          </ol>
          {map.all === null && map.state === 'preparing' && <p className="route-note">{t('event.route.preparing')}</p>}
          <p className="route-note">{t('event.route.openOne')}</p>
        </div>
      </div>
    </>
  )
}

/** What a course is called on the map of them all: its figure, or its limit where the length is not fixed. */
const shortOf = (course: Course, line: CourseLine, locale: string): string =>
  course.race.kind === 'time' ? course.measure : formatNumber(lengthOf({ course, line }), locale, 1)

/** How long a race is said to be: what is entered for it, and what the course measures only where it has no length of its own.
 *  The two differ where the file is more than two in a hundred off, and the measures of a race are never read from its course. */
const lengthOf = ({ course: { race }, line }: Routed): number => (race.distanceKm > 0 ? race.distanceKm : line.lengthKm)
