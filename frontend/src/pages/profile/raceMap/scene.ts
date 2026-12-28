import type { Atlas, Place } from './atlas'
import { onScreen, type Camera, type Size } from './camera'

/** The moment of the playing. At `end` nothing plays, everything is lit and what is planned stands beside it. */
export type Moment = { second: number; playing: boolean; end: boolean }

/** One place where it stands in the picture. */
export type Spot = {
  place: Place
  x: number
  y: number
  /** How far its lights reach. */
  reach: number
  /** How many of its runs are lit; none where it is only planned. */
  lit: number
  /** Between two lights beside each other. */
  apart: number
}

/** How many of these are lit, given oldest first. */
export function litBy(runs: { at: number }[], { second, end }: Moment): number {
  const next = end ? -1 : runs.findIndex((run) => run.at > second)

  return next === -1 ? runs.length : next
}

/**
 * EVERY PLACE THAT IS IN THE PICTURE NOW, the lit ones by the number of their runs and then, at the end, the planned ones.
 *
 * A few runs have larger lights than many, a place with more runs is always larger than one with fewer, and seen from far
 * all of them draw in.
 */
export function spotsOf(atlas: Atlas, camera: Camera, size: Size, moment: Moment): Spot[] {
  const large = 1 + 0.9 * Math.max(0, 1 - Math.log(atlas.runs.length) / Math.log(288))
  const apart = Math.min(6, 1.45 * Math.sqrt(camera.scale / 17))
  const fromFar = (least: number) => Math.min(1, Math.max(least, camera.scale / 13))
  const spots = atlas.lit.flatMap((place): Spot[] => {
    const lit = litBy(place.runs, moment)

    if (lit === 0) {
      return []
    }

    const [x, y] = onScreen(place, camera, size)
    const reach =
      lit === 1
        ? 3 * large * fromFar(0.6)
        : Math.max(apart * Math.sqrt(lit), Math.min(9.6, 3.1 * Math.sqrt(lit))) * large * fromFar(0.4)

    return [{ place, x, y, reach, lit, apart: reach / Math.sqrt(lit) }]
  })
  const ahead = moment.end
    ? atlas.ahead.map((place): Spot => {
        const [x, y] = onScreen(place, camera, size)

        return { place, x, y, reach: 4, lit: 0, apart: 0 }
      })
    : []

  return [...spots.sort((left, right) => right.lit - left.lit), ...ahead]
}

/** The angle of a sunflower: each next light turned by it from the last, so that no two stand in a line. */
const TURN = Math.PI * (3 - Math.sqrt(5))

/** Where the light of one run stands around the middle of its place. */
export function lightAt(spot: Spot, at: number): [number, number] {
  const out = spot.lit === 1 ? 0 : spot.apart * Math.sqrt(at + 0.35)

  return [spot.x + out * Math.cos(at * TURN), spot.y + out * Math.sin(at * TURN)]
}

/** How large the light of one run is drawn. */
export const lightSize = (spot: Spot): number =>
  spot.lit === 1 ? Math.max(2.6, spot.reach) : Math.max(1.05, spot.apart * 0.47)

/** The place under the pointer, or none: the nearest edge within reach of a finger or of a mouse. */
export function placeAt(spots: Spot[], x: number, y: number, within: number): Place | null {
  let [found, nearest]: [Place | null, number] = [null, Infinity]

  for (const spot of spots) {
    const away = Math.hypot(spot.x - x, spot.y - y)
    const toEdge = away - Math.min(spot.reach, 14) * 0.6

    if (away < Math.max(within, spot.reach + 4) && toEdge < nearest) {
      ;[found, nearest] = [spot.place, toEdge]
    }
  }

  return found
}

/** What is counted over the map at this moment. */
export function countedAt(atlas: Atlas, moment: Moment): { countries: number; places: number; runs: number } {
  const lit = atlas.runs.slice(0, litBy(atlas.runs, moment))

  return {
    countries: new Set(lit.map((run) => run.country)).size,
    places: new Set(lit.flatMap((run) => (run.place === null ? [] : [run.place]))).size,
    runs: lit.length,
  }
}
