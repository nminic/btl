import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { ROW_HEIGHT, TWO_LINES } from '../src/components/twoLinesMeasures.ts'

/**
 * THE SCREEN „LIGE” OF THE ADMINISTRATION, ASKED OF CHROME (the plan of 21.12.2026 accepted whole, „Faze”: „šest kolona
 * na 1280 i 1366 px bez bočnog klizanja, svaka akcija sa bar 8 px rezerve na oba jezika, kartice ispod oko 1040 px”).
 * The desktops keep the scrollbar the harness draws (`support/harness.ts`), as the screen „Timovi” is measured.
 *
 * A picture of every screen and the measures themselves are kept only when `BTL_LEAGUES_PICTURES` names a folder.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_LEAGUES_PICTURES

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

const ALL = everyAnswer()
const LEAGUES: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'leagues.json'), 'utf-8'))

/* The leagues of the file (a league with a mark, one with nothing, one frozen), and one that counts ONE of the two
   races of Beogradski maraton, so the grey „· 1 trka nije u ligi” is drawn beside its count. */
const SERVED: Record<string, unknown>[] = [
  ...LEAGUES,
  { ...LEAGUES[1], id: 4, slug: 'beogradska-2027', name: 'Beogradska liga 2027', raceIds: [125], eventIds: [1133] },
]

const SAMPLE: Answers = {
  ...ALL,
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/leagues': SERVED,
}

/** The widest data the form lets in: a name of 80 and an address of 60, on every row. */
const LONG: Answers = {
  ...SAMPLE,
  '/api/leagues': SERVED.map((one, index) => ({
    ...one,
    name: `Subotička liga trkača sa Palića, Ludaša i okoline, i iz Sombora ${String(index).padStart(2, '0')}`.slice(0, 80),
    slug: `suboticka-liga-trkaca-sa-palica-ludasa-i-okoline-sombor-${String(index)}`.slice(0, 60),
  })),
}

const DESKTOPS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 500 }, name: '1280' },
  { at: { width: 1366, text: 100, height: 500 }, name: '1366' },
]

const LANGUAGES = [
  { path: '/sr/administracija/lige', language: 'sr' },
  { path: '/en/administracija/lige', language: 'en' },
] as const

/** What every row says of its two lines, its height, the room its actions leave and where its symbol stands. */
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
            ...line.querySelectorAll('.league-table__action, .league-table__icon, .league-table__box, .league-table__outside, .league-table__none'),
          ]

          if (actions.length === 0) {
            continue
          }

          for (const one of actions) {
            if (one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5) {
              cut.push(one.textContent ?? '')
            }
          }

          const last = Math.max(...[...line.querySelectorAll('*')].map((one) => one.getBoundingClientRect().right))

          spare.push({ room: inner - last, words: (line.textContent ?? '').trim() })
        }
      }

      const symbols = [...row.querySelectorAll('.league-table__icon')].map((button) => {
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
      ['the longest names and addresses', LONG],
    ] as const) {
      test(`the table of the leagues stands in two lines with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', answers)

        /* The count of every row arrives with the calendar, after the list. */
        await expect(page.locator('.league-table__outside').first()).toBeVisible()
        await page.mouse.move(1, 1)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const content = await page.evaluate(() => document.querySelector('.two-lines')?.getBoundingClientRect().width ?? 0)

        expect(content, 'the table has the room the plan measured for it').toBeGreaterThanOrEqual(1040)

        const rows = await readTheRows(page)

        expect(rows.length, 'every league is a row').toBe(4)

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
              firstLines: Math.max(...rows.map((row) => Math.max(...row.firstTops) - Math.min(...row.firstTops))),
              secondLines: Math.max(...rows.map((row) => Math.max(...row.secondTops) - Math.min(...row.secondTops))),
              symbol: Math.max(...rows.flatMap((row) => row.symbols.map((one) => Math.max(Math.abs(one.x), Math.abs(one.y))))),
            }),
          )
          await page.screenshot({ path: join(PICTURES, `lige-${language}-${name}-${what === 'the sample' ? 'uzorak' : 'najduze'}.png`) })
        }
      })
    }
  }
}

const NARROW: At[] = [
  { width: 768, text: 100, height: 600 },
  { width: 360, text: 100, height: 640 },
]

for (const at of NARROW) {
  for (const { path, language } of LANGUAGES) {
    for (const [what, answers] of [
      ['the sample', SAMPLE],
      ['the longest names and addresses', LONG],
    ] as const) {
      test(`the leagues are cards below about 1040px of content, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', answers)

        await expect(page.locator('.league-table__outside').first()).toBeVisible()
        await page.mouse.move(1, 1)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const shape = await page.evaluate(() => {
          const row = document.querySelector('table.two-lines__table tbody tr')
          const word = document.querySelector('.league-table__icon-word')
          const cut = [...document.querySelectorAll('.league-table__action, .league-table__icon, .league-table__box')]
            .filter((one) => one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5)
            .map((one) => one.textContent ?? '')
          const wide = document.documentElement.clientWidth
          const out = [...document.querySelectorAll('.league-table button, .league-table a, .league-table input, .league-table select')]
            .filter((one) => {
              const box = one.getBoundingClientRect()

              return box.width > 0 && (box.right > wide + 0.5 || box.left < -0.5)
            })
            .map((one) => one.textContent ?? one.getAttribute('aria-label') ?? '')

          return {
            row: row === null ? '' : getComputedStyle(row).display,
            word: word === null ? 'none' : getComputedStyle(word).display,
            cut,
            out,
          }
        })

        expect(shape.row, 'a row is a card, not a row of a table').not.toBe('table-row')
        expect(shape.word, 'the action of a card does not carry its words').not.toBe('none')
        expect(shape.cut, 'an action is cut').toEqual([])
        expect(shape.out, 'a control stands off the screen').toEqual([])

        if (at.width === 360) {
          /* The filters stand behind „Filteri (N)” on a telephone (owner, 18.12.2026). */
          await expect(page.locator('.league-table__filters-toggle')).toBeVisible()
          await expect(page.locator('.league-table__tools')).toBeHidden()
        }

        if (PICTURES !== undefined) {
          mkdirSync(PICTURES, { recursive: true })
          await page.screenshot({
            path: join(PICTURES, `kartice-${language}-${String(at.width)}-${what === 'the sample' ? 'uzorak' : 'najduze'}.png`),
            fullPage: true,
          })
        }
      })
    }
  }
}

const WINDOWS: { at: At; name: string }[] = [...DESKTOPS, { at: { width: 360, text: 100, height: 640 }, name: '360' }]

for (const { at, name } of WINDOWS) {
  for (const { path, language } of LANGUAGES) {
    test(`the window of a league opens over the table with no page moving sideways, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, `${path}?izmena=1`, '[role="dialog"]', SAMPLE)

      await page.mouse.move(1, 1)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const out = await page.evaluate(() => {
        const sheet = document.querySelector('[role="dialog"]')?.getBoundingClientRect()

        return sheet === undefined ? -1 : Math.max(0, sheet.right - document.documentElement.clientWidth)
      })

      expect(out, 'the window runs off the screen').toBe(0)

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `prozor-${language}-${name}.png`), fullPage: true })
      }
    })
  }
}
