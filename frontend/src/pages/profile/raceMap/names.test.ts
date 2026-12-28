import { describe, expect, it } from 'vitest'
import { aFullAtlas, anAtlas, goingTo, type Ran } from '../../../test/aMap'
import { must } from '../../../test/at'
import { restingFrame, type Size } from './camera'
import type { Box } from './mercator'
import { namesOn, planOf, type Label, type Letters, type Picture } from './names'
import { spotsOf, type Moment, type Spot } from './scene'

/* THE AXES: one of the first names against one beyond them; a large light against a small one; under a button against
   clear of it; the picture at rest against one on the way; a name that stood in the picture before against a new one; and
   whether the room of a name lasts to the end of the way. */

const SIZE: Size = { width: 720, height: 500 }
const END: Moment = { second: Infinity, playing: false, end: true }
const LETTERS: Letters = { letter: 1, wide: (said) => said.length * 7 }

const RAN: Ran[] = [
  ['2023-03-05', 'beograd'],
  ['2023-04-05', 'nis'],
  ['2024-03-05', 'beograd'],
  ['2025-03-05', 'zagreb'],
]
const atlas = anAtlas(RAN, { going: [[8, 'bec']], planned: [goingTo(8, 'Beč', '2027-10-10')] })
const [beograd, nis, zagreb, bec] = spotsOf(atlas, { x: 20, y: -50, scale: 40 }, SIZE, END).map((spot) => ({ ...spot, reach: 8 }))

const spot = (of: Spot | undefined, x: number, y: number, over: Partial<Spot> = {}): Spot => ({ ...must(of, 'of'), x, y, ...over })
/** The places of the cases, one for each name in every picture: a plan knows a place by itself and not by its name. */
const places = new Map<string, Spot['place']>()
/** A place with a name of its own, whose light is small. */
const small = (name: string, x: number, y: number): Spot => {
  const one = spot(nis, x, y, { reach: 3 })
  const place = places.get(name) ?? { ...one.place, name }

  places.set(name, place)

  return { ...one, place }
}
const picture = (spots: Spot[], over: Partial<Picture> = {}): Picture => ({ spots, size: SIZE, shown: () => true, buttons: [], over: [], ...over })
const resting = (one: Picture, letters = LETTERS) => namesOn(one, letters, planOf([], { at: 0, picture: one }, letters), 0, null)
const stands = (names: Label[]) => names.map(({ said, x, y, lit }) => ({ said, x, y, lit }))
const said = (names: Label[]) => names.map((one) => one.said)

/** Nine places in a column on the left, which take the first names of a telephone. */
const TELEPHONE: Size = { width: 400, height: 500 }
const nine = Array.from({ length: 9 }, (_, at) => small(`P${at}`, 20, 30 + at * 50))
const names9 = nine.map((one) => one.place.name)

describe('the names of a picture at rest', () => {
  it('stand to the right, and to the left, under or over where that is taken', () => {
    const narrow = { size: { width: 80, height: 500 } }

    expect(stands(resting(picture([spot(beograd, 300, 200)])))).toEqual([{ said: 'Beograd', x: 315, y: 200, lit: true }])
    expect(stands(resting(picture([spot(beograd, 690, 200)])))).toEqual([{ said: 'Beograd', x: 690 - 15 - 49, y: 200, lit: true }])
    expect(stands(resting(picture([spot(beograd, 40, 200)], narrow)))).toEqual([{ said: 'Beograd', x: 15.5, y: 221, lit: true }])
    expect(stands(resting(picture([spot(beograd, 40, 480)], narrow)))).toEqual([{ said: 'Beograd', x: 15.5, y: 460, lit: true }])
  })

  it('stand farther from their light, and take more of the picture, with larger letters', () => {
    const large = { letter: 2, wide: (one: string) => one.length * 14 }
    const narrow = { size: { width: 120, height: 500 } }

    expect(stands(resting(picture([spot(beograd, 60, 200)], narrow), large))).toEqual([{ said: 'Beograd', x: 11, y: 234, lit: true }])
    expect(stands(resting(picture([spot(beograd, 60, 470)], narrow), large))).toEqual([{ said: 'Beograd', x: 11, y: 438, lit: true }])
    expect(said(resting(picture([small('Ada', 300, 200), small('Bor', 300, 226)], { size: { width: 370, height: 500 } }), large))).toEqual(['Ada', 'Bor'])
    expect(resting(picture([small('Ada', 300, 200), small('Bor', 300, 226)]), large).map((one) => one.side)).toEqual([0, 1])
    expect(resting(picture([small('Ada', 300, 200), small('Bor', 300, 226)])).map((one) => one.side)).toEqual([0, 0])
  })

  it('give way to the names before them and to the large lights, and are left out where nothing is free', () => {
    expect(resting(picture([spot(beograd, 300, 200), spot(nis, 340, 200)])).map((one) => [one.said, one.x])).toEqual([
      ['Beograd', 300 - 15 - 49],
      ['Niš', 355],
    ])
    expect(resting(picture([spot(beograd, 40, 20), spot(nis, 45, 25)], { size: { width: 80, height: 40 } }))).toEqual([])
    expect(resting(picture([spot(beograd, 300, 200), spot(nis, 380, 203, { reach: 3 })])).map((one) => [one.said, one.side])).toEqual([
      ['Beograd', 0],
      ['Niš', 0],
    ])
    expect(resting(picture([spot(beograd, 300, 200), spot(bec, 330, 200, { lit: 0, reach: 4 })])).map((one) => one.side)).toEqual([1, 0])
  })

  it('say which are only planned, and none for a place outside the picture or a dimmed one', () => {
    expect(stands(resting(picture([spot(bec, 300, 200, { lit: 0 })])))).toEqual([{ said: 'Beč', x: 315, y: 200, lit: false }])
    expect(resting(picture([spot(zagreb, 720, 200), spot(nis, 300, -5), spot(beograd, 3, 200), spot(bec, 300, 497)]))).toEqual([])
    expect(
      said(resting(picture([spot(nis, 300, 200), spot(zagreb, 500, 400)], { shown: (one) => one.place.name === 'Zagreb' }))),
    ).toEqual(['Zagreb'])
  })

  /* Owner, 28.12.2026: „zašto se u ovoj animaciji ne ispiše veći broj mesta?” */
  it('are as many as have room', () => {
    const many = Array.from({ length: 60 }, (_, at) => small(`M${at}`, 30 + (at % 4) * 65, 30 + Math.floor(at / 4) * 40))

    for (const width of [360, 700, 1000]) {
      expect(resting(picture(many, { size: { width, height: 900 } }))).toHaveLength(60)
    }
  })

  it.each([
    [499, 9],
    [500, 16],
    [799, 16],
    [800, 26],
  ])('stand on a small light where there is no other side, as one of the first, on a picture %i wide %i of them, and beyond them on none', (width, most) => {
    const all = Array.from({ length: 40 }, (_, at) => small(`Ime ${at}`, 60 + (at % 4) * 110, 40 + Math.floor(at / 4) * 60))
    const around = (one: Spot, sides: number[][]) => sides.map(([x = 0, y = 0]) => small('x'.repeat(200), one.x + x, one.y + y))
    const RIGHT = [30, 0]
    const dots = all.flatMap((one, at) => around(one, at < 32 ? [RIGHT, [-30, 0], [0, 16], [0, -16]] : [RIGHT]))
    const names = resting(picture([...all, ...dots], { size: { width, height: 700 } }))
    const over = names.filter((one) => dots.some((dot) => dot.x > one.x && dot.x < one.x + one.said.length * 7 && Math.abs(dot.y - one.y) < 3))

    expect(over).toHaveLength(most)
    expect(said(over)).toEqual(Array.from({ length: most }, (_, at) => `Ime ${at}`))
    expect(names.length).toBeGreaterThan(most)
  })

  /* A name that covers the light of another place, or stands as near to it as to its own, reads as the name of that place. */
  it('stand on the first side where they are nearer to their own light than to any other', () => {
    const at = (...lights: [number, number][]) =>
      resting(picture([spot(beograd, 300, 200), ...lights.map(([x, y]) => small('x'.repeat(200), x, y))])).map((one) => one.side)
    const [LEFT, UNDER, OVER]: [number, number][] = [
      [250, 200],
      [300, 223],
      [300, 178],
    ]

    expect(at([330, 200])).toEqual([1])
    expect(at([330, 200], must(LEFT, 'left'))).toEqual([2])
    expect(at([330, 200], must(LEFT, 'left'), must(UNDER, 'under'))).toEqual([3])
    expect(at([330, 200], must(LEFT, 'left'), must(UNDER, 'under'), must(OVER, 'over')), 'it is lost').toEqual([0])
    /* The name ends at 300 + 8 + 7 + 49 + 4, three from its own light as it begins, and the other light reaches 3. */
    expect(at([368 + 3 + 2.9, 200])).toEqual([1])
    expect(at([368 + 3 + 3, 200])).toEqual([0])
  })

  it('that go to another side take the place of no other', () => {
    expect(
      resting(picture([spot(beograd, 300, 200), small('x'.repeat(200), 330, 200)], { buttons: [[230, 190, 280, 210]] })).map((one) => one.side),
      'it goes under a button',
    ).toEqual([2])
    expect(
      resting(picture([spot(beograd, 300, 200), small('Niš', 230, 200), small('x'.repeat(200), 330, 200)])).map((one) => [one.said, one.side]),
    ).toEqual([
      ['Beograd', 2],
      ['Niš', 0],
    ])
  })

  it('go also where one that went before them has left the room', () => {
    const lights = [[330, 200], [300, 223], [300, 178], [190, 211]].map(([x = 0, y = 0]) => small('x'.repeat(200), x, y))
    const names = (more: Spot[]) => resting(picture([spot(beograd, 300, 200), small('Dugačko ime1', 150, 200), ...more])).map((one) => one.side)

    expect(names(lights.slice(0, 3)), 'the room was free already').toEqual([0, 0])
    expect(names(lights)).toEqual([1, 1])
  })

  it('go under no button, and one moved off it takes the place of no other', () => {
    const under: Box = [310, 190, 400, 210]
    const two = [spot(beograd, 300, 200), spot(nis, 220, 200, { reach: 3 })]

    expect(resting(picture(two)).map((one) => [one.said, one.side])).toEqual([
      ['Beograd', 0],
      ['Niš', 0],
    ])
    expect(resting(picture(two, { buttons: [under] })).map((one) => [one.said, one.side]).sort()).toEqual([
      ['Beograd', 2],
      ['Niš', 0],
    ])
  })

  it('moved off a button still stand on a small light where they are among the first', () => {
    const off = [spot(beograd, 300, 200), ...[[270, 200], [300, 223], [300, 178]].map(([x = 0, y = 0]) => small('x'.repeat(200), x, y))]
    const names = resting(picture(off, { buttons: [[310, 190, 400, 210]] }))

    expect(names.map((one) => [one.said, one.side])).toEqual([['Beograd', 1]])
  })

  it('leave the year clear beyond the first ones alone', () => {
    const tenth = small('Deseti', 200, 200)
    const at = (over: Box) => resting(picture([...nine, tenth], { size: TELEPHONE, over: [over] }))

    expect(at([210, 190, 260, 210]).find((one) => one.said === 'Deseti')?.side).toBe(1)
    expect(at([21, 0, 60, 500]).map((one) => one.side)).toEqual(Array.from({ length: 10 }, () => 0))
  })
})

describe('the names on the way', () => {
  const at = (x: number) => picture([...nine, small('Deseti', 200, 200), small('y'.repeat(99), x, 200)], { size: TELEPHONE })
  const FREE = at(395)
  const CLOSE = at(225)
  const way = [FREE, CLOSE, FREE, FREE].map((one, step) => ({ at: step, picture: one }))
  const plan = planOf(way.slice(0, 3), must(way[3], 'rest'), LETTERS)
  const on = (one: Picture, since: number, before: Map<Spot['place'], number> | null = new Map()) => namesOn(one, LETTERS, plan, since, before)

  it('come beyond the first ones once, after the last picture that takes their room', () => {
    expect(said(on(FREE, 0))).toEqual(names9)
    expect(said(on(FREE, 1.99))).toEqual(names9)
    expect(said(on(FREE, 2))).toEqual([...names9, 'Deseti'])
    expect(said(on(FREE, 0, null))).toEqual([...names9, 'Deseti'])
  })

  it('stand from the beginning where nothing on the way takes their room', () => {
    const free = planOf([{ at: 0, picture: FREE }], { at: 1, picture: FREE }, LETTERS)

    expect(said(namesOn(FREE, LETTERS, free, 0, new Map()))).toEqual([...names9, 'Deseti'])
  })

  it('come beyond the first ones when the year that stood over their room is gone', () => {
    const under = { ...FREE, over: [[190, 180, 300, 220] satisfies Box] }
    const played = planOf([{ at: 0, picture: under }], { at: 1, picture: FREE }, LETTERS)

    expect(said(namesOn(under, LETTERS, played, 0, new Map()))).toEqual(names9)
    expect(said(namesOn(FREE, LETTERS, played, 1, new Map()))).toEqual([...names9, 'Deseti'])
  })

  it('do not come where a light passes nearer than a name may be sure of', () => {
    const near = (x: number) => said(namesOn(FREE, LETTERS, planOf([{ at: 0, picture: at(x) }], { at: 1, picture: FREE }, LETTERS), 0, new Map()))

    /* The name ends at 200 + 3 + 7 + 42 + 4, as far from another light as from its own, and the light reaches 3. */
    expect(near(256 + 3 + 3 + 2.9)).toEqual(names9)
    expect(near(256 + 3 + 3 + 3)).toEqual([...names9, 'Deseti'])
  })

  it('keep the side they had while it is free, and take the one of the end when the picture is at rest', () => {
    const [first] = nine
    const before = new Map([[must(first, 'first').place, 2]])
    const sideOf = (names: Label[]) => names.find((one) => one.said === 'P0')?.side

    expect(sideOf(on(FREE, 0, before))).toBe(2)
    expect(sideOf(on(FREE, 0, null))).toBe(0)
  })

  it('come on a side of their own, and do not leave the one they had for it', () => {
    const nothing = planOf([], { at: 0, picture: picture([]) }, LETTERS)
    const one = spot(beograd, 300, 200)
    const sides = (before: Map<Spot['place'], number>) =>
      namesOn(picture([one, small('x'.repeat(200), 330, 200)]), LETTERS, nothing, 0, before).map((name) => name.side)

    expect(sides(new Map())).toEqual([1])
    expect(sides(new Map([[one.place, 0]]))).toEqual([0])
  })

  it('keep their place ahead of the ones of more runs that were not there', () => {
    const [older, newer] = [small('Stari', 200, 200), small('Novi', 200, 214)]
    const tight = picture([newer, older], { size: { width: 300, height: 500 }, buttons: [[0, 0, 199, 500]] })
    const nothing = planOf([], { at: 0, picture: picture([]) }, LETTERS)
    const names = (before: Map<Spot['place'], number>) => namesOn(tight, LETTERS, nothing, 0, before).map((one) => [one.said, one.side])

    expect(names(new Map())[0]).toEqual(['Novi', 0])
    expect(names(new Map([[older.place, 0]]))[0]).toEqual(['Stari', 0])
    expect(namesOn(picture([older]), LETTERS, nothing, 0, new Map([[older.place, 2]])).map((one) => one.side)).toEqual([2])
  })

  it('are no more than there always were, beside those that stay to the end', () => {
    const crowd = Array.from({ length: 30 }, (_, one) => small(`M${one}`, 30 + (one % 4) * 65, 30 + Math.floor(one / 4) * 40))
    const nothing = planOf([], { at: 0, picture: picture([]) }, LETTERS)
    const all = new Map(crowd.map((one) => [one.place, 0]))

    expect(namesOn(picture(crowd, { size: TELEPHONE }), LETTERS, nothing, 0, all)).toHaveLength(9)
  })
})

describe('the names of somebody who ran in many places', () => {
  const boxOf = ({ said: name, x, y }: Label): Box => [x - 4, y - 8, x + name.length * 7 + 4, y + 8]
  const meet = (one: Box, other: Box) => one[0] < other[2] && one[2] > other[0] && one[1] < other[3] && one[3] > other[1]

  it.each(Array.from({ length: 24 }, (_, seed) => seed + 1))('cover no other and no button, and none is lost but under a button (%i)', (seed) => {
    const full = aFullAtlas(20 + seed * 4, seed)
    const size = must([{ width: 326, height: 360 }, { width: 720, height: 440 }, { width: 900, height: 520 }][seed % 3], 'size')
    const buttons: Box[] = [
      [8, size.height - 40, 110, size.height - 10],
      [size.width - 98, size.height - 40, size.width - 8, size.height - 10],
    ]
    const spots = spotsOf(full, restingFrame(full, size, Infinity, new Map()), size, END)
    const [free, clear] = [resting(picture(spots, { size })), resting(picture(spots, { size, buttons }))]
    const most = size.width < 500 ? 9 : size.width < 800 ? 16 : 26

    for (const names of [free, clear]) {
      expect(names.filter((one) => names.some((other) => other !== one && meet(boxOf(one), boxOf(other))))).toEqual([])
    }

    expect(clear.filter((one) => buttons.some((button) => meet(boxOf(one), button)))).toEqual([])

    for (const one of free.slice(0, most).filter((name) => !buttons.some((button) => meet(boxOf(name), button)))) {
      expect(clear.find((name) => name.said === one.said)).toEqual(one)
    }

    const large = free.slice(most).filter((one) =>
      spots.some((light) => light.place !== one.place && meet(boxOf(one), [light.x - light.reach, light.y - light.reach, light.x + light.reach, light.y + light.reach])),
    )

    expect(large, 'a name beyond the first ones covers a light').toEqual([])
  })
})
