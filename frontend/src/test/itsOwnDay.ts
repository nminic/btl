import { onTestFinished } from 'vitest'
import { clearResourceCache, loadResource } from '../data/client'
import type { BtlEvent, Race } from '../data/types'
import { shiftDate } from '../forms/dateField'
import { must } from './at'
import { serverThat } from './serverAnswers'

/*
 * The sample holds results of the events it holds, and once a run of the last day of an event is in, its page is the one
 * after it (`data/eventDays.ts`). A case about the page of the day says here which of the two it means.
 */

/** The day of an event before any run is in. */
export function beforeAnyRunIsIn(): void {
  /* A page drawn earlier in the same case has read them already. */
  clearResourceCache('results')
  onTestFinished(serverThat((path) => (path === '/api/results' ? Response.json([]) : null)).stop)
}

/** The event runs on for one more day, with one more race on it, so the runs that are in do not end it. */
export async function withASecondDay(slug: string): Promise<void> {
  const event = must(
    (await loadResource<BtlEvent[]>('events')).find((one) => one.slug === slug),
    slug,
  )
  const races = await loadResource<Race[]>('races')
  const first = must(
    races.find((one) => one.eventId === event.id),
    'a race of it',
  )
  const second = { ...first, id: 900_000, date: shiftDate(first.date, 1) }

  /* Read above to build the second day, so read again by the page. */
  clearResourceCache('races')

  onTestFinished(
    serverThat((path, init) =>
      path === '/api/races' && (init?.method ?? 'GET') === 'GET' ? Response.json([...races, second]) : null,
    ).stop,
  )
}
