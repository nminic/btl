import { describe, expect, it } from 'vitest'
import { anAtlas, SQUARES, type Ran } from '../../../test/aMap'
import { must } from '../../../test/at'
import { between, countryFrame, onScreen, placeFrame, restingFrame, wayTo, wholeFrame, type Camera, type Size } from './camera'
import { cornersOf } from './mercator'
import { outlinesOf } from './outlines'

const WIDE: Size = { width: 720, height: 500 }
const NARROW: Size = { width: 294, height: 360 }
const SQUARE = outlinesOf(SQUARES)
const NONE = new Map()

const RAN: Ran[] = [
  ['2023-03-05', 'beograd'],
  ['2023-04-05', 'nis'],
  ['2024-03-05', 'sombor'],
  ['2025-03-05', 'zagreb'],
]
const HOME = Array.from({ length: 30 }, (_, at): Ran => must(RAN[at % 4], 'RAN at 4'))

const isInside = (points: { x: number; y: number }[], camera: Camera, size: Size, edge: number) =>
  points.every((one) => {
    const [x, y] = onScreen(one, camera, size)

    return x >= edge - 0.01 && y >= edge - 0.01 && x <= size.width - edge + 0.01 && y <= size.height - edge + 0.01
  })
const corners = (code: string) => cornersOf(must(SQUARE.get(code), 'SQUARE.get code').main).map(([x, y]) => ({ x, y }))

describe('the picture at rest', () => {
  it('holds every place that is lit, with room for the names, on a desk and on a telephone', () => {
    const atlas = anAtlas(RAN)

    expect(isInside(atlas.lit, restingFrame(atlas, WIDE, Infinity, SQUARE), WIDE, 30)).toBe(true)
    expect(isInside(atlas.lit, restingFrame(atlas, NARROW, Infinity, SQUARE), NARROW, 30)).toBe(true)
  })

  it('widens as the years go by, and shows the whole country while everything is in one', () => {
    const atlas = anAtlas(RAN)
    const [, , , abroad] = atlas.runs
    const before = restingFrame(atlas, WIDE, must(abroad, 'abroad').at - 0.01, SQUARE)
    const after = restingFrame(atlas, WIDE, must(abroad, 'abroad').at, SQUARE)

    expect(isInside(corners('RS'), before, WIDE, 14)).toBe(true)
    expect(after.x).toBeLessThan(before.x)
    expect(isInside(atlas.lit, before, WIDE, 0)).toBe(false)
    expect(isInside(atlas.lit, after, WIDE, 30)).toBe(true)
  })

  it('leaves the far journeys out, and all of it holds them', () => {
    const atlas = anAtlas([...HOME, ['2025-06-01', 'losAngeles']])
    const [far] = atlas.far

    expect(isInside([must(far, 'far')], restingFrame(atlas, WIDE, Infinity, SQUARE), WIDE, 0)).toBe(false)
    expect(isInside(atlas.lit, wholeFrame(atlas, WIDE), WIDE, 30)).toBe(true)
  })

  it('is of the country of the first run before anything is lit and where no run has a place', () => {
    const atlas = anAtlas(RAN)
    const nowhere = anAtlas([['2025-03-05', 'HR']])

    expect(isInside(corners('RS'), restingFrame(atlas, WIDE, 0, SQUARE), WIDE, 14)).toBe(true)
    expect(isInside(corners('HR'), restingFrame(nowhere, WIDE, Infinity, SQUARE), WIDE, 14)).toBe(true)
    expect(restingFrame(nowhere, WIDE, Infinity, NONE)).toEqual({ x: 21, y: -47, scale: 45 })
    /* A map of no width has a scale too, from which there is a way to another picture. */
    expect(restingFrame(nowhere, { width: 0, height: 0 }, Infinity, NONE).scale).toBeGreaterThan(0)
  })

  it('stands over one town in its region and not over the town alone', () => {
    const one = restingFrame(anAtlas([['2025-03-05', 'nis']]), WIDE, Infinity, NONE)

    expect(WIDE.width / one.scale).toBeGreaterThan(3.2)
    expect(WIDE.width / one.scale).toBeLessThan(4)
  })
})

describe('the picture of a country and of a place', () => {
  const atlas = anAtlas([...RAN, ['2025-06-01', 'losAngeles'], ['2025-07-01', 'SK']])
  const country = (code: string) => must(atlas.countries.find((one) => one.code === code), 'atlas.countries.find one one.code code')

  it('is of the whole of it, or of where he ran in a wide one, or of everything where neither is known', () => {
    expect(isInside(corners('RS'), countryFrame(country('RS'), atlas, WIDE, SQUARE), WIDE, 14)).toBe(true)

    const states = countryFrame(country('US'), atlas, WIDE, SQUARE)

    expect(isInside(corners('US'), states, WIDE, 0)).toBe(false)
    expect(states.x).toBeCloseTo(-118.24)
    expect(countryFrame(country('SK'), atlas, WIDE, SQUARE).x).toBeCloseTo(wholeFrame(atlas, WIDE).x)
  })

  it('stands a wide country whole where he ran in it at no known place', () => {
    const abroad = anAtlas([['2025-07-01', 'SK']])
    const wide = new Map([['SK', must(SQUARE.get('US'), 'SQUARE.get US')]])

    expect(isInside(corners('US'), countryFrame(must(abroad.countries[0], 'abroad.countries 0'), abroad, WIDE, wide), WIDE, 14)).toBe(true)
  })

  it('stands a place above the middle where its list lies over the foot, and never closer than the closest', () => {
    const [place] = atlas.lit
    const [, wide] = onScreen(must(place, 'place'), placeFrame(must(place, 'place'), WIDE, 70), WIDE)
    const [across, high] = onScreen(must(place, 'place'), placeFrame(must(place, 'place'), NARROW, 70), NARROW)

    expect(wide).toBeCloseTo(250)
    expect(across).toBeCloseTo(147)
    expect(high).toBeCloseTo(360 * 0.34)
    expect(placeFrame(must(place, 'place'), WIDE, 900).scale).toBe(190)
  })
})

describe('the way from one picture to another', () => {
  const [from, to]: [Camera, Camera] = [
    { x: 20, y: -50, scale: 10 },
    { x: 10, y: -40, scale: 40 },
  ]

  it('begins at one, ends at the other and halves the scale by its logarithm', () => {
    expect(between(from, to, 0).x).toBeCloseTo(20)
    expect(between(from, to, 0).y).toBeCloseTo(-50)
    expect(between(from, to, 0).scale).toBeCloseTo(10)
    expect(between(from, to, 1).x).toBeCloseTo(10)
    expect(between(from, to, 1).scale).toBeCloseTo(40)
    expect(between(from, to, 0.5).scale).toBeCloseTo(20)
    expect(between(from, { ...from, x: 10 }, 0.25).x).toBeCloseTo(17.5)
  })

  it('is as long as what moves in it', () => {
    expect(wayTo(from, from)).toBe(0)
    expect(wayTo(from, { ...from, x: 21 })).toBe(10)
    expect(wayTo(from, { ...from, y: -48 })).toBe(20)
    expect(wayTo(from, { ...from, scale: 20 })).toBeCloseTo(200 * Math.log(2))
  })
})
