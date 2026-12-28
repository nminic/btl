import type { CoursePoint, LinePoint, MapFrame } from '../../../data/courses'

/** A place of a drawing: from its left edge and from its top. */
export type XY = readonly [x: number, y: number]

/** What a drawing has already taken: from left, from top, to right, to bottom. */
export type Taken = readonly [number, number, number, number]

/** One of a list, by a place that is known to be in it. */
export function oneOf<T>(list: readonly T[], at: number): T {
  const found = list.at(at)

  if (found === undefined) {
    throw new RangeError(`nothing at ${at} of ${list.length}`)
  }

  return found
}

/** Where the edges of a drawing lie, with a picture under it or without one. */
export type Frame = Omit<MapFrame, 'url'> & { url: string | null }

/** The place on a line that is so far from its start, between the two of its points it falls between. */
export function placeAt(line: readonly LinePoint[], km: number): LinePoint {
  const next = line.findIndex((one) => one.km >= km)
  const to = oneOf(line, next)
  const from = oneOf(line, Math.max(0, line.indexOf(to) - 1))
  const span = to.km - from.km
  const part = span === 0 ? 0 : Math.min(1, Math.max(0, (km - from.km) / span))
  const between = (one: keyof LinePoint) => from[one] + part * (to[one] - from[one])

  return { lat: between('lat'), lon: between('lon'), ele: between('ele'), km: between('km') }
}

/** How a place on the ground comes to a place of a drawing `width` wide: straight along both edges, which is how the server
 *  drew the picture. */
export function onto(frame: Frame, width: number): (place: { lat: number; lon: number }) => XY {
  const height = heightOf(frame, width)

  return ({ lat, lon }) => [
    ((lon - frame.west) / (frame.east - frame.west)) * width,
    ((frame.north - lat) / (frame.north - frame.south)) * height,
  ]
}

export const heightOf = (frame: Frame, width: number): number => (width * frame.height) / frame.width

export const pathOf = (places: readonly XY[]): string =>
  `M${places.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`

const length = ([ax, ay]: XY, [bx, by]: XY): number => Math.hypot(bx - ax, by - ay)

/** The same line with a place at every `step` of the drawing, and its two ends where they were. */
export function evenly(places: readonly XY[], step: number): XY[] {
  const first = oneOf(places, 0)
  const out: XY[] = [first]
  let from = first
  let left = step

  for (const to of places.slice(1)) {
    let far = length(from, to)

    while (far >= left) {
      const part = left / far

      from = [from[0] + part * (to[0] - from[0]), from[1] + part * (to[1] - from[1])]
      out.push(from)
      far = length(from, to)
      left = step
    }

    left -= far
    from = to
  }

  return [...out, oneOf(places, -1)]
}

/** Which way a line goes at one of its places, read over `reach` places to both sides. */
export function heading(places: readonly XY[], at: number, reach: number): XY {
  const from = oneOf(places, Math.max(0, at - reach))
  const to = oneOf(places, Math.min(places.length - 1, at + reach))
  const far = length(from, to) || 1

  return [(to[0] - from[0]) / far, (to[1] - from[1]) / far]
}

/** The arrows along a line that say which way it is run, one at every `every` of the drawing. */
export function arrowsAlong(places: readonly XY[], every: number): { at: XY; turn: number }[] {
  const step = 4
  const fine = evenly(places, step)
  const between = Math.round(every / step)

  return fine.flatMap((at, index) => {
    if (index % between !== Math.round(between / 2)) {
      return []
    }

    const [x, y] = heading(fine, index, 2)

    return [{ at, turn: Math.round((Math.atan2(y, x) * 180) / Math.PI) }]
  })
}

/** How much ground one degree is, in metres: from north to south, and the same from west to east times the cosine of the
 *  latitude. */
const A_DEGREE_M = 111320

/** The frame drawn round the lines themselves, where the server has drawn no picture: as many metres to a step across as
 *  down, with room at the edges for the marks. */
export function frameRound(lines: readonly (readonly LinePoint[])[], width: number, height: number): Frame {
  const all = lines.flat()
  const lats = all.map((one) => one.lat)
  const lons = all.map((one) => one.lon)
  const [south, north] = [Math.min(...lats), Math.max(...lats)]
  const [west, east] = [Math.min(...lons), Math.max(...lons)]
  const [lat, lon] = [(south + north) / 2, (west + east) / 2]
  const across = A_DEGREE_M * Math.cos((lat * Math.PI) / 180)
  const room = 34
  const metersPerPixel = Math.max(
    ((east - west) * across) / (width - 2 * room),
    ((north - south) * A_DEGREE_M) / (height - 2 * room),
    0.5,
  )
  const [halfLon, halfLat] = [(metersPerPixel * width) / 2 / across, (metersPerPixel * height) / 2 / A_DEGREE_M]

  return {
    url: null,
    width,
    height,
    west: lon - halfLon,
    east: lon + halfLon,
    south: lat - halfLat,
    north: lat + halfLat,
    metersPerPixel,
  }
}

export const meet = (one: Taken, other: Taken): boolean =>
  one[0] < other[2] && one[2] > other[0] && one[1] < other[3] && one[3] > other[1]

/** The box a mark or a letter takes round its middle. */
export const round = ([x, y]: XY, across: number, down = across): Taken => [x - across, y - down, x + across, y + down]

/** The letters and the signs that take about half of what another one takes. */
const THIN = /[\sfijlrtI.,:'()-]/g

/** About how wide words are at a size of letter: „Start and finish" is half thin letters,
 *  and counted as if none were, it had no room left beside the points of a course. */
export const wide = (words: string, size: number): number =>
  (words.length * 0.58 - (words.match(THIN) ?? []).length * 0.26) * size

/**
 * MARKS THAT WOULD STAND ON ONE ANOTHER ARE MOVED APART ALONG THE LINE THEY STAND IN, each by as little as will do: the
 * least change that leaves `gap` between every two (the average of a group that is too close is where the group stays).
 * Whoever asks has seen that there is room for all of them between the two ends.
 */
export function spaced(wanted: readonly number[], gap: number, from: number, to: number): number[] {
  const groups: { sum: number; count: number }[] = []

  wanted.forEach((one, at) => {
    let group = { sum: one - at * gap, count: 1 }

    for (let before = groups.at(-1); before && before.sum / before.count > group.sum / group.count; before = groups.at(-1)) {
      groups.pop()
      group = { sum: before.sum + group.sum, count: before.count + group.count }
    }

    groups.push(group)
  })

  const last = to - (wanted.length - 1) * gap

  return groups
    .flatMap(({ sum, count }) => Array.from({ length: count }, () => Math.min(last, Math.max(from, sum / count))))
    .map((one, at) => one + at * gap)
}

/** Marks on a map moved off one another, where a course comes back to a place it has been at: each pair by half of what it
 *  is short of `gap`, until none is. Those in `still`, the start and the finish, stay, and the others go round them. */
export function movedApart(wanted: readonly XY[], gap: number, still: readonly XY[] = []): XY[] {
  const at = [...still, ...wanted]

  for (let round = 0; round < 24; round += 1) {
    for (let one = 0; one < at.length; one += 1) {
      for (let other = one + 1; other < at.length; other += 1) {
        const [a, b] = [oneOf(at, one), oneOf(at, other)]
        const far = length(a, b)

        if (far < gap - 0.01) {
          const [x, y] = far === 0 ? [1, 0] : [(b[0] - a[0]) / far, (b[1] - a[1]) / far]
          const back = one < still.length ? 0 : (gap - far) / 2
          const on = other < still.length ? 0 : gap - far - back

          at[one] = [a[0] - x * back, a[1] - y * back]
          at[other] = [b[0] + x * on, b[1] + y * on]
        }
      }
    }
  }

  return at.slice(still.length)
}

/**
 * WHICH POINTS OF A COURSE CARRY THEIR NUMBER where there is no room for them all, and which are dots: a marathon in
 * the hills may have a hundred of them, and a hundred numbers on a telephone are none. The stations with food and drink keep
 * theirs the longest, since that is what a runner looks for; every point is in the list.
 */
export function numberedOf(
  points: readonly CoursePoint[],
  fits: (count: number) => boolean,
): { numbered: { point: CoursePoint; number: number }[]; dots: CoursePoint[] } {
  const all = points.map((point, at) => ({ point, number: at + 1 }))
  const aids = all.filter(({ point }) => point.kind === 'aid')
  const numbered = [all, aids].find((some) => fits(some.length)) ?? []

  return { numbered, dots: all.filter((one) => !numbered.includes(one)).map(({ point }) => point) }
}

/** The first of `steps` that keeps at least `room` between two figures of a scale, and the last of them where none does. */
export function stepFor(steps: readonly number[], perUnit: number, room: number): number {
  return steps.find((one) => one * perUnit >= room) ?? oneOf(steps, -1)
}

/** Where words stand to the place they name, and what they take. */
export type Spot = { x: number; y: number; anchor: 'start' | 'middle' | 'end'; taken: Taken }

/** Further off, for a place whose own marks stand all round it: on a course with a hundred points the start has a crowd. */
const AWAY = [
  [40, 4.5, 'start'],
  [-40, 4.5, 'end'],
  [0, 48, 'middle'],
  [0, -38, 'middle'],
] as const

/**
 * WHERE THE WORDS OF A PLACE ARE WRITTEN: beside it, over it or under it, wherever they cover the least of what is drawn
 * already and stay inside.
 *
 * @param lines the lines of the drawing, which words may cross if they must
 * @param marks what words never stand on while there is any other place
 */
export function spotFor(
  [x, y]: XY,
  words: string,
  size: number,
  lines: readonly Taken[],
  marks: readonly Taken[],
  [width, height]: XY,
): Spot {
  const across = wide(words, size)
  const inward = Math.min(12, width - 6 - x)
  const outward = Math.max(-12, 6 - x)
  const spots = (
    [
      [15, 4.5, 'start'],
      [-15, 4.5, 'end'],
      [0, 26, 'middle'],
      [0, -16, 'middle'],
      [inward, 27, 'end'],
      [inward, -17, 'end'],
      [outward, 27, 'start'],
      [outward, -17, 'start'],
      [inward, 40, 'end'],
      [outward, 40, 'start'],
      ...AWAY,
    ] as const
  ).map(([right, down, anchor]): Spot => {
    const at = x + right
    const left = anchor === 'start' ? at : anchor === 'end' ? at - across : at - across / 2

    return { x: at, y: y + down, anchor, taken: [left, y + down - size, left + across, y + down + 4] }
  })
  const near = spots.length - AWAY.length
  const cost = (at: number) => {
    const { taken } = oneOf(spots, at)
    const outside = taken[0] < 3 || taken[2] > width - 3 || taken[1] < 3 || taken[3] > height - 24

    return (
      (outside ? 100000 : 0) +
      (at < near ? 0 : 500) +
      marks.filter((one) => meet(one, taken)).length * 1000 +
      lines.filter((one) => meet(one, taken)).length
    )
  }

  return oneOf(spots, spots.reduce((best, _, at) => (cost(at) < cost(best) ? at : best), 0))
}
