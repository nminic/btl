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

    expect(names([]), 'they are by no light').toEqual([0, 0])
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

/* Where nothing has room beside a light, under it or over it. */
describe('the names aslant', () => {
  const long = 'x'.repeat(200)
  /** Lights on both sides of a small light at 300, 200, and these over it and under it. */
  const about = (over: number[], under: number[]) => [
    ...[330, 270].map((x) => small(long, x, 200)),
    ...over.map((x) => small(long, x, 183)),
    ...under.map((x) => small(long, x, 217)),
  ]
  const where = (names: Label[], name = 'Niš') => names.filter((one) => one.said === name).map(({ side, x, y }) => [side, x, y])

  it('begin over the light, end over it, begin under it and end under it', () => {
    const at = (over: number[], under: number[]) =>
      where(resting(picture([...nine, small('Ime', 300, 200), ...about(over, under)], { size: { width: 499, height: 500 } })), 'Ime')

    expect(at([290], [290])).toEqual([[4, 303, 185]])
    expect(at([310], [290])).toEqual([[5, 276, 185]])
    expect(at([290, 310], [290])).toEqual([[6, 303, 216]])
    expect(at([290, 310], [310])).toEqual([[7, 276, 216]])
    expect(at([290, 310], [290, 310])).toEqual([])
  })

  it('begin beside the middle of a large light, and as much farther as the letters are larger', () => {
    const large = { letter: 2, wide: (one: string) => one.length * 14 }
    const lights = [[340, 200], [260, 200], [290, 245], [290, 155]].map(([x = 0, y = 0]) => small(long, x, y))

    expect(where(resting(picture([spot(beograd, 300, 200, { reach: 20 }), ...lights]), large), 'Beograd')).toEqual([[4, 308, 156]])
  })

  it('are a side to go to for one of the first that is by the light of another place', () => {
    expect(where(resting(picture([small('Niš', 300, 200), ...about([290], [290])])))).toEqual([[4, 303, 185]])
  })

  it('take the room of no name that has it on the four sides', () => {
    /* The first has room over its light and to the right alone, and the second to its left alone, which is the same. */
    const [first, second] = [small('Prvi', 300, 200), small('Dva', 343, 183)]
    const lights = [...about([], [290, 310]), ...[[343, 167], [346, 201], [375, 183]].map(([x = 0, y = 0]) => small(long, x, y))]
    const names = resting(picture([...nine, first, second, ...lights], { size: { width: 499, height: 500 }, buttons: [[284, 175, 298, 190]] }))

    expect(where(names, 'Dva').map(([side]) => side)).toEqual([1])
    expect(where(names, 'Prvi')).toEqual([])
  })
})

describe('a name in the way of another', () => {
  const sidesOf = (spots: Spot[], most: Spot[] = nine, buttons: Box[] = []) =>
    Object.fromEntries(resting(picture([...most, ...spots], { size: { width: 499, height: 500 }, buttons })).slice(most.length).map((one) => [one.said, one.side]))
  /** Lights that leave a small light at 200, 200 its right side alone. */
  const about = [[180, 200], [190, 183], [210, 183], [190, 217], [210, 217]].map(([x = 0, y = 0]) => small('x'.repeat(200), x, y))
  const only = small('Jedini', 200, 200)

  it('goes to another side where it has one, so that both stand', () => {
    const right = small('x'.repeat(200), 294, 200)

    expect(sidesOf([small('Ada', 264, 200), right, only, ...about])).toEqual({ Ada: 2, Jedini: 0 })
  })

  it('goes to no side where a third one stands, and not at all for one that a button would cover', () => {
    const right = small('x'.repeat(200), 294, 200)
    const two = [small('Ada', 264, 200), right, only, ...about]

    expect(sidesOf([small('Dar', 235, 216), ...two])).toEqual({ Ada: 4, Dar: 0, Jedini: 0 })
    expect(sidesOf(two, nine, [[212, 195, 226, 205]])).toEqual({ Ada: 1 })
  })

  it('goes also for one of the first that is by the light of another place', () => {
    const large = { ...small('x'.repeat(200), 299, 200), reach: 8 }

    expect(sidesOf([small('Ada', 264, 200), only, large, ...about], [])).toEqual({ Ada: 2, Jedini: 0 })
  })

  it('stays where there is a second one in the way', () => {
    const lights = [[328, 200], [268, 224], [212, 224], [240, 241]].map(([x = 0, y = 0]) => small('x'.repeat(200), x, y))

    expect(sidesOf([small('Ada', 298, 200), small('Bea', 240, 224), small('Jedini dugi', 200, 200), ...lights, ...about])).toEqual({ Ada: 1, Bea: 3 })
  })
})

/* Owner, 28.12.2026: „za Sarajevo baš ima prostora da bude lepo ispisano”. His own map as it is on a screen 607 wide: where
   each place is, how far its light reaches and how wide its name is. */
describe('the names about Sarajevo', () => {
  const MAP: [string, number, number, number, number][] = [
    ['Beograd', 371, 158, 23.5, 48], ['Novi Sad', 338, 125, 12.9, 51], ['Kula', 322, 98, 9.7, 25],
    ['Sombor', 300, 86, 8.9, 45], ['Veliko Gradište', 426, 161, 8.9, 85], ['Petrovac na Mlavi', 421, 190, 8.9, 100],
    ['Apatin', 293, 93, 7.7, 37], ['Ljubljana', 58, 65, 7.7, 51], ['Kostolac', 408, 165, 7.7, 58],
    ['Mukinje', 117, 153, 7, 46], ['Novi Grad', 156, 140, 7, 58], ['Zrenjanin', 367, 115, 7, 53],
    ['Skoplje', 422, 361, 6.3, 41], ['Odžaci', 308, 106, 6.3, 38], ['Kruševac', 417, 248, 6.3, 50],
    ['Dubrovnik', 247, 315, 6.3, 59], ['Ruma', 338, 143, 6.3, 33], ['Subotica', 329, 61, 6.3, 49],
    ['Šabac', 330, 162, 6.3, 33], ['Pančevo', 381, 153, 5.4, 50], ['Kragujevac', 395, 216, 5.4, 62],
    ['Crikvenica', 68, 130, 5.4, 58], ['Baja', 292, 55, 5.4, 24], ['Osijek', 278, 102, 5.4, 35],
    ['Banja Luka', 200, 160, 5.4, 61], ['Tuzla', 277, 178, 5.4, 29], ['Svilajnac', 410, 200, 5.4, 49],
    ['Surčin', 362, 159, 4.4, 43], ['Palić', 334, 60, 4.4, 36], ['Irig', 339, 140, 4.4, 29],
    ['Split', 160, 253, 4.4, 25], ['Zagreb', 135, 83, 4.4, 40], ['Kovačica', 380, 135, 4.4, 58],
    ['Kanjiža', 350, 64, 4.4, 40], ['Brčko', 285, 153, 4.4, 32], ['Ilok', 314, 127, 4.4, 29],
    ['Mostar', 232, 265, 4.4, 40], ['Čačak', 365, 225, 4.4, 33], ['Jagodina', 413, 219, 4.4, 51],
    ['Bor', 457, 212, 4.4, 20], ['Ugrinovci', 357, 153, 4.4, 65], ['Niš', 447, 266, 3, 18],
    ['Čortanovci', 348, 132, 3, 72], ['Tekeriš', 322, 176, 3, 50], ['Bijeljina', 306, 162, 3, 65],
    ['Nikšić', 291, 306, 3, 34], ['Bileća', 264, 299, 3, 33], ['Kučevo', 435, 182, 3, 41],
    ['Sarajevo', 260, 228, 3, 48], ['Bečej', 349, 98, 3, 30], ['Vukovar', 294, 117, 3, 46],
    ['Konjic', 240, 243, 3, 35], ['Murter', 115, 230, 3, 40], ['Ram', 417, 158, 3, 25], ['Ečka', 370, 120, 3, 29],
  ]
  const wide = new Map(MAP.map(([name, , , , long]) => [name, long]))
  const spots = MAP.map(([name, x, y, reach]) => ({ ...small(name, x, y), reach }))
  const buttons: Box[] = [
    [9, 367, 129, 402],
    [400, 367, 506, 402],
  ]
  const names = resting(picture(spots, { size: { width: 515, height: 412 }, buttons }), {
    letter: 1,
    wide: (name) => must(wide.get(name), name),
  })

  it('are there, Sarajevo and Konjic among them', () => {
    expect(said(names)).toEqual(expect.arrayContaining(['Sarajevo', 'Konjic', 'Mostar', 'Tuzla', 'Split', 'Bileća', 'Nikšić', 'Čačak']))
    expect(names).toHaveLength(33)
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

  it('do not come where a light passes nearer than their own', () => {
    const near = (x: number) => said(namesOn(FREE, LETTERS, planOf([{ at: 0, picture: at(x) }], { at: 1, picture: FREE }, LETTERS), 0, new Map()))

    /* The name ends at 200 + 3 + 7 + 42 + 4, as far from another light as from its own, and the light reaches 3. */
    expect(near(256 + 3 + 2.9)).toEqual(names9)
    expect(near(256 + 3 + 3)).toEqual([...names9, 'Deseti'])
  })

  it('do not blink where a light comes a little nearer than was reckoned', () => {
    const free = planOf([{ at: 0, picture: FREE }], { at: 1, picture: FREE }, LETTERS)
    const near = (x: number) => said(namesOn(at(x), LETTERS, free, 0, new Map()))

    expect(near(256 + 3 + 1.1)).toEqual([...names9, 'Deseti'])
    expect(near(256 + 3 + 0.9)).toEqual(names9)
    /* Among the first ones too: this name ends at 300 + 8 + 7 + 49 + 4, and a large light reaches 8. */
    const wide = (x: number) => picture([spot(beograd, 300, 200), { ...small('x'.repeat(200), x, 200), reach: 8 }])
    const one = planOf([{ at: 0, picture: wide(500) }], { at: 1, picture: wide(500) }, LETTERS)
    const first = (x: number) => said(namesOn(wide(x), LETTERS, one, 0, new Map()))

    expect(first(368 + 8 - 1.9)).toEqual(['Beograd'])
    expect(first(368 + 8 - 2.1)).toEqual([])
  })

  /* Coordinator of the work, 28.12.2026, on the owner's map: a name does not go over to another side as the picture stops. */
  it('stand from the beginning on the side they have at the end, where it is free all the way', () => {
    const [first] = nine
    const before = new Map([[must(first, 'first').place, 2]])
    const sideOf = (names: Label[]) => names.find((one) => one.said === 'P0')?.side

    expect(sideOf(on(FREE, 0, before))).toBe(0)
    expect(sideOf(on(FREE, 0, null))).toBe(0)
  })

  it('come when their side is free to the end, and are not on another one until then', () => {
    const one = spot(beograd, 300, 200)
    const wall = { ...small('x'.repeat(200), 330, 200), reach: 8 }
    const [taken, free] = [picture([one, wall]), picture([one])]
    const waits = planOf([taken, free, taken, free, free].map((each, step) => ({ at: step, picture: each })), { at: 5, picture: free }, LETTERS)
    const stood = (since: number, from: Picture, before: [Spot['place'], number][]) =>
      namesOn(from, LETTERS, waits, since, new Map(before)).map((name) => [name.said, name.side])

    expect(stood(0, taken, [[one.place, 1]])).toEqual([])
    expect(stood(1, free, [])).toEqual([])
    expect(stood(1, free, [[one.place, 0]]), 'one that stands there already leaves only when it has to').toEqual([['Beograd', 0]])
    expect(stood(3, free, [])).toEqual([['Beograd', 0]])
  })

  it('stand on another side while the years play, and go over to their own before the end', () => {
    const one = spot(beograd, 300, 200)
    const [taken, free] = [picture([one, { ...small('x'.repeat(200), 330, 200), reach: 8 }]), picture([one])]
    const plays = planOf([taken, taken, taken, free].map((each, step) => ({ at: step, picture: each })), { at: 4, picture: free }, LETTERS, 2)
    const stood = (since: number, from: Picture, before: [Spot['place'], number][]) =>
      namesOn(from, LETTERS, plays, since, new Map(before)).map((name) => [name.said, name.side])

    expect(stood(1, taken, [])).toEqual([['Beograd', 1]])
    expect(stood(1.99, taken, [[one.place, 2]])).toEqual([['Beograd', 2]])
    expect(stood(2, taken, [[one.place, 1]])).toEqual([])
    expect(stood(3, free, [])).toEqual([['Beograd', 0]])
  })

  it('leave the first ones their room while the years play', () => {
    const eight = nine.slice(0, 8)
    const [first, other, wall] = [small('Eva', 200, 200), small('Ada', 150, 200), { ...small('x'.repeat(200), 225, 200), reach: 8 }]
    const [taken, free] = [[...eight, first, wall, other], [...eight, first, other]].map((spots) => picture(spots, { size: TELEPHONE }))
    const way = [{ at: 0, picture: must(taken, 'taken') }]
    const plays = planOf(way, { at: 1, picture: must(free, 'free') }, LETTERS, 1)
    const names = namesOn(must(taken, 'taken'), LETTERS, plays, 0, new Map()).map((one) => [one.said, one.side])

    /* At the end both stand to the right of their lights. Until the light beside it is gone, the first has only the left. */
    expect(resting(must(free, 'free')).slice(-2).map((one) => [one.said, one.side])).toEqual([['Eva', 0], ['Ada', 0]])
    expect(names).toContainEqual(['Eva', 1])
    expect(names.map(([name]) => name)).not.toContain('Ada')
  })

  it('leave no room for a first name that has its own side already', () => {
    const eight = nine.slice(0, 8)
    const [first, other] = [small('Eva', 200, 200), small('Ada', 150, 200)]
    /* By a small light a first name would go to the left now, and it is to the right at the end and all the way there. */
    const [by, free] = [[...eight, first, small('x'.repeat(200), 225, 200), other], [...eight, first, other]].map((spots) => picture(spots, { size: TELEPHONE }))
    const plays = planOf([{ at: 0, picture: must(by, 'by') }], { at: 1, picture: must(free, 'free') }, LETTERS, 1)
    const names = namesOn(must(by, 'by'), LETTERS, plays, 0, new Map()).map((one) => [one.said, one.side])

    expect(names.slice(-2)).toEqual([['Eva', 0], ['Ada', 0]])
  })

  it('go to another side at rest where a button has come over their own', () => {
    const one = spot(beograd, 300, 200)
    const made = planOf([], { at: 0, picture: picture([one]) }, LETTERS)
    const under = picture([one], { buttons: [[320, 190, 340, 210]] })

    expect(namesOn(under, LETTERS, made, 0, null).map((name) => name.side)).toEqual([1])
  })

  it('that will not be there at the end stay while they have room, and none of them comes', () => {
    const one = spot(beograd, 300, 200)
    const goes = planOf([], { at: 1, picture: picture([]) }, LETTERS)

    expect(said(namesOn(picture([one]), LETTERS, goes, 0, new Map([[one.place, 1]])))).toEqual(['Beograd'])
    expect(said(namesOn(picture([one]), LETTERS, goes, 0, new Map()))).toEqual([])
  })

  it('come on a side of their own, and do not leave the one they had for it', () => {
    const nothing = planOf([], { at: 0, picture: picture([]) }, LETTERS, 1)
    const one = spot(beograd, 300, 200)
    const sides = (before: Map<Spot['place'], number>) =>
      namesOn(picture([one, small('x'.repeat(200), 330, 200)]), LETTERS, nothing, 0, before).map((name) => name.side)

    expect(sides(new Map())).toEqual([1])
    expect(sides(new Map([[one.place, 0]]))).toEqual([0])
  })

  it('keep their place ahead of the ones of more runs that were not there', () => {
    const [older, newer] = [small('Stari', 200, 200), small('Novi', 200, 214)]
    const tight = picture([newer, older], { size: { width: 300, height: 500 }, buttons: [[0, 0, 199, 500]] })
    const nothing = planOf([], { at: 0, picture: picture([]) }, LETTERS, 1)
    const names = (before: Map<Spot['place'], number>) => namesOn(tight, LETTERS, nothing, 0, before).map((one) => [one.said, one.side])

    expect(names(new Map())[0]).toEqual(['Novi', 0])
    expect(names(new Map([[older.place, 0]]))[0]).toEqual(['Stari', 0])
    expect(namesOn(picture([older]), LETTERS, nothing, 0, new Map([[older.place, 2]])).map((one) => one.side)).toEqual([2])
  })

  it('are no more than there always were, beside those that stay to the end', () => {
    const crowd = Array.from({ length: 30 }, (_, one) => small(`M${one}`, 30 + (one % 4) * 65, 30 + Math.floor(one / 4) * 40))
    const nothing = planOf([], { at: 0, picture: picture([]) }, LETTERS, 1)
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
      expect(said(clear), 'a name is lost').toContain(one.said)
    }

    const large = free.slice(most).filter((one) =>
      spots.some((light) => light.place !== one.place && meet(boxOf(one), [light.x - light.reach, light.y - light.reach, light.x + light.reach, light.y + light.reach])),
    )

    expect(large, 'a name beyond the first ones covers a light').toEqual([])
  })

  /** The eight boxes a name may have, each with how far it stands from its light. */
  const boxesFor = ({ x, y, reach, place }: Spot): [Box, number][] => {
    const long = place.name.length * 7
    const [over, under, aside] = [y - reach - 12, y + reach + 13, Math.min(reach, 8)]
    const box = (from: number, middle: number): Box => [from - 4, middle - 8, from + long + 4, middle + 8]

    return [
      [box(x + reach + 7, y), 3],
      [box(x - reach - 7 - long, y), 3],
      ...[x - long / 2, x + aside, x - aside - long].flatMap((from): [Box, number][] => [
        [box(from, over), 4],
        [box(from, under), 5],
      ]),
    ]
  }

  it.each(Array.from({ length: 40 }, (_, seed) => seed + 1))('leave no place without one that has room for it (%i)', (seed) => {
    const size = { width: 326 + (seed % 3) * 200, height: 400 }
    const full = aFullAtlas(40 + seed, seed)
    const spots = spotsOf(full, restingFrame(full, size, Infinity, new Map()), size, END)
    const names = resting(picture(spots, { size }))
    const inside = ([left, top, right, bottom]: Box) => left >= 0 && right <= size.width && top >= 2 && bottom <= size.height - 2
    const free = (one: Spot) =>
      boxesFor(one).some(
        ([box, apart]) =>
          inside(box) &&
          !names.some((name) => meet(box, boxOf(name))) &&
          !spots.some(({ place, x, y, reach }) => place !== one.place && meet(box, [x - reach - apart, y - reach - apart, x + reach + apart, y + reach + apart])),
      )
    const nameless = spots.filter(({ place, x, y }) => x >= 8 && x <= size.width - 8 && y >= 8 && y <= size.height - 8 && !names.some((one) => one.place === place))

    expect(nameless.length, 'every place has a name, so nothing is asked').toBeGreaterThan(0)
    expect(nameless.filter(free).map((one) => one.place.name)).toEqual([])
  })
})
