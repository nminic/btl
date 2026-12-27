import { useState } from 'react'
import type { EventCourses } from '../../../data/courses'
import type { BtlEvent, Race } from '../../../data/types'
import type { Settled } from '../../../data/useResource'
import { useI18n } from '../../../i18n/useI18n'
import { coursesToShow, EVERY_COURSE, openingCourse } from '../courseChoice'
import { RouteCard } from './RouteCard'
import { useRoutesOf } from './routes'

/** No race of an event that has been run is ahead of anybody. */
const AFTER_EVERYTHING = '9999-12-31'

/**
 * THE COURSES OF AN EVENT THAT HAS BEEN RUN, only those with a map: whoever ran one looks at it again, and whoever thinks of
 * the next time looks at it for the first. It opens on the race the reader ran.
 */
export function RoutesRun({ event, races, read, ran }: { event: BtlEvent; races: Race[]; read: Settled<EventCourses>; ran: (race: Race) => boolean }) {
  const { locale } = useI18n()
  const routes = useRoutesOf(read)
  const [picked, setPicked] = useState<string | null>(null)

  if (routes.none) {
    return null
  }

  const courses = coursesToShow(
    races.filter((race) => race.eventId === event.id),
    AFTER_EVERYTHING,
    locale,
    (race) => routes.of(race) !== undefined,
  )
  const chosen = courses.find((one) => one.key === picked) ?? openingCourse(courses, () => false, ran)

  return (
    <RouteCard
      courses={courses}
      chosen={picked === EVERY_COURSE ? null : chosen}
      all={races}
      compared={event.kind !== 'unscored'}
      routes={routes}
      onChange={setPicked}
    />
  )
}
