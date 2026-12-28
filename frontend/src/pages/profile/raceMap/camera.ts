import type { Atlas, Country, Place } from './atlas'
import { boxOf, cornersOf, type Box } from './mercator'
import type { Outlines } from './outlines'

/** What the picture is of: the point in its middle, and how many pixels a degree takes. */
export type Camera = { x: number; y: number; scale: number }

export type Size = { width: number; height: number }

/** The room left around the lights: for their names, and at the foot for the journeys at the edge. */
const ABOVE = 34
const BELOW = 30
/** Around a country drawn whole, which needs no room for names outside it. */
const AROUND = 14
/** The narrowest a picture gets, in degrees: one town stands in its region and not alone in the dark. */
const NARROWEST = 3.2
/** A country at least this wide is not drawn whole when it is chosen, only where he ran in it. */
const WIDE_COUNTRY = 9
/** The closest the picture goes. */
const CLOSEST = 190

/** The picture of these places, and of the whole of a country where one is given. */
function frame(size: Size, places: Place[], narrowest: number, country?: Box): Camera {
  const [west, north, east, south] = boxOf([
    ...places.map((one): [number, number] => [one.x, one.y]),
    ...(country === undefined ? [] : cornersOf(country)),
  ])
  const above = country === undefined ? ABOVE : AROUND
  const below = country === undefined ? BELOW : AROUND
  const beside = country !== undefined ? AROUND : size.width < 500 ? 34 : 58
  const scale = Math.min(
    CLOSEST,
    Math.max(1, size.width - 2 * beside) / Math.max(east - west, narrowest),
    Math.max(1, size.height - above - below) / Math.max(south - north, narrowest / 2),
  )

  return { x: (west + east) / 2, y: (north + south) / 2 - (above - below) / 2 / scale, scale }
}

/** The picture at rest at this moment of the playing: what is lit so far, without the far journeys, and the whole country
 *  while everything is in one. */
export function restingFrame(atlas: Atlas, size: Size, second: number, outlines: Outlines): Camera {
  const lit = atlas.lit.filter((one) => !atlas.far.has(one) && one.runs.some((run) => run.at <= second))

  if (lit.length === 0) {
    return firstFrame(atlas, size, outlines)
  }

  /* The code of the one country, or several codes in a row, which no outline is held under. */
  const countries = [...new Set(lit.map((one) => one.country))].join(' ')

  return frame(size, lit, NARROWEST, outlines.get(countries)?.main)
}

/** Before anything is lit, or where nothing he ran has a place: the country of the first run. */
function firstFrame(atlas: Atlas, size: Size, outlines: Outlines): Camera {
  const country = outlines.get(atlas.first)?.main

  /* The middle of the Balkans, until the outline of that country arrives. A map of no width has a scale all the same: from
     a scale of nought there is no way to any other picture. */
  return country === undefined ? { x: 21, y: -47, scale: Math.max(1, size.width) / 16 } : frame(size, [], NARROWEST, country)
}

/** All of it, the far journeys too. */
export const wholeFrame = (atlas: Atlas, size: Size): Camera => frame(size, atlas.lit, NARROWEST)

/** One country: the whole of it where it is not wide, and where he ran in it otherwise. */
export function countryFrame(country: Country, atlas: Atlas, size: Size, outlines: Outlines): Camera {
  const main = outlines.get(country.code)?.main
  const whole = main !== undefined && (main[2] - main[0] < WIDE_COUNTRY || country.places.length === 0)

  return frame(size, country.places.length === 0 && !whole ? atlas.lit : country.places, 3.6, whole ? main : undefined)
}

/** One place, close. On a narrow picture it stands above the middle, because its list lies over the foot. */
export function placeFrame(place: Place, size: Size, scale: number): Camera {
  const close = Math.min(CLOSEST, scale)

  return { x: place.x, y: place.y + (size.width <= 560 ? (size.height * 0.16) / close : 0), scale: close }
}

/** From one picture to another by a part of the way: the scale by its logarithm, and the middle so that what is under both
 *  does not swim. */
export function between(from: Camera, to: Camera, part: number): Camera {
  const scale = Math.exp(Math.log(from.scale) + (Math.log(to.scale) - Math.log(from.scale)) * part)
  const along =
    Math.abs(to.scale / from.scale - 1) < 1e-5
      ? part
      : (1 / from.scale - 1 / scale) / (1 / from.scale - 1 / to.scale)

  return { scale, x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along }
}

/** How far the picture still is from where it is going, near enough in pixels. */
export const wayTo = (from: Camera, to: Camera): number =>
  Math.abs(to.x - from.x) * from.scale +
  Math.abs(to.y - from.y) * from.scale +
  Math.abs(Math.log(to.scale / from.scale)) * 200

/** The picture that goes and where: `soft` follows the goal and the camera follows it, which is what makes it start as
 *  softly as it stops. */
export type Going = { camera: Camera; soft: Camera; goal: Camera }

/** The picture this many seconds nearer to where it is going, or none where it is there. */
export function nearer({ camera, soft, goal }: Going, passed: number, playing: boolean): Going | null {
  if (wayTo(camera, goal) <= 0.15) {
    return null
  }

  const part = 1 - Math.exp(-passed * (playing ? 4.5 : 9))
  const next = between(soft, goal, part)

  return { camera: between(camera, next, part), soft: next, goal }
}

/** A picture that has come. */
export const there = (goal: Camera): Going => ({ camera: goal, soft: goal, goal })

export const onScreen = (one: { x: number; y: number }, camera: Camera, size: Size): [number, number] => [
  (one.x - camera.x) * camera.scale + size.width / 2,
  (one.y - camera.y) * camera.scale + size.height / 2,
]
