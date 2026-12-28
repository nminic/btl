import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { label, notMeasured, settle, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { readPng } from './support/pixels.ts'
import type { Pixels } from './support/pixels.ts'
import { contrast } from '../src/test/contrast.ts'
import { THE_DAY_THE_SUITE_IS_READ_AS } from '../src/test/theDay.ts'

/**
 * THE GOLDEN TRAIL UNDER THE CHOSEN ITEM OF THE NAVIGATION, ASKED OF CHROME (owner, 27.12.2026: „Prihvatam Zlatni trag, kreni sa
 * izradom”; `styles/goldenTrail.css`).
 *
 * - One trail for every item the page marks with `aria-current`, its middle on the middle of that item, and none anywhere else in the
 *   window: the words of the header in one row and in two, the symbols of a telephone, the row and the column of administration, the foot.
 * - It lies on the edge of the bar the item stands in, and under the first of two rows of words in the gap right under its own word.
 * - Over the strip of the notice, all three pixels of it.
 * - An item under the pointer gets no line and no ground, one the keyboard is on gets its ring, and a choice, a pointer and a focus
 *   move no box by anything at all.
 * - The gold is the gold of the palette, 3:1 against what is over and under it; under the colours of the system it is still there.
 *
 * WHERE IT IS DRAWN IS READ OFF THE PIXELS and not off the style of the pseudo-element, which says what was asked and nothing of
 * what covers it or cuts it. For that alone the trail is painted in one flat colour nothing else on the page has (`MARKER`, put into
 * the token the gradient is made of), so its faded beginning is as plain to find as its end.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every sample answer the portal reads, by the path it is asked at (the shape `adminStrip.geometry.ts` uses). */
function everyAnswer(dir = MOCK, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, unknown][] => {
      const at = join(dir, entry.name)

      if (entry.isDirectory()) {
        return Object.entries(everyAnswer(at, `${prefix}${entry.name}/`))
      }

      return entry.name.endsWith('.json')
        ? [[`/api/${prefix}${entry.name.slice(0, -'.json'.length)}`, JSON.parse(readFileSync(at, 'utf-8'))]]
        : []
    }),
  )
}

const A_VISITOR: Answers = everyAnswer()
const THE_ADMINISTRATOR: Answers = { ...everyAnswer(), '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' } }

/** A magenta nothing on the portal is drawn in. */
const MARKER = [255, 0, 255] as const
const ITEMS = '.shell__link, .adminsection__link'

type Box = { left: number; right: number; top: number; bottom: number }

const hex = ([red, green, blue]: readonly number[]) => `#${[red, green, blue].map((one) => (one ?? 0).toString(16).padStart(2, '0')).join('')}`
const middle = (box: Box) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 })

async function pixelsOf(page: Page): Promise<Pixels> {
  return readPng(await page.screenshot())
}

/** Every item of every navigation of the page, with where it stands, what marks it and what it is painted with. */
async function itemsOf(page: Page) {
  return page.evaluate((items) => {
    const box = (one: Element) => {
      const { left, right, top, bottom } = one.getBoundingClientRect()

      return { left, right, top, bottom }
    }

    return [...document.querySelectorAll(items)].map((one) => {
      const { color, backgroundColor, boxShadow, outlineStyle, outlineWidth } = getComputedStyle(one)

      return {
        name: (one.getAttribute('aria-label') ?? one.textContent ?? '').replace(/, \d+ .*$/, ''),
        where: one.closest('footer') !== null ? 'foot' : one.closest('header') !== null ? 'header' : 'administration',
        current: one.getAttribute('aria-current') === 'page',
        marked: one.classList.contains('active'),
        box: box(one),
        paint: { color, backgroundColor, boxShadow, outline: `${outlineStyle} ${outlineWidth}` },
      }
    })
  }, ITEMS)
}

/**
 * Every stretch of the marker's colour in the window: the pixels of it that touch, as one box each. Only one with a pixel of the
 * marker itself in it, because the edge of a letter is smoothed in colours of its own and one of them can come near.
 */
async function trailsOf(page: Page): Promise<Box[]> {
  await page.evaluate((marker) => { document.documentElement.style.setProperty('--trail', `${marker}, ${marker}`) }, hex(MARKER))

  const pixels = await pixelsOf(page)

  await page.evaluate(() => { document.documentElement.style.removeProperty('--trail') })

  const found: (Box & { pure: boolean })[] = []

  for (let y = 0; y < pixels.height; y += 1) {
    for (let x = 0; x < pixels.width; x += 1) {
      const [red, green, blue] = pixels.at(x, y)

      /* Over half of it: the rounded end and an edge between two pixels are mixed with what is behind them. */
      if (red < 128 || blue < 128 || green > 90) {
        continue
      }

      const pure = red > 250 && blue > 250 && green < 5
      const touching = found.find((one) => x >= one.left - 1 && x <= one.right && y >= one.top - 1 && y <= one.bottom)

      if (touching === undefined) {
        found.push({ left: x, right: x + 1, top: y, bottom: y + 1, pure })
      } else {
        touching.left = Math.min(touching.left, x)
        touching.right = Math.max(touching.right, x + 1)
        touching.bottom = Math.max(touching.bottom, y + 1)
        touching.pure ||= pure
      }
    }
  }

  return found.filter((one) => one.pure).map(({ left, right, top, bottom }) => ({ left, right, top, bottom }))
}

/**
 * ONE TRAIL FOR EVERY ITEM THE PAGE MARKS, IN THE MIDDLE OF IT, AND NONE BESIDE THEM. `chosen` are the names a reader would say are
 * chosen, so a page that marks another item, or none, is not measured against itself.
 */
async function theTrailIsUnder(page: Page, chosen: string[]) {
  const items = await itemsOf(page)
  const trails = await trailsOf(page)
  const seen = items.filter((one) => one.box.top >= 0 && one.box.bottom <= (page.viewportSize()?.height ?? 0))
  const here = seen.filter((one) => one.current)

  expect(here.map((one) => one.name), 'the items a reader by ear is told are chosen').toEqual(chosen)
  expect(seen.filter((one) => one.marked).map((one) => one.name), 'and the class says the same').toEqual(chosen)
  expect(trails, `as many trails in the window as chosen items: ${JSON.stringify(trails)}`).toHaveLength(chosen.length)

  return here.map((item) => {
    const upright = item.where === 'administration' && trails.some((one) => one.bottom - one.top > one.right - one.left)
    const its = trails.filter((one) =>
      upright ? Math.abs(middle(one).y - middle(item.box).y) <= 1 && one.right <= item.box.left : Math.abs(middle(one).x - middle(item.box).x) <= 1,
    )
    const [trail] = its

    expect(its, `one trail on the middle of ${item.name}: ${JSON.stringify({ item: item.box, trails })}`).toHaveLength(1)

    if (trail === undefined) {
      throw notMeasured('no trail')
    }

    return { item, trail, upright }
  })
}

/** Where the bottom line of the bar an item stands in ends: the header less the strip of the notice, or the row of administration. */
async function edgeOf(page: Page, where: string): Promise<number> {
  return page.evaluate((of) => {
    const notice = document.querySelector('.notice')?.getBoundingClientRect()
    const bar = document.querySelector(of === 'header' ? '.shell__header' : '.adminsection__sector')?.getBoundingClientRect()

    /* The strip begins with the line the header gave up to it (`app/NoticeBar.css`). */
    return of === 'header' && notice !== undefined ? notice.top + 1 : (bar?.bottom ?? Number.NaN)
  }, where)
}

/** The trail is three pixels high and lies on the edge of its bar. */
async function liesOnTheEdge(page: Page, { item, trail }: { item: { where: string; name: string }; trail: Box }) {
  expect(trail.bottom - trail.top, `the whole of the trail of ${item.name} is seen`).toBe(3)
  expect(Math.abs(trail.bottom - (await edgeOf(page, item.where))), `the trail of ${item.name} lies on the edge of its bar`).toBeLessThanOrEqual(1)
}

/** What must not move: every box of the navigation, and the header itself, less the strip of the notice, which comes and goes in it. */
async function standing(page: Page) {
  return page.evaluate(
    (items) =>
      [...document.querySelectorAll(`.shell__header, .adminsection__sector, .shell__header button, .shell__tools > *, ${items}`)]
        .filter((one) => one.closest('footer, .notice') === null)
        .map((one) => {
          const { x, y, width, height } = one.getBoundingClientRect()

          return [x, y + scrollY, width, height]
        }),
    ITEMS,
  )
}

/** The words in one row: from 700px, and a telephone's cells under it. A window low enough for a desktop to draw its scrollbar. */
const ONE_ROW: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 700, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100, height: 500 },
]

for (const at of ONE_ROW) {
  test(`the trail follows the choice through the whole navigation and nothing moves for it, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, '/sr/kalendar', 'header .brand', A_VISITOR)
    const before = await standing(page)

    expect(probe.sideways, 'sideways').toBe(0)

    for (const name of ['Takmičari', 'BTL tabele', 'Top liste', 'Lige', 'Kalendar']) {
      await page.getByRole('navigation', { name: 'Glavna navigacija' }).getByRole('link', { name, exact: true }).click()
      await page.getByRole('heading', { level: 1, name, exact: true }).waitFor({ state: 'attached' })
      await settle(page, 'header .brand')
      await page.evaluate(() => { scrollTo(0, 0) })

      const [one] = await theTrailIsUnder(page, [name])

      if (one === undefined) {
        throw notMeasured('no trail')
      }

      await liesOnTheEdge(page, one)

      /* The strip of the notice comes and goes with the screen and stands in the header, so the header is compared without it. */
      const now = await standing(page)

      expect(now.slice(1), `nothing moved for ${name}`).toEqual(before.slice(1))
    }
  })
}

/* „BTL tabele” is marked on the teams by the portal and not by react-router (`MarkedAlsoOn`), and the strip of the notice stands there. */
for (const at of [{ width: 360, text: 100 }, { width: 1280, text: 100, height: 360 }] satisfies At[]) {
  test(`the whole of the trail lies over the strip of the notice, at ${label(at)}`, async ({ open, theDay }) => {
    test.skip(theDay !== THE_DAY_THE_SUITE_IS_READ_AS, 'there is no strip on the other day')

    const { page } = await open(at, '/sr/timovi', '.notice', A_VISITOR)
    const [one] = await theTrailIsUnder(page, ['BTL tabele'])

    if (one === undefined) {
      throw notMeasured('no trail')
    }

    await liesOnTheEdge(page, one)
  })
}

/* With the text at 200% the words take two rows from 1400px, where the header has them, because the column stops at 1100px. */
const TWO_ROWS: At = { width: 1440, text: 200, height: 700 }

/* The first word is always in the first row and the last one in the last. Where the one between them falls is the font's to say, and
   it is not the same on every machine, so the row is read off the page and never written here. */
for (const [address, name, row] of [
  ['/en/takmicari', 'Competitors', 'first'],
  ['/en/kalendar', 'Calendar', 'either'],
  ['/en/administracija/timovi', 'Administration', 'last'],
] as const) {
  test(`of two rows of words the trail stands with its own, ${name} in ${row}, at ${label(TWO_ROWS)}`, async ({ open }) => {
    const { page, probe } = await open(TWO_ROWS, address, 'header .brand', THE_ADMINISTRATOR)

    await page.evaluate(() => { scrollTo(0, 0) })

    const words = (await itemsOf(page)).filter((one) => one.where === 'header')
    const rows = [...new Set(words.map((one) => one.box.top))].sort((one, other) => one - other)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(rows, 'NOT MEASURED: the words are not in two rows').toHaveLength(2)

    const [one] = await theTrailIsUnder(page, address.includes('administracija') ? ['Administration', 'Teams'] : [name])

    if (one === undefined) {
      throw notMeasured('no trail')
    }

    /* The rows stand as near as they stood before the trail: 0.25rem, so the header is no taller for it. */
    const first = words.find((word) => word.box.top === rows[0])

    expect((rows[1] ?? 0) - (first?.box.bottom ?? 0)).toBeCloseTo(8, 0)

    const last = one.item.box.top === rows[1]

    if (row !== 'either') {
      expect(last, 'the row this word is in').toBe(row === 'last')
    }

    if (last) {
      await liesOnTheEdge(page, one)
    } else {
      expect(one.trail.bottom - one.trail.top).toBe(3)
      expect(one.trail.top, 'under its own word').toBeGreaterThanOrEqual(one.item.box.bottom)
      expect(one.trail.bottom, 'and over the row below').toBeLessThanOrEqual(Math.ceil(rows[1] ?? 0))
    }
  })
}

for (const at of [{ width: 360, text: 100 }, { width: 360, text: 200 }, { width: 768, text: 100 }] satisfies At[]) {
  test(`the row of administration has a trail of its own on its own edge, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari', '.adminsection__link.active', THE_ADMINISTRATOR)
    const before = await standing(page)

    for (const name of ['Takmičari', 'Timovi']) {
      await page.locator('.adminsection__link', { hasText: name }).click()
      await page.getByRole('heading', { level: 1, name, exact: true }).waitFor({ state: 'attached' })
      await settle(page, '.adminsection__link.active')

      const both = await theTrailIsUnder(page, ['Administracija', name])

      for (const one of both) {
        await liesOnTheEdge(page, one)
      }

      expect(await standing(page), 'nothing moved').toEqual(before)
    }
  })
}

/* The last two are windows so low that the column scrolls inside itself, and its scrollbar takes from its width. */
for (const at of [
  { width: 820, text: 100 },
  { width: 1280, text: 100, height: 600 },
  { width: 1700, text: 200, height: 900 },
  { width: 1280, text: 100, height: 390 },
  { width: 1280, text: 150, height: 560 },
] satisfies At[]) {
  test(`the trail of the column of administration stands on its left edge beside the chosen icon, at ${label(at)}${at.height === undefined ? '' : ` and ${String(at.height)}px high`}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari', '.adminsection__link.active', THE_ADMINISTRATOR)
    const before = await standing(page)

    for (const name of ['Takmičari', 'Lige']) {
      await page.locator('.adminsection__link', { hasText: name }).click()
      await page.getByRole('heading', { level: 1, name, exact: true }).waitFor({ state: 'attached' })
      await settle(page, '.adminsection__link.active')

      const [header, column] = await theTrailIsUnder(page, ['Administracija', name])
      const { edge, scrolls } = await page.evaluate(() => {
        const sectors = document.querySelector('.adminsection__sectors')

        return {
          edge: document.querySelector('.adminsection')?.getBoundingClientRect().left,
          scrolls: sectors !== null && sectors.scrollHeight > sectors.clientHeight,
        }
      })

      expect(scrolls, 'the column scrolls in a low window and in no other').toBe((at.height ?? 0) === 390 || (at.height ?? 0) === 560)

      if (header === undefined || column === undefined) {
        throw notMeasured('no trail')
      }

      await liesOnTheEdge(page, header)
      expect(column.upright, 'it stands').toBe(true)
      expect(column.trail.right - column.trail.left, 'and nothing cuts it').toBe(3)
      /* In a column that scrolls the fields have moved over to make room for the scrollbar, and the trail with them. */
      if (!scrolls) {
        expect(Math.abs(column.trail.left - (edge ?? Number.NaN)), 'on the edge of the column').toBeLessThanOrEqual(1)
      }
      expect(await standing(page), 'nothing moved').toEqual(before)
    }
  })
}

for (const at of [{ width: 360, text: 100 }, { width: 360, text: 200 }, { width: 1280, text: 100, height: 500 }] satisfies At[]) {
  test(`the foot marks the screen in view right under its word, at ${label(at)}`, async ({ open }) => {
    for (const [address, name] of [['pravilnik', 'Pravilnik'], ['uslovi-koriscenja', 'Uslovi korišćenja']] as const) {
      const { page } = await open(at, `/sr/${address}`, '.shell__footer', A_VISITOR)

      await page.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight) })

      const [one] = await theTrailIsUnder(page, [name])

      expect(one?.item.where).toBe('foot')
      /* Two pixels, inside the field of the word, so it touches no row under it. */
      expect((one?.trail.bottom ?? 0) - (one?.trail.top ?? 0)).toBe(2)
      expect(one?.trail.bottom).toBeLessThanOrEqual((one?.item.box.bottom ?? 0) + 0.5)
      expect(one?.trail.top).toBeGreaterThan(middle(one?.item.box ?? { left: 0, right: 0, top: 0, bottom: 0 }).y)
    }
  })
}

for (const [at, address, over, chosen] of [
  [{ width: 1280, text: 100, height: 600 }, '/sr/administracija/timovi', ['Top liste', 'Lige'], ['Administracija', 'Timovi']],
  [{ width: 360, text: 100 }, '/sr/administracija/timovi', ['Top liste', 'Lige'], ['Administracija', 'Timovi']],
] satisfies [At, string, string[], string[]][]) {
  test(`an item under the pointer only brightens, and one the keyboard is on has its ring, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, address, '.adminsection__link.active', THE_ADMINISTRATOR)
    const before = await standing(page)
    const [header, administration] = over
    const inOrder = [page.locator('.shell__nav .shell__link', { hasText: header }), page.locator('.adminsection__link', { hasText: administration })]

    for (const [which, item] of inOrder.entries()) {
      const name = over[which] ?? ''
      const of = async () => (await itemsOf(page)).find((one) => one.name === name && one.where === (which === 0 ? 'header' : 'administration'))?.paint
      const rest = await of()

      await item.hover()

      const under = await of()

      await theTrailIsUnder(page, chosen)
      expect(under?.color, 'brighter than at rest').toBe('rgb(201, 212, 228)')
      expect(rest?.color).toBe('rgb(163, 176, 196)')
      expect({ ...under, color: '' }, 'and nothing else about it changes').toEqual({ ...rest, color: '' })
      expect(under?.backgroundColor, 'no ground').toBe('rgba(0, 0, 0, 0)')
      expect(await standing(page), 'nothing moved under the pointer').toEqual(before)

      await page.mouse.move(1, 1)
      await page.keyboard.press('Shift')
      await item.focus()

      const held = await of()

      expect(held?.outline, 'the ring of every control').toBe('solid 2px')
      expect(held?.color, 'and not the ink of the chosen one').toBe('rgb(163, 176, 196)')
      await theTrailIsUnder(page, chosen)
      expect(await standing(page), 'nothing moved under the focus').toEqual(before)
    }
  })
}

/** The colours along the bright half of a trail, and what is right over it and under it. */
function around(pixels: Pixels, trail: Box, upright: boolean) {
  const [x, y] = upright
    ? [Math.floor(middle(trail).x), Math.round(trail.top + (trail.bottom - trail.top) * 0.2)]
    : [Math.round(trail.left + (trail.right - trail.left) * 0.8), Math.floor(middle(trail).y)]

  return {
    line: hex(pixels.at(x, y)),
    beside: (upright ? [pixels.at(x - 4, y), pixels.at(x + 4, y)] : [pixels.at(x, y - 4), pixels.at(x, y + 4)]).map(hex),
  }
}

for (const at of [{ width: 360, text: 100 }, { width: 1280, text: 100, height: 600 }] satisfies At[]) {
  test(`the trail is gold and stands out of what is over and under it, and stays in the colours of the system, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/timovi', '.adminsection__link.active', THE_ADMINISTRATOR)
    const both = await theTrailIsUnder(page, ['Administracija', 'Timovi'])
    const drawn = await pixelsOf(page)

    for (const { trail, upright } of both) {
      const { line, beside } = around(drawn, trail, upright)
      const [red, green, blue] = [1, 3, 5].map((start) => Number.parseInt(line.slice(start, start + 2), 16))

      /* Between the two golds of the scale (`--gold-400`, `--gold-300`). */
      expect(red, line).toBeGreaterThanOrEqual(0xd9 - 2)
      expect(green, line).toBeGreaterThanOrEqual(0xab - 2)
      expect(blue, line).toBeLessThanOrEqual(0x4a + 2)

      for (const ground of beside) {
        expect(contrast(line, ground), `${line} on ${ground}`).toBeGreaterThanOrEqual(3)
      }
    }

    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ forcedColors: 'active', colorScheme })

      const forced = await pixelsOf(page)

      for (const { trail, upright } of both) {
        const { line, beside } = around(forced, trail, upright)

        for (const ground of beside) {
          expect(contrast(line, ground), `${colorScheme}: ${line} on ${ground}`).toBeGreaterThanOrEqual(3)
        }
      }
    }
  })
}

test('the line of a visitor is a line, and „Učlani se” is still the one gold field of the header, at 360px and 1280px', async ({ open }) => {
  for (const at of [{ width: 360, text: 100 }, { width: 1280, text: 100, height: 500 }] satisfies At[]) {
    const { page } = await open(at, '/sr/kalendar', 'header .brand', A_VISITOR)
    const [one] = await theTrailIsUnder(page, ['Kalendar'])
    const button = page.getByRole('link', { name: 'Učlani se' })
    const box = await button.boundingBox()

    expect(await button.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(217, 171, 46)')

    const drawn = ((one?.trail.right ?? 0) - (one?.trail.left ?? 0)) * ((one?.trail.bottom ?? 0) - (one?.trail.top ?? 0))

    expect((box?.width ?? 0) * (box?.height ?? 0), 'the field is more than ten times the line').toBeGreaterThan(10 * drawn)
  }
})

test('the trail grows for a reader who has not asked for less movement, and is simply there for one who has', async ({ open }) => {
  const how = (page: Page) =>
    page.locator('.shell__link.active').first().evaluate((one) => {
      const { transitionProperty, transitionDuration } = getComputedStyle(one, '::after')

      return `${transitionProperty} ${transitionDuration}; ${getComputedStyle(one).transitionProperty} ${getComputedStyle(one).transitionDuration}`
    })

  const still = await open({ width: 360, text: 100 }, '/sr/kalendar', 'header .brand', A_VISITOR)

  expect(await how(still.page)).toBe('transform 0s; color 0s')

  const moving = await open({ width: 360, text: 100, motion: 'no-preference' }, '/sr/kalendar', 'header .brand', A_VISITOR)

  expect(await how(moving.page)).toBe('transform 0.22s; color 0.16s')
})
