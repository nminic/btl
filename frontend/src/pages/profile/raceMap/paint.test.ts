import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { anAtlas, goingTo, SQUARES, type Ran } from '../../../test/aMap'
import { must } from '../../../test/at'
import { aMapScreen } from '../../../test/mapScreen'
import { restingFrame, type Size } from './camera'
import { COLOUR_OF, lighter, withAlpha, type Colour, type Rgb } from './colours'
import { hopsFrom, outlinesOf } from './outlines'
import { litIn, painterOn, type View } from './paint'
import { lightAt, spotsOf, type Moment } from './scene'

/* Every colour of the case is one of its own, so a light in the colour of another length, or a ring in the colour of a
   light, is seen in what the pen held. */

const SIZE: Size = { width: 720, height: 500 }
const END: Moment = { second: Infinity, playing: false, end: true }
const OUTLINES = outlinesOf(SQUARES)
/** From the Atlantic to the Black Sea. */
const WIDE = { x: 12, y: -52, scale: 14 }
const names = Object.keys(COLOUR_OF)
const colour = (name: Colour): Rgb => [names.indexOf(name) * 10, 1, 2]
const light = (name: Colour) => withAlpha(lighter(colour(name), 0.22), 1)

const RAN: Ran[] = [
  ['2023-03-05', 'beograd', 'marathon'],
  ['2023-04-05', 'beograd', 'half'],
  ['2024-03-05', 'zagreb', 'ultra'],
  ['2025-03-05', 'nis', 'short'],
]
const atlas = anAtlas(RAN, {
  unscored: [['2025-04-05', 'sombor']],
  going: [[8, 'bec'], [9, 'nis']],
  planned: [goingTo(8, 'Beč', '2027-10-10'), goingTo(9, 'Niš', '2027-11-10')],
})

let screen: ReturnType<typeof aMapScreen>

beforeEach(() => {
  screen = aMapScreen()
})

afterEach(() => {
  screen.takeDown()
})

function drawn(moment: Moment = END, over: Partial<View> = {}) {
  const camera = restingFrame(atlas, SIZE, Infinity, OUTLINES)
  const view: View = {
    atlas,
    outlines: OUTLINES,
    hops: hopsFrom(['RS', 'HR'], OUTLINES),
    camera,
    size: SIZE,
    letter: 1,
    moment,
    chosen: null,
    spots: spotsOf(atlas, camera, SIZE, moment),
    labels: [],
    ...over,
  }
  const canvas = document.createElement('canvas')
  const painter = must(painterOn(canvas, colour), 'painter')

  painter.resize(SIZE, 2)
  screen.strokes.length = 0
  painter.draw(view)

  const once = [...screen.strokes]

  return { view, canvas, painter, strokes: once, did: (name: string) => once.filter((one) => one.did === name) }
}

describe('the map drawn', () => {
  it('sets a light for every run at its place, in the colour of its own length', () => {
    const { view, strokes } = drawn()
    const lights = strokes.flatMap((one, at) => {
      const before = strokes[at - 1]

      return one.did === 'fill' && before?.did === 'arc' ? [{ x: Number(before.with[0]), y: Number(before.with[1]), fill: one.fill }] : []
    })
    const wanted = view.spots.flatMap((spot) =>
      spot.place.runs.map((run, at) => {
        const [x, y] = lightAt(spot, at)

        return { x, y, fill: light(run.kind) }
      }),
    )

    expect(lights).toEqual(wanted)
    expect(new Set(wanted.map((one) => one.fill)).size).toBe(5)
  })

  it('rings what is planned at the end alone, dashed where he ran and whole where he did not', () => {
    const rings = (moment: Moment) => {
      const { strokes } = drawn(moment)

      return strokes.flatMap((one, at) => (one.did === 'stroke' && strokes[at - 1]?.did === 'arc' ? [[one.dash, one.line]] : []))
    }

    expect(rings(END)).toEqual([
      [[3, 3], withAlpha(colour('name'), 1)],
      [[], withAlpha(colour('name'), 1)],
    ])
    expect(rings({ second: atlas.takes + 5, playing: true, end: false })).toEqual([])
  })

  it('brightens the countries he ran in, drawn after their dark neighbours', () => {
    const { did } = drawn(END, { camera: WIDE })
    const land = did('fill').filter((one) => one.with.length === 1)
    const of = (name: Colour) => land.filter((one) => one.fill === withAlpha(colour(name), 1))

    expect(of('litLand')).toHaveLength(2)
    expect(of('land').length).toBeGreaterThan(2)
    expect(must(of('land')[0], 'dark land').alpha).toBeLessThan(must(of('land').at(-1), 'near land').alpha)
    expect(land.at(-1)?.fill).toBe(withAlpha(colour('litLand'), 1))
  })

  it('draws a country nobody is near to the faintest, and none that is out of the picture', () => {
    const { did } = drawn(END, { hops: new Map() })
    const land = did('fill').filter((one) => one.with.length === 1 && one.fill === withAlpha(colour('land'), 1))

    expect(new Set(land.map((one) => one.alpha))).toEqual(new Set([0.3]))
    expect(land.length).toBeLessThan(OUTLINES.size)
  })

  it('lays the glows together at once, a single run in its own colour and many in the light of a town', () => {
    const { did } = drawn()
    const glows = did('drawImage')
    const last = must(glows.at(-1), 'glow')

    expect(glows).toHaveLength(5)
    expect(new Set(glows.slice(0, 4).map((one) => one.with[0])).size).toBe(4)
    expect(last.mix).toBe('lighter')
    expect(last.with.slice(1)).toEqual([0, 0, 720, 500])
  })

  it('writes the names it is given, the planned ones dimmer, in letters as large as the reader has them', () => {
    const [place] = atlas.lit
    const label = { place: must(place, 'a place'), side: 0, y: 40 }
    const { canvas, did } = drawn(END, {
      letter: 2,
      labels: [
        { ...label, said: 'Beograd', x: 10, lit: true },
        { ...label, said: 'Beč', x: 90, lit: false },
      ],
    })

    expect(did('fillText').map((one) => [...one.with, one.fill])).toEqual([
      ['Beograd', 10, 40, withAlpha(colour('name'), 1)],
      ['Beč', 90, 40, withAlpha(colour('plannedName'), 1)],
    ])
    expect(did('strokeText').map((one) => one.with)).toEqual(did('fillText').map((one) => one.with))
    expect(canvas.getContext('2d')?.font).toMatch(/^600 25px /)
  })

  it('says how wide a name is, asking the browser once for each size of the letters', () => {
    const { painter, canvas } = drawn()
    const pen = must(canvas.getContext('2d'), 'pen')

    expect([painter.wide('Niš', 1), painter.wide('Niš', 1), painter.wide('Beograd', 1)]).toEqual([21, 21, 49])
    expect(pen.font).toMatch(/^600 12.5px /)
    expect(painter.wide('Niš', 2)).toBe(21)
    expect(pen.font).toMatch(/^600 25px /)
    expect(screen.strokes.filter((one) => one.did === 'measureText').map((one) => one.with[0])).toEqual(['Niš', 'Beograd', 'Niš'])
  })

  it('dims everything but the chosen country', () => {
    const { view, strokes } = drawn(END, { chosen: 'HR' })
    const lights = strokes.filter((one, at) => one.did === 'fill' && strokes[at - 1]?.did === 'arc')
    const wanted = view.spots.flatMap((spot) => spot.place.runs.map(() => (spot.place.country === 'HR' ? 1 : 0.3)))

    expect(lights.map((one) => one.alpha)).toEqual(wanted)
  })

  it('flashes a run as it is lit, and lets a ring run out from it, both gone a second later', () => {
    const [first, second] = [must(atlas.runs[0], 'first run'), must(atlas.runs[1], 'second run')]
    const at = (time: number) => {
      const { did, strokes } = drawn({ second: time, playing: true, end: false })

      return {
        flashes: did('drawImage').filter((one) => one.alpha > 0.61 || one.mix === 'lighter').length - did('drawImage').filter((one) => one.with.length === 5 && one.with[1] === 0).length,
        rings: strokes.filter((one, index) => one.did === 'stroke' && strokes[index - 1]?.did === 'arc').map((one) => one.line),
      }
    }

    expect(second.at - first.at).toBeGreaterThan(0.1)
    expect(at(first.at + 0.05).rings).toEqual([withAlpha(colour('marathon'), 1)])
    expect(at(second.at + 0.05).rings).toEqual([withAlpha(colour('half'), 1)])
    expect(at(second.at + 0.95).rings).toEqual([])
    expect(at(first.at + 0.05).flashes).toBeGreaterThan(at(second.at + 0.95).flashes)
  })

  it('draws a soft light once for each colour, however many pictures there are', () => {
    const { painter, view } = drawn()

    screen.strokes.length = 0
    painter.draw(view)
    expect(screen.strokes.filter((one) => one.did === 'fillRect' && one.with[2] === 64)).toEqual([])
    expect(screen.strokes.some((one) => one.did === 'arc')).toBe(true)
  })

  it('has as many dots as the screen, and is not there where the browser gives no drawing', () => {
    expect([drawn().canvas.width, drawn().canvas.height]).toEqual([1440, 1000])
    screen.takeDown()
    screen = aMapScreen(SIZE, { canvases: 1 })
    expect(painterOn(document.createElement('canvas'), colour)).toBeNull()
    expect(painterOn(null, colour)).toBeNull()
    screen.takeDown()
    screen = aMapScreen(SIZE, { canvases: 2 })
    expect(drawn().did('arc').length).toBeGreaterThan(0)
  })
})

describe('how bright a country is', () => {
  it('grows with the runs in it, comes up softly while the years play, and is nothing where he did not run', () => {
    const first = must(atlas.runs[0], 'first run').at
    const playing = (second: number): Moment => ({ second, playing: true, end: false })

    expect(litIn(atlas, 'RS', END)).toBeGreaterThan(litIn(atlas, 'HR', END))
    expect(litIn(atlas, 'AT', END)).toBe(0)
    expect(litIn(atlas, 'FR', END)).toBe(0)
    expect(litIn(atlas, 'RS', playing(first - 0.01))).toBe(0)
    expect(litIn(atlas, 'RS', playing(first + 0.1))).toBeLessThan(litIn(atlas, 'RS', playing(first + 0.6)))
  })
})
