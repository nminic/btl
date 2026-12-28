import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { addressOf, clearResourceCache, dropTheCourses, timesDropped } from '../../../data/client'
import type { EventCourses } from '../../../data/courses'
import type { BtlEvent, Race } from '../../../data/types'
import { openEvent } from '../../../test/anEventPage'
import { at, must } from '../../../test/at'
import { NIGDINA, NIGDINAS_RACES, nigdinasCourses } from '../../../test/nigdina'
import { aRun } from '../../../test/aRun'
import { matchingMedia } from '../../../test/media'
import { SLOW } from '../../../test/slow'
import { setupUser } from '../../../test/user'
import { coursesToShow } from '../courseChoice'
import { coloursOf } from './routes'

/**
 * „STAZA" WITH THE MAP AND THE HEIGHTS OF THE COURSE (owner, 27.12.2026, PDL „Staze trka sa kartom i visinskim profilom dolaze
 * na stranu događaja"), on the page of Nigdina with its five courses.
 *
 * <p>What is entered for a race and what its course measures are never the same figure here, so a case that reads one for
 * the other says so.
 */
configure({ asyncUtilTimeout: 1500 })
vi.setConfig({ testTimeout: SLOW })

const BEFORE = '2026-12-27'
const AFTER = '2027-01-20'

/** The climbs as somebody entered them, which no course measures. */
const RACES = NIGDINAS_RACES.map((race, index): Race => ({ ...race, ascentM: 1000 + index, descentM: 900 + index }))

const before = window.matchMedia

const PHONE = 360
const TABLET = 768
const DESK = 1280

/** The page `pixels` wide. */
function seenAt(pixels: number): void {
  window.matchMedia = matchingMedia((query) => Number(/min-width: ([\d.]+)em/.exec(query)?.[1] ?? Infinity) * 16 <= pixels)
}

beforeEach(() => {
  clearResourceCache()
  seenAt(DESK)
})

afterEach(() => {
  window.matchMedia = before
})

type Page = Partial<Parameters<typeof openEvent>[0]>

const open = (over: Page = {}) => openEvent({ event: NIGDINA, races: RACES, courses: nigdinasCourses(), today: BEFORE, ...over })

/** The answer of the server, changed for the first course. */
function withTheFirst(over: Partial<EventCourses['courses'][number]>, map: Partial<EventCourses['map']> = {}): EventCourses {
  const served = nigdinasCourses()

  return { map: { ...served.map, ...map }, courses: served.courses.map((one, index) => (index === 0 ? { ...one, ...over } : one)) }
}

const only = (served: EventCourses, ...ids: number[]): EventCourses => ({ ...served, courses: served.courses.filter((one) => ids.includes(one.raceId)) })

const card = async () => within(must((await screen.findByRole('heading', { name: 'Staza' })).closest<HTMLElement>('section, article, div'), 'the box „Staza”'))

const choice = () => within(within(must(document.querySelector<HTMLElement>('.event-course'), 'the box „Staza”')).getByRole('group', { name: 'Trka' }))

const choose = async (name: string | RegExp) => setupUser().click(choice().getByRole('button', { name }))

const slider = () => screen.getByRole('slider', { name: /^Mesto na stazi/ })

const rows = () => within(at(screen.getAllByRole('list').filter((one) => one.classList.contains('route-points')), 0)).getAllByRole('button')

/** What is written, without the numbers inside the marks, which are written again for whoever hears them. */
function text(node: Element): string {
  const words = node.cloneNode(true)

  if (words instanceof HTMLElement) {
    words.querySelectorAll('svg').forEach((one) => one.remove())
  }

  return (words.textContent ?? '').replaceAll(/\s+/g, ' ').trim()
}

const picture = () => document.querySelector('.route-map img')?.getAttribute('src') ?? null

const words = () => [...document.querySelectorAll('.route-map .route-words--end')].map((one) => one.textContent)

const LOOP = 'Karta staze, Nigdina ultramarathon 2027. (42,7 km). Start i cilj su na istom mestu. Sve tačke su u spisku uz kartu.'

describe('the course of a race before it is run', () => {
  it('is the map, the points and the heights, told by what was entered for the race', async () => {
    await open()

    const map = await screen.findByRole('img', { name: LOOP })
    const what = text(must(document.querySelector('.route-what'), 'the line of what it is'))
    const served = at(nigdinasCourses().courses, 0)

    expect(what).toBe('42,7 kmNigdina ultramarathonuspon 1.000 mspust 900 m')
    expect(picture()).toBe(served.maps?.wide.url)
    expect(document.querySelectorAll('.route-map img')).toHaveLength(1)
    expect(document.querySelectorAll('.route-map__other')).toHaveLength(4)
    expect(words()).toEqual(['Start i cilj'])
    expect(within(map).getByText('Nigdograd')).toBeInTheDocument()
    expect(within(map).getByText('1 km')).toBeInTheDocument()

    expect(rows().map(text)).toEqual([
      'Start 0,0 km',
      ...served.points.map(({ name, kind, km }, index) => `${String(index + 1)}. ${name} ${kind === 'aid' ? 'okrepa' : 'kontrola'}${km.toFixed(1).replace('.', ',')} km`),
      'Cilj gde i start42,7 km',
    ])
    expect(text(must(document.querySelector('.route-climb'), 'the longest climb'))).toBe('Najveći uspon: 108 m naviše, od kilometra 10,8 do 12,1.')
    expect(screen.getByText('Tačkaste linije su ostale staze.')).toBeVisible()
    expect(screen.queryByText('Karta se priprema.')).toBeNull()

    const file = screen.getByRole('link', { name: /^Preuzmi stazu za sat/ })

    expect(file).toHaveAttribute('href', served.file.url)
    expect(file).toHaveAttribute('download')
    expect(text(file)).toBe(`Preuzmi stazu za sat GPX, ${String(Math.round(served.file.bytes / 1024))} KB`)
  })

  it('says whose the map is, with the way to both', async () => {
    await open()

    expect(await screen.findByRole('link', { name: 'OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
    expect(screen.getByRole('link', { name: 'Copernicus EU-DEM' })).toHaveAttribute('href', 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md')
  })

  it.each([
    [PHONE, 'narrow'],
    [TABLET, 'wide'],
  ] as const)('asks for the one picture of the course that is chosen and of this width (%i)', async (pixels, which) => {
    seenAt(pixels)
    await open()
    await screen.findByRole('img', { name: LOOP })

    expect(picture()).toBe(at(nigdinasCourses().courses, 0).maps?.[which].url)

    await choose(/\(32,5 km\)$/)

    expect(picture()).toBe(at(nigdinasCourses().courses, 1).maps?.[which].url)
    expect(document.querySelectorAll('.route-map img')).toHaveLength(1)
  })

  it('folds the list away on a telephone, and leaves it open elsewhere', async () => {
    seenAt(PHONE)
    await open()

    const fold = (await screen.findByText('Okrepe i kontrolne tačke (11)')).closest('details')

    expect(must(fold, 'the fold').open).toBe(false)
    expect(fold?.querySelectorAll('.route-points')).toHaveLength(1)
    expect(document.querySelectorAll('.route-points')).toHaveLength(1)
  })

  it('names the start and the finish where they are two places', async () => {
    await open()
    await screen.findByRole('img', { name: LOOP })
    await choose(/\(3,4 km\)$/)

    expect(await screen.findByRole('img', { name: 'Karta staze, Nigdinka 2027. (3,4 km). Start i cilj su 2,0 km jedan od drugog. Sve tačke su u spisku uz kartu.' })).toBeVisible()
    expect(words()).toEqual(['Start', 'Cilj'])
    expect(text(at(rows(), rows().length - 1))).toBe('Cilj 2,0 km od starta3,4 km')
  })

  it('begins each course from its start', async () => {
    await open()
    await screen.findByRole('img', { name: LOOP })
    fireEvent.change(slider(), { target: { value: '100' } })
    await choose(/\(32,5 km\)$/)

    expect(slider()).toHaveValue('0')
  })

  it('is read in English', async () => {
    await open({ locale: 'en' })

    expect(await screen.findByRole('img', { name: /^Map of the course, Nigdina ultramarathon/ })).toBeVisible()
    expect(screen.getByRole('slider', { name: /^Place on the course/ })).toHaveAttribute('aria-valuetext', expect.stringMatching(/^0.0 km from the start/))
  }, SLOW)
})

describe('the way along a course', () => {
  const aria = () => slider().getAttribute('aria-valuetext')
  const dots = () => [...document.querySelectorAll('.route-here circle:last-child')].map((one) => [one.getAttribute('cx'), one.getAttribute('cy')].join())

  it('says the kilometre, the height and the next station, and moves the dot of the map with that of the profile', async () => {
    await open()
    await screen.findByRole('img', { name: LOOP })

    const start = dots()

    expect(start).toHaveLength(2)
    expect(aria()).toBe('0,0 km od starta, visina 105 m, okrepa Ribnjak Žabokrek za 10,6 km')

    /* The third point is the first with food: a control on the way there is not told as one. */
    fireEvent.change(slider(), { target: { value: '106' } })

    expect(aria()).toMatch(/^10,6 km od starta, visina 134 m, okrepa (?!Ribnjak)/)
    expect(dots().filter((one) => start.includes(one))).toEqual([])

    fireEvent.change(slider(), { target: { value: '420' } })
    expect(aria()).toMatch(/do cilja još 0,7 km$/)

    fireEvent.change(slider(), { target: { value: '427' } })
    expect(aria()).toMatch(/^42,7 km od starta, visina 105 m, Cilj$/)
    expect(text(must(document.querySelector('.route-read'), 'what is written'))).toMatch(/Cilj$/)
  })

  it('is the way from the list to the place, and marks where the reader is', async () => {
    const user = setupUser()

    await open()
    await screen.findByRole('img', { name: LOOP })
    expect(rows().map((one) => one.getAttribute('aria-current'))).toEqual(['true', ...Array.from({ length: 12 }, () => null)])

    await user.click(at(rows(), 3))

    expect(slider()).toHaveValue('106')
    expect(rows().map((one) => one.getAttribute('aria-current')).indexOf('true')).toBe(3)

    await user.click(at(rows(), 12))

    expect(slider()).toHaveValue('427')
  })

  it('writes a long name short on a telephone and says all of it', async () => {
    seenAt(PHONE)
    await open()
    await screen.findByRole('img', { name: LOOP })
    await choose(/\(3,4 km\)$/)

    expect(text(must(document.querySelector('.route-read'), 'what is written'))).toMatch(/okrepa Vinarija Stare Ne… za 1,9 km$/)
    expect(aria()).toMatch(/okrepa Vinarija Stare Nemanje za 1,9 km$/)
  })

  /** The profile, 400 wide from 100 to the right of the edge of the window. */
  function profile(): HTMLElement {
    const box = must(document.querySelector<HTMLElement>('.route-profile'), 'the profile')

    box.getBoundingClientRect = () => DOMRect.fromRect({ x: 100, y: 0, width: 400, height: 190 })

    return box
  }

  const kilometre = () => Number(slider().getAttribute('value') ?? 0) / 10

  it('follows a mouse, and stops at the two ends', async () => {
    await open()
    await screen.findByRole('img', { name: LOOP })

    const box = profile()

    fireEvent.pointerMove(box, { pointerType: 'mouse', clientX: 300, clientY: 50 })
    expect(kilometre()).toBeCloseTo(21.4, 5)
    fireEvent.pointerDown(box, { pointerType: 'mouse', clientX: 200, clientY: 50 })
    expect(kilometre()).toBeCloseTo(10.7, 5)
    expect(slider()).toHaveFocus()
    fireEvent.pointerUp(box, { pointerType: 'mouse', clientX: 200, clientY: 50 })
    fireEvent.pointerMove(box, { pointerType: 'mouse', clientX: 40, clientY: 50 })
    expect(kilometre()).toBe(0)
    fireEvent.pointerMove(box, { pointerType: 'mouse', clientX: 900, clientY: 50 })
    expect(kilometre()).toBeCloseTo(42.7, 5)
  })

  const finger = (box: HTMLElement, kind: 'Down' | 'Move' | 'Up' | 'Cancel', clientX = 0, clientY = 0) =>
    fireEvent[`pointer${kind}`](box, { pointerType: 'touch', clientX, clientY })

  it('leaves the page to a finger that goes down it, and follows one that goes along', async () => {
    await open()
    await screen.findByRole('img', { name: LOOP })

    const box = profile()

    /* Down the page: nothing moves, not even once it has wandered to the side, and the browser takes it over. */
    finger(box, 'Down', 300, 50)
    finger(box, 'Move', 303, 70)
    finger(box, 'Move', 310, 90)
    expect(kilometre()).toBe(0)
    finger(box, 'Cancel')
    finger(box, 'Move', 400, 90)
    finger(box, 'Up', 400, 90)
    expect(kilometre()).toBe(0)

    /* Along it: from the seventh pixel on, and then wherever it goes. */
    finger(box, 'Down', 200, 50)
    finger(box, 'Move', 205, 50)
    expect(kilometre()).toBe(0)
    finger(box, 'Move', 300, 52)
    expect(kilometre()).toBeCloseTo(21.4, 5)
    finger(box, 'Move', 200, 170)
    expect(kilometre()).toBeCloseTo(10.7, 5)
    finger(box, 'Up', 200, 170)
    finger(box, 'Move', 400, 50)
    expect(kilometre()).toBeCloseTo(10.7, 5)
  })

  it('goes to the place that was tapped', async () => {
    await open()
    await screen.findByRole('img', { name: LOOP })

    const box = profile()

    finger(box, 'Down', 300, 50)
    expect(kilometre()).toBe(0)
    finger(box, 'Up', 300, 50)
    expect(kilometre()).toBeCloseTo(21.4, 5)
  })
})

describe('a course that has less to say', () => {
  it('is drawn without its picture while the map is made, and says so', async () => {
    await open({ courses: withTheFirst({ maps: null }, { state: 'preparing' }) })

    expect(await screen.findByRole('img', { name: LOOP })).toBeVisible()
    expect(picture()).toBeNull()
    expect(screen.getByText('Karta se priprema.')).toBeVisible()
    /* No picture, so nobody's picture. */
    expect(screen.queryByRole('link', { name: 'OpenStreetMap' })).toBeNull()

    /* The other courses keep the pictures they have. */
    await choose(/\(32,5 km\)$/)
    expect(picture()).not.toBeNull()
    expect(screen.queryByText('Karta se priprema.')).toBeNull()
  })

  it('says nothing of a map that could not be made', async () => {
    seenAt(PHONE)
    await open({ courses: withTheFirst({ maps: null }, { state: 'failed' }) })

    expect(await screen.findByRole('img', { name: LOOP })).toBeVisible()
    expect(picture()).toBeNull()
    expect(screen.queryByText('Karta se priprema.')).toBeNull()
  })

  it('has a scale on the map however short it is', async () => {
    seenAt(PHONE)
    await open({ courses: only(withTheFirst({ maps: null, lengthKm: 0.1, points: [], line: { lat: [4320000, 90], lon: [3100000, 0], ele: [100, 1], m: [0, 100] } }), 8121) })

    expect(within(await screen.findByRole('img', { name: LOOP })).getByText('50 m')).toBeInTheDocument()
  })

  it('has no climb to name where it is flat, and no points where none were given', async () => {
    const served = withTheFirst({ climb: null, points: [], line: { lat: [4320000, 500, 500], lon: [3100000, 500, 500], ele: [100, 0, 0], m: [0, 20000, 22700] } })

    seenAt(PHONE)
    await open({ courses: only(served, 8121), races: RACES.map((race) => (race.id === 8121 ? { ...race, ascentM: 0, descentM: 0 } : race)) })
    await screen.findByRole('img', { name: LOOP })

    expect(document.querySelector('.route-climb, .route-profile__climb')).toBeNull()
    expect(text(must(document.querySelector('.route-what'), 'the line of what it is'))).toBe('42,7 kmNigdina ultramarathon')
    expect(screen.getByText('Start i cilj', { selector: 'summary' })).toBeVisible()
    expect(rows().map(text)).toEqual(['Start 0,0 km', 'Cilj gde i start42,7 km'])
    expect(slider()).toHaveAttribute('aria-valuetext', '0,0 km od starta, visina 100 m, do cilja još 42,7 km')
    /* Alone on the map, so there are no dotted lines to explain, and nothing to look at together. */
    expect(screen.queryByText('Tačkaste linije su ostale staze.')).toBeNull()
    expect(choice().queryByRole('button', { name: 'Sve staze' })).toBeNull()
  })

  it('says of a climb from the start that it is one, and of a point what is known of it', async () => {
    const point = { lat: 43.2, lon: 31.05 }

    await open({
      courses: withTheFirst({
        climb: { gainM: 90, fromKm: 0, toKm: 4 },
        points: [
          { ...point, id: 1, name: 'Most', kind: 'control', km: 3 },
          { ...point, id: 2, name: 'Vidikovac', kind: 'other', km: 5.02 },
          { ...point, id: 3, name: 'Klupa', kind: 'other', km: 5.05 },
          { ...point, id: 4, name: 'Dom', kind: 'aid', km: 8 },
        ],
      }),
    })
    await screen.findByRole('img', { name: LOOP })

    expect(text(must(document.querySelector('.route-climb'), 'the longest climb'))).toBe('Najveći uspon: 90 m naviše, od starta do kilometra 4,0.')
    expect(rows().map(text).slice(1, 5)).toEqual(['1. Most kontrola3,0 km', '2. Vidikovac 5,0 km', '3. Klupa 5,1 km', '4. Dom okrepa8,0 km'])
    expect(slider()).toHaveAttribute('aria-valuetext', '0,0 km od starta, visina 105 m, okrepa Dom za 8,0 km')

    /* Of two that stand a few steps apart the reader is at one. */
    await setupUser().click(at(rows(), 2))
    expect(rows().map((one) => one.getAttribute('aria-current'))).toEqual([null, null, 'true', null, null, null])
  })

  /** `aids` stations among `count` points of which the rest are only named. */
  const many = (count: number, aids: number) =>
    Array.from({ length: count }, (_, index) => ({
      id: index,
      name: `T${String(index)}`,
      kind: index < aids ? ('aid' as const) : ('other' as const),
      km: 1 + index * 0.4,
      lat: 43.2,
      lon: 31.05,
    }))
  const drawn = (where: string) => [document.querySelectorAll(`${where} .route-mark:not(.route-mark--finish) > text`).length, document.querySelectorAll(`${where} .route-dot`).length]

  it.each([
    ['all of them', 45, 10, [45, 0], [45, 0]],
    ['the stations, and the rest as dots', 100, 40, [40, 60], [40, 60]],
    ['none, where there is no room for the stations either', 100, 90, [0, 100], [0, 100]],
  ])('numbers what there is room to number: %s', async (_, count, aids, onTheMap, overTheHeights) => {
    await open({ courses: withTheFirst({ points: many(count, aids) }) })
    await screen.findByRole('img', { name: LOOP })

    expect(drawn('.route-map')).toEqual(onTheMap)
    expect(drawn('.route-profile')).toEqual(overTheHeights)
    /* The list has them all, each with its number. */
    expect(rows()).toHaveLength(count + 2)
    expect(text(at(rows(), count))).toMatch(new RegExp(`^${String(count)}\\. T${String(count - 1)}`))
  })

  it.each([
    [TABLET, 21, true],
    [TABLET, 20, false],
    [DESK, 100, false],
  ])('folds a long list away where it does not stand beside the map (%i wide, %i points)', async (pixels, count, folded) => {
    seenAt(pixels)
    await open({ courses: withTheFirst({ points: many(count, 2) }) })
    await screen.findByRole('img', { name: LOOP })

    expect(screen.queryByText(`Tačke na stazi (${String(count)})`) !== null).toBe(folded)
    expect(document.querySelector('details .route-points') !== null).toBe(folded)
  })

  it('has the map and the list alone where the file does not know its heights', async () => {
    const served = nigdinasCourses()
    const [first, second] = [at(served.courses, 0), at(served.courses, 1)]

    await open({ courses: { ...served, courses: [{ ...first, climb: null, line: { ...first.line, ele: null } }, second] } })
    await screen.findByRole('img', { name: LOOP })

    expect(document.querySelector('.route-profile, .route-read, .route-climb')).toBeNull()
    expect(screen.queryByRole('slider', { name: /^Mesto na stazi/ })).toBeNull()
    /* What is entered for the race stands all the same. */
    expect(text(must(document.querySelector('.route-what'), 'the line of what it is'))).toMatch(/uspon 1.000 m/)

    /* Nobody stands on the course until he goes to a place from the list, and then he stands there. */
    expect(document.querySelector('.route-here')).toBeNull()

    await setupUser().click(at(rows(), 3))
    expect(must(document.querySelector('.route-map .route-here circle:last-child'), 'the dot')).toHaveAttribute('cx')
    expect(at(rows(), 3)).toHaveAttribute('aria-current', 'true')

    await choose('Sve staze')
    expect(rows().map((one) => one.querySelector('svg') !== null)).toEqual([false, true])
  })
})

describe('a race that is not run over a length', () => {
  const TIMED = RACES.map((race): Race => (race.id === 8121 ? { ...race, kind: 'time', limitSeconds: 21600, distanceKm: 0 } : race))

  it('ends where the course does and not at a finish', async () => {
    await open({ races: TIMED })
    await screen.findByRole('button', { name: 'Sve staze' })
    await choose(/\(6 h\)$/)

    expect(text(at(rows(), rows().length - 1))).toMatch(/^Kraj staze gde i start/)
    expect(words()).toEqual(['Start'])
    fireEvent.change(slider(), { target: { value: '420' } })
    expect(slider().getAttribute('aria-valuetext')).toMatch(/do kraja staze još 0,7 km$/)
    fireEvent.change(slider(), { target: { value: '427' } })
    expect(slider().getAttribute('aria-valuetext')).toMatch(/Kraj staze$/)

    await choose('Sve staze')
    expect([...document.querySelectorAll('.route-pill')].map(text)).toContain('6 h')
  })

  it('has a course to look at even where it has no measure, and then nothing to plan', async () => {
    const free = RACES.filter((race) => race.id === 8121).map((race): Race => ({ ...race, kind: 'free', distanceKm: 0, ascentM: 0, descentM: 0 }))

    await open({ races: free })

    expect(await screen.findByRole('img', { name: /^Karta staze, Nigdina ultramarathon/ })).toBeVisible()
    expect(text(must(document.querySelector('.route-what'), 'the line of what it is'))).toBe('Nigdina ultramarathon')
    expect(screen.queryByRole('heading', { name: 'Koliko bodova očekuješ?' })).toBeNull()
  })
})

describe('every course of the event together', () => {
  const MAP = 'Sve staze događaja na jednoj karti.'

  it('says of each race the length entered for it, and not what its course measures', async () => {
    await open({ courses: withTheFirst({ lengthKm: 45.1 }) })
    await screen.findByRole('img', { name: LOOP })
    await choose('Sve staze')

    expect(text(must(document.querySelector('.route-what'), 'the line of what it is'))).toBe('5 stazaod 3,4 do 42,7 km')
    expect(at([...document.querySelectorAll('.route-pill')].map(text), 0)).toBe('42,7')
    expect(text(at(rows(), 0))).toBe('Nigdina ultramarathon42,7 km')
  })

  it('is one map with a label on each, and a list in one scale, each the way to its own', async () => {
    const user = setupUser()

    await open()
    await screen.findByRole('img', { name: LOOP })
    await choose('Sve staze')

    expect(screen.getByRole('img', { name: MAP })).toBeVisible()
    expect(picture()).toBe(nigdinasCourses().map.all?.wide.url)
    expect(text(must(document.querySelector('.route-what'), 'the line of what it is'))).toBe('5 stazaod 3,4 do 42,7 km')
    expect([...document.querySelectorAll('.route-pill')].map(text)).toEqual(['42,7', '32,5', '15,9', '8,4', '3,4'])
    expect(words()).toEqual(['Start i cilj', 'Start za 8,4 i 3,4'])
    expect(rows().map(text)).toEqual(['Nigdina ultramarathon42,7 km', 'Nigdina 30 km32,5 km', 'Nigdina 15 km15,9 km', 'Nigdina Light8,4 km', 'Nigdinka3,4 km'])
    expect(screen.queryByRole('slider', { name: /^Mesto na stazi/ })).toBeNull()

    /* A label, its line and its row have one colour, and no two courses the same. */
    const lanes = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].map((one) => one.style.getPropertyValue('--lane'))

    expect(lanes('.route-points--all > li')).toEqual(lanes('.route-pill'))
    expect(lanes('.route-map__together:not(.route-map__together--under)')).toEqual(lanes('.route-pill'))
    expect(new Set(lanes('.route-pill')).size).toBe(5)

    await user.click(at(rows(), 3))

    expect(await screen.findByRole('img', { name: /^Karta staze, Nigdina Light/ })).toBeVisible()
    expect(choice().getByRole('button', { name: /\(8,4 km\)$/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('leaves the shorter starts to the list on a telephone', async () => {
    seenAt(PHONE)
    await open()
    await screen.findByRole('img', { name: LOOP })
    await choose('Sve staze')

    expect(picture()).toBe(nigdinasCourses().map.all?.narrow.url)
    expect(words()).toEqual(['Start i cilj'])
  })

  it('names a finish nobody starts from', async () => {
    await open({ courses: only(nigdinasCourses(), 8124, 8125) })
    await screen.findByRole('button', { name: 'Sve staze' })
    await choose('Sve staze')

    expect(words()).toEqual(['Cilj', 'Start za 8,4 i 3,4'])
  })

  it.each([
    ['preparing', true],
    ['failed', false],
  ] as const)('is drawn without its picture (%s)', async (state, said) => {
    const served = nigdinasCourses()

    await open({ courses: { ...served, map: { ...served.map, state, all: null } } })
    await screen.findByRole('img', { name: LOOP })
    await choose('Sve staze')

    expect(screen.getByRole('img', { name: MAP })).toBeVisible()
    expect(picture()).toBeNull()
    expect(screen.queryByText('Karta se priprema.') !== null).toBe(said)
  })

  it('calls a course by its measure where more than one race is run over it', async () => {
    const twin = { ...at(RACES, 1), id: 8199, name: 'Nigdina 30 km, parovi' }

    const served = nigdinasCourses()

    await open({
      races: [...RACES, twin],
      courses: { ...served, courses: [...served.courses, { ...at(served.courses, 1), raceId: twin.id }] },
    })
    await screen.findByRole('img', { name: LOOP })
    await choose('Sve staze')

    expect(text(at(rows(), 1))).toBe('32,5 km32,5 km')
  })

  it('has a colour for each, however many are of one length', () => {
    const five = Array.from({ length: 5 }, (_, index): Race => ({ ...at(RACES, 2), id: index, ascentM: index }))
    const colours = coloursOf(coursesToShow(five, BEFORE, 'sr', () => 'one way'))

    expect(new Set(colours.slice(0, 4)).size).toBe(4)
    expect(colours[4]).toBe(colours[0])
  })
})

describe('a race without a course', () => {
  const steps = () => document.querySelector('.event-course__climb, .event-course__scale, .event-course__track')

  it('is told as it was, in the same box, beside those that have one', async () => {
    await open({ courses: only(nigdinasCourses(), 8122, 8123) })
    await screen.findByRole('group', { name: 'Trka' })

    /* It opens on the longest that has one, once the courses are here, and the longest of all, which has none, can still be
       chosen. */
    expect(await choice().findByRole('button', { name: /\(32,5 km\)$/, pressed: true })).toBeVisible()
    expect(document.querySelector('.route')).not.toBeNull()

    await choose(/\(42,7 km\)$/)
    expect(document.querySelector('.route')).toBeNull()
    await choose('Sve staze')
    expect(rows()).toHaveLength(2)
  })

  it('is what the box opens on all the same where the reader says he is going to it', async () => {
    await open({
      courses: only(nigdinasCourses(), 8122, 8123),
      going: [{ raceId: 8121, memberNumber: '000002', resultEntered: false }],
      as: 'competitor',
      member: '000002',
    })
    await screen.findByRole('group', { name: 'Trka' })

    expect(choice().getByRole('button', { name: /\(42,7 km\)$/ })).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelector('.route')).toBeNull()
  })

  it('opens on the course he ran at an earlier running, before a longer one with a map', async () => {
    const earlier: BtlEvent = { ...NIGDINA, id: 800, slug: 'nigdina-2026', date: '2026-01-17' }
    const ran: Race = { ...must(RACES.find((one) => one.id === 8123), 'the 15 km'), id: 8023, eventId: earlier.id, date: earlier.date }

    await open({
      event: { ...NIGDINA, copiedFrom: earlier.id },
      events: [earlier],
      races: [...RACES, ran],
      results: [aRun({ memberNumber: '000002', raceId: ran.id, eventSlug: earlier.slug, date: earlier.date, distanceKm: ran.distanceKm, runner: { firstName: 'Ana', lastName: 'Ana', gender: 'F', ageBand: null, beginner: null } })],
      courses: only(nigdinasCourses(), 8122, 8123),
      as: 'competitor',
      member: '000002',
    })
    await screen.findByRole('group', { name: 'Trka' })

    await waitFor(() => expect(choice().getByRole('button', { name: /\(15,9 km\)$/ })).toHaveAttribute('aria-pressed', 'true'))
  })

  /* The first morning is behind the reader, and its race has a map. */
  const twoMornings = RACES.map((race): Race => (race.id === 8121 ? race : { ...race, date: '2027-01-17' }))

  it.each<[string, number[], RegExp]>([
    ['one still ahead has one', [8121, 8123], /\(15,9 km\)$/],
    ['none still ahead has one', [8121], /\(42,7 km\)$/],
  ])('is passed over for a course still ahead before one that was run, where %s', async (_, mapped, opened) => {
    await open({ races: twoMornings, today: '2027-01-17', courses: only(nigdinasCourses(), ...mapped) })
    await screen.findByRole('group', { name: 'Trka' })
    await waitFor(() => expect(document.querySelector('.route')).not.toBeNull())

    expect(choice().getByRole('button', { name: opened })).toHaveAttribute('aria-pressed', 'true')
  })

  it.each<[string, Page]>([
    ['none of the races has one', { courses: { map: { state: 'none', all: null, places: [] }, courses: [] } }],
    ['they could not be read', { failing: `/api/events/${NIGDINA.slug}/courses` }],
  ])('is as it was before there were any where %s, and nothing is said of it', async (_, page) => {
    await open(page)
    await card()

    expect(document.querySelector('.route, .event-page__pair--route')).toBeNull()
    expect(steps).not.toThrow()
    expect(choice().queryByRole('button', { name: 'Sve staze' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the place of the boxes, unseen, until it is known', async () => {
    let known = () => {}
    const until = new Promise<void>((done) => (known = done))

    await open({ held: { path: `/api/events/${NIGDINA.slug}/courses`, until } })
    await waitFor(() => expect(document.querySelector('.event-page__pair')).toHaveClass('event-page__pair--waiting'))
    /* Everything else has come and it still waits. */
    await screen.findByText('Nigdina 15 km', { selector: '.lane *, [class*=lane] *' }).catch(() => null)
    expect(document.querySelector('.event-page__pair')).toHaveClass('event-page__pair--waiting')
    known()

    await waitFor(() => expect(document.querySelector('.event-page__pair--route')).not.toHaveClass('event-page__pair--waiting'))
  })
})

describe('two races of one length and one climb', () => {
  /* The two legs of a relay: what is entered for them is the same, and only their maps can part them. */
  const relay = (name: string): Race[] => [...RACES, { ...at(RACES, 2), id: 8126, name }]

  /** The maps, with one for the second leg: the way of another race, under the numbers of points of its own. */
  function withTheSecondLeg(of: number, mapped: readonly number[] = [8123]): EventCourses {
    const served = nigdinasCourses()
    const way = must(served.courses.find((one) => one.raceId === of), 'a course')

    return only(
      {
        ...served,
        courses: [...served.courses, { ...way, raceId: 8126, points: way.points.map((point) => ({ ...point, id: point.id + 1000 })) }],
      },
      ...mapped,
      8126,
    )
  }

  const buttons = () => choice().getAllByRole('button').map(text)

  const ofTheLegs = () => buttons().filter((one) => one.includes('15,9'))

  it('are two courses, told apart by their names, where each has a map of its own', async () => {
    await open({ races: relay('Nigdina 15 km, drugi deo'), courses: withTheSecondLeg(8124) })
    await screen.findByRole('group', { name: 'Trka' })
    await waitFor(() => expect(ofTheLegs()).toHaveLength(2))

    expect(ofTheLegs()).toEqual([
      '15,9 km · Nigdina 15 km15,9 km, Nigdina 15 km',
      '15,9 km · Nigdina 15 km, drugi deo15,9 km, Nigdina 15 km, drugi deo',
    ])
  })

  it('are told apart by their places where they share a name too', async () => {
    await open({ races: relay('Nigdina 15 km'), courses: withTheSecondLeg(8124) })
    await screen.findByRole('group', { name: 'Trka' })
    await waitFor(() => expect(ofTheLegs()).toHaveLength(2))

    expect(ofTheLegs()).toEqual([
      '15,9 km · Nigdina 15 km 115,9 km, Nigdina 15 km 1',
      '15,9 km · Nigdina 15 km 215,9 km, Nigdina 15 km 2',
    ])
  })

  it('are two where one has a map and the other has none', async () => {
    await open({ races: relay('Nigdina 15 km, drugi deo'), courses: withTheSecondLeg(8123, []) })
    await screen.findByRole('group', { name: 'Trka' })

    await waitFor(() => expect(ofTheLegs()).toHaveLength(2))
  })

  it.each<[string, EventCourses]>([
    ['their maps are one way', withTheSecondLeg(8123)],
    ['neither has a map', only(nigdinasCourses(), 8124)],
  ])('are one course where %s', async (_, courses) => {
    await open({ races: relay('Nigdina 15 km, drugi deo'), courses })
    await screen.findByRole('group', { name: 'Trka' })
    await waitFor(() => expect(document.querySelector('.event-page__pair--route')).not.toBeNull())

    expect(ofTheLegs()).toEqual(['15,9 km15,9 km'])
  })

  it('are two once the event has been run, each with its map', async () => {
    await open({ today: AFTER, races: relay('Nigdina 15 km, drugi deo'), courses: withTheSecondLeg(8124) })
    await screen.findByRole('group', { name: 'Trka' })

    expect(ofTheLegs()).toHaveLength(2)
  })
})

describe('the courses of an event that has been run', () => {
  const run = (raceId: number, memberNumber: string) => aRun({ id: raceId, raceId, memberNumber, date: NIGDINA.date, eventSlug: NIGDINA.slug })

  it('stand under the results, only those with a map, and open on the race he ran', async () => {
    await open({
      today: AFTER,
      as: 'competitor',
      member: '000002',
      courses: only(nigdinasCourses(), 8122, 8124),
      results: [run(8122, '000003'), run(8124, '000002')],
    })

    expect(await screen.findByRole('img', { name: /^Karta staze, Nigdina Light/ })).toBeVisible()
    expect(choice().getAllByRole('button').map((one) => text(must(one.querySelector('.visually-hidden') ?? one, 'the name of a choice')))).toEqual([
      'Nigdina 30 km 2027. (32,5 km)',
      'Nigdina Light 2027. (8,4 km)',
      'Sve staze',
    ])

    await choose('Sve staze')
    expect(rows()).toHaveLength(2)
    await choose(/^Nigdina 30 km/)
    expect(await screen.findByRole('img', { name: /^Karta staze, Nigdina 30 km/ })).toBeVisible()
  })

  it('open on the first for whoever ran none of them', async () => {
    await open({ today: AFTER, results: [run(8124, '000003')] })

    expect(await screen.findByRole('img', { name: LOOP })).toBeVisible()
  })

  it('are not there where the only one is of a race that is not known here', async () => {
    const [first] = nigdinasCourses().courses

    await open({ today: AFTER, courses: { ...nigdinasCourses(), courses: [{ ...must(first, 'a course'), raceId: 99999 }] }, results: [run(8124, '000003')] })
    await screen.findAllByText(/Nigdina Light|8,4/)

    expect(screen.queryByRole('heading', { name: 'Staza' })).toBeNull()
  })

  it.each<[string, Page]>([
    ['there are none', { courses: { map: { state: 'none', all: null, places: [] }, courses: [] } }],
    ['they could not be read', { failing: `/api/events/${NIGDINA.slug}/courses` }],
  ])('are not there where %s', async (_, page) => {
    await open({ today: AFTER, results: [run(8124, '000003')], ...page })
    await screen.findAllByText(/Nigdina Light|8,4/)

    expect(screen.queryByRole('heading', { name: 'Staza' })).toBeNull()
    expect(document.querySelector('.route')).toBeNull()
  })
})

describe('what was read of the courses', () => {
  it('is asked for by the address of the event, and let go of with the events, with the races and when a course is written', () => {
    expect(addressOf('courses', undefined, 'a b')).toBe('/api/events/a%20b/courses')

    const dropped = timesDropped('courses')

    dropTheCourses()
    clearResourceCache('events')
    clearResourceCache('races')
    clearResourceCache('competitors')
    expect(timesDropped('courses')).toBe(dropped + 3)
  })
})
