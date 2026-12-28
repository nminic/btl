import { useMemo } from 'react'
import { lineOf, useCourses, type CourseLine, type EventCourses } from '../../../data/courses'
import type { Race } from '../../../data/types'
import type { ResourceState, Settled } from '../../../data/useResource'
import { colourOf, type Course } from '../courseChoice'
import { oneOf } from './geometry'

/** A course and its line. */
export type Routed = { course: Course; line: CourseLine }

/** What a colour is where the races before this one have taken it, since colour is by length and an event may have three
 *  short races: lighter, then of another hue, then that one lighter. */
const AGAIN = [
  (colour: string) => colour,
  (colour: string) => `color-mix(in srgb, ${colour} 50%, white)`,
  (colour: string) => `oklch(from ${colour} l c calc(h - 50))`,
  (colour: string) => `color-mix(in srgb, oklch(from ${colour} l c calc(h - 50)) 50%, white)`,
] as const

export function coloursOf(courses: readonly Course[]): string[] {
  const own = courses.map((one) => colourOf(one.race))

  return own.map((colour, at) => {
    const before = own.slice(0, at).filter((one) => one === colour).length

    return oneOf(AGAIN, before % AGAIN.length)(colour)
  })
}

/** The courses of an event that have a map, ready to be drawn. */
export type Routes = {
  map: EventCourses['map']
  of: (race: Race) => CourseLine | undefined
  /** What tells the way of a race from every other: its line, its heights and its points, as they are drawn. */
  wayOf: (race: Race) => string | undefined
  /** Every course but the one. */
  others: (line: CourseLine) => readonly CourseLine[]
  none: boolean
}

const NO_MAP: EventCourses = { map: { state: 'none', all: null, places: [] }, courses: [] }

function routesOf({ map, courses }: EventCourses): Routes {
  const lines = courses.map(lineOf)
  const byRace = new Map(lines.map((one) => [one.raceId, one]))

  const ways = new Map(
    lines.map(({ raceId, heights, line, points }) => [
      raceId,
      /* The number of a point is its own with every race, so it is no part of the way. */
      JSON.stringify([heights, line, points.map(({ name, kind, km, lat, lon }) => [name, kind, km, lat, lon])]),
    ]),
  )

  return {
    map,
    of: (race) => byRace.get(race.id),
    wayOf: (race) => ways.get(race.id),
    others: (line) => lines.filter((other) => other !== line),
    none: lines.length === 0,
  }
}

/** The courses as they were read, and none where they were not: a course that cannot be read is told as it was before it had
 *  a map, and nothing is said of it. */
export function useRoutesOf(read: Settled<EventCourses> | ResourceState<EventCourses>): Routes {
  const served = read.status === 'ready' ? read.data : NO_MAP

  return useMemo(() => routesOf(served), [served])
}

/** The courses of an event, and whether they are still on their way. */
export function useRoutes(slug: string): { routes: Routes; awaited: boolean } {
  const read = useCourses(slug)

  return { routes: useRoutesOf(read), awaited: read.status === 'loading' }
}

/** Two races over one course have one map: that of the first of them it was entered for. */
export const lineOver = (course: Course, routes: Routes): CourseLine | undefined =>
  course.races.map(routes.of).find((one) => one !== undefined)

export const routedOf = (courses: readonly Course[], routes: Routes): Routed[] =>
  courses.flatMap((course) => {
    const line = lineOver(course, routes)

    return line === undefined ? [] : [{ course, line }]
  })

/** The start and the finish of a course are one place up to this many metres from each other. */
const ONE_PLACE_M = 200

export const isALoop = (line: CourseLine): boolean => line.apartM <= ONE_PLACE_M
