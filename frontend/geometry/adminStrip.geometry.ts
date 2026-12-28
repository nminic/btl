import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * THE ICONS OF ADMINISTRATION: THE STRIP BESIDE THE WORK (owner, 28.11.2026, PDL P21, O2 and O10) AND THE ROW UNDER THE MAIN
 * NAVIGATION (owner, 23.12.2026: „Na mobilnom treba da vude 8 ikonica ispod glavne navigacije na isti fazon”), measured in Chrome
 * over the built portal.
 *
 * - From 820px (51.25em) the column is a strip 3.5rem wide, every screen a field of 2.5rem with a drawing
 *   of 1.5rem.
 * - Below it the same icons are one row across the window, flush under the header: cells as wide as each other however many there
 *   are, no smaller than the cells of the header and under them, on another ground, with each tally over no other cell than its own.
 * - The work takes the rest of the window: at 1280 the column beside the strip is the window less the
 *   scrollbar, the two gutters, the strip and the gap between (about 1161px), while a public screen keeps
 *   its column of 1100px.
 * - A tally stands in the corner of its field and over no other field.
 * - The box with the name opens beside the icon on the pointer and on the keyboard, inside the window, and
 *   Escape puts it away.
 * - The lane of the dot is not drawn beside administration (MY derivation, `app/RaceInMotion.css`).
 * - Nothing scrolls sideways at 360, 768 and 1280, on a telephone on its side, at 100% and 200% text (1280 at 200% is under 51.25em,
 *   so it has the row, and the strip at 200% is measured at 1700px).
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every sample answer the portal reads, by the path it is asked at (the shape `adminCircle.geometry.ts` uses). */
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

const ANSWERS = { ...everyAnswer(), '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' } }

const SCREEN = '/sr/administracija/timovi'

/** The boxes of the column, the work and every field of the strip, read at once. */
async function boxes(page: Page) {
  return page.evaluate(() => {
    const box = (one: Element | null) => {
      if (one === null) {
        return null
      }

      const r = one.getBoundingClientRect()

      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    }
    /** The colour painted under an element: its own, or the nearest one above it that is not transparent. */
    const groundOf = (one: Element | null): string => {
      for (let at = one; at !== null; at = at.parentElement) {
        const ground = getComputedStyle(at).backgroundColor

        if (ground !== 'rgba(0, 0, 0, 0)' && ground !== 'transparent') {
          return ground
        }
      }

      return 'none'
    }
    const shown = (one: Element) => getComputedStyle(one).display !== 'none' && one.getBoundingClientRect().width > 0

    return {
      body: box(document.querySelector('.adminsection__body')),
      /* The strip without the room it reaches into the gutter for its own trail (`SectionNav.css`). */
      sectors: (() => {
        const strip = document.querySelector('.adminsection__sectors')
        const whole = box(strip)
        const room = strip === null ? 0 : parseFloat(getComputedStyle(strip).paddingLeft)

        return whole === null ? null : { ...whole, left: whole.left + room, width: whole.width - room }
      })(),
      nav: box(document.querySelector('.adminsection__sector')),
      navGround: groundOf(document.querySelector('.adminsection__sector')),
      header: box(document.querySelector('.shell__header')),
      headerGround: groundOf(document.querySelector('.shell__header')),
      /* The cells of the row of the header: every link and button drawn in it, the list itself being no cell. */
      headerCells: [...document.querySelectorAll('.shell__cells .shell__link, .shell__cells > a, .shell__cells .inbox__btn, .shell__cells .account__btn')]
        .filter(shown)
        .map(box),
      alarm: box(document.querySelector('.adminsection__alarmwords')),
      links: [...document.querySelectorAll('.adminsection__link')]
        .filter(shown)
        .map((one) => ({
          box: box(one),
          symbol: box([...one.querySelectorAll('svg')].find(shown) ?? null),
          tally: box(one.querySelector('.adminsection__count')),
          says: one.querySelector('.adminsection__count')?.textContent ?? null,
          name: box(one.querySelector('.adminsection__name')),
          ink: getComputedStyle(one).color,
          current: one.getAttribute('aria-current') === 'page',
          ground: getComputedStyle(one).backgroundColor,
          /* The golden trail: drawn whole, or shrunk to nothing (`styles/goldenTrail.css`). */
          trail: getComputedStyle(one, '::after').transform,
        })),
      lane: (() => {
        const lane = document.querySelector('.terrain--lane')

        return lane === null ? 'none' : getComputedStyle(lane).display
      })(),
    }
  })
}

const WIDE: At[] = [
  { width: 820, text: 100 },
  /* 600px high, so the page is taller than the window and the desktop draws its scrollbar, which the harness asks for
     (`support/harness.ts`): since phase 4 of „Događaji” the strip has eleven entries and no longer makes every screen of the
     administration taller than 900px. Headless Chrome reserves the gutter of `scrollbar-gutter: stable` only for a page that
     scrolls, measured 21.12.2026. */
  { width: 1280, text: 100, height: 600 },
  /* At 200% text the strip starts at 1640px (51.25em of 32px), and is taller than the window, so it
     scrolls inside itself. */
  { width: 1700, text: 200, height: 900 },
]

const NARROW: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 390, text: 100 },
  /* A telephone on its side, under and over the 700px at which the header becomes words. */
  { width: 667, text: 100, height: 375 },
  { width: 740, text: 100, height: 360 },
  { width: 768, text: 100 },
  { width: 819, text: 100 },
  /* Under 51.25em of 32px: the row, as on a telephone. */
  { width: 1280, text: 200 },
]

/** The sample with more work than a tally writes out on every screen that has one, the widest a tally gets. */
const WITH_MUCH_WAITING = (() => {
  const roster: unknown = everyAnswer()['/api/roster']
  const waiting: unknown = everyAnswer()['/api/verification']

  if (typeof roster !== 'object' || roster === null || !('competitors' in roster) || !Array.isArray(roster.competitors) || !Array.isArray(waiting)) {
    throw new Error('NOT MEASURED: the sample is not of the shape this file reads')
  }

  const person: unknown = roster.competitors[0]
  const comment: unknown = waiting.find((one: { queue?: string }) => one.queue === 'comments')
  const team: unknown = waiting.find((one: { queue?: string }) => one.queue === 'teams')
  const many = <T,>(make: (at: number) => T) => Array.from({ length: 120 }, (_, at) => make(at))

  return {
    ...ANSWERS,
    '/api/roster': {
      ...roster,
      competitors: many((at) => ({ ...Object(person), competitorId: 7000 + at, tasks: [{ kind: 'bio', since: '2026-12-16' }] })),
    },
    '/api/verification': [
      ...many((at) => ({ ...Object(comment), id: 80000 + at })),
      ...many((at) => ({ ...Object(team), id: 90000 + at, kind: '', subjectId: '' })),
    ],
  }
})()

/** Two of the five records whose screens a moderator may open. */
const A_MODERATOR = {
  ...everyAnswer(),
  '/api/me': { role: 'moderator', account: 7, mailLanguage: 'sr', seasonsOpenForAReport: [2027], mayLeave: false, rights: ['entity:leagues', 'entity:pricing'] },
}

for (const at of WIDE) {
  test(`the strip of icons stands beside the work, a field of 2.5rem per screen, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, SCREEN, '.adminsection__link.active', ANSWERS)
    const seen = await boxes(page)
    const rem = (16 * at.text) / 100

    expect(probe.sideways, 'sideways').toBe(0)
    expect(
      seen.links.length,
      'nine screens for the superadmin, all of the section Podaci („Posete” joined them on 27.12.2026): the section Verifikacija left the strip with its last two rows (phase 5d of Takmičari, 22.12.2026)',
    ).toBe(9)

    for (const one of seen.links) {
      expect(one.box?.width).toBeCloseTo(2.5 * rem, 0)
      expect(one.box?.height).toBeCloseTo(2.5 * rem, 0)
      expect(one.symbol?.width).toBeCloseTo(1.5 * rem, 0)
      /* The drawing in the middle of its field. */
      expect(Math.abs((one.symbol?.left ?? 0) - (one.box?.left ?? 0) - 0.5 * rem)).toBeLessThanOrEqual(1)
    }

    const column = seen.sectors
    const body = seen.body

    expect(column).not.toBeNull()
    expect(body).not.toBeNull()
    expect(column?.width).toBeCloseTo(3.5 * rem, 0)
    /* The work starts after the strip and a rem, and runs to the gutter of the window (O2). */
    expect((body?.left ?? 0) - (column?.right ?? 0)).toBeCloseTo(rem, 0)

    const room = await page.evaluate(() => document.documentElement.clientWidth)

    expect(room - (body?.right ?? 0), 'the gutter of a rem').toBeCloseTo(rem, 0)

    if (at.width === 1280 && at.text === 100) {
      expect(body?.width, 'the work at 1280').toBeGreaterThanOrEqual(1150)
    }

    /* Every tally in the corner of its own field and over no other field. */
    const fields = seen.links.map((one) => one.box)

    for (const one of seen.links.filter((link) => link.tally !== null)) {
      const tally = one.tally

      for (const other of fields.filter((field) => field !== one.box)) {
        const overlaps =
          tally !== null &&
          other !== null &&
          tally.left < other.right - SLACK &&
          tally.right > other.left + SLACK &&
          tally.top < other.bottom - SLACK &&
          tally.bottom > other.top + SLACK

        expect(overlaps, 'a tally over another field').toBe(false)
      }

      expect((tally?.right ?? 0) <= (column?.right ?? 0) + SLACK, 'the tally inside the strip').toBe(true)
    }

    /* The screen in view: the trail up its side and the ink, on the same ground as the others. Where the trail stands is
       held by `goldenTrail.geometry.ts`. */
    const here = seen.links.filter((one) => one.current)

    expect(here).toHaveLength(1)
    expect(here[0]?.trail).toBe('none')
    expect(seen.links.filter((one) => !one.current).every((one) => one.trail !== 'none' && one.ink !== here[0]?.ink && one.ground === here[0]?.ground)).toBe(true)

    expect(seen.lane, 'no lane beside administration').toBe('none')
  })
}

type Seen = Awaited<ReturnType<typeof boxes>>

/** What holds of the row of icons however many there are, at every width under the strip. */
function theRowIsOne(seen: Seen, room: number, rem: number) {
  const cells = seen.links.map((one) => one.box)
  const [firstCell] = cells
  const [firstOfTheHeader] = seen.headerCells

  expect(firstCell, 'NOT MEASURED: no icon is drawn').toBeTruthy()

  for (const cell of cells) {
    expect(cell?.width, 'every cell as wide as the next').toBeCloseTo(firstCell?.width ?? 0, 0)
    expect(cell?.top, 'one row').toBeCloseTo(firstCell?.top ?? -1, 0)
  }

  /* From one gutter to the other of the column of the header, which is the window up to 1100px. */
  expect((cells.at(-1)?.right ?? 0) - (firstCell?.left ?? 0)).toBeCloseTo(Math.min(room, 1100) - 2 * rem, 0)
  expect((firstCell?.left ?? 0) + (cells.at(-1)?.right ?? 0), 'in the middle of the window').toBeCloseTo(room, 0)

  /* Flush under the header, over the work, on another ground, across the whole window. */
  expect(Math.abs((seen.nav?.top ?? 0) - (seen.header?.bottom ?? -9)), 'flush under the header').toBeLessThanOrEqual(1)
  expect(seen.nav?.left).toBeCloseTo(0, 0)
  expect(seen.nav?.right).toBeCloseTo(room, 0)
  expect((seen.body?.top ?? 0) >= (seen.nav?.bottom ?? 0)).toBe(true)
  expect(seen.navGround, 'the two rows stand on the same ground').not.toBe(seen.headerGround)

  for (const [which, one] of seen.links.entries()) {
    /* The drawing in the middle of its cell and inside it, and the word out of sight. */
    expect(Math.abs((one.symbol?.left ?? 0) + (one.symbol?.right ?? 0) - (one.box?.left ?? 0) - (one.box?.right ?? 0)) / 2).toBeLessThanOrEqual(1)
    expect((one.symbol?.width ?? 99) <= (one.box?.width ?? 0) + SLACK).toBe(true)
    expect(one.name?.width ?? 99, 'the word is on the screen').toBeLessThanOrEqual(1)

    /* The tally over no other cell and inside the window, whatever it says: with the text at 200% „99+” is wider than its cell by
       less than the gap between two. */
    if (one.tally !== null) {
      expect(one.tally.left).toBeGreaterThanOrEqual((which === 0 ? 0 : (cells[which - 1]?.right ?? 9999)) - SLACK)
      expect(one.tally.right).toBeLessThanOrEqual((one.box?.right ?? 0) + SLACK)
      expect(one.tally.top).toBeGreaterThanOrEqual((one.box?.top ?? 0) - SLACK)
      expect(one.tally.bottom).toBeLessThanOrEqual((one.box?.bottom ?? 0) + SLACK)
    }
  }

  /* A cell is a target no smaller than one of the header at the same width, where the header is a row of cells. */
  if (firstOfTheHeader) {
    expect(firstCell?.height).toBeGreaterThanOrEqual(firstOfTheHeader.height - SLACK)
  }

  /* The screen in view: the ink of the text and the trail under it, which the others do not have. */
  const here = seen.links.filter((one) => one.current)

  expect(here).toHaveLength(1)
  expect(here[0]?.trail).toBe('none')
  expect(seen.links.filter((one) => !one.current).every((one) => one.trail !== 'none' && one.ink !== here[0]?.ink)).toBe(true)
}

for (const at of NARROW) {
  test(`below 820px the nine icons are one row under the main navigation, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, SCREEN, '.adminsection__link.active', WITH_MUCH_WAITING)

    await expect(page.getByRole('link', { name: 'Događaji, 120 na čekanju' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Timovi, 120 na čekanju' })).toBeVisible()

    const seen = await boxes(page)
    const room = await page.evaluate(() => document.documentElement.clientWidth)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.links).toHaveLength(9)
    expect(seen.links.map((one) => one.says), 'the widest a tally gets').toEqual(['99+', '99+', '99+', null, null, null, null, null, null])
    theRowIsOne(seen, room, (16 * at.text) / 100)

    /* Over the same ends as the row of the header. The cells stood one under the other while both had eight; since „Posete”
       (27.12.2026) nine stand under eight, each a little narrower. */
    if (seen.headerCells.length === 8) {
      expect(seen.links[0]?.box?.left).toBeCloseTo(seen.headerCells[0]?.left ?? -9, 0)
      expect(seen.links.at(-1)?.box?.right).toBeCloseTo(seen.headerCells.at(-1)?.right ?? -9, 0)
    }

    if (at.width < 700) {
      expect(seen.headerCells, 'NOT MEASURED: the header of a telephone has eight cells for a superadmin').toHaveLength(8)
    }

    /* WCAG 2.2 SC 2.5.8 at the least, and at the usual size the 44px of the header in height. */
    expect(seen.links[0]?.box?.width).toBeGreaterThanOrEqual(24)
    expect(seen.links[0]?.box?.height).toBeGreaterThanOrEqual(44 - SLACK)

    /* THE NUMBER OF THE HEADER IS THE SUM OF THE ROW UNDER IT, on this width as beside the strip. */
    const said = (name: string | null) => Number(/(\d+) na čekanju$/.exec(name ?? '')?.[1] ?? 0)
    const names = await page.locator('.adminsection__link').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')))
    const header = await page.getByRole('link', { name: /^Administracija, \d+ na čekanju$/ }).first().getAttribute('aria-label')

    expect(said(header)).toBe(360)
    expect(names.reduce((sum, one) => sum + said(one), 0)).toBe(360)

    /* A press takes the reader to the screen, with nothing opened first and no box over the next icon. */
    const icon = page.locator('.adminsection__link', { hasText: 'Lige' })

    await icon.hover()
    /* The box is in the document, so what is asked is that the sheet keeps it off the screen. */
    await expect(page.locator('.action-tip--beside')).toHaveCount(1)
    await expect(page.locator('.action-tip--beside')).toBeHidden()
    await icon.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Lige' })).toBeAttached()
  })
}

test('a moderator with two screens has two cells across the same row, at 360px', async ({ open }) => {
  const { page, probe } = await open({ width: 360, text: 100 }, '/sr/administracija/lige', '.adminsection__link.active', A_MODERATOR)
  const seen = await boxes(page)

  expect(probe.sideways, 'sideways').toBe(0)
  expect(seen.links).toHaveLength(2)
  theRowIsOne(seen, 360, 16)
  /* Half of the row each, the gap between them apart: nothing says six others were left out. */
  expect(seen.links[0]?.box?.width).toBeCloseTo((360 - 32 - 4) / 2, 0)
})

for (const at of [{ width: 360, text: 100 }, { width: 360, text: 200 }] satisfies At[]) {
  test(`the warning that the numbers are short is a sentence under the icons, which do not move for it, at ${label(at)}`, async ({ open }) => {
    const well = await open(at, SCREEN, '.adminsection__link.active', ANSWERS)
    const before = await boxes(well.page)

    expect(before.alarm, 'NOT MEASURED: the warning stands where nothing failed').toBeNull()

    /* The list the numbers are counted off is answered by nobody, which is a 404 (`support/harness.ts`). */
    const short = await open(at, SCREEN, '.adminsection__alarm', Object.fromEntries(Object.entries(ANSWERS).filter(([path]) => path !== '/api/verification')))
    const after = await boxes(short.page)

    expect(short.probe.sideways, 'sideways').toBe(0)
    expect(after.alarm?.width ?? 0, 'the sentence is on the screen').toBeGreaterThan(100)
    expect((after.alarm?.top ?? 0) >= Math.max(...after.links.map((one) => one.box?.bottom ?? 0))).toBe(true)
    expect(after.links.map((one) => one.box?.top)).toEqual(before.links.map((one) => one.box?.top))
  })
}

/* On „Timovi”, a row that carries its number, which is a part of the name the box says. */
test('the box with the name opens beside the icon on the pointer, and Escape puts it away, at 1280px', async ({ open }) => {
  /* 600px high, for the reason beside `WIDE`. */
  const at: At = { width: 1280, text: 100, height: 600 }
  const { page } = await open(at, SCREEN, '.adminsection__link.active', ANSWERS)
  const link = page.getByRole('link', { name: /^Timovi, \d+ na čekanju$/ })
  /* THE ICON MEASURED IS ONE THE WINDOW SHOWS (owner, 20.12.2026, PR 941, (j)). With seventeen screens the strip is taller than
     the window of 900px at the top of the page, so this icon stood 14px under its edge, and a box is held inside the window
     (`useTip`, `EDGE`) and so was 14px from the middle of an icon it was never meant to be measured against. The page is
     scrolled until the icon is in the middle of the window, away from the edge that would hold the box back (an icon left at the edge passes by that hold, as it did with `scrollIntoViewIfNeeded`); the claim, at most 1px from the middle of the icon, is not weakened. */
  await link.evaluate((one) => { one.scrollIntoView({ block: 'center' }) })
  const field = await link.boundingBox()

  expect((field?.y ?? 0) + (field?.height ?? 0), 'the icon measured is well inside the window, not at its edge').toBeLessThanOrEqual((at.height ?? 900) - 60)
  expect(field?.y ?? -1, 'the icon measured is inside the window').toBeGreaterThanOrEqual(0)

  await link.hover()

  const tip = page.locator('.action-tip--beside')

  await expect(tip).toBeVisible()

  const box = await tip.boundingBox()

  expect(box).not.toBeNull()
  expect(Math.abs((box?.x ?? 0) - ((field?.x ?? 0) + (field?.width ?? 0)))).toBeLessThanOrEqual(1)
  expect(Math.abs((box?.y ?? 0) + (box?.height ?? 0) / 2 - ((field?.y ?? 0) + (field?.height ?? 0) / 2))).toBeLessThanOrEqual(1)
  expect(await tip.locator('.action-tip__words').getAttribute('data-word')).toMatch(/^Timovi, \d+ na čekanju$/)

  /* The pointer may move onto the box without it going (WCAG 2.2 SC 1.4.13). */
  await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) - 4, (box?.y ?? 0) + (box?.height ?? 0) / 2, { steps: 4 })
  await expect(tip).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
})

test('the box with the name opens on the keyboard reaching an icon, at 1280px', async ({ open }) => {
  /* 600px high, for the reason beside `WIDE`. */
  const at: At = { width: 1280, text: 100, height: 600 }
  const { page } = await open(at, SCREEN, '.adminsection__link.active', ANSWERS)
  /* „Događaji”, the screen since phase 4 (21.12.2026), with the number of what waits where anything does; it stands after
     „Takmičari”. */
  const named = /^Događaji(, \d+ na čekanju)?$/
  const events = page.getByRole('link', { name: named })

  await page.getByRole('navigation', { name: 'Odeljak Podaci' }).getByRole('link', { name: /^Takmičari/ }).focus()
  await page.keyboard.press('Tab')
  await expect(events).toBeFocused()

  const tip = page.locator('.action-tip--beside')

  await expect(tip).toBeVisible()
  expect(await tip.locator('.action-tip__words').getAttribute('data-word')).toMatch(named)

  /* A ring the reader sees on the field itself. */
  const ring = await events.evaluate((one) => getComputedStyle(one).outlineStyle)

  expect(ring).not.toBe('none')

  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
})

test('a public screen keeps its column of 1100px and its lane, at 1280px', async ({ open }) => {
  /* 500px high: the month of the calendar is shorter than a window of 900px (owner, 27.12.2026, PR 1098), and the harness
     asks a desktop for its scrollbar. */
  const at: At = { width: 1280, text: 100, height: 500 }
  const { page } = await open(at, '/sr/kalendar', '.shell__main', ANSWERS)
  const seen = await page.evaluate(() => ({
    main: document.querySelector('.shell__main')?.getBoundingClientRect().width ?? 0,
    lane: getComputedStyle(document.querySelector('.terrain--lane') ?? document.body).display,
  }))

  expect(seen.main).toBeLessThanOrEqual(1100 + SLACK)
  expect(seen.lane).toBe('block')
})
