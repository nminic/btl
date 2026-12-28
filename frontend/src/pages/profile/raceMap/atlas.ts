import { CATEGORIES } from '../../../data/derive'
import type { HisMap } from '../../../data/hisMap'
import type { BtlEvent, Race, RaceCategory, Result } from '../../../data/types'
import { boxOf, mercator } from './mercator'

/** The colour a run is drawn in: one of the five lengths, or that of a race the league does not score. The names are those
 *  of `.profile__dot--*`, so the light and the dot beside the name are one colour. */
export type Kind = RaceCategory | 'unscored'

/** In the order the ring of the profile goes round (`components/CategoryDonut.tsx`). */
export const KINDS: Kind[] = [...CATEGORIES, 'unscored']

/** A race as the list of a place names it. */
export type Named = { key: string; date: string; name: string; slug: string }

export type Run = Named & {
  kind: Kind
  country: string
  place: Place | null
  /** The second of the playing at which it is lit. */
  at: number
}

export type Place = {
  id: number
  name: string
  country: string
  /** Degrees of longitude, and of latitude as the map draws them. */
  x: number
  y: number
  /** Oldest first, which is the order they are lit in. */
  runs: Run[]
  planned: Named[]
}

export type Country = {
  code: string
  name: string
  runs: Run[]
  planned: Named[]
  /** Most runs first. */
  places: Place[]
}

/** One year of the playing: the second it begins at and how long it lasts. */
export type Year = { year: number; from: number; takes: number }

export type Atlas = {
  /** Oldest first. */
  runs: Run[]
  /** Those with a run in them, most runs first. */
  lit: Place[]
  /** Those he only plans to run in. */
  ahead: Place[]
  /** Most runs first. */
  countries: Country[]
  years: Year[]
  /** How long the playing lasts, in seconds. */
  takes: number
  /** The journeys far from everything else, which stand on the edge of the picture instead of shrinking it. */
  far: Set<Place>
  /** The code of the country of the first run, where the years begin. */
  first: string
}

/** What the reader may see planned, already joined: the race of the calendar and its event. */
export type Planned = { race: Race; event: BtlEvent }

/**
 * THE MAP OF ONE MEMBER, worked out once: his runs joined to the places the server names (`data/hisMap.ts`), and the clock
 * of „Pusti godine".
 *
 * A run or a planned race the map names and the profile does not hold is left out, and so is the reverse: a run without
 * a row in the map is a run the server could not put anywhere.
 *
 * @returns nothing where there is no run to light, and the card is not drawn
 */
export function atlasOf({
  map,
  scored,
  unscored,
  planned,
  english,
  countryName,
}: {
  map: HisMap
  scored: Result[]
  unscored: Result[]
  planned: Planned[]
  english: boolean
  countryName: (code: string) => string
}): Atlas | null {
  const places = new Map<number, Place>(
    map.places.map((one) => [
      one.id,
      {
        id: one.id,
        name: english ? (one.englishName ?? one.name) : one.name,
        country: one.country,
        x: one.longitude,
        y: mercator(one.latitude),
        runs: [],
        planned: [],
      },
    ]),
  )
  const countries = new Map<string, Country>()
  const countryOf = (code: string): Country => {
    const held = countries.get(code) ?? { code, name: countryName(code), runs: [], planned: [], places: [] }

    countries.set(code, held)

    return held
  }
  const held = new Map<number, { result: Result; kind: Kind }>([
    ...scored.map((result) => [result.id, { result, kind: result.category }] as const),
    ...unscored.map((result) => [result.id, { result, kind: 'unscored' }] as const),
  ])

  const runs = map.races
    .flatMap(({ result: id, place, country }): Run[] => {
      const found = held.get(id)

      return found === undefined
        ? []
        : [
            {
              key: `r${id}`,
              date: found.result.date,
              name: found.result.raceName,
              slug: found.result.eventSlug,
              kind: found.kind,
              country,
              place: place === null ? null : (places.get(place) ?? null),
              at: 0,
            },
          ]
    })
    .sort((left, right) => left.date.localeCompare(right.date))

  const [first] = runs

  if (first === undefined) {
    return null
  }

  for (const run of runs) {
    countryOf(run.country).runs.push(run)
    run.place?.runs.push(run)
  }

  for (const { race: id, place, country } of map.planned) {
    const found = planned.find(({ race }) => race.id === id)

    if (found !== undefined) {
      const named: Named = {
        key: `p${id}`,
        date: found.race.date,
        name: found.race.name,
        slug: found.event.slug,
      }

      countryOf(country).planned.push(named)

      if (place !== null) {
        places.get(place)?.planned.push(named)
      }
    }
  }

  /* By the runs. The planned races come after the list is drawn (`RaceMap.tsx`), so they order only those he has not run
     in: among those of the same number of runs nobody changes places under the reader. */
  const byRuns = (left: { runs: Run[]; planned: Named[] }, right: { runs: Run[]; planned: Named[] }) =>
    right.runs.length - left.runs.length || (left.runs.length > 0 ? 0 : right.planned.length - left.planned.length)
  const drawn = [...places.values()].filter((one) => one.runs.length + one.planned.length > 0).sort(byRuns)

  drawn.forEach((one) => countryOf(one.country).places.push(one))

  const lit = drawn.filter((one) => one.runs.length > 0)

  return {
    runs,
    lit,
    ahead: drawn.filter((one) => one.runs.length === 0),
    countries: [...countries.values()].sort(byRuns),
    ...clockOf(runs),
    far: farOf(lit, runs.length),
    first: first.country,
  }
}

/** Between five and fifteen seconds for all of it, a year with more races lasting longer than an empty one, and every run
 *  lit at its own day of the year. */
function clockOf(runs: Run[]): { years: Year[]; takes: number } {
  const yearOf = (run: Run) => Number(run.date.slice(0, 4))
  const all = runs.map(yearOf)
  const [first, last] = [Math.min(...all), Math.max(...all)]
  const weights = Array.from(
    { length: last - first + 1 },
    (_, at) => 0.35 + all.filter((year) => year === first + at).length ** 0.62,
  )
  const whole = weights.reduce((sum, one) => sum + one, 0)
  const takes = Math.min(15, Math.max(5, runs.length * 0.12 + 3, weights.length * 0.8))
  let from = 0
  const years = weights.map((weight, at): Year => {
    const one = { year: first + at, from, takes: (weight / whole) * takes }

    from += one.takes

    return one
  })

  for (const run of runs) {
    const year = yearOf(run)
    const part = (Date.parse(run.date) - Date.UTC(year, 0, 1)) / 864e5 / 366

    for (const one of years.filter((each) => each.year === year)) {
      run.at = one.from + part * one.takes
    }
  }

  return { years, takes }
}

/** How much of the map the places take, the height counted dearer because the picture is lower than it is wide. */
function spread(places: Place[]): number {
  const [west, north, east, south] = boxOf(places.map((one) => [one.x, one.y]))

  return Math.max(east - west, (south - north) * 1.3)
}

/**
 * The places so far from the rest that the picture would be about the way to them: at most one in twenty, with at most
 * one run in twenty, and only where without them the picture is less than half as wide.
 */
function farOf(lit: Place[], runs: number): Set<Place> {
  const [home] = lit

  if (home === undefined) {
    return new Set()
  }

  const away = (one: Place) => Math.hypot(one.x - home.x, one.y - home.y)
  const farthest = [...lit].sort((left, right) => away(right) - away(left))
  const whole = spread(lit)

  for (let count = 1; count <= Math.max(1, Math.floor(lit.length * 0.05)); count++) {
    const chosen = farthest.slice(0, count)
    const rest = farthest.slice(count)
    const theirs = chosen.reduce((sum, one) => sum + one.runs.length, 0)

    if (rest.length > 3 && theirs <= runs * 0.05 && spread(rest) < 0.45 * whole) {
      return new Set(chosen)
    }
  }

  return new Set()
}
