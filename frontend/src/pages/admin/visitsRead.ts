import { useCallback } from 'react'
import { isFlag, isListOf, isNullOr, isNumber, isOneOf, isRecordOf, isText, readAs, type Of } from '../../data/shape'
import type { ResourceState } from '../../data/useResource'
import { useHeldRead } from '../member/useHeldRead'
import type { Period } from './visitsReckoned'

/**
 * WHAT `GET /api/visits` ANSWERS WITH (`VisitsApi.Visits`), and what `PUT /api/visits/posts/{post}` takes.
 *
 * <p>Written against one file both sides read (`visitsOnTheWire.json`): `VisitsApiTest` holds that the route answers with
 * the fields of that file and no others, and `adminVisits.test.tsx` that this shape takes it.
 */
const totals = isRecordOf({
  visits: isNumber,
  opened: isNumber,
  onPhone: isNumber,
  onePage: isNumber,
  registrations: isNumber,
  registrationsFromAKnownVisit: isNumber,
})

const ofADay = isRecordOf({ visits: isNumber, opened: isNumber })
const kind = isRecordOf({ visits: isNumber, opened: isNumber, onePage: isNumber })

export const SOURCES = ['facebook', 'search', 'direct', 'site'] as const

export const isVisits = isRecordOf({
  counting: isFlag,
  since: isNullOr(isText),
  from: isText,
  to: isText,
  today: isNumber,
  totals,
  compared: isNullOr(isRecordOf({ days: isNumber, visits: isNumber, before: isNumber })),
  signedIn: kind,
  signedOut: kind,
  days: isListOf(
    isRecordOf({ day: isText, visits: isNumber, facebook: isNumber, signedIn: ofADay, signedOut: ofADay }),
  ),
  posts: isListOf(
    isRecordOf({ post: isText, day: isText, name: isNullOr(isText), visits: isNumber, registrations: isNumber }),
  ),
  pages: isListOf(isRecordOf({ page: isText, opened: isNumber, started: isNumber, left: isNumber })),
  sources: isListOf(
    isRecordOf({ source: isOneOf(SOURCES), visits: isNumber, onePage: isNumber, registrations: isNumber }),
  ),
  registrationsFromElsewhere: isNumber,
  registration: isRecordOf({ visits: isNumber, openedTheForm: isNumber, sent: isNumber }),
  daysOfTheWeek: isListOf(isNumber),
  hours: isListOf(isRecordOf({ weekday: isNumber, hour: isNumber, visits: isNumber })),
})

export type Visits = Of<typeof isVisits>
export type VisitDay = Visits['days'][number]
export type VisitPost = Visits['posts'][number]

/**
 * The visits of one period, read again when the period changes and when `version` does, which is what a name written on
 * the screen moves.
 */
export function useVisits({ from, to }: Period, version: number): ResourceState<Visits> {
  const read = useCallback(() => readAs(`/api/visits?from=${from}&to=${to}`, isVisits), [from, to])

  return useHeldRead(read, `${from} ${to} ${String(version)}`, 'The visits could not be read')
}

/** Where the name of one post is written; an empty one takes the name away. */
export const theNameOf = (post: string): string => `/api/visits/posts/${encodeURIComponent(post)}`

/** The longest name the route takes, in characters (`VisitsApi.LONGEST_NAME`). */
export const LONGEST_NAME = 80

/** What `VisitsApi` can say of a name (`refusals.test.ts` holds the list). Its other reason is of a period that is none, and
 *  the periods here are reckoned by the portal. */
export const WHEN_NAMING_A_POST: Record<string, string> = {
  theNameIsTooLong: 'visits.posts.refused.tooLong',
}
