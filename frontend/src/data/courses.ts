import { COURSES_DOOR } from './client'
import { useResource, type ResourceState } from './useResource'

/** One picture under a course and where its edges lie, in degrees (`GET /api/events/{slug}/courses`, the contract of the
 *  27.12.2026). `width` and `height` are how large it is drawn; the picture itself is twice as fine. */
export type MapFrame = {
  url: string
  width: number
  height: number
  west: number
  north: number
  east: number
  south: number
  metersPerPixel: number
}

/** The two of them, for a wide screen and for a telephone. */
export type MapFrames = { wide: MapFrame; narrow: MapFrame }

/** What a point beside a course is: a station with food and drink, a control, or something else that is only named. */
export const POINT_KINDS = ['aid', 'control', 'other'] as const

export type PointKind = (typeof POINT_KINDS)[number]

/** The kind something says it is, and one that is only named where it says none of the three. */
export const pointKind = (value: unknown): PointKind => POINT_KINDS.find((one) => one === value) ?? 'other'

/** A point of a course, in the order they are met. The name is as the organiser wrote it, and is
 *  never empty; a marathon in the hills may have a hundred of them. */
export type CoursePoint = { id: number; name: string; kind: PointKind; km: number; lat: number; lon: number }

export type MapPlace = {
  name: string
  kind: 'town' | 'village' | 'peak' | 'suburb' | 'hamlet' | 'locality'
  lat: number
  lon: number
  ele: number | null
}

type CourseAsServed = {
  raceId: number
  lengthKm: number
  /** Four lists of one length; the first of each is a value and every next one the difference from the one before. The
   *  heights are null where the file does not know them for the whole of the course. */
  line: { lat: number[]; lon: number[]; ele: number[] | null; m: number[] }
  points: CoursePoint[]
  climb: { gainM: number; fromKm: number; toKm: number } | null
  apartM: number
  maps: MapFrames | null
  file: { url: string; bytes: number }
}

export type EventCourses = {
  map: {
    state: 'none' | 'preparing' | 'ready' | 'failed'
    all: MapFrames | null
    /** What the places round the courses are called, the most important first. */
    places: MapPlace[]
  }
  courses: CourseAsServed[]
}

/** One place of a line: where it is, how high, and how far from the start along it. */
export type LinePoint = { lat: number; lon: number; ele: number; km: number }

/** The course of one race as the screen draws it. Where its heights are not known (`heights`) nothing is drawn or said of
 *  them, and the `ele` of every place is 0 and read by nobody. */
export type CourseLine = Omit<CourseAsServed, 'line'> & { line: LinePoint[]; heights: boolean }

/** What a list of differences adds up to, place by place. */
function added(differences: readonly number[]): number[] {
  let sum = 0

  return differences.map((one) => (sum += one))
}

/** The hundred thousandths of a degree a line is served in. */
const A_DEGREE = 100000

export function lineOf({ line, ...course }: CourseAsServed): CourseLine {
  const [lat, lon, ele, m] = [added(line.lat), added(line.lon), added(line.ele ?? []), added(line.m)]

  return {
    ...course,
    heights: line.ele !== null,
    line: m.map((metres, at) => ({
      lat: Number(lat[at]) / A_DEGREE,
      lon: Number(lon[at]) / A_DEGREE,
      ele: ele[at] ?? 0,
      km: metres / 1000,
    })),
  }
}

/**
 * THE COURSES OF THE RACES OF AN EVENT, with their maps (owner, 27.12.2026, PDL „Staze trka sa kartom i visinskim profilom
 * dolaze na stranu događaja"): only the races that have one, in the order of the races. Nothing about a race is read off
 * its course: the length, the climb and the points are those of the race.
 */
export const useCourses = (slug: string): ResourceState<EventCourses> =>
  useResource<EventCourses>(COURSES_DOOR, { event: slug })
