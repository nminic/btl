import type { Atlas, Country, Place } from './atlas'
import {
  countryFrame,
  nearer,
  placeFrame,
  restingFrame,
  there,
  wholeFrame,
  type Camera,
  type Going,
  type Size,
} from './camera'
import type { Box } from './mercator'
import { namesOn, planOf, type Coming, type Label, type Letters, type Picture, type Plan } from './names'
import { hopsFrom, type Outlines } from './outlines'
import type { Painter } from './paint'
import { countedAt, litBy, placeAt, spotsOf, type Moment, type Spot } from './scene'

/** What stands beside a place: its last three races under the mouse, or all of them once it is pressed. */
export type Tip = { place: Place; pinned: boolean }

/** After the last run is lit, for how long the playing goes on, in seconds. */
const AFTERGLOW = 0.9
/** For a reader who asked for less motion: every year at once, this long each, in milliseconds. */
const A_YEAR_AT_ONCE = 900
/** How finely the way of the picture is reckoned ahead for its names, in seconds, and at every which step they are asked. */
const STEP = 0.032
const ASKED = 3
/** The most steps from where nothing plays any more: every picture comes in far fewer, and none that goes nowhere is waited
 *  for. */
const MOST = 1000
/** How long before the playing ends its names begin to stand as they will at rest, in seconds. */
const SETTLES = 1
const AT_THE_END: Moment = { second: Infinity, playing: false, end: true }

/** Whether the reader asked for less motion. */
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true

/**
 * THE MAP AS IT STANDS NOW, and what moves it: the picture, the playing of the years, the chosen country and the place
 * whose races are shown.
 *
 * Outside React, because it changes with every frame. What is written around the map asks it through `subscribe` and is
 * told only when a word of it may have changed; the canvas is drawn here.
 *
 * NOTHING IS DRAWN THAT NOBODY SEES: a frame is asked for only while the map is on the screen and the tab is in front, and
 * only while something moves. `attach` gives back what takes all of it down.
 */
export class Stage {
  playing = false
  chosen: string | null = null
  tip: Tip | null = null
  /** The picture is of something chosen and not the one at rest. */
  away = false
  counted: ReturnType<typeof countedAt>

  atlas: Atlas
  private outlines: Outlines = new Map()
  private hops = new Map<string, number>()
  /** Infinity is the end: everything lit, nothing playing. */
  private second = Infinity
  private size: Size = { width: 0, height: 0 }
  private letter = 1
  private going: Going | null = null
  private spots: Spot[] = []
  /** What the names do until the picture comes to rest, and how many seconds ago it was reckoned; none where the picture
   *  has been sent somewhere else since. */
  private plan: Plan | null = null
  private since = 0
  /** The side each name stood on in the last picture. */
  private named = new Map<Place, number>()
  /** Where the buttons stood at the end, which is where the far journeys come while the years play. */
  private atTheEnd: Box[] = []
  /** Made as the map is seen for the first time; none where the browser gives no drawing. */
  private painter: Painter | null | undefined
  private box: HTMLElement | null = null
  private seen = false
  private frame = 0
  private before = 0
  private steps: ReturnType<typeof setInterval> | undefined
  private readonly listeners = new Set<() => void>()

  constructor(atlas: Atlas) {
    this.atlas = atlas
    this.counted = countedAt(atlas, this.moment)
  }

  get moment(): Moment {
    return { second: this.second, playing: this.playing && !still(), end: !this.playing && this.ended }
  }

  private get ended(): boolean {
    return this.second >= this.atlas.takes
  }

  /** Where the slider stands, from nought to one. */
  get part(): number {
    return Math.min(1, this.second / this.atlas.takes)
  }

  /** The year being lit, or none at the end. */
  get year(): number | null {
    const begun = this.atlas.years.filter((one) => one.from <= this.second)

    return this.moment.end ? null : Math.max(...begun.map((one) => one.year))
  }

  isLit(place: Place): boolean {
    return litBy(place.runs, this.moment) > 0
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)

    return () => {
      this.listeners.delete(listener)
    }
  }

  private say() {
    this.counted = countedAt(this.atlas, this.moment)
    this.listeners.forEach((listener) => listener())
  }

  /** Puts the map on the page: `box` is what it is drawn over, whose size it takes. Where the browser cannot say what is
   *  on the screen nothing is ever drawn. */
  attach(box: HTMLElement, makeThePainter: () => Painter | null): () => void {
    this.box = box

    const fit = () => this.painter?.resize(this.size, Math.min(2, window.devicePixelRatio || 1))

    const measure = () => {
      const { width, height } = box.getBoundingClientRect()

      if (width !== this.size.width || height !== this.size.height) {
        this.size = { width, height }
        this.letter = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16
        fit()
        this.rest(true)
      }
    }
    const look = () => {
      this.before = 0

      if (this.isSeen && this.painter === undefined) {
        this.painter = makeThePainter()
        fit()
      }

      this.wake()
    }
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    const sight =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver((entries) => {
            this.seen = entries.at(-1)?.isIntersecting === true
            look()
          })

    sizes?.observe(box)
    sight?.observe(box)
    document.addEventListener('visibilitychange', look)
    measure()

    return () => {
      sizes?.disconnect()
      sight?.disconnect()
      document.removeEventListener('visibilitychange', look)
      cancelAnimationFrame(this.frame)
      clearInterval(this.steps)
      this.frame = 0
      this.playing = false
      this.second = Infinity
      this.seen = false
      this.box = null
      this.painter = undefined
      this.size = { width: 0, height: 0 }
    }
  }

  /** The same runs with what he plans beside them, which comes later: what is open, chosen or playing stays as it is. */
  learn(atlas: Atlas) {
    const place = [...atlas.lit, ...atlas.ahead].find((one) => one.id === this.tip?.place.id)

    this.atlas = atlas
    this.plan = null
    this.tip = place === undefined || this.tip === null ? null : { ...this.tip, place }
    this.say()
    this.wake()
  }

  /** The coasts, once they have arrived. */
  draw(outlines: Outlines) {
    this.outlines = outlines
    this.hops = hopsFrom(
      this.atlas.countries.filter((one) => one.runs.length > 0).map((one) => one.code),
      outlines,
    )
    if (!this.away) {
      this.rest(true)
    }

    this.wake()
  }

  // ---- the years

  /** To the end of the year before this one or after it, for the arrows of the keyboard. */
  stepAYear(by: 1 | -1) {
    const { years, takes } = this.atlas
    const now = this.year === null ? years.length - 1 : years.findIndex((one) => one.year === this.year)
    const year = years[now + by]

    if (year !== undefined) {
      this.seek((year.from + year.takes - 0.001) / takes + (year === years.at(-1) ? 1 : 0))
    } else if (by === 1) {
      this.seek(1)
    }
  }

  /** Plays the years from where they stand, from the beginning where they stand at the end, or holds them. */
  toggle() {
    if (this.playing) {
      this.hold()
      this.say()
      this.wake()

      return
    }

    this.chosen = null
    this.tip = null
    this.playing = true
    this.plan = null

    const fromTheBeginning = this.ended

    if (fromTheBeginning) {
      this.second = 0
    }

    if (still()) {
      this.step()
      this.steps = setInterval(() => {
        if (this.isSeen) {
          this.step()
        }
      }, A_YEAR_AT_ONCE)
    } else {
      this.rest(fromTheBeginning)
    }

    this.say()
    this.wake()
  }

  /** The next year, whole and at once. */
  private step() {
    const year = this.atlas.years.find((one) => one.from + one.takes > this.second + 0.01)

    if (year === undefined) {
      this.finish()
    } else {
      this.second = year.from + year.takes - 0.001
    }

    this.rest(true)
    this.say()
    this.wake()
  }

  private hold() {
    this.playing = false
    this.plan = null
    clearInterval(this.steps)
  }

  private finish() {
    this.hold()
    this.second = Infinity
  }

  /** To a moment of the playing, from nought to one. */
  seek(part: number) {
    this.hold()
    this.second = part >= 1 ? Infinity : part * this.atlas.takes
    this.chosen = null
    this.tip = null
    this.rest()
    this.say()
    this.wake()
  }

  // ---- what is looked at

  private rest(atOnce = false) {
    this.away = false

    if (this.size.width > 0) {
      this.fly(this.resting(this.second), atOnce)
    }
  }

  private resting(second: number): Camera {
    return restingFrame(this.atlas, this.size, second + (this.playing ? 0.5 : 0), this.outlines)
  }

  private fly(goal: Camera, atOnce = false) {
    this.going = atOnce || this.going === null || still() ? there(goal) : { ...this.going, goal }

    /* While the years play the whole way is reckoned at once, and not anew with every light. */
    if (atOnce || !this.moment.playing) {
      this.plan = null
    }

    this.wake()
  }

  private lookAt(goal: Camera) {
    this.away = true
    this.fly(goal)
  }

  /** A country of the list, or the picture at rest where it is chosen already. */
  chooseCountry(country: Country) {
    if (this.chosen === country.code) {
      this.back()

      return
    }

    this.endThePlaying()
    this.chosen = country.code
    this.tip = null
    this.lookAt(countryFrame(country, this.atlas, this.size, this.outlines))
    this.say()
  }

  /** All the races of a place. From the list the picture always goes there, and from the map only where the places stand
   *  too close together to be told apart. */
  openPlace(place: Place, fromTheList: boolean) {
    this.endThePlaying()
    this.tip = { place, pinned: true }

    const camera = this.going?.camera
    const at = this.spots.find((one) => one.place === place)
    const crowd = this.spots.filter((one) => at !== undefined && Math.hypot(one.x - at.x, one.y - at.y) < 26)

    if (camera !== undefined && camera.scale < 140 && (fromTheList || crowd.length > 3)) {
      this.lookAt(placeFrame(place, this.size, Math.max(fromTheList ? 70 : 0, camera.scale * 3.2)))
    }

    this.say()
    this.wake()
  }

  /** The far journeys and everything else in one picture. */
  showAll() {
    this.tip = null
    this.lookAt(wholeFrame(this.atlas, this.size))
    this.say()
  }

  back() {
    this.chosen = null
    this.tip = null
    this.rest()
    this.say()
  }

  closeTip() {
    this.tip = null
    this.say()
    this.wake()
  }

  /** Everything lit again, whether the years play or stand where the slider left them: what is looked at closer is all of
   *  it. */
  private endThePlaying() {
    if (!this.moment.end) {
      this.finish()
      this.rest()
    }
  }

  // ---- the mouse and the finger, in the pixels of the map

  /** @returns whether there is something to press there */
  hover(x: number, y: number): boolean {
    const place = placeAt(this.spots, x, y, 14)

    if (this.tip?.pinned !== true && place !== (this.tip?.place ?? null)) {
      this.tip = place === null ? null : { place, pinned: false }
      this.say()
      this.wake()
    }

    return place !== null
  }

  leave() {
    if (this.tip?.pinned === false) {
      this.closeTip()
    }
  }

  press(x: number, y: number, withAFinger: boolean) {
    const place = placeAt(this.spots, x, y, withAFinger ? 26 : 16)

    if (place === null) {
      this.closeTip()
    } else {
      this.openPlace(place, false)
    }
  }

  // ---- the drawing

  private get isSeen(): boolean {
    return this.seen && document.visibilityState !== 'hidden'
  }

  private wake() {
    if (this.frame === 0 && this.box !== null && this.isSeen) {
      this.frame = requestAnimationFrame(this.next)
    }
  }

  private next = (time: number) => {
    this.frame = 0

    const passed = this.before === 0 ? 0.016 : Math.min(0.034, (time - this.before) / 1000)
    let moving = false

    this.before = time
    this.since += passed

    if (this.moment.playing) {
      moving = true
      this.second += passed

      if (this.second >= this.atlas.takes + AFTERGLOW) {
        this.finish()
      }

      this.rest()
      this.say()
    }

    moving = this.follow(passed) || moving
    this.look(moving)

    if (moving) {
      this.wake()
    } else {
      this.before = 0
    }
  }

  /** The picture a frame nearer to where it is going. */
  private follow(passed: number): boolean {
    const next = this.going === null ? null : nearer(this.going, passed, this.playing)

    this.going = next ?? (this.going === null ? null : there(this.going.goal))

    return next !== null
  }

  private look(moving: boolean) {
    const { going, painter } = this

    if (going === null) {
      return
    }

    this.spots = spotsOf(this.atlas, going.camera, this.size, this.moment)
    painter?.draw({
      atlas: this.atlas,
      outlines: this.outlines,
      hops: this.hops,
      camera: going.camera,
      size: this.size,
      letter: this.letter,
      moment: this.moment,
      chosen: this.chosen,
      spots: this.spots,
      labels: this.labels(going, { letter: this.letter, wide: (said) => painter.wide(said, this.letter) }, moving),
    })
    this.placeTheTip()
  }

  // ---- the names

  private labels(going: Going, letters: Letters, moving: boolean): Label[] {
    const buttons = this.boxesOf('.racemap__over')
    /* At the end no year is shown, and the page may still hold the last one in the picture that ends the playing. */
    const over = this.moment.end ? [] : this.boxesOf('.racemap__year')

    if (this.moment.end && !this.away) {
      this.atTheEnd = buttons
    }

    if (this.plan === null) {
      this.plan = this.planned(going, letters, buttons, over)
      this.since = 0
    }

    const picture = this.pictureOf(this.spots, buttons, over)
    const names = namesOn(picture, letters, this.plan, this.since, moving ? this.named : null)

    this.named = new Map(names.map((one) => [one.place, one.side]))

    return names
  }

  private pictureOf(spots: Spot[], buttons: Box[], over: Box[]): Picture {
    return {
      spots,
      size: this.size,
      shown: ({ place }) => this.chosen === null || this.chosen === place.country,
      buttons,
      over,
    }
  }

  /** Where these stand on the map. Asked of the page, which lays them out by its letters, its language and its width. */
  private boxesOf(what: string): Box[] {
    const { box } = this
    const boxes: Box[] = []

    box?.querySelectorAll(what).forEach((one) => {
      const [map, at] = [box.getBoundingClientRect(), one.getBoundingClientRect()]

      if (at.width > 0) {
        boxes.push([at.left - map.left, at.top - map.top, at.right - map.left, at.bottom - map.top])
      }
    })

    return boxes
  }

  /** What the names do from this picture to the one at rest, through the pictures the frames will bring: while the years
   *  play to the end of them, where the far journeys have their buttons and the year is gone. */
  private planned(from: Going, letters: Letters, buttons: Box[], over: Box[]): Plan {
    const { moment, second } = this
    const { playing } = moment
    const left = playing ? this.atlas.takes + AFTERGLOW - second : 0
    const way: Coming[] = []
    let going = from

    const most = Math.ceil(left / STEP) + MOST

    for (let step = 0; ; step++) {
      const at = step * STEP
      const plays = at < left
      const then = !playing ? moment : plays ? { ...moment, second: second + at } : AT_THE_END

      going = playing ? { ...going, goal: this.resting(then.second) } : going

      const next = nearer(going, STEP, plays)
      const picture = (camera: Camera): Picture => ({
        ...this.pictureOf(spotsOf(this.atlas, camera, this.size, then), playing ? this.atTheEnd : buttons, over),
        ...(playing && !plays && { over: [] }),
      })

      if ((next === null && !plays) || step === most) {
        return planOf(way, { at, picture: picture(going.goal) }, letters, left - SETTLES)
      }

      if (step % ASKED === 0) {
        way.push({ at, picture: picture(going.camera) })
      }

      going = next ?? going
    }
  }

  /** Beside its place, on the side with room, and never outside the map. Written on the box and not kept, since it moves
   *  with every frame (`RaceMap.css`, `.racemap__tip`). */
  private placeTheTip() {
    const drawn = this.box?.querySelector<HTMLElement>('.racemap__tip')
    const spot = this.spots.find((one) => one.place === this.tip?.place)

    if (drawn === null || drawn === undefined || spot === undefined) {
      return
    }

    const { offsetWidth: wide, offsetHeight: high } = drawn
    const beside = Math.min(spot.reach, 30) + 14
    const right = spot.x + beside
    const x = right + wide > this.size.width - 8 ? spot.x - beside - wide : right

    drawn.style.setProperty('--x', `${Math.max(8, Math.min(this.size.width - wide - 8, x))}px`)
    drawn.style.setProperty('--y', `${Math.max(8, Math.min(this.size.height - high - 8, spot.y - high / 2))}px`)
  }
}
