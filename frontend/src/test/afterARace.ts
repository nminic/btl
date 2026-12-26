import { screen } from '@testing-library/react'
import type { Competitor } from '../data/types'
import type { Role } from '../roles/context'
import { aRace, aResult, aRunner, anEvent } from './raceHistory'
import { renderAt } from './render'
import { listed } from './renderBox'
import { runsAtBothDoors, serverThat, type Asked } from './serverAnswers'
import { theSeasonsOpenAre } from './setup'

/**
 * AN EVENT THAT HAS BEEN RUN, with the runnings before and after it, for the cases about what its page draws.
 *
 * <p>No fact is the only one of its kind. The event has two races on two days, was run twice before and will be run again;
 * another event of the same year has runs of the same members that are better than all of these; the member who reads
 * (000002) is neither the first nor the last of any list, and 000005 is on no list of competitors.
 */
export const EVENT = anEvent(10, '2026-12-12', { copiedFrom: 9, city: 'Tivat' })
export const HALF = aRace(1, EVENT)
export const FULL = aRace(2, EVENT, { name: 'Bokeški maraton', date: '2026-12-13', distanceKm: 42.2, category: 'marathon', dots: ['marathon'] })
export const LAST_YEAR = anEvent(9, '2025-12-13', { copiedFrom: 8 })
export const FIRST = anEvent(8, '2024-12-14')
export const NEXT = anEvent(11, '2027-12-11', { copiedFrom: 10, name: 'Bokeški maraton 2027', city: 'Kotor' })
export const OTHER = anEvent(12, '2026-10-04', { name: 'Druga trka' })
const LAST_HALF = aRace(3, LAST_YEAR)
const FIRST_FULL = aRace(4, FIRST, { name: 'Bokeški maraton', distanceKm: 42.2, category: 'marathon' })
const OTHER_HALF = aRace(5, OTHER, { name: 'Polumaraton negde' })
const NEXT_HALF = aRace(6, NEXT)

export const EVENTS = [OTHER, FIRST, LAST_YEAR, EVENT, NEXT]
export const RACES = [OTHER_HALF, FIRST_FULL, LAST_HALF, HALF, FULL, NEXT_HALF]

export const EARLIER = [
  aResult(50, OTHER_HALF, OTHER, '000002', { seconds: 5000, points: 40 }),
  aResult(51, OTHER_HALF, OTHER, '000001', { seconds: 4900, points: 41 }),
  aResult(40, FIRST_FULL, FIRST, '000002', { seconds: 13_000, points: 20 }),
  aResult(41, FIRST_FULL, FIRST, '000001', { seconds: 12_900, points: 21 }),
  aResult(30, LAST_HALF, LAST_YEAR, '000002', { seconds: 6100, points: 14 }),
]

export const RUNS = [
  aResult(21, HALF, EVENT, '000001', { seconds: 5400, points: 18.5 }),
  aResult(22, HALF, EVENT, '000002', { seconds: 6000, points: 15.25 }),
  aResult(23, FULL, EVENT, '000003', { seconds: 14_400, points: 12 }),
  aResult(24, HALF, EVENT, '000005', { seconds: 7200, points: 9, runner: aRunner('Istekla', 'Član') }),
]

const answered = (of: unknown) =>
  new Response(JSON.stringify(of), { status: 200, headers: { 'content-type': 'application/json' } })

const servers: (() => void)[] = []

afterEach(() => {
  servers.splice(0).forEach((stop) => stop())
})

/**
 * Opens the page of the event, on 26 December unless the case names another day.
 *
 * @param write what a write is answered with; a deletion that is done also takes the run off the lists that are asked again
 */
export async function afterTheRace({
  event = EVENT,
  events = EVENTS,
  races = RACES,
  runs = RUNS,
  earlier = EARLIER,
  unscored = [],
  going = [],
  people = ['000001', '000002', '000003'].map((one) => listed(one)),
  as = 'visitor',
  me = null,
  today = '2026-12-26',
  locale = 'sr',
  answers = () => null,
  seasons = [2026],
  moderator,
}: {
  event?: typeof EVENT
  events?: (typeof EVENT)[]
  races?: (typeof HALF)[]
  runs?: typeof RUNS
  earlier?: typeof RUNS
  unscored?: typeof RUNS
  going?: { memberNumber: string; raceId: number }[]
  people?: Competitor[]
  as?: Role
  me?: string | null
  today?: string
  locale?: 'sr' | 'en'
  /** The seasons the server names open for a report: by default the year of the event, so that a member is offered the
   *  form on it (before 2027 the server names it to a tester alone, `reportingOpen.ts`). */
  seasons?: readonly number[]
  /** The rights of a moderator, for a case that opens the page as one. */
  moderator?: Parameters<typeof renderAt>[3]
  /** What the case answers before everything else. */
  answers?: (path: string, init: RequestInit | undefined) => Response | Promise<Response> | null
} = {}): Promise<{ asked: Asked[]; stop: () => void; router: ReturnType<typeof renderAt>['router'] }> {
  theSeasonsOpenAre(seasons)

  const doors: Record<string, unknown> = {
    '/api/events': events,
    '/api/races': races,
    '/api/competitors': people,
    '/api/attendance': going,
    '/api/comments': [],
  }
  const server = serverThat((path, init) => {
    const own = answers(path, init)

    if (own !== null || (init?.method ?? 'GET') !== 'GET') {
      return own
    }

    const door = path.replace(/\?lang=[a-z]+$/, '')

    return door in doors
      ? answered(doors[door])
      : (runsAtBothDoors(path, 'results', [...earlier, ...runs]) ?? runsAtBothDoors(path, 'unscored-results', unscored))
  })

  servers.push(server.stop)
  const { router } = renderAt(`/${locale}/kalendar/${event.slug}`, as, me, moderator, today)
  await screen.findByRole('heading', { level: 1, name: event.name })

  return { ...server, router }
}
