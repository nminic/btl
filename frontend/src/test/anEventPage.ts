import { screen } from '@testing-library/react'
import type { EventCourses } from '../data/courses'
import type { Attending, BtlEvent, Competitor, Race, Result } from '../data/types'
import type { Role } from '../roles/context'
import { editionsFrom } from './editionsFrom'
import { renderAt } from './render'
import { serverThat } from './serverAnswers'

/** The event a case about its page opens: another one stands before it and one after it, so what is read off the list is
 *  never the only one of its kind. */
export function anEvent(over: Partial<BtlEvent> = {}): BtlEvent {
  return {
    id: 10,
    slug: 'nasa-trka-2027',
    name: 'Naša trka',
    date: '2027-04-18',
    city: 'Beograd',
    country: 'RS',
    kind: 'race',
    description: '',
    link: '',
    copiedFrom: null,
    startTime: '',
    startsAt: '',
    featured: false,
    highlighted: false,
    ...over,
  }
}

type Held = { path: string; until: Promise<void> }

const servers: (() => void)[] = []

afterEach(() => {
  servers.splice(0).forEach((stop) => stop())
})

/**
 * Opens the page of `event` with the races, the runs and the announcements a case hands in, read by whoever it names on
 * the day it names. Everything else is the portal's own sample.
 */
export async function openEvent({
  event = anEvent(),
  events = [],
  races,
  going = [],
  results = [],
  unscoredResults = [],
  competitors,
  editions,
  courses,
  failing,
  held,
  answering,
  opened,
  as = 'visitor',
  member = null,
  today,
  locale = 'sr',
}: {
  event?: BtlEvent
  /** The other events of the portal, beside the two that are always there. */
  events?: BtlEvent[]
  races: Race[]
  going?: Attending[]
  results?: Result[]
  unscoredResults?: Result[]
  competitors?: Competitor[]
  /** How the route of the runnings answers instead, where a case is about that and not about what it says. */
  editions?: () => Response
  /** The courses with a map, where a case is about them; none of the races has one otherwise. */
  courses?: EventCourses
  /** The one address the server cannot answer, where a case is about that. */
  failing?: string
  /** The addresses whose answers wait until their `until` is kept, where a case is about what the page is meanwhile. The
   *  page is then handed back as it stands, with no heading waited for. */
  held?: Held | Held[]
  /** Answers an address in place of the server's own answer, request by request, where a case is about one that waits and
   *  then fails, or fails and is asked again. */
  answering?: (name: string) => Promise<Response> | null
  /** Told the page once it is open, where a case goes on to another address. */
  opened?: (page: ReturnType<typeof renderAt>) => void
  as?: Role
  member?: string | null
  /** Null where the case moves the portal's own day under the page. */
  today: string | null
  locale?: 'sr' | 'en'
}): Promise<HTMLElement> {
  const theEvents = [
    anEvent({ id: 8, slug: 'druga-trka-2026', name: 'Druga trka', date: '2026-02-01', city: 'Niš' }),
    event,
    ...events,
    anEvent({ id: 9, slug: 'treca-trka-2028', name: 'Treća trka', date: '2028-02-01', city: 'Novi Sad' }),
  ]
  const answers: Record<string, unknown> = {
    '/api/events': theEvents,
    '/api/races': races,
    '/api/attendance': going,
    '/api/results': results,
    '/api/unscored-results': unscoredResults,
    ...(competitors === undefined ? {} : { '/api/competitors': competitors }),
    ...(courses === undefined ? {} : { [`/api/events/${event.slug}/courses`]: courses }),
  }

  servers.push(
    serverThat((path, init) => {
      /* The page asks for the events in the language it is read in. */
      const name = path.replace(/\?lang=[a-z]+$/, '')

      const instead = answering?.(name)

      if (instead) {
        return instead
      }

      if (name === failing) {
        return new Response(null, { status: 500 })
      }

      if (name === `/api/events/${event.slug}/editions`) {
        return (
          editions?.() ??
          Response.json(
            editionsFrom(event.slug, theEvents, races, results, unscoredResults),
          )
        )
      }

      if (!Object.hasOwn(answers, name) || (init?.method ?? 'GET') !== 'GET') {
        return null
      }

      const answer = () =>
        new Response(JSON.stringify(answers[name]), { status: 200, headers: { 'content-type': 'application/json' } })

      const waits = [held ?? []].flat().find((one) => one.path === name)

      return waits === undefined ? answer() : waits.until.then(answer)
    }).stop,
  )
  const page = renderAt(`/${locale}/kalendar/${event.slug}`, as, member, undefined, today)

  opened?.(page)

  return held === undefined && answering === undefined ? screen.findByRole('heading', { level: 1, name: event.name }) : document.body
}
