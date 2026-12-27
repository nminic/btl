import { at as placeIn, must } from '../../../test/at'
import type { LinePoint } from '../../../data/courses'
import { lineOf, pointKind } from '../../../data/courses'
import { nigdinasCourses } from '../../../test/nigdina'
import { sideBySide } from './beside'
import {
  arrowsAlong,
  evenly,
  frameRound,
  heading,
  heightOf,
  meet,
  movedApart,
  numberedOf,
  oneOf,
  onto,
  pathOf,
  placeAt,
  round,
  spaced,
  spotFor,
  stepFor,
  wide,
  type Frame,
  type XY,
} from './geometry'
import { placesOn } from './mapWords'
import { pillsOn } from './pills'

const point = (km: number, ele: number, lat = 46, lon = 18): LinePoint => ({ km, ele, lat, lon })

const FRAME: Frame = { url: null, width: 700, height: 470, west: 18.5, east: 18.7, north: 46.4, south: 46.3, metersPerPixel: 20 }

const LINES = nigdinasCourses().courses.map(lineOf)

const far = ([ax, ay]: XY, [bx, by]: XY) => Math.hypot(ax - bx, ay - by)

const nearest = (to: XY, line: readonly XY[]) => Math.min(...line.map((one) => far(to, one)))

describe('a place on a course', () => {
  const line = [point(0, 100, 46, 18), point(2, 200, 46.2, 18.4), point(5, 50, 46.5, 18.4)]

  it.each([
    ['at the start', 0, point(0, 100, 46, 18)],
    ['between two of its points', 1, point(1, 150, 46.1, 18.2)],
    ['on one of them', 2, point(2, 200, 46.2, 18.4)],
    ['between the last two', 3.5, point(3.5, 125, 46.35, 18.4)],
    ['at the finish', 5, point(5, 50, 46.5, 18.4)],
    ['past the finish, which is the finish', 6, point(5, 50, 46.5, 18.4)],
  ])('%s', (_, km, place) => {
    const found = placeAt(line, km)

    expect([found.km, found.ele, found.lat, found.lon]).toEqual([place.km, place.ele, place.lat, place.lon].map((one) => expect.closeTo(one, 9)))
  })

  it('is the place itself where a course has two points on one kilometre', () => {
    expect(placeAt([point(1, 10), point(1, 20)], 1).ele).toBe(10)
  })
})

describe('from the ground to the drawing', () => {
  it('goes straight along both edges, as the picture was drawn, at whatever width it is shown', () => {
    expect(onto(FRAME, 700)({ lat: 46.4, lon: 18.5 })).toEqual([0, 0])
    expect(onto(FRAME, 350)({ lat: 46.3, lon: 18.7 }).map(Math.round)).toEqual([350, 235])
    expect(onto(FRAME, 1000)({ lat: 46.375, lon: 18.55 }).map(Math.round)).toEqual([250, 168])
    expect(heightOf(FRAME, 350)).toBe(235)
  })

  it('draws its own frame round a line where there is no picture, as many metres across as down', () => {
    for (const { line } of LINES) {
      const frame = frameRound([line], 326, 300)
      const places = line.map(onto(frame, 326))
      const [x, y] = [places.map(([one]) => one), places.map(([, one]) => one)]
      const metres = { across: (frame.east - frame.west) * 111320 * Math.cos((((frame.north + frame.south) / 2) * Math.PI) / 180), down: (frame.north - frame.south) * 111320 }

      expect(Math.min(...x, ...y)).toBeGreaterThan(33.9)
      expect(Math.max(...x)).toBeLessThan(292.1)
      expect(Math.max(...y)).toBeLessThan(266.1)
      expect(metres.across / 326).toBeCloseTo(metres.down / 300, 6)
      expect(metres.down / 300).toBeCloseTo(frame.metersPerPixel, 6)
      /* It is as large as the room lets it be. */
      expect(Math.max(Math.max(...x) - Math.min(...x) - 258, Math.max(...y) - Math.min(...y) - 232)).toBeCloseTo(0, 6)
    }
  })

  it('draws a frame even round one single place', () => {
    expect(frameRound([[point(0, 1)]], 326, 300).metersPerPixel).toBe(0.5)
  })
})

describe('a line', () => {
  it('is walked in even steps and keeps its two ends', () => {
    expect(evenly([[0, 0], [5, 0], [5, 5]], 2)).toEqual([[0, 0], [2, 0], [4, 0], [5, 1], [5, 3], [5, 5], [5, 5]])
    expect(pathOf([[0, 1.26], [2, 3]])).toBe('M0.0 1.3L2.0 3.0')
  })

  it('says which way it goes, and to the right where it does not go at all', () => {
    expect(heading([[0, 0], [0, 10], [0, 20]], 1, 1)).toEqual([0, 1])
    expect(heading([[0, 0], [10, 0], [20, 0]], 0, 5)).toEqual([1, 0])
    expect(heading([[3, 3]], 0, 2)).toEqual([0, 0])
  })

  it('carries arrows that point the way it is run', () => {
    const there = arrowsAlong([[0, 0], [100, 0]], 40)
    const back = arrowsAlong([[100, 0], [0, 0]], 40)

    expect(there.map((one) => one.at[0])).toEqual([20, 60, 100])
    expect(new Set(there.map((one) => one.turn))).toEqual(new Set([0]))
    expect(new Set(back.map((one) => one.turn))).toEqual(new Set([180]))
  })
})

describe('marks that would stand on one another', () => {
  it.each<[string, number[], number[]]>([
    ['stay where they are when there is room', [20, 60, 90], [20, 60, 90]],
    ['are moved apart by as little as will do', [50, 52], [46, 56]],
    ['are moved off a third they are pushed into', [40, 50, 52], [37.333, 47.333, 57.333]],
    ['do not leave the edge on the left', [1, 3], [5, 15]],
    ['do not leave the edge on the right', [97, 99], [85, 95]],
    ['none at all', [], []],
  ])('%s', (_, wanted, placed) => {
    expect(spaced(wanted, 10, 5, 95).map((one) => Math.round(one * 1000) / 1000)).toEqual(placed)
  })

  it('are numbered while they fit, then only the stations, then none', () => {
    const points = ['other', 'aid', 'control', 'aid'].map((kind, id) => ({ id, name: `T${String(id)}`, kind: pointKind(kind), km: id, lat: 46, lon: 18 }))
    const drawn = (most: number) => {
      const { numbered, dots } = numberedOf(points, (count) => count <= most)

      return [numbered.map((one) => one.number), dots.map((one) => one.id)]
    }

    expect(drawn(4)).toEqual([[1, 2, 3, 4], []])
    expect(drawn(3)).toEqual([[2, 4], [0, 2]])
    expect(drawn(1)).toEqual([[], [0, 1, 2, 3]])
  })

  it('are moved apart on the map too, each by half, even from one very place', () => {
    const [one, two, alone] = movedApart([[100, 100], [100, 100], [300, 300]], 20)

    expect(far(must(one, 'the first'), must(two, 'the second'))).toBeCloseTo(20, 1)
    expect(alone).toEqual([300, 300])
    expect(movedApart([[0, 0], [10, 0]], 20)).toEqual([[-5, 0], [15, 0]])
  })

  it('go round the start and the finish, which stay where they are', () => {
    const ends: XY[] = [[0, 0], [5, 0]]

    /* The whole of what is short is gone by the mark, and an end is not among what comes back. */
    expect(movedApart([[-10, 0]], 20, ends)).toEqual([[-20, 0]])
    expect(movedApart([[60, 0]], 20, ends)).toEqual([[60, 0]])
    expect(ends).toEqual([[0, 0], [5, 0]])
  })
})

describe('a scale', () => {
  it('takes the first step with room between two figures, and the widest where none has', () => {
    expect(stepFor([1, 2, 5], 30, 44)).toBe(2)
    expect(stepFor([1, 2, 5], 60, 44)).toBe(1)
    expect(stepFor([1, 2, 5], 1, 44)).toBe(5)
  })

  it('says so when something is asked for that is not there', () => {
    expect(() => oneOf([], 0)).toThrow('nothing at 0 of 0')
  })
})

describe('the words of a place', () => {
  const free = (x: number, y: number) => spotFor([x, y], 'Start i cilj', 13, [], [], [700, 470])

  it('stand beside it, on the side that has room', () => {
    expect(free(300, 200)).toMatchObject({ x: 315, anchor: 'start' })
    expect(free(690, 200)).toMatchObject({ x: 675, anchor: 'end' })
  })

  it('go off a mark and off a line, and rather over a line than over a mark', () => {
    const right = round([350, 200], 30, 6)
    const everywhereElse = [round([250, 200], 30, 6), round([300, 235], 60, 22), round([300, 178], 60, 12)]

    expect(spotFor([300, 200], 'Start', 13, [], [right], [700, 470]).anchor).not.toBe('start')
    expect(spotFor([300, 200], 'Start', 13, [right], [], [700, 470]).anchor).not.toBe('start')
    expect(spotFor([300, 200], 'Start', 13, [right], everywhereElse, [700, 470])).toMatchObject({ x: 315, anchor: 'start' })
  })

  it('go further off where a crowd of marks stands all round the place, and only there', () => {
    const crowd = Array.from({ length: 12 }, (_, at) => at * (Math.PI / 6)).map((turn) =>
      round([300 + 24 * Math.cos(turn), 200 + 24 * Math.sin(turn)], 9),
    )
    const { taken } = spotFor([300, 200], 'Start i cilj', 13, [], crowd, [700, 470])
    const across = [round([360, 200], 60, 9)]

    expect(crowd.filter((one) => meet(one, taken))).toEqual([])
    expect(Math.abs(spotFor([300, 200], 'Start i cilj', 13, across, [], [700, 470]).y - 200)).toBeLessThan(30)
  })

  it('keep inside the drawing in each of its corners', () => {
    for (const [x, y] of [[4, 4], [696, 4], [4, 440], [696, 440]] as const) {
      const { taken } = free(x, y)

      expect(taken[0]).toBeGreaterThanOrEqual(3)
      expect(taken[1]).toBeGreaterThanOrEqual(3)
      expect(taken[2]).toBeLessThanOrEqual(697)
      expect(taken[3]).toBeLessThanOrEqual(446)
    }
  })
})

describe('the courses of one event side by side', () => {
  const straight = (y: number, from = 0, to = 200): XY[] => [[from, y], [to, y]]
  const inTheMiddle = (line: readonly XY[]) => placeIn(line, Math.floor(line.length / 2))

  it('run beside one another on a road they share, in their order, and meet at both ends', () => {
    const [one, two, alone] = sideBySide([straight(100), straight(100), straight(300)], 4)

    expect(inTheMiddle(must(one, 'the first'))[1]).toBeCloseTo(98, 1)
    expect(inTheMiddle(must(two, 'the second'))[1]).toBeCloseTo(102, 1)
    expect(inTheMiddle(must(alone, 'the one alone'))[1]).toBe(300)
    expect(must(one, 'the first')[0]?.[1]).toBeCloseTo(100, 0)
    expect(must(two, 'the second').at(-1)?.[1]).toBeCloseTo(100, 0)
  })

  it('keep their side where one of them runs the road the other way', () => {
    const [one, two] = sideBySide([straight(100), straight(100, 200, 0)], 4)

    expect(inTheMiddle(must(one, 'the first'))[1]).toBeCloseTo(98, 1)
    expect(inTheMiddle(must(two, 'the second'))[1]).toBeCloseTo(102, 1)
  })

  it('stay where they are where they only cross', () => {
    const [across, down] = sideBySide([straight(100), [[100, 0], [100, 200]]], 4)

    expect(must(across, 'the one across').every(([, y]) => Math.abs(y - 100) < 0.01)).toBe(true)
    expect(must(down, 'the one down').every(([x]) => Math.abs(x - 100) < 0.01)).toBe(true)
  })

  it('never leave the road by more than their number asks, and never tie a knot, on the five of Nigdina', () => {
    const frame = must(nigdinasCourses().map.all, 'the frame of all').wide
    const drawn = LINES.map((one) => one.line.map(onto(frame, 700)))
    const moved = sideBySide(drawn, 4.6)

    moved.forEach((line, at) => {
      const road = evenly(placeIn(drawn, at), 1)

      expect(Math.max(...line.map((one) => nearest(one, road)))).toBeLessThan(13)
    })
    /* No step of a line is longer than a step of the road it follows could make it: a line that turned over jumps. */
    expect(Math.max(...moved.flatMap((line) => line.slice(1).map((one, at) => far(one, placeIn(line, at)))))).toBeLessThan(4)
  })
})

describe('the names round a course', () => {
  const place = (name: string, kind: 'town' | 'peak' | 'locality' | 'village', lon: number, ele: number | null = null) => ({ name, kind, lat: 46.35, lon, ele })
  const named = (places: Parameters<typeof placesOn>[0], metres = 5, narrow = false, taken: Parameters<typeof placesOn>[2] = []) =>
    placesOn(places, onto(FRAME, 700), taken, [700, 470], metres, narrow).map((one) => one.name)

  it('are written in their order, whichever stand on nothing', () => {
    expect(named([place('Nigdograd', 'town', 18.6), place('Jasnovo', 'village', 18.601), place('Lipnište', 'locality', 18.65)])).toEqual(['Nigdograd', 'Lipnište'])
    expect(named([place('Nigdograd', 'town', 18.6), place('Jasnovo', 'village', 18.65)], 5, false, [round([350, 235], 20)])).toEqual(['Jasnovo'])
    expect(named([place('Nigdograd', 'town', 18.501)])).toEqual([])
    expect(named([place('Rad-vrh', 'peak', 18.6, 205)])).toEqual(['Rad-vrh 205'])
  })

  it('leave out what a small or a wide map has no room for', () => {
    const both = [place('Rad-vrh', 'peak', 18.6, 205), place('Lipnište', 'locality', 18.65)]

    expect(named(both, 20)).toEqual(['Rad-vrh 205'])
    expect(named(both, 5, true)).toEqual(['Lipnište'])
  })

  it.each([
    [5, false, 9],
    [20, false, 14],
    [5, true, 6],
  ])('are no more than fit the map (%s m, narrow %s)', (metres, narrow, most) => {
    const many = Array.from({ length: 20 }, (_, at) => ({ name: 'A', kind: 'village' as const, lat: 46.31 + (at % 5) * 0.018, lon: 18.52 + Math.floor(at / 5) * 0.04, ele: null }))

    expect(named(many, metres, narrow)).toHaveLength(most)
  })
})

describe('the labels of the courses on the map of them all', () => {
  it.each([
    ['wide', 700],
    ['narrow', 326],
  ] as const)('stand off one another, off the marks and inside, on the five of Nigdina (%s)', (which, width) => {
    const frame = must(nigdinasCourses().map.all, 'the frame of all')[which]
    const height = heightOf(frame, width)
    const drawn = LINES.map((one) => one.line.map(onto(frame, width)))
    const marks = drawn.flatMap((one) => [round(placeIn(one, 0), 11), round(placeIn(one, one.length - 1), 11)])
    const pills = pillsOn(drawn, ['42,7', '32,5', '15,9', '8,4', '3,4'], marks, [width, height])
    const boxes = [...marks, ...pills.map((one) => one.taken)]

    expect(pills.map((one) => one.words)).toEqual(['42,7', '32,5', '15,9', '8,4', '3,4'])
    pills.forEach((pill, at) => {
      expect(boxes.filter((one) => one !== pill.taken && meet(one, pill.taken)), pill.words).toEqual([])
      expect(pill.at[0] - pill.across).toBeGreaterThanOrEqual(3)
      expect(pill.at[0] + pill.across).toBeLessThanOrEqual(width - 3)
      /* On its own line or right beside it. */
      expect(nearest(pill.at, evenly(placeIn(drawn, at), 1)), pill.words).toBeLessThan(29)
    })
  })

  it('stand where a course is alone', () => {
    const [pill] = pillsOn([[[100, 100], [300, 100]].flatMap(() => evenly([[100, 100], [600, 100]], 4)), evenly([[100, 104], [400, 104]], 4)], ['a', 'b'], [], [700, 470])

    expect(must(pill, 'the first label').at[0]).toBeGreaterThan(430)
  })
})

describe('letters', () => {
  it('are as wide as there are of them', () => {
    expect(wide('abcd', 10)).toBeCloseTo(23.2)
    expect(wide('til ', 10)).toBeCloseTo(12.8)
  })
})
