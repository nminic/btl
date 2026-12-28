import type { HisMap, MapPlace } from '../data/hisMap'
import { atlasOf, type Atlas, type Planned } from '../pages/profile/raceMap/atlas'
import type { Written } from '../pages/profile/raceMap/outlines'
import { aRace } from './aRace'
import { aRun } from './aRun'
import type { BtlEvent, RaceCategory, Result } from '../data/types'

/** The towns of the cases about the map. Two of them carry an English name, and the keys are not in the order they stand. */
export const TOWNS = {
  beograd: { id: 90, name: 'Beograd', englishName: 'Belgrade', country: 'RS', latitude: 44.8, longitude: 20.47 },
  nis: { id: 30, name: 'Niš', englishName: null, country: 'RS', latitude: 43.32, longitude: 21.9 },
  /* Below nought, as the server numbers a town that an event names and the list of towns does not hold. */
  sombor: { id: -60, name: 'Sombor', englishName: null, country: 'RS', latitude: 45.77, longitude: 19.11 },
  zagreb: { id: 20, name: 'Zagreb', englishName: null, country: 'HR', latitude: 45.81, longitude: 15.98 },
  bec: { id: 10, name: 'Beč', englishName: 'Vienna', country: 'AT', latitude: 48.21, longitude: 16.37 },
  losAngeles: { id: 50, name: 'Los Angeles', englishName: null, country: 'US', latitude: 34.05, longitude: -118.24 },
  tokio: { id: 70, name: 'Tokio', englishName: 'Tokyo', country: 'JP', latitude: 35.69, longitude: 139.69 },
} as const satisfies Record<string, MapPlace>

export type Town = keyof typeof TOWNS

/** One run of a case: when, where (a town, or the code of a country alone) and how long. */
export type Ran = [date: string, at: Town | 'HR' | 'SK', category?: RaceCategory]

const isTown = (at: string): at is Town => Object.hasOwn(TOWNS, at)
const where = (at: string) => (isTown(at) ? { place: TOWNS[at].id, country: TOWNS[at].country } : { place: null, country: at })

/** The key of the run stands apart from its place in the list and from the key of its race. */
export const runsOf = (ran: Ran[], memberNumber = '000002'): Result[] =>
  ran.map(([date, , category = 'short'], at) =>
    aRun({ id: 500 - at, raceId: 900 + at, memberNumber, date, category, raceName: `Trka ${at}`, eventSlug: `trka-${at}` }),
  )

export function mapOf(ran: Ran[], unscored: Ran[] = [], going: [race: number, at: Town | 'HR' | 'SK'][] = []): HisMap {
  const used = new Set([...ran, ...unscored].map(([, at]) => at).concat(going.map(([, at]) => at)))

  return {
    places: Object.entries(TOWNS).flatMap(([name, town]) => (isTown(name) && used.has(name) ? [town] : [])),
    races: [
      ...ran.map(([, at], index) => ({ result: 500 - index, ...where(at) })),
      ...unscored.map(([, at], index) => ({ result: 400 - index, ...where(at) })),
    ],
    planned: going.map(([race, at]) => ({ race, ...where(at) })),
  }
}

export const anEvent = (id: number, slug: string): BtlEvent => ({
  id,
  slug,
  name: slug,
  date: '2027-10-10',
  city: '',
  country: 'RS',
  kind: 'race',
  featured: false,
  highlighted: false,
  description: '',
  link: '',
  copiedFrom: null,
  startTime: '',
  startsAt: '',
})

export const goingTo = (id: number, name: string, date: string): Planned => ({
  race: aRace({ id, eventId: id + 1, name, date }),
  event: anEvent(id + 1, `plan-${id}`),
})

export function anAtlas(ran: Ran[], over: { unscored?: Ran[]; going?: [number, Town | 'HR' | 'SK'][]; planned?: Planned[]; english?: boolean } = {}): Atlas {
  const made = atlasOf({
    map: mapOf(ran, over.unscored, over.going),
    scored: runsOf(ran),
    unscored: runsOf(over.unscored ?? []).map((one, at) => ({ ...one, id: 400 - at, raceName: `Van lige ${at}` })),
    planned: over.planned ?? [],
    english: over.english ?? false,
    countryName: (code) => `država ${code}`,
  })

  if (made === null) {
    throw new Error('a case about a map drawn has to have a run')
  }

  return made
}

/** Somebody who ran in so many places of one region, more often in some of them, in an order of its own: the same one for
 *  the same seed. */
export function aFullAtlas(count: number, seed: number): Atlas {
  let held = seed
  const chance = () => {
    held = (held * 48271) % 2147483647

    return held / 2147483647
  }
  const places = Array.from({ length: count }, (_, at) => ({
    id: at + 1,
    name: `Mesto ${'dalje '.repeat(Math.floor(chance() * 3))}${at}`,
    englishName: null,
    country: 'RS',
    latitude: 42 + 5 * chance(),
    longitude: 16 + 9 * chance(),
  }))
  const at = places.flatMap((place) => Array.from({ length: 1 + Math.floor(8 * chance() ** 4) }, () => place))
  const ran = at.map((place, index) => ({ place, id: 5000 - index, date: `${2015 + Math.floor(chance() * 12)}-0${1 + Math.floor(chance() * 9)}-10` }))
  const made = atlasOf({
    map: { places, races: ran.map(({ id, place }) => ({ result: id, place: place.id, country: 'RS' })), planned: [] },
    scored: ran.map(({ id, date }) => aRun({ id, raceId: id, date })),
    unscored: [],
    planned: [],
    english: false,
    countryName: (code) => code,
  })

  if (made === null) {
    throw new Error('somebody who ran has a map')
  }

  return made
}

/** Square countries, in hundredths of a degree and steps, as the generator writes them: Serbia with an island close to it
 *  and one far away, its neighbours in a chain, and one that nobody touches. */
export const SQUARES: Written = {
  RS: ['HR', [1880, 4180, 400, 0, 0, 440, -400, 0], [2400, 4300, 50, 0, 0, 50], [5000, 1000, 50, 0, 0, 50]],
  HR: ['RS AT', [1400, 4300, 400, 0, 0, 350, -400, 0]],
  AT: ['HR DE', [1000, 4650, 700, 0, 0, 250, -700, 0]],
  DE: ['AT FR', [600, 4750, 700, 0, 0, 700, -700, 0]],
  FR: ['DE ES', [-400, 4300, 900, 0, 0, 700, -900, 0]],
  ES: ['FR', [-900, 3700, 1100, 0, 0, 600, -1100, 0]],
  US: ['', [-12400, 3000, 5600, 0, 0, 1900, -5600, 0]],
  JP: ['', [13000, 3100, 1500, 0, 0, 1400, -1500, 0]],
}
