import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { ROW_HEIGHT, TWO_LINES } from '../src/components/twoLinesMeasures.ts'

/**
 * THE SCREEN „SPONZORI” OF THE ADMINISTRATION, MEASURED WHERE IT IS DRAWN (the plan of 21.12.2026, „Ono što se meri pre
 * spajanja”: „šest kolona na 1280 i 1366 px bez bočnog klizanja, svaka akcija sa bar 8 px rezerve na srpskom i engleskom,
 * kartice ispod oko 1040 px”). The shape of `teamTable.geometry.ts`, copied rather than shared, so the two screens can
 * move apart.
 *
 * <p>Two lists at each width and in each language: the served sample, and the longest a sponsor can be (a name of 80
 * letters, a domain of its own length, both descriptions at 200, the main mark and both switches on), so the room of an
 * action is measured against the datum beside it at its widest.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_SPONSORS_PICTURES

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

const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

const SPONSORS: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'sponsors', 'all.json'), 'utf-8'))

/** The longest a row can be: a name of 80 letters, two descriptions of 200, a long domain. */
const LONG: Answers = {
  ...SAMPLE,
  '/api/sponsors/all': SPONSORS.map((one, index) => ({
    ...one,
    name: `Sportska prodavnica opreme za trčanje po stazi, planini i gradu ${String(index)}`.padEnd(80, 'š').slice(0, 80),
    url: `https://www.sportska-prodavnica-opreme-za-trcanje-${String(index)}.primer.rs/`,
    descriptionSr: 'č'.repeat(200),
    descriptionEn: 'e'.repeat(200),
    inRotation: true,
    inStrip: true,
  })),
}

const DESKTOPS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 600 }, name: '1280' },
  { at: { width: 1366, text: 100, height: 600 }, name: '1366' },
]

const LANGUAGES = [
  { path: '/sr/administracija/sponzori', language: 'sr' },
  { path: '/en/administracija/sponzori', language: 'en' },
] as const

/** What the list is drawn with once it is here: a switch, which the grey rows of the wait have not got. */
const READY = 'table.two-lines__table tbody tr .sponsor-switch'

async function readTheRows(page: Page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('table.two-lines__table tbody tr')]

    return rows.map((row) => {
      const firsts = [...row.querySelectorAll('.two-lines__first')].map((one) => one.getBoundingClientRect())
      const seconds = [...row.querySelectorAll('.two-lines__second')].map((one) => one.getBoundingClientRect())
      const spare: { room: number; words: string }[] = []
      const cut: string[] = []

      for (const cell of row.querySelectorAll('td')) {
        const style = getComputedStyle(cell)
        const inner = cell.getBoundingClientRect().right - parseFloat(style.paddingRight)

        for (const line of cell.querySelectorAll('.two-lines__first, .two-lines__second')) {
          const actions = [
            ...line.querySelectorAll('.sponsor-table__action, .sponsor-table__icon, .sponsor-table__arrow, .sponsor-switch'),
          ]

          if (actions.length === 0) {
            continue
          }

          for (const one of actions) {
            if (one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5) {
              cut.push(one.textContent ?? '')
            }
          }

          const last = Math.max(...[...line.children].map((one) => one.getBoundingClientRect().right))

          spare.push({ room: inner - last, words: (line.textContent ?? '').trim() })
        }
      }

      /* THE SYMBOL IN THE MIDDLE OF ITS BUTTON, across and down: the box of the paths against the box of the button. */
      const symbols = [...row.querySelectorAll('.sponsor-table__icon, .sponsor-table__arrow')].map((button) => {
        const svg = button.querySelector('svg')
        const box = button.getBoundingClientRect()

        if (!(svg instanceof SVGGraphicsElement)) {
          return { x: Infinity, y: Infinity }
        }

        const drawn = svg.getBBox()
        const matrix = svg.getScreenCTM()
        const left = (matrix?.a ?? 1) * drawn.x + (matrix?.e ?? 0)
        const top = (matrix?.d ?? 1) * drawn.y + (matrix?.f ?? 0)
        const width = (matrix?.a ?? 1) * drawn.width
        const height = (matrix?.d ?? 1) * drawn.height

        return {
          x: left + width / 2 - (box.left + box.width / 2),
          y: top + height / 2 - (box.top + box.height / 2),
        }
      })

      return {
        height: row.getBoundingClientRect().height,
        firstTops: firsts.map((one) => one.top),
        secondTops: seconds.map((one) => one.top),
        firstHeights: firsts.map((one) => one.height),
        secondHeights: seconds.map((one) => one.height),
        spare,
        cut,
        symbols,
      }
    })
  })
}

for (const { at, name } of DESKTOPS) {
  for (const { path, language } of LANGUAGES) {
    for (const [what, answers] of [
      ['the sample', SAMPLE],
      ['the longest names and descriptions', LONG],
    ] as const) {
      test(`the table of the sponsors stands in two lines with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, answers)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const content = await page.evaluate(() => document.querySelector('.two-lines')?.getBoundingClientRect().width ?? 0)

        expect(content, 'the table has the room the plan measured for it').toBeGreaterThanOrEqual(1040)

        const rows = await readTheRows(page)

        expect(rows.length, 'every sponsor is a row').toBe(SPONSORS.length)

        for (const row of rows) {
          expect(Math.abs(row.height - (ROW_HEIGHT + 1)), `a row ${String(row.height)}px tall`).toBeLessThanOrEqual(0.5)
          expect(Math.max(...row.firstTops) - Math.min(...row.firstTops), 'the first lines of one row on one line').toBeLessThanOrEqual(1)
          expect(Math.max(...row.secondTops) - Math.min(...row.secondTops), 'the second lines of one row on one line').toBeLessThanOrEqual(1)
          expect(row.firstHeights.every((one) => Math.abs(one - TWO_LINES.first) <= 0.5)).toBe(true)
          expect(row.secondHeights.every((one) => Math.abs(one - TWO_LINES.second) <= 0.5)).toBe(true)
          expect(row.cut, 'an action is cut').toEqual([])

          for (const one of row.spare) {
            expect(one.room, `„${one.words}” leaves ${one.room.toFixed(1)}px in its cell`).toBeGreaterThanOrEqual(8)
          }

          for (const one of row.symbols) {
            expect(Math.abs(one.x), 'the symbol stands off the middle of its button, across').toBeLessThanOrEqual(0.5)
            expect(Math.abs(one.y), 'the symbol stands off the middle of its button, down').toBeLessThanOrEqual(0.5)
          }
        }

        if (PICTURES !== undefined) {
          mkdirSync(PICTURES, { recursive: true })
          writeFileSync(
            join(PICTURES, `mere-${language}-${name}-${what === 'the sample' ? 'uzorak' : 'najduze'}.json`),
            JSON.stringify({
              content,
              leastRoom: Math.min(...rows.flatMap((row) => row.spare.map((one) => one.room))),
              byLine: rows.flatMap((row) => row.spare.map((one) => [one.words, Math.round(one.room * 10) / 10])),
              firstLines: Math.max(...rows.map((row) => Math.max(...row.firstTops) - Math.min(...row.firstTops))),
              secondLines: Math.max(...rows.map((row) => Math.max(...row.secondTops) - Math.min(...row.secondTops))),
              symbol: Math.max(...rows.flatMap((row) => row.symbols.map((one) => Math.max(Math.abs(one.x), Math.abs(one.y))))),
            }),
          )
          await page.screenshot({ path: join(PICTURES, `${what === 'the sample' ? 'uzorak' : 'najduze'}-${language}-${name}.png`) })
        }
      })
    }
  }
}

const NARROW: At[] = [
  { width: 768, text: 100, height: 700 },
  { width: 360, text: 100, height: 700 },
]

for (const at of NARROW) {
  for (const { path, language } of LANGUAGES) {
    test(`the sponsors are cards below about 1040px of content, a switch says its state in words, ${language}, at ${label(at)}`, async ({
      open,
    }) => {
      const { page, probe } = await open(at, path, READY, SAMPLE)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const shape = await page.evaluate(() => {
        const row = document.querySelector('table.two-lines__table tbody tr')
        const word = document.querySelector('.sponsor-switch__word')
        const icon = document.querySelector('.sponsor-table__icon .sponsor-table__icon-word')
        const widest = Math.max(...[...document.querySelectorAll('.two-lines__row')].map((one) => one.getBoundingClientRect().right))
        /* EVERY TWO ACTIONS OF A CARD STAND APART: their boxes do not meet. Measured because the words of an action drawn
           out of a box made for a symbol once lay over the next one at 360 px. */
        const met: string[] = []
        /* AND NONE STANDS PAST THE EDGE OF ITS LINE, where the line would cut it (measured: „Obriši” and „Pomeri dole” once
           stood there at 360 px, whole and unseen). */
        const cut: string[] = []

        for (const one of document.querySelectorAll('.sponsor-table__icon, .sponsor-table__arrow, .sponsor-switch')) {
          const line = one.closest('.two-lines__first, .two-lines__second')

          if (line !== null && one.getBoundingClientRect().right > line.getBoundingClientRect().right + 0.5) {
            cut.push(one.textContent ?? '')
          }
        }

        for (const card of document.querySelectorAll('.two-lines__row')) {
          const boxes = [...card.querySelectorAll('.sponsor-table__icon, .sponsor-table__arrow, .sponsor-switch')].map((one) => ({
            box: one.getBoundingClientRect(),
            words: one.textContent ?? '',
          }))

          boxes.forEach((one, index) => {
            for (const other of boxes.slice(index + 1)) {
              const across = Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left)
              const down = Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top)

              if (across > 0.5 && down > 0.5) {
                met.push(`${one.words} / ${other.words}`)
              }
            }
          })
        }

        return {
          row: row === null ? '' : getComputedStyle(row).display,
          word: word === null ? 'none' : getComputedStyle(word).display,
          icon: icon === null ? 0 : icon.getBoundingClientRect().width,
          past: widest - document.documentElement.clientWidth,
          met,
          cut,
        }
      })

      expect(shape.row, 'a row is a card, not a row of a table').not.toBe('table-row')
      expect(shape.word, 'a switch of a card does not say its state in a word').not.toBe('none')
      expect(shape.icon, 'an action of a card does not carry its words').toBeGreaterThan(1)
      expect(shape.past, 'a card stands past the edge of the page').toBeLessThanOrEqual(0)
      expect(shape.met, 'two actions of a card lie over each other').toEqual([])
      expect(shape.cut, 'an action of a card stands past the edge of its line').toEqual([])

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `kartice-${language}-${String(at.width)}.png`), fullPage: true })
      }
    })
  }
}
