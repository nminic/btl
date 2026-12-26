import { useState, type ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import { useEditions } from '../../data/servedEditions'
import type { BtlEvent, Race } from '../../data/types'
import { dataOr, useCompetitors } from '../../data/useResource'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { CourseCard } from './CourseCard'
import { coursesAhead, openingCourse } from './courseChoice'
import { earlierRunnersOf, slowestBefore } from './earlierRunners'
import { isGoing, type Going } from './GoingToEvent'
import { PlanCard } from './PlanCard'

/**
 * „STAZA" AND „KOLIKO BI TI DONELA?", which speak of ONE course: the choice stands in the first of them and the second
 * follows it (the approved draft, 26.12.2026).
 *
 * The reader's own choice wins over the one the page opens on, which can still move under him until he has made one: who is
 * going, and who ran it before, are read after the races are. Moving his circle is a choice of its course as much as the
 * button is, so neither a switch of „Idem" nor an answer that comes late takes the course and the time from under him. An event the league does not score has no points to plan, and a course with no race
 * ahead of it draws neither box.
 */
export function RacesAhead({
  event,
  races,
  today,
  going,
  children,
}: {
  event: BtlEvent
  /** Every race on the portal: the course is measured against the others of its length. */
  races: Race[]
  today: string
  going: Going | null
  /** What else stands in the same rows of two. */
  children: ReactNode
}) {
  const { locale, t } = useI18n()
  const { memberNumber } = useSession()
  const [picked, setPicked] = useState<string | null>(null)
  /* Who ran it before is an addition to the two boxes, so neither waits for it nor says that it could not be read: the pale
     circles and the note about them are simply not there. */
  const editions = dataOr(useEditions(event.slug), [])
  const members = dataOr(useCompetitors(), [])
  const before = (race: Race) => earlierRunnersOf(editions, event, race, members)
  const courses = coursesAhead(
    races.filter((race) => race.eventId === event.id),
    today,
    locale,
  )
  const course =
    courses.find((one) => one.key === picked) ??
    openingCourse(
      courses,
      (race) => going !== null && isGoing(going, race.id, memberNumber),
      (race) => memberNumber !== null && before(race).some((one) => one.memberNumber === memberNumber),
    )
  const scored = event.kind !== 'unscored'

  if (course === undefined) {
    return <div className="event-page__pair">{children}</div>
  }

  const choice = courses.length > 1 && (
    <Segmented
      fit
      label={t('event.course.choose')}
      value={course.key}
      onChange={setPicked}
      options={courses.map((one) => ({
        key: one.key,
        content: (
          <>
            <span aria-hidden="true">{one.short}</span>
            <span className="visually-hidden">{one.label}</span>
          </>
        ),
      }))}
    />
  )

  return (
    <div className="event-page__pair">
      <CourseCard course={course} all={races} compared={scored} choice={choice} />
      {/* A plan is about its course, so another course is another plan and begins where that one opens. */}
      {scored && (
        <PlanCard
          key={course.key}
          course={course}
          several={courses.length > 1}
          before={before(course.race)}
          slowest={slowestBefore(editions, event, course.race)}
          onMove={() => setPicked(course.key)}
        />
      )}
      {children}
    </div>
  )
}
