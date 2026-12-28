import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aFullAtlas, anAtlas, goingTo, SQUARES, type Ran } from '../../../test/aMap'
import { must } from '../../../test/at'
import { aMapScreen } from '../../../test/mapScreen'
import { matchingMedia } from '../../../test/media'
import { outlinesOf } from './outlines'
import type { View } from './paint'
import { Stage } from './stage'

/* THE AXES: on the screen against away from it, and the tab in front against behind; the end against the last moment of
   the playing; a place chosen in the list against one pressed on the map; a tip under the mouse against one that is pinned;
   a reader who asked for less motion. */

const RAN: Ran[] = [
  ['2023-03-05', 'beograd'],
  ['2023-04-05', 'nis'],
  ['2025-03-05', 'zagreb'],
]

let screen: ReturnType<typeof aMapScreen>
let box: HTMLElement
let views: View[]
let sizes: [number, number][]

beforeEach(() => {
  screen = aMapScreen()
  box = document.createElement('div')
  box.dataset.map = 'yes'
  document.body.append(box)
  views = []
  sizes = []
})

afterEach(() => {
  vi.unstubAllGlobals()
  screen.takeDown()
  vi.useRealTimers()
  box.remove()
})

const painter = () => ({ wide: (said: string) => said.length * 7, draw: (view: View) => views.push(view), resize: ({ width }: { width: number }, dots: number) => sizes.push([width, dots]) })

function stageOf(ran = RAN, seen = true, over: Parameters<typeof anAtlas>[1] = {}) {
  const stage = new Stage(anAtlas(ran, over))
  const down = stage.attach(box, painter)

  if (seen) {
    screen.see(true)
    screen.frames(500)
  }

  return { stage, down }
}

const latest = () => must(views.at(-1), 'picture that was drawn')
const placeOf = (stage: Stage, name: string) => must([...stage.atlas.lit, ...stage.atlas.ahead].find((one) => one.name === name), name)
const spotOf = (name: string) => must(latest().spots.find((one) => one.place.name === name), `light of ${name}`)

describe('when it is drawn', () => {
  it('is only while it is on the screen, and once for a map that stands still', () => {
    const made = vi.fn(painter)
    const stage = new Stage(anAtlas(RAN))

    stage.attach(box, made)
    expect(screen.waiting()).toBe(0)
    expect(made).not.toHaveBeenCalled()

    screen.see(true)
    expect(screen.frames(500)).toBe(1)
    expect(views).toHaveLength(1)
    expect(made).toHaveBeenCalledOnce()

    screen.see(false)
    screen.see(true)
    expect(made).toHaveBeenCalledOnce()
  })

  it('stops while the map is away or the tab is behind, and goes on from where it stood', () => {
    const { stage } = stageOf()

    stage.toggle()
    screen.frames(60)

    const second = latest().moment.second

    screen.see(false)
    expect(screen.frames(60)).toBeLessThanOrEqual(1)

    screen.see(true)
    screen.hide(true)
    expect(screen.frames(60)).toBeLessThanOrEqual(1)

    screen.hide(false)
    screen.frames(1)
    expect(latest().moment.second - second).toBeLessThan(0.2)
    expect(screen.waiting()).toBe(1)
    expect(stage.playing).toBe(true)
  })

  it('is taken down whole: no frame, no watcher, nothing playing', () => {
    const [began, ended] = [vi.spyOn(document, 'addEventListener'), vi.spyOn(document, 'removeEventListener')]
    const { stage, down } = stageOf()
    const heard = vi.fn()

    stage.subscribe(heard)
    stage.toggle()
    heard.mockClear()
    down()

    expect(began.mock.calls).toHaveLength(1)
    expect(ended.mock.calls).toEqual(began.mock.calls)
    expect(screen.waiting()).toBe(0)
    expect(screen.watched()).toBe(0)
    expect(stage.playing).toBe(false)
    screen.hide(false)
    expect(screen.waiting()).toBe(0)
    expect(heard).not.toHaveBeenCalled()
  })

  it('takes the size of its box, at most two dots for a pixel, and measures nothing that has not changed', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    const { stage } = stageOf()

    screen.resize(720, 500)
    expect(sizes).toEqual([[720, 2]])

    vi.stubGlobal('devicePixelRatio', 0)
    screen.resize(300, 360)
    screen.frames(1)
    expect(sizes.at(-1)).toEqual([300, 1])
    expect(latest().size).toEqual({ width: 300, height: 360 })
    expect(latest().letter).toBe(1)
    expect(stage.away).toBe(false)
  })

  it('writes the names in the letters of the reader', () => {
    document.documentElement.style.fontSize = '32px'
    stageOf()
    expect(latest().letter).toBe(2)
    document.documentElement.style.fontSize = ''
  })

  it('draws nothing in a browser without a canvas, and nothing at all where the watchers are missing', () => {
    const without = new Stage(anAtlas(RAN))

    without.attach(box, () => null)
    screen.see(true)
    expect(screen.frames(500)).toBe(1)
    expect(views).toHaveLength(0)

    vi.stubGlobal('IntersectionObserver', undefined)
    vi.stubGlobal('ResizeObserver', undefined)

    const down = new Stage(anAtlas(RAN)).attach(box, painter)

    expect(screen.waiting()).toBe(0)
    down()
  })

  it('draws nothing over a map that has no room yet, and draws it once there is some', () => {
    screen.resize(0, 0)
    stageOf()
    expect(views).toHaveLength(0)
    screen.resize(720, 500)
    screen.frames(1)
    expect(views).toHaveLength(1)

    const { camera } = latest()

    screen.resize(0, 0)
    screen.frames(1)
    expect(latest().camera).toEqual(camera)
  })

  it('takes the coasts when they come, without moving a picture the reader chose', () => {
    const { stage } = stageOf()
    const country = must(stage.atlas.countries[0], 'country')

    stage.draw(outlinesOf(SQUARES))
    screen.frames(500)
    expect(latest().outlines.size).toBe(Object.keys(SQUARES).length)
    expect(latest().hops.get('HR')).toBe(0)
    expect(latest().hops.get('AT')).toBe(1)

    stage.chooseCountry(country)
    screen.frames(500)

    const { camera } = latest()

    stage.draw(outlinesOf(SQUARES))
    screen.frames(500)
    expect(latest().camera).toEqual(camera)
  })
})

describe('the years', () => {
  it('are played from the first run to the last, and end with everything lit', () => {
    const { stage } = stageOf()
    const counted: number[] = []

    stage.subscribe(() => counted.push(stage.counted.runs))
    expect([stage.part, stage.year, stage.counted.runs]).toEqual([1, null, 3])

    stage.toggle()
    expect([stage.part, stage.year, stage.counted.runs]).toEqual([0, 2023, 0])
    screen.frames(2000)

    expect([...new Set(counted)]).toEqual([0, 1, 2, 3])
    expect([stage.playing, stage.part, stage.year]).toEqual([false, 1, null])
    expect(latest().moment).toEqual({ second: Infinity, playing: false, end: true })
    expect(screen.waiting()).toBe(0)
  })

  it('are held where they stand and go on from there', () => {
    const { stage } = stageOf()

    stage.toggle()
    screen.frames(120)
    stage.toggle()

    const { part } = stage

    screen.frames(500)
    expect(stage.playing).toBe(false)
    expect(stage.part).toBe(part)
    expect(part).toBeGreaterThan(0.2)

    stage.toggle()
    screen.frames(1)
    expect(stage.part).toBeGreaterThanOrEqual(part)
    expect(stage.part).toBeLessThan(part + 0.05)
  })

  it('are drawn to a moment by the slider, which puts away what was chosen', () => {
    const { stage } = stageOf()

    stage.chooseCountry(must(stage.atlas.countries[0], 'country'))
    stage.seek(0.6)
    expect([stage.chosen, stage.away, stage.year, stage.counted.runs]).toEqual([null, false, 2024, 2])
    expect(stage.isLit(placeOf(stage, 'Beograd'))).toBe(true)
    expect(stage.isLit(placeOf(stage, 'Zagreb'))).toBe(false)

    stage.seek(1)
    expect([stage.year, stage.counted.runs]).toEqual([null, 3])
  })

  it('go by whole years for the arrows, from either side and not past the ends', () => {
    const { stage } = stageOf()
    const steps = (by: 1 | -1, count: number) =>
      Array.from({ length: count }, () => {
        stage.stepAYear(by)

        return [stage.year, stage.counted.runs]
      })

    expect(steps(-1, 3)).toEqual([
      [2024, 2],
      [2023, 2],
      [2023, 2],
    ])
    expect(steps(1, 3)).toEqual([
      [2024, 2],
      [null, 3],
      [null, 3],
    ])
  })

  it('are shown one whole year at a time to a reader who asked for less motion', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    vi.stubGlobal('matchMedia', matchingMedia((query) => query.includes('reduce')))
    const { stage } = stageOf()
    const seen: unknown[] = []
    const look = () => {
      expect(screen.frames(500)).toBeLessThanOrEqual(1)
      seen.push([stage.year, stage.counted.runs])
    }

    stage.toggle()
    look()

    for (let at = 0; at < 3; at++) {
      vi.advanceTimersByTime(900)
      look()
    }

    expect(seen).toEqual([
      [2023, 2],
      [2024, 2],
      [2025, 3],
      [null, 3],
    ])
    expect(latest().moment.playing).toBe(false)
    expect(vi.getTimerCount()).toBe(0)

    stage.toggle()
    screen.see(false)
    vi.advanceTimersByTime(9000)
    expect(stage.year).toBe(2023)

    stage.chooseCountry(must(stage.atlas.countries[0], 'country'))
    expect([stage.year, vi.getTimerCount()]).toEqual([null, 0])
  })
})

describe('what is chosen', () => {
  it('is a country and its picture, and the picture at rest when pressed again', () => {
    const { stage } = stageOf()
    const rest = latest().camera
    const [serbia, croatia] = [must(stage.atlas.countries[0], 'Serbia'), must(stage.atlas.countries[1], 'Croatia')]

    stage.chooseCountry(croatia)
    expect([stage.chosen, stage.away]).toEqual(['HR', true])
    expect(screen.frames(500)).toBeGreaterThan(5)
    expect(latest().chosen).toBe('HR')
    expect(latest().camera.x).toBeCloseTo(15.98)

    stage.chooseCountry(serbia)
    expect(stage.chosen).toBe('RS')
    stage.chooseCountry(serbia)
    expect([stage.chosen, stage.away]).toEqual([null, false])
    screen.frames(500)
    expect(latest().camera).toEqual(rest)
  })

  it('is a place with its races, near when it comes from the list and where it stands when pressed on the map', () => {
    const { stage } = stageOf()
    const { scale } = latest().camera

    stage.openPlace(placeOf(stage, 'Niš'), false)
    screen.frames(500)
    expect(stage.tip).toEqual({ place: placeOf(stage, 'Niš'), pinned: true })
    expect([stage.away, latest().camera.scale]).toEqual([false, scale])

    stage.openPlace(placeOf(stage, 'Beograd'), true)
    screen.frames(500)
    expect(stage.away).toBe(true)
    expect(latest().camera.scale).toBeGreaterThan(scale * 1.5)

    const near = latest().camera

    stage.openPlace(placeOf(stage, 'Niš'), true)
    screen.frames(500)
    expect(latest().camera).toEqual(near)

    stage.back()
    expect([stage.tip, stage.away]).toEqual([null, false])
  })

  it('goes near a place pressed where many stand too close to be told apart', () => {
    const { stage } = stageOf([...RAN, ['2025-04-01', 'sombor'], ['2025-05-01', 'losAngeles'], ['2025-05-01', 'tokio']])

    stage.openPlace(placeOf(stage, 'Beograd'), false)
    expect(stage.away).toBe(true)
  })

  it('opens a place that nothing has drawn yet, and ends the playing', () => {
    const { stage } = stageOf(RAN, false)

    stage.toggle()
    stage.openPlace(placeOf(stage, 'Niš'), true)
    expect([stage.playing, stage.counted.runs, stage.tip?.place.name]).toEqual([false, 3, 'Niš'])
  })

  it('is everything with the far journeys', () => {
    const home = Array.from({ length: 30 }, (_, at): Ran => [`2024-05-${String((at % 28) + 1).padStart(2, '0')}`, (['beograd', 'nis', 'sombor', 'zagreb'] as const)[at % 4] ?? 'nis'])
    const { stage } = stageOf([...home, ['2025-01-02', 'losAngeles']])

    expect(spotOf('Los Angeles').x).toBeLessThan(0)
    stage.showAll()
    screen.frames(900)
    expect(stage.away).toBe(true)
    expect(spotOf('Los Angeles').x).toBeGreaterThan(0)
  })
})

describe('the mouse and the finger', () => {
  it('shows the last races of what is under the mouse and takes them away with it', () => {
    const { stage } = stageOf()
    const { x, y } = spotOf('Niš')
    const heard = vi.fn()

    stage.subscribe(heard)
    expect(stage.hover(x + 3, y)).toBe(true)
    expect(stage.tip).toEqual({ place: placeOf(stage, 'Niš'), pinned: false })
    stage.hover(x + 4, y)
    expect(heard).toHaveBeenCalledOnce()

    expect(stage.hover(5, 5)).toBe(false)
    expect(stage.tip).toBeNull()

    stage.hover(x, y)
    stage.leave()
    expect(stage.tip).toBeNull()
  })

  it('leaves the pressed ones open until they are closed or the sea is pressed', () => {
    const { stage } = stageOf()
    const [nis, zagreb] = [spotOf('Niš'), spotOf('Zagreb')]

    stage.press(nis.x + 22, nis.y, false)
    expect(stage.tip).toBeNull()
    stage.press(nis.x + 22, nis.y, true)
    expect(stage.tip?.pinned).toBe(true)

    stage.hover(zagreb.x, zagreb.y)
    stage.leave()
    expect(stage.tip?.place.name).toBe('Niš')

    stage.press(5, 5, true)
    expect(stage.tip).toBeNull()
  })

  it('stands the races beside the place, on the side with room and inside the map', () => {
    const { stage } = stageOf()
    const tip = document.createElement('div')

    tip.className = 'racemap__tip'
    box.append(tip)
    Object.defineProperties(tip, { offsetWidth: { value: 240 }, offsetHeight: { value: 120 } })

    const standing = (name: string) => {
      stage.openPlace(placeOf(stage, name), false)
      screen.frames(1)

      return [tip.style.getPropertyValue('--x'), tip.style.getPropertyValue('--y')].map(parseFloat)
    }
    const [zagreb, nis] = [spotOf('Zagreb'), spotOf('Niš')]
    const [x, y] = standing('Zagreb')
    const [x2, y2] = standing('Niš')

    expect(x).toBeCloseTo(zagreb.x + zagreb.reach + 14)
    expect(x2).toBeCloseTo(nis.x - nis.reach - 14 - 240)
    expect([y, y2]).toEqual([Math.max(8, zagreb.y - 60), Math.min(500 - 128, nis.y - 60)])
  })
})

it('shows a town he only plans to run in as soon as the years stand at their end', () => {
  const { stage } = stageOf(RAN, true, { going: [[8, 'bec']], planned: [goingTo(8, 'Bečki maraton', '2027-10-17')] })

  expect(latest().spots.map((one) => one.place.name)).toContain('Beč')
  stage.seek(0.9)
  screen.frames(1)
  expect(latest().spots.map((one) => one.place.name)).not.toContain('Beč')
})

describe('what is looked at while the slider stands before the end', () => {
  it.each(['a country', 'a place of the list', 'a place of the map'])('is %s with everything lit', (what) => {
    const { stage } = stageOf()

    stage.seek(0.4)
    screen.frames(500)
    expect(stage.counted.runs).toBeLessThan(3)

    if (what === 'a country') {
      stage.chooseCountry(must(stage.atlas.countries[0], 'country'))
    } else {
      stage.openPlace(placeOf(stage, 'Beograd'), what === 'a place of the list')
    }

    screen.frames(500)
    expect(stage.counted.runs).toBe(3)
    expect(stage.part).toBe(1)
    expect(latest().moment.end).toBe(true)
  })
})

describe('what he plans, coming later', () => {
  const going = [goingTo(8, 'Bečka desetka', '2099-10-10')]
  const later = () => anAtlas(RAN, { going: [[8, 'bec']], planned: going })

  it('is drawn beside what stands, and moves nothing', () => {
    const { stage } = stageOf()
    const { camera } = latest()

    stage.learn(later())
    screen.frames(500)
    expect(latest().camera).toEqual(camera)
    expect(spotOf('Beč').lit).toBe(0)
    expect(stage.tip).toBeNull()
  })

  it('leaves the place that is open open, as the one of the new map', () => {
    const { stage } = stageOf()

    stage.openPlace(placeOf(stage, 'Niš'), true)
    stage.learn(later())
    expect(stage.tip).toEqual({ place: placeOf(stage, 'Niš'), pinned: true })
    expect(stage.tip?.place).toBe(placeOf(stage, 'Niš'))
    expect(stage.away).toBe(true)
  })

  it('closes a place that is on the map no more', () => {
    const { stage } = stageOf(RAN, true, { going: [[8, 'bec']], planned: going })

    stage.openPlace(placeOf(stage, 'Beč'), true)
    stage.learn(anAtlas(RAN))
    expect(stage.tip).toBeNull()
  })
})

/* Owner, 28.12.2026: „zašto se u ovoj animaciji ne ispiše veći broj mesta? Npr, za Sarajevo baš ima prostora da bude lepo
   ispisano”. */
describe('the names on the map', () => {
  /** What stands over the map: the button of a far journey, and the year. */
  const over = (name: string) => {
    const one = document.createElement('p')

    one.className = name
    box.append(one)

    return one
  }
  const said = (view: View) => view.labels.map((one) => one.said)
  const sizeOf = ({ size: { width } }: View) => (width < 500 ? 9 : width < 800 ? 16 : 26)

  function full(seed: number, width: number, height: number, places = 50) {
    screen.resize(width, height)

    const stage = new Stage(aFullAtlas(places, seed))

    stage.attach(box, painter)
    screen.see(true)
    screen.frames(500)

    return stage
  }

  it.each([
    [1, 326, 360],
    [2, 720, 440],
    [3, 326, 360],
    [4, 900, 520],
    [5, 720, 440],
  ])('come beyond the first ones once and stay to the end while the years play (%i, %i wide)', (seed, width, height) => {
    const stage = full(seed, width, height)
    const rest = said(latest())
    const first = new Set(rest.slice(0, sizeOf(latest())))

    expect(rest.length, 'nothing stands beyond the first names').toBeGreaterThan(first.size)

    views.length = 0
    stage.toggle()
    screen.frames(3000)
    expect(stage.playing).toBe(false)
    expect(said(latest())).toEqual(rest)

    const beyond = rest.filter((one) => !first.has(one))
    /* Shown among the first names of a moment, a name may go again; what is asked is that it does not come back twice. */
    const comings = beyond.map((one) => views.filter((view, at) => said(view).includes(one) && (at === 0 || !said(must(views[at - 1], 'view')).includes(one))).length)

    expect(Math.max(...comings)).toBeLessThanOrEqual(2)
    expect(views.slice(0, -1).some((view) => said(view).length > sizeOf(view)), 'none of them is there while the years play').toBe(true)
  })

  it('are reckoned along the way the picture will go, and not from where it stands', () => {
    const stage = full(11, 900, 520, 70)
    const beyond = said(latest()).slice(26)

    views.length = 0
    stage.toggle()
    screen.frames(3000)

    const came = beyond.flatMap((one) => views.filter((view, at) => said(view).includes(one) && !(at > 0 && said(must(views[at - 1], 'view')).includes(one))))

    /* Every one comes once. Reckoned from where the picture stands, some would come again. */
    expect(came.length - beyond.length).toBe(0)
  })

  /** How each name stands by its light. */
  const sides = (view: View) => new Map(view.labels.map((one) => [one.said, one.side]))
  /** The names that go over to another side between two pictures. */
  const goneOver = (one: View, next: View) => [...sides(next)].filter(([name, side]) => sides(one).has(name) && sides(one).get(name) !== side).map(([name]) => name)

  /* A name used to go over to another side in the last picture, half a second after everything stood still. */
  it.each([1, 2, 3, 4, 5, 6])('are on their sides before the picture stops, from a place, to it and when the years end (%i)', (seed) => {
    const stage = full(seed, seed % 2 === 0 ? 720 : 326, 440)
    const ends = (go: () => void, many: number) => {
      views.length = 0
      go()
      screen.frames(many)

      return goneOver(must(views.at(-2), 'the last but one'), latest())
    }

    expect(ends(() => stage.openPlace(must(stage.atlas.lit[3], 'a place'), true), 600)).toEqual([])
    expect(ends(() => stage.back(), 600)).toEqual([])
    expect(ends(() => stage.toggle(), 3000)).toEqual([])
  })

  it('are all there at rest when the same runs are learnt again', () => {
    const stage = full(5, 720, 440)
    const rest = said(latest())

    stage.learn(aFullAtlas(50, 5))
    screen.frames(5)
    expect(rest.length).toBeGreaterThan(10)
    expect(said(latest())).toEqual(rest)
  })

  it('are the same where the years are held as where the slider stands', () => {
    const stage = full(5, 720, 440)

    stage.toggle()
    screen.frames(300)
    stage.toggle()
    screen.frames(900)

    const [held, part] = [sides(latest()), stage.part]

    stage.seek(1)
    screen.frames(900)
    stage.seek(part)
    screen.frames(900)
    expect(part).toBeLessThan(1)
    expect(sides(latest())).toEqual(held)
  })

  it('do the same when the years are played again', () => {
    const stage = full(5, 720, 440)
    const played = () => {
      views.length = 0
      stage.toggle()
      screen.frames(2000)

      return views.slice(0, 900).map((view) => [...sides(view)])
    }
    const once = played()

    expect(once).toHaveLength(900)
    expect(played()).toEqual(once)
  })

  it('that are among the first of a moment are there while the years play', () => {
    const stage = full(5, 720, 440)

    views.length = 0
    stage.toggle()
    screen.frames(450)

    /* Fourteen and a half in the middle of it, and two fewer where only those come that stay to the end. */
    expect(views.reduce((all, view) => all + view.labels.length, 0) / views.length).toBeGreaterThan(13.5)
  })

  it('go under no button while the years play', () => {
    screen.stand('.racemap__over', 250, 150, 200, 120)
    over('racemap__over')

    const stage = full(5, 720, 440)

    stage.toggle()
    screen.frames(2000)
    expect(views.length).toBeGreaterThan(900)
    expect(views.flatMap((view) => view.labels).filter(({ said: name, x, y }) => x < 450 && x + name.length * 7 > 250 && y - 8 < 270 && y + 8 > 150)).toEqual([])
  })

  /* A picture of no width had a scale of nought, from which there is no way to another, and its way was reckoned without
     end. */
  it('are reckoned to an end on a map that has lost its width before the coasts came', () => {
    const { stage } = stageOf([['2015-01-01', 'HR'], ...RAN])

    stage.toggle()
    screen.frames(5)
    screen.resize(0, 0)
    stage.learn(anAtlas([['2015-01-01', 'HR'], ...RAN]))
    screen.frames(3)
    expect(Object.values(latest().camera).every(Number.isFinite)).toBe(true)
  })

  it('are reckoned to an end where the picture never comes', () => {
    const { stage } = stageOf()

    must(stage.atlas.lit[0], 'a place').x = NaN
    stage.back()
    screen.frames(1)
    expect(latest().camera.x).toBeNaN()
  })

  it('that had no room come when a place is chosen and the picture goes to it', () => {
    const stage = full(2, 326, 360)
    const before = new Set(said(latest()))

    stage.openPlace(must(stage.atlas.lit[0], 'a place'), true)
    screen.frames(500)
    expect(said(latest()).filter((one) => !before.has(one)).length).toBeGreaterThan(0)
  })

  it('stand under no button, wherever on the screen the map is', () => {
    const { stage } = stageOf()
    const label = must(latest().labels[0], 'a name')

    screen.move(300, 1000)
    screen.stand('.racemap__over', 300 + label.x, 1000 + label.y - 5, 30, 10)
    over('racemap__over')
    stage.back()
    screen.frames(500)

    const moved = must(latest().labels.find((one) => one.said === label.said), 'the name moved')

    expect([label.side, moved.side]).toEqual([0, 1])
  })

  it('are those of the chosen country alone', () => {
    const { stage } = stageOf()

    expect(said(latest()).sort()).toEqual(['Beograd', 'Niš', 'Zagreb'])
    stage.chooseCountry(must(stage.atlas.countries.find((one) => one.code === 'HR'), 'HR'))
    screen.frames(1)
    expect(latest().spots.filter((one) => one.x > 8 && one.x < 712), 'the others are still in the picture').toHaveLength(3)
    expect(said(latest())).toEqual(['Zagreb'])
  })

  it('beyond the first ones leave the year its room while it is shown', () => {
    const stage = full(1, 326, 360)
    const rest = said(latest())

    /* The year stands over all of the map, so nothing beyond the first names has room until it is gone. */
    screen.stand('.racemap__year', 0, 0, 326, 360)
    over('racemap__year')
    views.length = 0
    stage.toggle()
    screen.frames(200)
    expect(Math.max(...views.map((view) => view.labels.length))).toBeLessThanOrEqual(9)
    screen.frames(3000)
    expect(stage.playing).toBe(false)
    expect(said(latest()), 'the year that is still on the page keeps names out of the picture at rest').toEqual(rest)

  })

  it('beyond the first ones keep clear of a button of the end while it is not there yet, also from a chosen country', () => {
    const stage = full(2, 720, 440)
    const [country] = stage.atlas.countries
    const played = () => {
      views.length = 0
      stage.toggle()
      screen.frames(3000)

      return views.filter((view) => view.moment.playing)
    }
    const beyond = latest().labels.slice(16)
    const there = (from: View[], one: View['labels'][number]) =>
      from.filter((view) => view.labels.length > 16 && view.labels.slice(16).some((name) => name.said === one.said && name.side === one.side)).length
    const free = played()
    const seen = must([...beyond].sort((left, right) => there(free, right) - there(free, left))[0], 'the one that is there the longest')

    expect(there(free, seen)).toBeGreaterThan(20)

    const button = over('racemap__over')

    screen.stand('.racemap__over', seen.x, seen.y - 2, 10, 4)
    stage.back()
    screen.frames(500)
    /* A country is chosen, and the journeys have no button while it is. */
    stage.chooseCountry(must(country, 'a country'))
    button.remove()
    screen.frames(500)
    expect(there(played(), seen)).toBe(0)
  })
})
