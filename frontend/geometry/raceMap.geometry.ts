import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE MAP OF THE RACES ON A PROFILE, ASKED OF CHROME at 360, 768 and 1280, at 360, 390 and 412 with the text at
 * 150% and 200%, and at 1280 with it at 200%
 * (owner, 28.12.2026: „Kreni sa izradom mape, pravac Svetla", over the approved drawing).
 *
 * <ol>
 * <li><b>Nothing pushes the page sideways and nothing leaves the card</b>, with eighty places in thirty countries, a
 * far journey on either edge, and with the races of a place open.
 * <li><b>It stands between the records and the standing, over the whole width.</b>
 * <li><b>The list stands beside the map on a desk and under it elsewhere.</b>
 * <li><b>The lights are drawn</b>: the picture is not one colour, and is as sharp as the screen.
 * <li><b>A finger over the map moves the page</b>: the map takes no gesture for itself.
 * <li><b>What is written over the dark map is read</b>, at 4.5 to 1 (WCAG 1.4.3).
 * <li><b>The card holds its room while its places are on their way</b>, so nothing on the page moves when they come but
 * what stands under the list, where the list is under the map.
 * <li><b>What is pressed has room for a finger</b>: 24 by 24 at least (WCAG 2.5.8).
 * </ol>
 */

test.use({ theDay: '2027-12-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))
const HE = '000002'
const CODES = ['HR', 'BA', 'ME', 'MK', 'GR', 'BG', 'RO', 'HU', 'AT', 'DE', 'IT', 'SI', 'SK', 'CZ', 'PL', 'FR', 'ES', 'PT', 'BE', 'NL', 'DK', 'SE', 'NO', 'FI', 'EE', 'LV', 'LT', 'IE', 'GB']

const places = [
  ...Array.from({ length: 79 }, (_, at) => ({
    id: at + 1,
    name: ['Bosansko Petrovo Selo kod Gračanice', 'Hajdúböszörmény', 'Drégelypalánk'][at] ?? `Mesto ${at}`,
    englishName: null,
    country: at < 50 ? 'RS' : (CODES[at - 50] ?? 'RS'),
    latitude: at < 50 ? 42.5 + (at % 10) * 0.35 : 40 + (at % 7) * 2,
    longitude: at < 50 ? 19 + Math.floor(at / 10) * 0.7 : 4 + (at - 50) * 0.7,
  })),
  { id: 80, name: 'Los Angeles', englishName: null, country: 'US', latitude: 34.05, longitude: -118.24 },
  { id: 81, name: 'Tokio', englishName: 'Tokyo', country: 'JP', latitude: 35.68, longitude: 139.69 },
]
const KINDS = ['short', 'long', 'half', 'marathon', 'ultra']
/** Two runs at each place, and twelve at the first. */
const at = [...places, ...places, ...Array.from({ length: 10 }, () => places[0])]
const runs = at.map((_, index) => ({
  id: at.length - index,
  memberNumber: HE,
  raceId: index + 1,
  raceName: `Trka sa veoma dugačkim imenom koje ne staje ${index}`,
  eventName: `Događaj ${index}`,
  eventSlug: `trka-${index}`,
  date: `${2027 - Math.floor(index / 15)}-0${(index % 9) + 1}-10`,
  distanceKm: 10,
  ascentM: 100,
  descentM: 100,
  seconds: 3600,
  points: 10,
  category: KINDS[index % 5],
  inItsSeason: true,
  inItsStanding: true,
  runner: null,
})).sort((one, other) => (one.date < other.date ? 1 : -1))

const HIS_MAP = {
  places,
  races: runs.map((one) => ({ result: one.id, place: at[one.raceId - 1]?.id ?? null, country: at[one.raceId - 1]?.country ?? 'RS' })),
  planned: [],
}

const ANSWERS: Answers = {
  '/api/competitors': JSON.parse(readFileSync(join(MOCK, 'competitors.json'), 'utf-8')),
  '/api/teams': [],
  '/api/pairs': [],
  '/api/results': runs,
  '/api/unscored-results': [],
  '/api/frozen-seasons': [],
  [`/api/competitors/${HE}/standing`]: {
    records: [],
    seasons: [{ season: 2027, frozen: false, category: 'M40-54', overallOf: 240, categoryOf: 71, months: [{ month: 1, overall: 182, category: 60 }] }],
  },
  [`/api/competitors/${HE}/map`]: HIS_MAP,
}

const SCREENS: At[] = [
  { width: 360, height: 780, text: 100 },
  { width: 768, height: 1024, text: 100 },
  { width: 1280, height: 900, text: 100 },
  { width: 360, height: 780, text: 150 },
  { width: 390, height: 844, text: 150 },
  { width: 412, height: 915, text: 150 },
  { width: 360, height: 780, text: 200 },
  { width: 390, height: 844, text: 200 },
  { width: 412, height: 915, text: 200 },
  { width: 1280, height: 900, text: 200 },
]

const measure = (page: Page) =>
  page.evaluate(() => {
    const card = document.querySelector('.racemap')
    const canvas = card?.querySelector('canvas') ?? null

    if (card === null || canvas === null) {
      return null
    }

    const around = (one: Element | null) => {
      const { left, right, top, bottom, width, height } = one?.getBoundingClientRect() ?? new DOMRect()

      return { left, right, top, bottom, width, height }
    }
    const box = (selector: string) => around(document.querySelector(selector))
    const inside = card.getBoundingClientRect()
    const drawn = [...card.querySelectorAll('*')].filter((one) => one.getClientRects().length > 0)
    const bright = [...(canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [])].filter((one, index) => index % 4 !== 3 && one > 150).length

    return {
      card: box('.racemap'),
      records: around(card.previousElementSibling),
      standing: around(card.nextElementSibling),
      over: card.previousElementSibling?.querySelector('.records') !== null,
      under: card.nextElementSibling?.querySelector('.places') !== null,
      map: box('.racemap__map'),
      list: box('.racemap__list'),
      sharp: canvas.width / canvas.clientWidth / devicePixelRatio,
      bright,
      touch: getComputedStyle(canvas).touchAction,
      sideways: document.documentElement.scrollWidth - innerWidth,
      outside: drawn
        .filter((one) => {
          const { left, right } = one.getBoundingClientRect()

          return left < inside.left - 0.5 || right > inside.right + 0.5
        })
        .map((one) => `${one.tagName}.${one.getAttribute('class')}`),
      small: drawn
        .filter((one) => one.matches('button, a, input'))
        .map((one) => ({ of: `${one.className} ${one.textContent}`, width: one.getBoundingClientRect().width, height: one.getBoundingClientRect().height }))
        .filter((one) => one.width < 23.5 || one.height < 23.5),
      far: [...card.querySelectorAll('.racemap__far button')].map((one) => one.textContent),
    }
  })

/** How each word over the map stands against what is behind it, both flattened over the darkest and the lightest sea. */
const contrast = (page: Page, selector: string) =>
  page.evaluate((selector) => {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })

    if (pen === null) {
      return []
    }

    const flat = (colours: string[]) => {
      for (const one of colours) {
        pen.fillStyle = one
        pen.fillRect(0, 0, 1, 1)
      }

      return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const light = (rgb: number[]) => {
      const [r = 0, g = 0, b = 0] = rgb.map((one) => (one / 255 <= 0.04045 ? one / 255 / 12.92 : ((one / 255 + 0.055) / 1.055) ** 2.4))

      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    return [...document.querySelectorAll(selector)].map((one) => {
      const behind: string[] = []

      for (let up: Element | null = one; up !== null; up = up.parentElement) {
        behind.unshift(getComputedStyle(up).backgroundColor)
      }

      const [ink, paper] = [light(flat([...behind, getComputedStyle(one).color])), light(flat(behind))]

      return { said: one.textContent, ratio: (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05) }
    })
  }, selector)

for (const at of SCREENS) {
  test(`the map stands in its card and the page does not move sideways at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/takmicar/${HE}`, '.racemap', ANSWERS)

    await page.locator('.racemap').scrollIntoViewIfNeeded()
    await expect.poll(async () => (await measure(page))?.bright ?? 0, 'no light was drawn').toBeGreaterThan(500)

    const seen = await measure(page)

    if (seen === null) {
      throw notMeasured('there is no map')
    }

    expect(seen.sideways, 'the page is pushed sideways').toBeLessThanOrEqual(0)
    expect(seen.outside, 'something leaves the card').toEqual([])
    expect(seen.far).toEqual(['Los Angeles', 'Tokio'])
    expect(seen.sharp).toBeCloseTo(1, 1)
    expect(['auto', 'pan-y', 'manipulation'], 'the map takes the gesture that moves the page').toContain(seen.touch)
    expect(seen.small, 'too small for a finger').toEqual([])
    expect([seen.over, seen.under], 'the cards beside the map are not the records and the standing').toEqual([true, true])
    expect(seen.records.bottom, 'the map is not under the records').toBeLessThanOrEqual(seen.card.top)
    expect(seen.card.bottom, 'the map is not over the standing').toBeLessThanOrEqual(seen.standing.top)
    expect(Math.abs(seen.card.width - seen.records.width), 'the map is not as wide as the card over it').toBeLessThanOrEqual(SLACK)

    if (at.width === 1280 && at.text === 100) {
      expect(seen.list.left, 'the list is not beside the map').toBeGreaterThanOrEqual(seen.map.right)
    } else {
      expect(seen.list.top, 'the list is not under the map').toBeGreaterThanOrEqual(seen.map.bottom - SLACK)
    }

    /* The country with the most, and its place with the longest name and twelve races, all open at once. */
    await page.locator('.racemap__country').first().click()
    await page.getByRole('button', { name: /^Bosansko Petrovo Selo/ }).last().click()
    await expect(page.locator('.racemap__tip--pinned')).toBeVisible()

    /* A name longer than its row breaks inside it and pushes nothing (review of PR 1108, at 360 with the text at 200%). */
    const cut = await page.locator('.racemap__place').evaluateAll((all) =>
      all.flatMap((row) =>
        [...row.children]
          /* By the letters as well as by the box: a word that cannot break runs out of a box that stays in the row. */
          .filter((one) => one.scrollWidth > one.clientWidth + 1 || one.getBoundingClientRect().right > row.getBoundingClientRect().right + 0.5)
          .map((one) => one.textContent),
      ),
    )

    expect(cut, 'a name leaves its row').toEqual([])

    const open_ = await measure(page)

    expect(open_?.sideways, 'the races of a place push the page sideways').toBeLessThanOrEqual(0)
    expect(open_?.outside, 'the races of a place leave the card').toEqual([])
    expect(open_?.small).toEqual([])

    /* THE NAME OF A RACE HAS ROOM TO BE READ, and its day stands beside it with the usual letters (review of PR 1108: at
       360 with the text at 200% the day left the name 17 pixels, a letter in a line). */
    const rows = await page.locator('.racemap__tip--pinned li').evaluateAll((all) =>
      all.map((row) => {
        const [name, day] = [row.querySelector('a'), row.querySelector('time')]

        if (name === null || day === null || name.parentElement === null) {
          return null
        }

        return {
          letters: name.parentElement.getBoundingClientRect().width / parseFloat(getComputedStyle(name).fontSize),
          beside: day.getBoundingClientRect().left >= name.getBoundingClientRect().right,
          cut: day.getBoundingClientRect().right - row.getBoundingClientRect().right,
        }
      }),
    )

    expect(rows, 'the races of the place were not measured').toHaveLength(12)

    for (const row of rows) {
      expect(row?.letters, 'the name of a race has no room').toBeGreaterThan(4.5)
      expect(row?.cut, 'the day leaves its row').toBeLessThanOrEqual(SLACK)

      if (at.text === 100) {
        expect(row?.beside, 'the day is not beside the name').toBe(true)
      }
    }

    for (const one of await contrast(page, '.racemap__tip h3, .racemap__tip h3 span, .racemap__tip a, .racemap__tip time, .racemap__back, .racemap__country b, .racemap__country small, .racemap__count, .racemap__place span, .racemap__figures span, .racemap__scale span')) {
      expect(one.ratio, `„${one.said}" is hard to read`).toBeGreaterThanOrEqual(4.5)
    }
  })
}

/** Where everything of the page that is not the list of the countries stands, against the top of the page. */
const stands = (page: Page) =>
  page.evaluate(() => {
    const from = document.querySelector('main')?.getBoundingClientRect().top ?? NaN
    const top = (one: Element | null | undefined) => Math.round((one?.getBoundingClientRect().top ?? NaN) - from)
    const card = document.querySelector('.racemap')

    return {
      busy: card?.getAttribute('aria-busy'),
      records: top(card?.previousElementSibling),
      card: top(card),
      map: top(card?.querySelector('.racemap__map')),
      years: top(card?.querySelector('.racemap__years')),
      list: top(card?.querySelector('.racemap__list')),
      high: Math.round(card?.querySelector('.racemap__map')?.getBoundingClientRect().height ?? NaN),
      standing: top(card?.nextElementSibling),
    }
  })

for (const at of SCREENS.filter((one) => one.text === 100)) {
  test(`the profile stands before the places come and does not move when they do at ${label(at)}`, async ({ open }) => {
    const door = `/api/competitors/${HE}/map`
    let come: (answer: unknown) => void = () => {}
    const late = new Promise((done) => {
      come = done
    })
    const { page } = await open(at, `/sr/takmicar/${HE}`, '.racemap', { ...ANSWERS, [door]: late })
    const under = page.locator('.racemap + *')
    /* The reader is already at the standing, with the foot of the card still over it. */
    await under.evaluate((one) => scrollBy(0, one.getBoundingClientRect().top - 200))
    await page.waitForTimeout(200)

    const before = await stands(page)
    const read = await under.boundingBox()

    expect(read?.y, 'the standing was not scrolled to').toBeCloseTo(200, 0)
    expect(before.busy, 'the places were already there').toBe('true')
    come(ANSWERS[door])
    await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')

    await page.waitForTimeout(200)
    expect((await under.boundingBox())?.y, 'what he reads moved under his eyes').toBeCloseTo(200, 0)

    const { standing, busy, ...after } = await stands(page)
    const { standing: stood, busy: _, ...was } = before

    expect(busy).toBe('false')
    expect(after, 'the page moved').toEqual(was)

    if (at.width === 1280) {
      expect(standing, 'what is under the card moved').toBe(stood)
    } else {
      expect(standing, 'the card drew back').toBeGreaterThanOrEqual(stood)
    }
  })
}

/** The same member with these two journeys far from home. */
const journeys = (west: string, east: string | null): Answers => ({
  ...ANSWERS,
  [`/api/competitors/${HE}/map`]: {
    ...HIS_MAP,
    places: places.map((one) => (one.id === 80 ? { ...one, name: west } : one.id === 81 ? { ...one, name: east ?? one.name, ...(east === null ? { longitude: 20, latitude: 44 } : {}) } : one)),
  },
})

const LONG = 'Santa Kruz de la Sijera i Puerto Kihare kod Velike Kapele'
const PHONES: At[] = [360, 390, 412].flatMap((width) => ([100, 150, 200] as const).map((text) => ({ width, height: 844, text })))

/** Each far journey: how many lines its name takes, whether it is cut, and whether its button stays in the map. */
const namedOnTheEdge = (page: Page) =>
  page.locator('.racemap__far button').evaluateAll((all) =>
    all.map((button) => {
      const name = button.querySelector('.racemap__far-name') ?? button
      const map = button.closest('.racemap__map')?.getBoundingClientRect() ?? new DOMRect()
      const { left, right } = button.getBoundingClientRect()

      return {
        lines: Math.round(name.getBoundingClientRect().height / (parseFloat(getComputedStyle(name).fontSize) * 1.35)),
        cut: name.scrollWidth > name.clientWidth,
        marked: getComputedStyle(name).textOverflow,
        inside: left >= map.left && right <= map.right,
        share: (right - left) / map.width,
        /* The arrow and the dot whole, as wide as they are high: a name that is cut must not take from them. */
        signs: [...button.querySelectorAll('svg, .profile__dot')].map((one) => one.getBoundingClientRect()).filter((one) => one.width > 8 && Math.abs(one.width - one.height) < 1 && one.left >= left && one.right <= right).length,
        /* How many of its own letter heights the name is given: less than this is a letter and three dots. */
        room: name.clientWidth / parseFloat(getComputedStyle(name).fontSize),
      }
    }),
  )

for (const at of PHONES) {
  test(`a far journey is named in one line at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/takmicar/${HE}`, '.racemap__far button', journeys('Los Anđeles', 'Tokio'))

    const two = await namedOnTheEdge(page)

    expect(two.map((one) => [one.lines, one.inside, one.signs])).toEqual([[1, true, 2], [1, true, 2]])

    for (const one of two.filter((each) => each.cut)) {
      expect(one.room, 'a name is cut to nothing').toBeGreaterThan(3)
    }

    if (at.text === 100) {
      expect(two.map((one) => one.cut), 'a short name is cut while there is room for it').toEqual([false, false])
    }
  })

  test(`a long name on the edge is cut and still said whole at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/takmicar/${HE}`, '.racemap__far button', journeys(LONG, null))

    const alone = await namedOnTheEdge(page)

    expect(alone[0]?.share, 'the room of the empty edge is not used').toBeGreaterThan(0.75)
    expect(alone.map(({ lines, cut, marked, inside, signs }) => ({ lines, cut, marked, inside, signs }))).toEqual([
      { lines: 1, cut: true, marked: 'ellipsis', inside: true, signs: 2 },
    ])
    await expect(page.getByRole('button', { name: LONG, exact: true })).toBeVisible()
  })
}

/** Room left over at the end of the line, for letters wider than these (those of the CI are). */
const SPARE = 14

for (const at of PHONES.filter((one) => one.text === 100)) {
  for (const language of ['sr', 'en']) {
    test(`the three numbers stand in one line, in ${language} at ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/${language}/takmicar/${HE}`, '.racemap__figures', ANSWERS)

      await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')

      /* Three figures each, which no member of the fixture has. */
      const seen = await page.locator('.racemap__figures').evaluate((line) => {
        line.querySelectorAll('b').forEach((one, at) => (one.textContent = ['199', '188', '988'][at] ?? ''))
        const all = [...line.children].map((one) => one.getBoundingClientRect())

        return { inOne: all.every((one) => one.top < (all[0]?.bottom ?? 0) && one.bottom > (all[0]?.top ?? 0)), spare: line.getBoundingClientRect().right - Math.max(...all.map((one) => one.right)) }
      })

      expect(seen.inOne, 'the numbers are in more than one line').toBe(true)
      expect(seen.spare, 'no room is left for wider letters').toBeGreaterThanOrEqual(SPARE)
    })
  }
}

/** The same member with every one of his runs in one country. */
const ONE_COUNTRY = {
  places: places.map((one) => ({ ...one, country: 'RS', ...(one.id > 79 ? { latitude: 44, longitude: 20 } : {}) })),
  races: runs.map((one) => ({ result: one.id, place: at[one.raceId - 1]?.id ?? null, country: 'RS' })),
  planned: [],
}

/** A member who ran in one country, and one who ran in many. */
const COUNTRIES = {
  one: { ...ANSWERS, [`/api/competitors/${HE}/map`]: ONE_COUNTRY } satisfies Answers,
  many: ANSWERS,
}

const TALL: (At & { height: number })[] = [
  { width: 360, height: 780, text: 100 },
  { width: 768, height: 1024, text: 100 },
]

for (const screen of TALL) {
  for (const many of ['one', 'many'] as const) {
    test(`the map being watched does not move when the places of ${many} come at ${label(screen)}`, async ({ open }) => {
      const door = `/api/competitors/${HE}/map`
      let come: (answer: unknown) => void = () => {}
      const late = new Promise((done) => {
        come = done
      })
      const { page } = await open(screen, `/sr/takmicar/${HE}`, '.racemap', { ...COUNTRIES[many], [door]: late })

      /* The card begins at the head of the screen, and the standing under it is already seen. */
      await page.locator('.racemap').evaluate((one) => scrollBy(0, one.getBoundingClientRect().top))
      /* The browser tells the card when it next has time, which on a busy machine is later than the pause below. */
      await expect(page.locator('.racemap')).toHaveAttribute('data-watched', '')
      await page.waitForTimeout(200)

      const map = async () => (await page.locator('.racemap__map').boundingBox())?.y ?? NaN
      const under = async () => (await page.locator('.racemap + *').boundingBox())?.y ?? NaN
      const [was, stood] = [await map(), await under()]

      expect(stood, 'the standing is not seen, so nothing is asked').toBeLessThan(screen.height)
      come(COUNTRIES[many][door])
      await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')
      await page.waitForTimeout(200)

      expect(Math.abs((await map()) - was), 'the map moved under his eyes').toBeLessThanOrEqual(1)
    })
  }

  test(`what is read under the card does not move when the places of one country come at ${label(screen)}`, async ({ open }) => {
    const door = `/api/competitors/${HE}/map`
    let come: (answer: unknown) => void = () => {}
    const late = new Promise((done) => {
      come = done
    })
    const { page } = await open(screen, `/sr/takmicar/${HE}`, '.racemap', { ...COUNTRIES.one, [door]: late })
    const under = page.locator('.racemap + *')

    await under.evaluate((one) => scrollBy(0, one.getBoundingClientRect().top - 200))
    await page.waitForTimeout(200)
    expect((await under.boundingBox())?.y).toBeCloseTo(200, 0)
    come(COUNTRIES.one[door])
    await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')
    await page.waitForTimeout(200)
    expect((await under.boundingBox())?.y, 'what he reads moved under his eyes').toBeCloseTo(200, 0)
  })
}

/* Large letters: the figures over the drawn map take more lines than one, and the card must have held them from the start. */
for (const screen of [
  { width: 360, height: 800, text: 150 },
  { width: 360, height: 800, text: 200 },
] as const) {
  for (const many of ['one', 'many'] as const) {
    test(`with large letters the map at the middle does not move when the places of ${many} come at ${label(screen)}`, async ({ open }) => {
      const door = `/api/competitors/${HE}/map`
      let come: (answer: unknown) => void = () => {}
      const late = new Promise((done) => {
        come = done
      })
      const { page } = await open(screen, `/sr/takmicar/${HE}`, '.racemap', { ...COUNTRIES[many], [door]: late })

      await page.locator('.racemap__map').evaluate((map) => scrollBy(0, map.getBoundingClientRect().top + map.getBoundingClientRect().height / 2 - innerHeight / 2))
      await page.waitForTimeout(500)

      const was = await topOf(page, '.racemap__map')

      come(COUNTRIES[many][door])
      await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')
      await page.waitForTimeout(300)
      expect(Math.abs((await topOf(page, '.racemap__map')) - was), 'the map moved under his eyes').toBeLessThanOrEqual(1)
    })
  }
}

/* The figures stand as high on their way as drawn, whatever the numbers turn out to be, so the map under them does not
   move: with large letters they did by a line (review of PR 1123). */
for (const at of SCREENS) {
  for (const language of ['sr', 'en']) {
    test(`the figures stand as high on their way as drawn, in ${language} at ${label(at)}`, async ({ open }) => {
      for (const many of ['one', 'many'] as const) {
        const door = `/api/competitors/${HE}/map`
        let come: (answer: unknown) => void = () => {}
        const late = new Promise((done) => {
          come = done
        })
        const { page } = await open(at, `/${language}/takmicar/${HE}`, '.racemap', { ...COUNTRIES[many], [door]: late })
        const high = () =>
          page.locator('.racemap').evaluate((card) => {
            const figures = card.querySelector('.racemap__figures')?.getBoundingClientRect()
            const map = card.querySelector('.racemap__map')?.getBoundingClientRect()

            return { figures: Math.round(figures?.height ?? NaN), over: Math.round((map?.top ?? NaN) - card.getBoundingClientRect().top) }
          })

        const was = await high()

        come(COUNTRIES[many][door])
        await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')
        expect(await high(), `the map moved in its card, ${many} countries`).toEqual(was)
      }
    })
  }
}

/** A reader who may see the planned races, and three of them in countries he has not run in. */
const PLANNED = (['HR', 'ME', 'MK'] as const).map((country, index) => ({ id: 9001 + index, country }))
const PLANNING: Answers = {
  ...COUNTRIES.one,
  [`/api/competitors/${HE}/map`]: {
    ...ONE_COUNTRY,
    planned: PLANNED.map(({ id, country }) => ({ race: id, place: null, country })),
  },
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/events': PLANNED.map(({ id, country }) => ({ id, slug: `planned-${id}`, name: `Planirana ${id}`, date: '2027-12-28', city: 'Grad', country, kind: 'race', featured: false, highlighted: false, description: '', link: '', copiedFrom: null, startTime: '', startsAt: '' })),
  '/api/races': PLANNED.map(({ id }) => ({ id, eventId: id, name: `Planirana ${id}`, renamed: false, date: '2027-12-28', kind: 'length', limitSeconds: 0, distanceKm: 10, ascentM: 0, descentM: 0, category: 'short', dots: ['short'], startTime: '', cutoffSeconds: 0, endsAt: '', startsAt: '' })),
}
const GOING = PLANNED.map(({ id }) => ({ raceId: id, memberNumber: HE, resultEntered: false }))

for (const screen of TALL) {
  for (const read of ['.racemap__years', '.racemap__list'] as const) {
    test(`when ${read} is at the middle of the screen, it stays as the planned races come at ${label(screen)}`, async ({ open }) => {
      let come: (answer: unknown) => void = () => {}
      const late = new Promise((done) => {
        come = done
      })
      const { page } = await open(screen, `/sr/takmicar/${HE}`, '.racemap canvas', { ...PLANNING, '/api/attendance': late })

      await page.locator(read).evaluate((one) => scrollBy(0, one.getBoundingClientRect().top + one.getBoundingClientRect().height / 2 - innerHeight / 2))
      await page.waitForTimeout(500)

      const was = await topOf(page, read)

      come(GOING)
      await expect(page.locator('.racemap__country')).toHaveCount(4)
      await page.waitForTimeout(300)
      expect(Math.abs((await topOf(page, read)) - was), 'what is at the middle of the screen moved').toBeLessThanOrEqual(1)
    })
  }
}

/** The same member with half of his runs in each of two countries. */
const TWO_COUNTRIES = {
  ...ONE_COUNTRY,
  races: ONE_COUNTRY.races.map((one, index) => ({ ...one, place: null, country: index % 2 === 0 ? 'RS' : 'HR' })),
}

/* Planned where he has already run, so that the list has no row more and no country may go past another of as many runs:
   asked of each of the two, since one of them stands second. */
for (const screen of TALL) {
  for (const country of ['RS', 'HR']) {
    test(`the countries of as many runs stay in their places as a race planned in ${country} comes at ${label(screen)}`, async ({ open }) => {
      let come: (answer: unknown) => void = () => {}
      const late = new Promise((done) => {
        come = done
      })
      const planned = [{ race: PLANNED[0]?.id, place: null, country }]
      const { page } = await open(screen, `/sr/takmicar/${HE}`, '.racemap canvas', {
        ...PLANNING,
        [`/api/competitors/${HE}/map`]: { ...TWO_COUNTRIES, planned },
        '/api/attendance': late,
      })
      const named = () => page.locator('.racemap__country b').allTextContents()
      const was = await named()

      expect(was, 'the two countries are not listed').toHaveLength(2)

      const asked = page.waitForResponse((one) => one.url().endsWith('/api/attendance'))

      come(GOING)
      await asked
      /* Nothing of a planned race shows on a country he has run in until it is opened. */
      await page.waitForTimeout(500)
      expect(await named(), 'a country went past another under the reader').toEqual(was)
    })
  }
}

/** Opens the profile with the places still on their way, and hands back the way to send them, or to fail the read. */
async function onItsWay(open: (at: At, path: string, ready: string, answers: Answers) => Promise<{ page: Page }>, screen: At) {
  const door = `/api/competitors/${HE}/map`
  const { page } = await open(screen, `/sr/takmicar/${HE}`, '.racemap', ANSWERS)
  let send: (status: number) => void = () => {}
  const late = new Promise<number>((done) => {
    send = done
  })

  await page.route(`**${door}`, async (route) => {
    const status = await late

    await route.fulfill({ status, json: status === 200 ? HIS_MAP : {} })
  })
  await page.reload()
  await page.locator('.racemap__map--awaited').waitFor()
  await page.locator('.racemap + * *').first().waitFor()
  await page.waitForTimeout(300)

  return { page, send }
}

/** Scrolls until the foot of the map stands this far under the middle line of the screen, or over it where negative. */
async function footOfTheMap(page: Page, fromTheMiddle: number) {
  await page.locator('.racemap__map').evaluate((map, by) => scrollBy(0, map.getBoundingClientRect().bottom - innerHeight / 2 - by), fromTheMiddle)
  await page.waitForTimeout(300)
}

const topOf = async (page: Page, selector: string) => (await page.locator(selector).boundingBox())?.y ?? NaN

/** Scrolls until the head of what is under the card stands this far over the middle line of the screen. */
async function headOfTheStanding(page: Page, over: number) {
  await page.locator('.racemap + *').evaluate((under, by) => scrollBy(0, under.getBoundingClientRect().top - innerHeight / 2 + by), over)
  await page.waitForTimeout(300)
}

for (const screen of TALL) {
  for (const [said, scroll, held] of [
    ['the foot of the map is just under the middle', (page: Page) => footOfTheMap(page, 40), '.racemap__map'],
    ['the years are at the middle', (page: Page) => footOfTheMap(page, -40), '.racemap__years'],
    ['the standing is at the middle', (page: Page) => headOfTheStanding(page, 40), '.racemap + *'],
  ] as const) {
    test(`when ${said} of the screen, ${held} stays where it stood at ${label(screen)}`, async ({ open }) => {
      const { page, send } = await onItsWay(open, screen)

      await scroll(page)

      const was = await topOf(page, held)

      send(200)
      await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')
      await page.waitForTimeout(300)
      expect(Math.abs((await topOf(page, held)) - was), 'what is at the middle of the screen moved').toBeLessThanOrEqual(1)

      /* And the drawn map is asked about as the one on its way was. */
      await footOfTheMap(page, 40)
      await expect(page.locator('.racemap')).toHaveAttribute('data-watched', '')
      await headOfTheStanding(page, 40)
      await expect(page.locator('.racemap')).not.toHaveAttribute('data-watched', '')
    })
  }
}

/* A tall telephone, a taller tablet: the whole card as it waits is on the screen over its middle line or across it, and the
   standing is seen under it. */
for (const screen of [
  { width: 360, height: 1100, text: 100 },
  { width: 430, height: 932, text: 100 },
  { width: 768, height: 1024, text: 100 },
  { width: 1280, height: 900, text: 100 },
] as const) {
  test(`a card that begins at the head of a tall screen keeps what is at the middle where it was at ${label(screen)}`, async ({ open }) => {
    const { page, send } = await onItsWay(open, screen)

    await page.locator('.racemap').evaluate((one) => scrollBy(0, one.getBoundingClientRect().top))
    await page.waitForTimeout(300)

    const atTheMiddle = await page.evaluate(() => {
      const card = document.querySelector('.racemap')?.getBoundingClientRect()

      return (card?.bottom ?? 0) > innerHeight / 2 ? '.racemap__map' : '.racemap + *'
    })
    const was = await topOf(page, atTheMiddle)

    send(200)
    await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')
    await page.waitForTimeout(300)
    expect(Math.abs((await topOf(page, atTheMiddle)) - was), `${atTheMiddle} moved`).toBeLessThanOrEqual(1)
  })
}

for (const screen of [...TALL, { width: 1280, height: 900, text: 100 as const }]) {
  test(`a read that fails under a watched map moves nothing and leaves the way to ask again on the screen at ${label(screen)}`, async ({ open }) => {
    const { page, send } = await onItsWay(open, screen)

    await footOfTheMap(page, 40)
    await expect(page.locator('.racemap')).toHaveAttribute('data-watched', '')

    const was = await topOf(page, '.racemap + *')

    send(500)
    await expect(page.locator('.racemap')).toHaveAttribute('aria-busy', 'false')
    await page.waitForTimeout(300)
    expect(Math.abs((await topOf(page, '.racemap + *')) - was), 'the page jumped').toBeLessThanOrEqual(1)
    await expect(page.locator('.racemap').getByRole('button')).toBeInViewport()
  })
}
