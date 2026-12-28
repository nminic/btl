/** A box on the map: west, north, east, south, in degrees, the latitude as {@link mercator} draws it. */
export type Box = [number, number, number, number]

/** Where a latitude stands on the map, in the degrees of its longitude, growing downwards as a screen does. */
export const mercator = (latitude: number): number =>
  (-Math.log(Math.tan(Math.PI / 4 + (Math.min(84, Math.max(-84, latitude)) * Math.PI) / 360)) * 180) / Math.PI

/** The box around what is given, and the endless empty one around nothing. */
export function boxOf(points: Iterable<readonly [number, number]>): Box {
  let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity]

  for (const [x, y] of points) {
    west = Math.min(west, x)
    north = Math.min(north, y)
    east = Math.max(east, x)
    south = Math.max(south, y)
  }

  return [west, north, east, south]
}

/** The two corners of a box, so that boxes can be put together. */
export const cornersOf = ([west, north, east, south]: Box): [number, number][] => [
  [west, north],
  [east, south],
]
