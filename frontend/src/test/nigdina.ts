import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { EventCourses } from '../data/courses'
import type { BtlEvent, Race } from '../data/types'

/**
 * NIGDINA OF 16.01.2027, WITH ITS FIVE COURSES, in the shape the server answers in. Nobody has run it: the lines, the points
 * and the places are made up by `backend/tools/generate_made_up_courses.py` and lie in the middle of the Black Sea, because a
 * real course is not kept in a public repository. The two shorter races start two kilometres away and finish where the others do.
 */
export const NIGDINA: BtlEvent = {
  id: 810,
  slug: 'nigdina-2027',
  name: 'Nigdina, izmišljena trka',
  date: '2027-01-16',
  city: 'Nigdograd',
  country: 'RS',
  kind: 'race',
  description: '',
  link: 'https://primer.rs',
  copiedFrom: null,
  startTime: '',
  startsAt: '2027-01-16T05:00:00Z',
  featured: false,
  highlighted: false,
}

const race = (id: number, name: string, distanceKm: number, category: Race['category'], climb: [up: number, down: number], startTime: string): Race => ({
  id,
  eventId: NIGDINA.id,
  name,
  renamed: true,
  date: NIGDINA.date,
  kind: 'length',
  limitSeconds: 0,
  distanceKm,
  ascentM: climb[0],
  descentM: climb[1],
  category,
  dots: [category],
  startTime,
  cutoffSeconds: 0,
  endsAt: '',
  /* Black Sea in January, an hour ahead of UTC. */
  startsAt: new Date(`${NIGDINA.date}T${startTime}:00+01:00`).toISOString().replace('.000Z', 'Z'),
})

export const NIGDINAS_RACES: Race[] = [
  race(8121, 'Nigdina ultramarathon', 42.7, 'ultra', [1050, 1050], '06:00'),
  race(8122, 'Nigdina 30 km', 32.5, 'long', [820, 820], '06:00'),
  race(8123, 'Nigdina 15 km', 15.9, 'short', [330, 330], '07:30'),
  race(8124, 'Nigdina Light', 8.4, 'short', [180, 200], '07:30'),
  race(8125, 'Nigdinka', 3.4, 'short', [70, 90], '08:30'),
]

/** What `GET /api/events/{slug}/courses` answers, read anew for each case, so that no case hands another what it changed. */
export function nigdinasCourses(): EventCourses {
  return JSON.parse(readFileSync(join(process.cwd(), 'src/test/nigdina.json'), 'utf8'))
}
