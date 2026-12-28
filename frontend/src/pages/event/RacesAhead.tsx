import { useState, type ReactNode } from 'react'
import { useEditions } from '../../data/servedEditions'
import type { BtlEvent, Race } from '../../data/types'
import { dataOr, useCompetitors, useResults } from '../../data/useResource'
import { useI18n } from '../../i18n/useI18n'
import { useServerIsStillBeingAsked } from '../../session/useServerIsStillBeingAsked'
import { useSession } from '../../session/useSession'
import { ChooseCourse } from './ChooseCourse'
import { coursesAhead, coursesToShow, EVERY_COURSE, openingCourse, type Course } from './courseChoice'
import { earlierRunnersOf, slowestBefore } from './earlierRunners'
import { expectedOn, hisRunsBefore, lastOnLimit } from './expected'
import { isGoing, type Going } from './GoingToEvent'
import { PlanCard } from './PlanCard'
import { RouteCard } from './route/RouteCard'
import { routedOf, useRoutes, type Routes } from './route/routes'

const classes = (...names: (string | false)[]) => names.filter(Boolean).join(' ')

/**
 * WHAT THE BOX „STAZA" OPENS ON. The race the reader says he is going to, with a map or without one, since he chose it.
 * Where he said nothing, it is chosen as the plan's course is (`openingCourse`) but among the courses that have a map,
 * those still ahead before the others: a box opened on a course without one hides that the event has maps at all.
 */
function openingOfTheBox(
  shown: readonly Course[],
  ahead: readonly Course[],
  goingTo: (race: Race) => boolean,
  ranBefore: (race: Race) => boolean,
  routes: Routes,
): Course | undefined {
  const his = openingCourse(ahead.filter((one) => one.races.some(goingTo)), goingTo, ranBefore)

  if (his !== undefined) {
    return shown.find((one) => one.races.some((race) => his.races.includes(race) && goingTo(race)))
  }

  const mapped = routedOf(shown, routes).map((one) => one.course)
  const soon = mapped.filter((one) => one.races.some((race) => ahead.some((other) => other.races.includes(race))))
  const among = [soon, mapped, shown].find((list) => list.length > 0) ?? shown

  return openingCourse(among, () => false, ranBefore)
}

/**
 * „STAZA" AND „KOLIKO BODOVA OČEKUJEŠ?", each with its own choice of course (owner, 26.12.2026: „Izbor dužine sa widgeta
 * levo ne treba da menja i desno, nego desno treba da ima svoj izbor dužine").
 *
 * Both open on the same course (`openingCourse`), and the reader's own choice in one of them wins over it in that one only.
 * The opening course can still move under him until he has made a choice, with a switch of „Idem" among the reasons. Moving
 * his circle is a choice of the plan's course as much as its button is, so neither takes the course and the time from under
 * him. An event the league does not score has no points to plan, and a course with no race ahead of it draws neither box.
 *
 * WHERE A COURSE HAS A MAP the box „Staza" has the whole row, for every course of the event, so that nothing moves as the
 * reader goes from one to another (owner, 27.12.2026). It then also holds the courses with a map that nobody has ahead of
 * him, and all of them together where there are two or more. An event without a single map is as it was.
 *
 * Who is reading is the server's to say, and after it who is going and the results a member's plan is worked out from; and
 * whether there is a map, on which the size of the box depends. While any of these is on its way the two boxes keep their place and are not shown: shown before them, they would be taken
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
  const { routes, awaited } = useRoutes(event.slug)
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
  const goingTo = (race: Race) => going !== null && isGoing(going, race.id, memberNumber)
  const ranBefore = (race: Race) => memberNumber !== null && before(race).some((one) => one.memberNumber === memberNumber)
  const opening = openingCourse(courses, goingTo, ranBefore)
  const shown = coursesToShow(ofTheEvent, today, locale, routes.wayOf)
  const course = shown.find((one) => one.key === picked.course) ?? openingOfTheBox(shown, courses, goingTo, ranBefore, routes)
  const planned = courses.find((one) => one.key === picked.plan) ?? opening
  const scored = event.kind !== 'unscored'
  const waiting =
    asking || awaited || (memberNumber !== null && (going?.state.status === 'loading' || (scored && results.status === 'loading')))

  if (course === undefined) {
    return <div className="event-page__pair">{children}</div>
  }

  return (
    <div className={classes('event-page__pair', !routes.none && 'event-page__pair--route', waiting && 'event-page__pair--waiting')}>
      <RouteCard
        courses={shown}
        chosen={picked.course === EVERY_COURSE ? null : course}
        all={races}
        compared={scored}
        routes={routes}
        onChange={setPickedCourse}
      />
      {/* A plan is about its course and its reader: another of either is another plan and begins where that one opens. */}
      {scored && planned !== undefined && (
        <PlanCard
          key={`${planned.key}|${memberNumber}`}
          course={planned}
          choice={
            courses.length > 1 && (
              <ChooseCourse label={t('event.plan.choose')} courses={courses} value={planned.key} onChange={setPickedPlan} />
            )
          }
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
