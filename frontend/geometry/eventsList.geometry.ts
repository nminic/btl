import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { At, Geometry } from './support/harness.ts'

/**
 * THE LIST OF EVENTS IN THE NEW ADMINISTRATION, measured in Chrome over the built portal (owner, 28.11.2026:
 * „Odobravam ekrane", the approved draft `predlozi/admin/nacrti/05-dogadjaji.html`; O2 and O3 of the plan).
 *
 * - From 1000px one row of about 40px (plan 7.2), thirteen of them on a first screen of 1280×800 where seven stood
 *   before; the pencil and the x are 32px (`--row-control`) and stand in the last column.
 * - Below 1000px a row of two lines with the pencil and the x BESIDE the words (O3: „radnje ostaju vidljive u
 *   redu"), about 53px, eight rows on a first screen of 360×740 where two stood before; the buttons are 40px.
 * - At 200% text a name is never broken inside a word (PDL, 20.10.2026), and where a word and the buttons do not
 *   fit side by side the buttons go under the words.
 * - Nothing scrolls sideways, neither the page nor the box of the table, at 360, 768 and 1280, at 100% and 200%.
 *
 * On the second day the suite is read as the list is searched for „a" before it is read, so it holds sixty events (the
 * list starts from the day it is read, and on the second day only three are still ahead).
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

const ANSWERS = { ...everyAnswer(), '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' } }

const SCREEN = '/sr/administracija/dogadjaji'
const ROW = 'table[aria-label], table'

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number }

/** The day on which the list, as it opens, holds forty nine events ahead (`src/test/theDay.ts`). */
const THE_DAY = '2026-09-30'

/**
 * Opens the list and reads every row's boxes at once. On the day the list holds forty nine events as it opens,
 * which is what the first screen is measured on; on the other day only three are still ahead, so the list is
 * searched for „a" first and holds sixty (the sentence of the count is then longer, and is measured too).
 */
async function opened(open: Geometry['open'], at: At, theDay: string) {
  const { page, probe } = await open(at, SCREEN, ROW, ANSWERS)

  if (theDay !== THE_DAY) {
    await page.getByRole('searchbox', { name: 'Pretraga' }).fill('a')
    await expect(page.getByText(/^Prikazano: 60 /)).toBeVisible()
  }

  return { page, probe, seen: await rows(page) }
}

async function rows(page: Page) {
  return page.evaluate(() => {
    const box = (one: Element): Box => {
      const r = one.getBoundingClientRect()

      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    }
    const table = document.querySelector('table')
    const scroll = table?.closest('.table-scroll')

    return {
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      tableDisplay: table === null ? 'none' : getComputedStyle(table).display,
      scroll: scroll === null || scroll === undefined ? null : { width: scroll.clientWidth, scrollWidth: scroll.scrollWidth },
      head: (() => {
        const head = document.querySelector('thead')

        return head === null ? 'none' : getComputedStyle(head).display
      })(),
      rows: [...document.querySelectorAll('tbody tr')].map((row) => {
        const cells = [...row.querySelectorAll('td')]
        const name = cells[1]
        const title = name?.querySelector('[title]') ?? null
        /* The line under the name is the one child of the cell that is not the title. */
        const line = name === undefined ? null : ([...name.children].find((one) => one !== title) ?? null)
        const buttons = [...row.querySelectorAll('button')]

        /* How many lines each word of the name stands on: one, or it was broken inside the word. A word joined by a
           hyphen may break at its hyphen and nowhere else, as a double barrelled surname does on the portal
           (`pages/admin/Rights.css`, `Verification.css`), so each part between hyphens is a word here. */
        const broken: string[] = []

        if (title !== null && title.firstChild !== null) {
          const text = title.textContent ?? ''
          let from = 0

          for (const word of text.split(/[ -]/)) {
            const range = document.createRange()

            range.setStart(title.firstChild, from)
            range.setEnd(title.firstChild, from + word.length)

            const tops = new Set([...range.getClientRects()].map((one) => Math.round(one.top)))

            if (tops.size > 1) {
              broken.push(word)
            }

            from += word.length + 1
          }
        }

        return {
          row: box(row),
          name: name === undefined ? null : box(name),
          title: title === null ? null : box(title),
          line: line === null ? null : { box: box(line), shown: getComputedStyle(line).display !== 'none' },
          buttons: buttons.map(box),
          broken,
        }
      }),
    }
  })
}

const median = (values: number[]) => {
  const sorted = [...values].sort((left, right) => left - right)

  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/** The rows whose bottom edge is on the first screen, which is what „in the first screen" means in the plan. */
const onTheFirstScreen = (seen: { rows: { row: Box }[] }, height: number) =>
  seen.rows.filter((one) => one.row.bottom <= height + SLACK).length

test('from 1000px one row of about 40px, thirteen on the first screen of 1280×800, the buttons 32px in the last column', async ({ open, theDay }) => {
  const at: At = { width: 1280, text: 100, height: 800 }
  const { probe, seen } = await opened(open, at, theDay)
  const heights = seen.rows.map((one) => one.row.height)

  console.log(`MEASURED 1280x800: row median ${String(median(heights))}px (${String(Math.min(...heights))}-${String(Math.max(...heights))}), first row top ${String(seen.rows[0]?.row.top)}, on the first screen ${String(onTheFirstScreen(seen, 800))}`)

  expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with sixty rows').toBeLessThanOrEqual(0)
  expect(seen.tableDisplay).toBe('table')
  expect(seen.head).toBe('table-header-group')
  expect(seen.scroll?.scrollWidth, 'the box of the table does not scroll').toBeLessThanOrEqual((seen.scroll?.width ?? 0) + SLACK)
  expect(seen.rows.length).toBeGreaterThanOrEqual(40)
  expect(median(heights)).toBeGreaterThanOrEqual(38)
  expect(median(heights)).toBeLessThanOrEqual(41)
  expect(onTheFirstScreen(seen, 800)).toBeGreaterThanOrEqual(12)

  for (const one of seen.rows) {
    /* The line a telephone reads is not drawn here: the cells say it. */
    expect(one.line?.shown).toBe(false)
    expect(one.buttons).toHaveLength(2)

    for (const button of one.buttons) {
      expect(button.width).toBeCloseTo(32, 0)
      expect(button.height).toBeCloseTo(32, 0)
      expect(button.top >= one.row.top - SLACK && button.bottom <= one.row.bottom + SLACK, 'the button inside its row').toBe(true)
    }

    const [pencil, cross] = one.buttons

    /* The pencil, then the x a step further on (plan 7.4: 8px), at the end of the row. */
    expect((cross?.left ?? 0) - (pencil?.right ?? 0)).toBeCloseTo(8, 0)
    expect(one.row.right - (cross?.right ?? 0)).toBeLessThanOrEqual(8 + SLACK)
  }
})

test('the table is drawn from 1000px and the rows of two lines at 999px', async ({ open, theDay }) => {
  const wide = await opened(open, { width: 1000, text: 100 }, theDay)

  expect(wide.seen.tableDisplay).toBe('table')
  expect(wide.probe.sideways).toBe(0)
  expect(wide.seen.scroll?.scrollWidth).toBeLessThanOrEqual((wide.seen.scroll?.width ?? 0) + SLACK)

  const narrow = await opened(open, { width: 999, text: 100 }, theDay)

  expect(narrow.seen.tableDisplay).toBe('block')
  expect(narrow.seen.head).toBe('none')
  expect(narrow.probe.sideways).toBe(0)
})

for (const at of [
  { width: 360, text: 100, height: 740 },
  { width: 768, text: 100, height: 1024 },
] satisfies At[]) {
  test(`below 1000px a row of two lines with the pencil and the x beside the words, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay)
    const heights = seen.rows.map((one) => one.row.height)

    console.log(`MEASURED ${String(at.width)}x${String(at.height)}: row median ${String(median(heights))}px (${String(Math.min(...heights))}-${String(Math.max(...heights))}), first row top ${String(seen.rows[0]?.row.top)}, on the first screen ${String(onTheFirstScreen(seen, at.height))}`)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with sixty rows').toBeLessThanOrEqual(0)
    expect(seen.tableDisplay).toBe('block')
    expect(seen.scroll?.scrollWidth, 'the box of the table does not scroll').toBeLessThanOrEqual((seen.scroll?.width ?? 0) + SLACK)
    expect(median(heights)).toBeLessThanOrEqual(56)

    if (at.width === 360) {
      expect(onTheFirstScreen(seen, at.height)).toBeGreaterThanOrEqual(7)
    }

    for (const one of seen.rows) {
      expect(one.line?.shown, 'the line under the name').toBe(true)
      /* The line under the name, not beside it. */
      expect((one.line?.box.top ?? 0) >= (one.title?.bottom ?? 0) - SLACK).toBe(true)
      expect(one.buttons).toHaveLength(2)

      for (const button of one.buttons) {
        expect(button.width).toBeCloseTo(40, 0)
        expect(button.height).toBeCloseTo(40, 0)
        /* BESIDE the words: on the line of the name, to the right of the words, inside the row. Asked of the
           boxes, since being in the same row of the document says nothing about where a button is drawn. */
        expect(button.left >= (one.name?.right ?? 0) - SLACK, 'right of the words').toBe(true)
        expect(Math.abs(button.top - (one.name?.top ?? 0)), 'on the line of the name').toBeLessThanOrEqual(1)
        expect(button.right <= one.row.right + SLACK).toBe(true)
      }

      expect(one.broken, 'a word of the name broken').toEqual([])
    }
  })
}

for (const at of [
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 200, height: 1024 },
  { width: 1280, text: 200, height: 800 },
] satisfies At[]) {
  test(`at 200% text nothing scrolls sideways and no name is broken inside a word, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay)
    const heights = seen.rows.map((one) => one.row.height)

    console.log(`MEASURED ${String(at.width)} at 200%: row median ${String(median(heights))}px, display ${seen.tableDisplay}`)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with sixty rows').toBeLessThanOrEqual(0)
    expect(probe.widened, 'widened').toBe(0)
    expect(seen.scroll?.scrollWidth, 'the box of the table does not scroll').toBeLessThanOrEqual((seen.scroll?.width ?? 0) + SLACK)
    /* In pixels: a 1280 screen keeps its table at 200% text (`styles/scale.test.ts`). */
    expect(seen.tableDisplay).toBe(at.width >= 1000 ? 'table' : 'block')

    for (const one of seen.rows) {
      expect(one.broken, 'a word of the name broken').toEqual([])

      for (const button of one.buttons) {
        expect(button.right <= one.row.right + SLACK, 'the button inside its row').toBe(true)
        expect(button.left >= one.row.left - SLACK).toBe(true)
      }

      if (at.width < 1000) {
        /* Beside the words where they fit, under them where they do not; never over them. */
        for (const button of one.buttons) {
          const beside = button.left >= (one.name?.right ?? 0) - SLACK
          const under = button.top >= (one.name?.bottom ?? 0) - SLACK

          expect(beside || under, 'a button over the words').toBe(true)
        }
      }
    }
  })
}
