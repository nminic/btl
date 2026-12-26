import { useState, type ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import { useEditions } from '../../data/servedEditions'
import type { BtlEvent, Race } from '../../data/types'
import { dataOr, useCompetitors, useResults } from '../../data/useResource'
import { useI18n } from '../../i18n/useI18n'
import { useServerIsStillBeingAsked } from '../../session/useServerIsStillBeingAsked'
import { useSession } from '../../session/useSession'
import { CourseCard } from './CourseCard'
import { coursesAhead, openingCourse, type Course } from './courseChoice'
import { earlierRunnersOf, slowestBefore } from './earlierRunners'
import { expectedOn, hisRunsBefore, lastOnLimit } from './expected'
import { isGoing, type Going } from './GoingToEvent'
import { PlanCard } from './PlanCard'

/**
 * „STAZA" AND „KOLIKO BODOVA OČEKUJEŠ?", each with its own choice of course (owner, 26.12.2026: „Izbor dužine sa widgeta
 * levo ne treba da menja i desno, nego desno treba da ima svoj izbor dužine").
 *
 * Both open on the same course (`openingCourse`), and the reader's own choice in one of them wins over it in that one only.
 * The opening course can still move under him until he has made a choice, with a switch of „Idem" among the reasons. Moving
 * his circle is a choice of the plan's course as much as its button is, so neither takes the course and the time from under
 * him. An event the league does not score has no points to plan, and a course with no race ahead of it draws neither box.
 *
 * Who is reading is the server's to say, and after it who is going and the results a member's plan is worked out from. While
 * any of the three is on its way the two boxes keep their place and are not shown: shown before them, they would be taken
 * from under the reader, and his keyboard with them. The earlier runnings and the list of members are not waited for, so
 * the opening course and the circle can still move when those come. Results that cannot be read leave the plan as it is for
 * somebody without any.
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
  const asking = useServerIsStillBeingAsked()
  /* What was chosen is its reader's: another reader on the same page, after a sign out, begins with nothing chosen.
     Nobody becoming a member is not another reader: it is the server saying late who has been choosing all along. */
  const nothing = { reader: memberNumber, course: null, plan: null }
  const [picked, setPicked] = useState<{ reader: string | null; course: string | null; plan: string | null }>(nothing)

  if (picked.reader !== memberNumber) {
    setPicked(picked.reader === null ? { ...picked, reader: memberNumber } : nothing)
  }

  const setPickedCourse = (key: string) => setPicked((now) => ({ ...now, course: key }))
  const setPickedPlan = (key: string) => setPicked((now) => ({ ...now, plan: key }))
  /* Who ran it before is an addition to the two boxes, so neither waits for it nor says that it could not be read: the pale
     circles and the note about them are simply not there. */
  const editions = dataOr(useEditions(event.slug), [])
  const members = dataOr(useCompetitors(), [])
  const ofTheEvent = races.filter((race) => race.eventId === event.id)
  /* Read by the page already, for its head and its buttons (`EventDetail.tsx`), so nothing more is asked of the server. */
  const results = useResults()
  const before = (race: Race) => earlierRunnersOf(editions, event, race, ofTheEvent, members)
  const courses = coursesAhead(ofTheEvent, today, locale)
  const opening = openingCourse(
    courses,
    (race) => going !== null && isGoing(going, race.id, memberNumber),
    (race) => memberNumber !== null && before(race).some((one) => one.memberNumber === memberNumber),
  )
  const chosen = (picked: string | null) => courses.find((one) => one.key === picked) ?? opening
  const course = chosen(picked.course)
  const planned = chosen(picked.plan)
  const scored = event.kind !== 'unscored'
  const waiting =
    asking || (memberNumber !== null && (going?.state.status === 'loading' || (scored && results.status === 'loading')))

  if (course === undefined || planned === undefined) {
    return <div className="event-page__pair">{children}</div>
  }

  /* Each choice has its own name, so the two groups are told apart by whoever hears them. */
  const choiceOf = (label: string, value: Course, onChange: (key: string) => void) =>
    courses.length > 1 && (
      <Segmented
        fit
        even
        label={label}
        value={value.key}
        onChange={onChange}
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
    <div className={waiting ? 'event-page__pair event-page__pair--waiting' : 'event-page__pair'}>
      <CourseCard course={course} all={races} compared={scored} choice={choiceOf(t('event.course.choose'), course, setPickedCourse)} />
      {/* A plan is about its course and its reader: another of either is another plan and begins where that one opens. */}
      {scored && (
        <PlanCard
          key={`${planned.key}|${memberNumber}`}
          course={planned}
          choice={choiceOf(t('event.plan.choose'), planned, setPickedPlan)}
          before={before(planned.race)}
          slowest={slowestBefore(editions, event, planned.race, ofTheEvent)}
          expected={
            memberNumber === null
              ? null
              : expectedOn(planned.race, hisRunsBefore(dataOr(results, []), races, memberNumber, planned.race.date))
          }
          last={memberNumber === null ? null : lastOnLimit(dataOr(results, []), races, memberNumber, planned.race)}
          onMove={() => setPickedPlan(planned.key)}
        />
      )}
      {children}
    </div>
  )
}
