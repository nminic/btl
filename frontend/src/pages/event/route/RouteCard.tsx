import { CourseCard } from '../CourseCard'
import { ChooseCourse } from '../ChooseCourse'
import { EVERY_COURSE, type Course } from '../courseChoice'
import type { Race } from '../../../data/types'
import { useI18n } from '../../../i18n/useI18n'
import { EveryRoute } from './EveryRoute'
import { RouteOfARace } from './RouteOfARace'
import { lineOver, routedOf, type Routes } from './routes'

/**
 * „STAZA" WITH ITS CHOICE: the map and the heights of the course that is chosen where it has them (owner, 27.12.2026), what
 * is worked out from its figures where it has not, and every course on one map where two or more have one.
 */
export function RouteCard({
  courses,
  chosen,
  all,
  compared,
  routes,
  onChange,
}: {
  courses: readonly Course[]
  /** The course, or null for all of them together; the first where there is neither. */
  chosen: Course | null | undefined
  /** Every race on the portal. */
  all: readonly Race[]
  compared: boolean
  routes: Routes
  onChange: (key: string) => void
}) {
  const { t } = useI18n()
  const [first] = courses
  const routed = routedOf(courses, routes)
  const course = chosen ?? first
  const together = chosen === null && routed.length > 1

  if (course === undefined) {
    return null
  }

  const line = lineOver(course, routes)

  return (
    <CourseCard
      course={course}
      all={all}
      compared={compared}
      choice={
        <ChooseCourse
          label={t('event.course.choose')}
          courses={courses}
          value={together ? EVERY_COURSE : course.key}
          onChange={onChange}
          every={routed.length > 1}
        />
      }
      route={
        together ? (
          <EveryRoute routed={routed} map={routes.map} onOpen={onChange} />
        ) : line === undefined ? undefined : (
          <RouteOfARace key={line.raceId} course={course} line={line} others={routes.others(line)} map={routes.map} />
        )
      }
    />
  )
}
