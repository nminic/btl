import { pointKind, type PointKind } from '../../data/courses'

/** Where the course of one race is sent, read, told what its points are, and taken down. */
export const theCourseOf = (raceId: string): string => `/api/races/${raceId}/course`

/** What is said of a course that was taken all the same: it is not as long, or does not climb or drop as much, as was
 *  entered for the race, or the file does not know its heights. */
const WARNINGS = ['theLengthDiffers', 'theAscentDiffers', 'theCourseHasNoHeights'] as const

type Warning = (typeof WARNINGS)[number]

const MAP_STATES = ['preparing', 'ready', 'failed'] as const

type Measures = { km: number | null; ascentM: number | null; descentM: number | null }

export type AdminPoint = { id: number; name: string; kind: PointKind; km: number }

/** The course of a race as the administration reads it: what the file says beside what was entered. */
export type RaceCourseRead = {
  fileName: string
  fileBytes: number
  measured: Measures
  entered: Measures
  warnings: Warning[]
  mapState: (typeof MAP_STATES)[number]
  points: AdminPoint[]
}

const of = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null ? Reflect.get(body, name) : undefined

const numberOf = (body: unknown, name: string): number | null => {
  const value = of(body, name)

  return typeof value === 'number' ? value : null
}

const listOf = (body: unknown, name: string): unknown[] => {
  const value = of(body, name)

  return Array.isArray(value) ? value : []
}

const measuresIn = (body: unknown): Measures => ({ km: numberOf(body, 'km'), ascentM: numberOf(body, 'ascentM'), descentM: numberOf(body, 'descentM') })

function pointIn(body: unknown): AdminPoint[] {
  const [id, km] = [numberOf(body, 'id'), numberOf(body, 'km')]

  return id === null || km === null ? [] : [{ id, km, kind: pointKind(of(body, 'kind')), name: String(of(body, 'name') ?? '') }]
}

/** What the three routes answer (ADL A14: off the wire a body is looked at and never asserted), or null for a body that is
 *  not a course. */
export function raceCourseIn(body: unknown): RaceCourseRead | null {
  const [fileName, fileBytes] = [of(body, 'fileName'), numberOf(body, 'fileBytes')]
  const mapState = MAP_STATES.find((one) => one === of(body, 'mapState'))

  if (typeof fileName !== 'string' || fileBytes === null || mapState === undefined) {
    return null
  }

  return {
    fileName,
    fileBytes,
    measured: measuresIn(of(body, 'measured')),
    entered: measuresIn(of(body, 'entered')),
    warnings: WARNINGS.filter((one) => listOf(body, 'warnings').includes(one)),
    mapState,
    points: listOf(body, 'points').flatMap(pointIn),
  }
}

/** The course as it stands: `null` where the race has none, which the route answers 200 with `noCourse`, and `'unread'`
 *  where it is not known, a race that is gone among them. */
export async function readTheCourseOf(raceId: string): Promise<RaceCourseRead | null | 'unread'> {
  try {
    const answer = await fetch(theCourseOf(raceId))

    if (!answer.ok) {
      return 'unread'
    }

    const body: unknown = await answer.json()

    return of(body, 'noCourse') === true ? null : (raceCourseIn(body) ?? 'unread')
  } catch {
    return 'unread'
  }
}

/** What `CourseWriteApi` refuses a file for. */
export const WHEN_SENDING_A_COURSE: Record<string, string> = {
  theFormIsNotComplete: 'raceCourse.refused.theFormIsNotComplete',
  theCourseIsTooBig: 'raceCourse.refused.theCourseIsTooBig',
  thisIsNotACourse: 'raceCourse.refused.thisIsNotACourse',
  theCourseHasNoTrack: 'raceCourse.refused.theCourseHasNoTrack',
  theCourseHasMoreThanOneTrack: 'raceCourse.refused.theCourseHasMoreThanOneTrack',
  theCourseHasTooManyPoints: 'raceCourse.refused.theCourseHasTooManyPoints',
  theCourseIsOffTheMap: 'raceCourse.refused.theCourseIsOffTheMap',
  thePointsAreNotOfThisCourse: 'raceCourse.refused.thePointsAreNotOfThisCourse',
  theKindIsNotKnown: 'raceCourse.refused.thePointsAreNotOfThisCourse',
}

/** A file over the bound of a whole message never reaches the route: it is answered 413 with no body. */
export const TOO_BIG_TO_ARRIVE: Record<number, string> = { 413: 'raceCourse.refused.theCourseIsTooBig' }
