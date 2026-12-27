import { describe, expect, it } from 'vitest'
import { anAtlas, goingTo, type Ran } from '../../../test/aMap'
import { must } from '../../../test/at'
import type { Camera, Size } from './camera'
import { countedAt, labelsOf, lightAt, lightSize, litBy, placeAt, spotsOf, type Moment, type Spot } from './scene'

const SIZE: Size = { width: 720, height: 500 }
const CAMERA: Camera = { x: 20, y: -50, scale: 40 }
const END: Moment = { second: Infinity, playing: false, end: true }
const at = (second: number): Moment => ({ second, playing: true, end: false })

const RAN: Ran[] = [
  ['2023-03-05', 'beograd'],
  ['2023-04-05', 'nis'],
  ['2024-03-05', 'beograd'],
  ['2025-03-05', 'zagreb'],
  ['2025-04-05', 'SK'],
]
const atlas = anAtlas(RAN, { going: [[8, 'bec'], [9, 'nis']], planned: [goingTo(8, 'Beč', '2027-10-10'), goingTo(9, 'Niš', '2027-11-10')] })
const secondOf = (index: number) => must(atlas.runs[index], 'atlas.runs index').at

describe('what is lit', () => {
  it('is what was run by that moment, and everything at the end', () => {
    expect(litBy(atlas.runs, at(secondOf(1)))).toBe(2)
    expect(litBy(atlas.runs, at(secondOf(1) - 0.001))).toBe(1)
    expect(litBy(atlas.runs, at(Infinity))).toBe(5)
    expect(litBy(atlas.runs, { second: 0, playing: false, end: true })).toBe(5)
  })

  it('is counted in countries, places and races, a race without a place in its country alone', () => {
    expect(countedAt(atlas, at(0))).toEqual({ countries: 0, places: 0, runs: 0 })
    expect(countedAt(atlas, at(secondOf(2)))).toEqual({ countries: 1, places: 2, runs: 3 })
    expect(countedAt(atlas, END)).toEqual({ countries: 3, places: 3, runs: 5 })
  })

  it('stands on the picture at its place, most runs first, and what is planned only at the end', () => {
    const names = (moment: Moment) => spotsOf(atlas, CAMERA, SIZE, moment).map((one) => [one.place.name, one.lit])

    expect(names(at(secondOf(2)))).toEqual([
      ['Beograd', 2],
      ['Niš', 1],
    ])
    expect(names(END)).toEqual([
      ['Beograd', 2],
      ['Niš', 1],
      ['Zagreb', 1],
      ['Beč', 0],
    ])

    const [beograd] = spotsOf(atlas, CAMERA, SIZE, END)

    expect(must(beograd, 'beograd').x).toBeCloseTo((20.47 - 20) * 40 + 360)
  })

  it('reaches farther where more was run, and draws in from far away', () => {
    const [two, one] = spotsOf(atlas, CAMERA, SIZE, END)
    const [far] = spotsOf(atlas, { ...CAMERA, scale: 4 }, SIZE, END)

    expect(must(two, 'two').reach).toBeGreaterThan(must(one, 'one').reach)
    expect(must(far, 'far').reach).toBeLessThan(must(two, 'two').reach)
    expect(lightSize(must(one, 'one'))).toBe(must(one, 'one').reach)
    expect(lightSize(must(two, 'two'))).toBeLessThan(must(two, 'two').reach)
  })

  it('sets every light of a place apart from the others and inside its reach', () => {
    const spot: Spot = { place: must(atlas.lit[0], 'atlas.lit 0'), x: 100, y: 100, reach: 40, lit: 60, apart: 40 / Math.sqrt(60) }
    const lights = Array.from({ length: 60 }, (_, index) => lightAt(spot, index))
    const gaps = lights.flatMap(([x, y], index) => lights.slice(index + 1).map(([x2, y2]) => Math.hypot(x - x2, y - y2)))

    expect(Math.min(...gaps)).toBeGreaterThan(2 * lightSize(spot))
    expect(Math.max(...lights.map(([x, y]) => Math.hypot(x - 100, y - 100)))).toBeLessThanOrEqual(40)
    expect(lightAt({ ...spot, lit: 1 }, 0)).toEqual([100, 100])
  })
})

describe('the names on the picture', () => {
  const [beograd, nis, zagreb, bec] = spotsOf(atlas, CAMERA, SIZE, END).map((spot) => ({ ...spot, reach: 8 }))
  const spot = (of: Spot | undefined, x: number, y: number, over: Partial<Spot> = {}): Spot => ({ ...must(of, 'of'), x, y, ...over })
  const labels = (spots: Spot[], size = SIZE, shown: (one: Spot) => boolean = () => true) =>
    labelsOf(spots, size, (said) => said.length * 7, 1, shown)

  it('stand to the right, and to the left, under or over where that is taken', () => {
    expect(labels([spot(beograd, 300, 200)])).toEqual([{ said: 'Beograd', x: 315, y: 200, lit: true }])
    expect(labels([spot(beograd, 690, 200)])).toEqual([{ said: 'Beograd', x: 690 - 15 - 49, y: 200, lit: true }])
    expect(labels([spot(beograd, 40, 200)], { width: 80, height: 500 })).toEqual([{ said: 'Beograd', x: 15.5, y: 221, lit: true }])
    expect(labels([spot(beograd, 40, 480)], { width: 80, height: 500 })).toEqual([{ said: 'Beograd', x: 15.5, y: 460, lit: true }])
  })

  it('give way to the names before them and to the lights of the others, and are left out where nothing is free', () => {
    const crowd = [spot(beograd, 300, 200), spot(nis, 340, 200)]

    expect(labels(crowd).map((one) => [one.said, one.x])).toEqual([
      ['Beograd', 300 - 15 - 49],
      ['Niš', 355],
    ])
    expect(labels([spot(beograd, 40, 20), spot(nis, 45, 25)], { width: 80, height: 40 })).toEqual([])
    expect(labels([spot(beograd, 300, 200), spot(nis, 380, 203, { reach: 3 })]).map((one) => one.said)).toEqual(['Beograd', 'Niš'])
  })

  it('say which are only planned, and none for a place outside the picture or a dimmed one', () => {
    expect(labels([spot(bec, 300, 200, { lit: 0 })])).toEqual([{ said: 'Beč', x: 315, y: 200, lit: false }])
    expect(labels([spot(zagreb, 720, 200), spot(nis, 300, -5)])).toEqual([])
    expect(labels([spot(nis, 300, 200), spot(zagreb, 500, 400)], SIZE, (one) => one.place.name === 'Zagreb').map((one) => one.said)).toEqual(['Zagreb'])
  })

  it('are at most nine on a telephone, sixteen on a tablet and twenty six on a desk', () => {
    const many = Array.from({ length: 60 }, (_, index) => spot(nis, 30 + (index % 4) * 65, 30 + Math.floor(index / 4) * 40, { reach: 2 }))
    const count = (width: number) => labels(many, { width, height: 900 }).length

    expect([count(360), count(700), count(1000)]).toEqual([9, 16, 26])
  })
})

describe('the place under the pointer', () => {
  const spots = spotsOf(atlas, CAMERA, SIZE, END)
  const [beograd, nis] = [must(spots[0], 'spots 0'), must(spots[1], 'spots 1')]

  it('is the nearest one within reach, and farther for a finger', () => {
    expect(placeAt(spots, beograd.x + 2, beograd.y, 16)?.name).toBe('Beograd')
    expect(placeAt(spots, nis.x + 20, nis.y, 16)).toBeNull()
    expect(placeAt(spots, nis.x + 20, nis.y, 26)?.name).toBe('Niš')
    expect(placeAt([beograd, { ...nis, x: beograd.x + 20, y: beograd.y }], beograd.x + 17, beograd.y, 26)?.name).toBe('Niš')
  })
})
