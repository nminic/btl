import { clearResourceCache } from '../data/client'
import type { BtlEvent, Race } from '../data/types'
import { serverThat } from './serverAnswers'

/** An event of the calendar with the parts a case is about, entered under a day of its own. */
export const anEvent = (id: number, name: string, date: string, more: Partial<BtlEvent> = {}): BtlEvent => ({
  id,
  slug: `dogadjaj-${id}`,
  name,
  date,
  city: 'Niš',
  country: 'RS',
  kind: 'race',
  description: '',
  link: '',
  startTime: '',
  startsAt: '',
  copiedFrom: null,
  featured: false,
  highlighted: false,
  ...more,
})

/** A race of ten kilometres. An hour gives it its moment as well, which is what the order of a day goes by. */
export const aRace = (id: number, eventId: number, date: string, startTime = '', more: Partial<Race> = {}): Race => ({
  id,
  eventId,
  name: 'Trka',
  renamed: false,
  kind: 'length',
  limitSeconds: 0,
  startTime,
  cutoffSeconds: 0,
  endsAt: '',
  startsAt: startTime === '' ? '' : `${date}T${startTime}:00Z`,
  date,
  distanceKm: 10,
  ascentM: 0,
  descentM: 0,
  category: 'short',
  dots: ['short'],
  ...more,
})

/** The calendar reading exactly these records; everything else the shell asks for goes on to the disc reader. */
export function monthOf(events: BtlEvent[], races: Race[], more: Record<string, unknown> = {}) {
  const answers: Record<string, unknown> = { '/api/events': events, '/api/races': races, ...more }

  clearResourceCache()

  return serverThat((path) =>
    path in answers
      ? new Response(JSON.stringify(answers[path]), { status: 200, headers: { 'content-type': 'application/json' } })
      : null,
  )
}
