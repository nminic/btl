import address from './outlines.json?url'
import { boxOf, cornersOf, mercator, type Box } from './mercator'

/** What the file of the outlines holds for one country: the codes of those it touches, and its rings
 *  (`frontend/scripts/race-map-outlines.py`). */
export type Written = Record<string, [string, ...number[][]]>

/** One country, ready to be drawn: its rings as longitude and drawn latitude one after the other. */
export type Outline = {
  touches: string[]
  rings: number[][]
  /** Around all of it, for whether it is in the picture at all. */
  whole: Box
  /** Around its mainland and what stands close to it, for a picture OF it: with the Canaries in it Spain, or with
   *  Alaska the States, would be a small thing in the corner of its own picture. */
  main: Box
}

export type Outlines = Map<string, Outline>

/** The longest gap to the mainland, in degrees, over which an island is still a part of the picture of its country. */
const CLOSE = 3

export function outlinesOf(written: Written): Outlines {
  return new Map(
    Object.entries(written).map(([code, [touches, ...rings]]) => {
      const drawn = rings.map(drawnRing)
      const boxes = drawn.map((ring) => boxOf(pointsOf(ring)))
      /* The largest ring stands first in the file. */
      const mainland = boxOf(boxes.slice(0, 1).flatMap(cornersOf))
      const near = boxes.filter(
        ([west, north, east, south]) =>
          Math.max(west - mainland[2], mainland[0] - east, north - mainland[3], mainland[1] - south) <= CLOSE,
      )

      return [
        code,
        {
          touches: touches === '' ? [] : touches.split(' '),
          rings: drawn,
          whole: boxOf(boxes.flatMap(cornersOf)),
          main: boxOf(near.flatMap(cornersOf)),
        },
      ]
    }),
  )
}

/** Hundredths of a degree, each point as the step from the one before, into what is drawn. */
function drawnRing(ring: number[]): number[] {
  let [x, y] = [0, 0]

  return ring.map((step, at) => {
    if (at % 2 === 0) {
      x += step

      return x / 100
    }

    y += step

    return mercator(y / 100)
  })
}

function* pointsOf(ring: number[]): Generator<[number, number]> {
  for (let at = 0; at < ring.length; at += 2) {
    const [x = 0, y = 0] = ring.slice(at, at + 2)

    yield [x, y]
  }
}

let asked: Promise<Outlines> | undefined

/**
 * THE OUTLINES, ASKED FOR ONCE IN A VISIT and only when a map is about to be seen: 56 KB over the wire that most
 * readers of a profile never need. A failure is not kept, so the next asking can succeed.
 *
 * Fetched as a file and not imported as a part of the program: a part that does not arrive reloads the page
 * (`app/staleChunks.ts`), and a map without its coasts is not worth that.
 */
export function loadOutlines(): Promise<Outlines> {
  asked ??= fetch(address)
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Cannot load the outlines: ${response.status}`)
      }

      return response.json()
    })
    .then(outlinesOf)
    .catch((failed: unknown) => {
      asked = undefined

      throw failed
    })

  return asked
}

/** How many borders away from the nearest country he ran in, for the ones up to three away. */
export function hopsFrom(countries: Iterable<string>, outlines: Outlines): Map<string, number> {
  const hops = new Map([...countries].map((code) => [code, 0]))
  let ring = [...hops.keys()]

  for (let hop = 1; hop < 4; hop++) {
    ring = [...new Set(ring.flatMap((code) => outlines.get(code)?.touches ?? []))].filter((code) => !hops.has(code))
    ring.forEach((code) => hops.set(code, hop))
  }

  return hops
}
