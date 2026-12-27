import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * THE PANEL OF THE ADMINISTRATION (PDL, 27.12.2026, „Početni panel administracije se pravi po nacrtu”), measured in Chrome over
 * the built portal: „Čeka tvoju odluku” over the whole width and the season under it in the first of two columns on a big
 * screen, all in one column under it; the three screens of the first block side by side, and one under another on a
 * telephone; no row past the edge of its column and no word over another; and nothing sideways, at the reader's 200% as well.
 *
 * With `PANEL_PICTURES` set to a folder, every screen at 100% is photographed into it, to be put beside the drawing.
 */

const PICTURES = process.env.PANEL_PICTURES
const mock = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../src/test/mock/${name}.json`, import.meta.url)), 'utf-8'))
const record = (value: unknown): Record<string, unknown> => ({ ...Object(value) })
const rows = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.map(record) : [])

const somebody = record(rows(record(mock('roster')).competitors)[0])
const people = [
  ['payment', '2026-12-20'],
  ['payment', '2026-12-24'],
  ['photo', '2026-12-26'],
  ['reminder', '2026-12-23'],
  ['reminder', '2026-12-24'],
  ['reminder', '2026-12-25'],
  ['unconfirmed', '2026-12-12'],
].map(([kind, since], at) => ({ ...somebody, competitorId: 5000 + at, tasks: [{ kind, since }] }))

const ANSWERS = {
  '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' },
  '/api/roster': { ...record(mock('roster')), competitors: people },
  '/api/verification': rows(mock('verification')).filter((one) => one.queue === 'comments'),
  ...Object.fromEntries(['competitors', 'events', 'races', 'teams', 'leagues', 'pages'].map((name) => [`/api/${name}`, mock(name)])),
  /* Numbers of two digits and sums of five, so a column too narrow for them is seen. */
  '/api/panel/season': {
    season: 2027,
    competitors: 66,
    payment: 31,
    feeExempt: 24,
    balance: 2,
    recent: { from: '2026-11-28', newcomers: 12, payments: 8 },
    periods: [
      { from: '2026-12-01', to: '2026-12-31', newcomers: 11, payments: 7, money: { RSD: 24000, EUR: 40 } },
      { from: '2026-11-01', to: '2026-11-30', newcomers: 17, payments: 24, money: { RSD: 108000, EUR: 160 } },
      { to: '2026-10-31', newcomers: 38, payments: 0, money: { RSD: 0, EUR: 0 } },
    ],
  },
  /* The other blocks of the panel, so that all of them are measured standing together, each off its served file. */
  ...Object.fromEntries(['panel/mail', 'panel/health', 'panel/notes'].map((name) => [`/api/${name}`, mock(name)])),
}

const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
  { width: 360, text: 200 },
  { width: 1280, text: 200 },
]

for (const at of SCREENS) {
  test(`the panel stands inside the page at ${label(at)}`, async ({ open, theDay }) => {
    const { page, probe } = await open(at, '/sr/administracija', '.panel-season__months', ANSWERS)

    for (const drawn of ['.panel-waiting__kinds', '.mail-block__days', '.health', '.panel-notes li']) {
      await page.locator(drawn).first().waitFor()
    }

    expect(probe, 'the page is pushed sideways').toEqual({ widened: 0, sideways: 0 })

    const seen = await page.evaluate(() => {
      const box = (one: Element) => {
        const r = one.getBoundingClientRect()

        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
      }
      const cards = [...document.querySelectorAll('.panel-card')].map(box)
      const columns = [...document.querySelectorAll('.panel-waiting__column')].map(box)
      const table = document.querySelector('.panel-card .table-scroll')
      const past: string[] = []
      const met: string[] = []

      for (const row of document.querySelectorAll('.panel-waiting__kind')) {
        const its = [...row.children].map((one) => ({ words: one.textContent, at: box(one) }))
        const [link, since] = its
        const edge = box(row).right

        past.push(...its.filter((one) => one.at.right > edge + 0.5).map((one) => one.words))

        if (link !== undefined && since !== undefined && link.at.right > since.at.left + 0.5 && link.at.bottom > since.at.top + 0.5) {
          met.push(`${link.words} / ${since.words}`)
        }
      }

      return { cards, columns, past, met, scrolls: table === null ? -1 : table.scrollWidth - table.clientWidth }
    })

    expect(seen.cards, 'the blocks of the panel').toHaveLength(5)

    const lying = seen.cards.flatMap((one, i) =>
      seen.cards.slice(i + 1).filter((two) => one.left < two.right - SLACK && two.left < one.right - SLACK && one.top < two.bottom - SLACK && two.top < one.bottom - SLACK),
    )

    expect(lying, 'two blocks lie over each other').toEqual([])

    const [waiting, season] = seen.cards
    const [first, second] = seen.columns

    if (waiting === undefined || season === undefined || first === undefined || second === undefined) {
      throw new Error('the panel is not drawn')
    }

    /* The width in letters, which is what the two breakpoints of the panel are written in. */
    const letters = at.width / ((16 * at.text) / 100)

    expect(season.top, 'the season stands under what waits').toBeGreaterThanOrEqual(waiting.bottom)
    expect(season.right - season.left, 'how much of the panel the season takes').toBeLessThanOrEqual(
      letters >= 62.5 ? (waiting.right - waiting.left) / 2 : waiting.right - waiting.left + SLACK,
    )
    expect(second.top > first.top, 'the three screens stand one under another').toBe(letters < 43.75)
    expect(seen.past, 'a word stands past the edge of its row').toEqual([])
    expect(seen.met, 'two words of a row lie over each other').toEqual([])

    if (at.text === 100) {
      expect(seen.scrolls, 'the table of the months is wider than its place').toBe(0)
    }

    if (PICTURES !== undefined && at.text === 100) {
      mkdirSync(PICTURES, { recursive: true })
      await page.screenshot({ path: join(PICTURES, `panel-${String(at.width)}-${theDay}.png`), fullPage: true })
    }
  })
}

for (const width of [360, 1280]) {
  test(`a number of the season and its words stand one space apart at ${String(width)}`, async ({ open }) => {
    const { page } = await open({ width, text: 100 }, '/sr/administracija', '.panel-season__legend', ANSWERS)

    const apart = await page.locator('.panel-season__legend a').evaluateAll((links) =>
      links.map((link) => {
        const letters: { letter: string; at: DOMRect; in: Element }[] = []
        const texts = document.createTreeWalker(link, NodeFilter.SHOW_TEXT)

        for (let node = texts.nextNode(); node !== null; node = texts.nextNode()) {
          for (const [i, letter] of [...(node.textContent ?? '')].entries()) {
            const range = document.createRange()

            range.setStart(node, i)
            range.setEnd(node, i + 1)

            if (letter.trim() !== '' && node.parentElement !== null) {
              letters.push({ letter, at: range.getBoundingClientRect(), in: node.parentElement })
            }
          }
        }

        const first = letters.findIndex(({ letter }) => !/[0-9]/.test(letter))
        const digit = letters[first - 1]
        const word = letters[first]

        if (digit === undefined || word === undefined) {
          throw new Error(`no number and words in „${link.textContent ?? ''}”`)
        }

        const { fontStyle, fontWeight, fontSize, fontFamily } = getComputedStyle(word.in)
        const pen = document.createElement('canvas').getContext('2d')

        if (pen === null) {
          throw new Error('no canvas to measure a space with')
        }

        pen.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`

        return {
          words: link.textContent,
          sameLine: word.at.top < digit.at.bottom,
          over: word.at.left - digit.at.right - pen.measureText(' ').width,
        }
      }),
    )

    expect(apart, 'the four numbers of the legend').toHaveLength(4)
    expect(apart.filter((one) => !one.sameLine || one.over > SLACK), 'a number stands away from its words').toEqual([])
  })
}
