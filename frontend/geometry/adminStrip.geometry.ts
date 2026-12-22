import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * THE STRIP OF ICONS BESIDE ADMINISTRATION AND THE WHOLE WIDTH (owner, 28.11.2026, PDL P21, O2, O5, O10),
 * measured in Chrome over the built portal.
 *
 * - From 820px (51.25em) the column is a strip 3.5rem wide, every screen a field of 2.5rem with a drawing
 *   of 1.5rem; below it the two buttons stand in one row and the strip draws no drawing.
 * - The work takes the rest of the window: at 1280 the column beside the strip is the window less the
 *   scrollbar, the two gutters, the strip and the gap between (about 1161px), while a public screen keeps
 *   its column of 1100px.
 * - A tally stands in the corner of its field and over no other field.
 * - The box with the name opens beside the icon on the pointer and on the keyboard, inside the window, and
 *   Escape puts it away.
 * - The lane of the dot is not drawn beside administration (MY derivation, `app/RaceInMotion.css`).
 * - Nothing scrolls sideways at 360, 768 and 1280, at 100% and 200% text (1280 at 200% is under 51.25em,
 *   so it has the two buttons, and the strip at 200% is measured at 1700px).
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
    const shown = (one: Element) => getComputedStyle(one).display !== 'none' && one.getBoundingClientRect().width > 0

    return {
      body: box(document.querySelector('.adminsection__body')),
      sectors: box(document.querySelector('.adminsection__sectors')),
      toggles: [...document.querySelectorAll('.adminsection__toggle')].filter(shown).map(box),
      links: [...document.querySelectorAll('.adminsection__link')]
        .filter(shown)
        .map((one) => ({
          box: box(one),
          symbol: box([...one.querySelectorAll('svg')].find(shown) ?? null),
          tally: box(one.querySelector('.adminsection__count')),
          current: one.getAttribute('aria-current') === 'page',
          ground: getComputedStyle(one).backgroundColor,
          bar: getComputedStyle(one).boxShadow,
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
  { width: 768, text: 100 },
  { width: 819, text: 100 },
  /* Under 51.25em of 32px: the two buttons, as on a telephone. */
  { width: 1280, text: 200 },
]

for (const at of WIDE) {
  test(`the strip of icons stands beside the work, a field of 2.5rem per screen, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, SCREEN, '.adminsection__link.active', ANSWERS)
    const seen = await boxes(page)
    const rem = (16 * at.text) / 100

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.toggles, 'the two buttons are not drawn beside the strip').toEqual([])
    expect(
      seen.links.length,
      'eleven screens for the superadmin: the fifteen of phase 3 of Timovi less the rows „Rezultati”, „Komentari” and „Unos rezultata za događaj” of the verification and the second row of the events, which is one (phase 4 of Događaji, 21.12.2026)',
    ).toBe(11)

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

    /* The screen in view: a ground the others do not have, and the bar down its side. */
    const here = seen.links.filter((one) => one.current)

    expect(here).toHaveLength(1)
    expect(here[0]?.bar).toContain('inset')
    expect(seen.links.filter((one) => !one.current).every((one) => one.ground !== here[0]?.ground)).toBe(true)

    expect(seen.lane, 'no lane beside administration').toBe('none')
  })
}

for (const at of NARROW) {
  test(`below 820px the two sections are two buttons in one row and the strip draws nothing, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, SCREEN, '.adminsection__toggle', ANSWERS)
    const seen = await boxes(page)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.toggles).toHaveLength(2)

    const [data, checks] = seen.toggles

    expect(Math.abs((data?.top ?? 0) - (checks?.top ?? 1))).toBeLessThanOrEqual(SLACK)
    expect(Math.abs((data?.width ?? 0) - (checks?.width ?? 1))).toBeLessThanOrEqual(1)
    expect(data?.height).toBeGreaterThanOrEqual(40)
    /* Folded: no entry is drawn until a button is pressed. */
    expect(seen.links).toEqual([])

    await page.getByRole('button', { name: 'Verifikacija' }).click()

    const opened = await boxes(page)

    /* Two: the queue „Novi timovi” left the verification with phase 3 of the screen „Timovi”, and „Rezultati”, „Komentari” and
       „Unos rezultata za događaj” with phase 4 of the screen „Događaji” (21.12.2026), so six became two: Uplate and Trkački
       profil. */
    expect(opened.links.length).toBe(2)
    /* The list says its words, and draws no drawing. */
    expect(opened.links.every((one) => one.symbol === null)).toBe(true)
    /* Under the row of buttons, not between them. */
    expect(opened.links.every((one) => (one.box?.top ?? 0) >= (data?.bottom ?? 0))).toBe(true)
    expect((await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth))).toBe(0)
  })
}

/* On „Uplate i aktivacija članova”, a row that carries its number: „Trkački profil” has none for the superadmin since 21.12.2026 (PDL „Timovi faza 3”, (e)), and a row with no number has no name to say beyond its own. */
test('the box with the name opens beside the icon on the pointer, and Escape puts it away, at 1280px', async ({ open }) => {
  /* 600px high, for the reason beside `WIDE`. */
  const at: At = { width: 1280, text: 100, height: 600 }
  const { page } = await open(at, SCREEN, '.adminsection__link.active', ANSWERS)
  const link = page.getByRole('link', { name: /^Uplate i aktivacija članova, \d+ na čekanju$/ })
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
  expect(await tip.locator('.action-tip__words').getAttribute('data-word')).toMatch(/^Uplate i aktivacija članova, \d+ na čekanju$/)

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
  const at: At = { width: 1280, text: 100 }
  const { page } = await open(at, '/sr/kalendar', '.shell__main', ANSWERS)
  const seen = await page.evaluate(() => ({
    main: document.querySelector('.shell__main')?.getBoundingClientRect().width ?? 0,
    lane: getComputedStyle(document.querySelector('.terrain--lane') ?? document.body).display,
  }))

  expect(seen.main).toBeLessThanOrEqual(1100 + SLACK)
  expect(seen.lane).toBe('block')
})
