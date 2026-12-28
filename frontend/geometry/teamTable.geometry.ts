import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { answer, label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { ROW_HEIGHT, TWO_LINES } from '../src/components/twoLinesMeasures.ts'

/**
 * THE SCREEN „TIMOVI”, PHASE 1, ASKED OF CHROME (the plan of 20.12.2026, „Mere i izgled” and G01, G02): „Podredovi
 * poravnati do 1 px; ikonica u Akcijama staje, simbol centriran do 0,5 px; nijedna radnja nije skraćena”, „bar 8 px
 * rezerve do ivice svoje ćelije”, „uvek bez bočnog klizanja”, and cards below about 1040px of content. The desktops
 * keep the scrollbar the harness draws (`support/harness.ts`), so 1280 is the 1280 with a permanent scrollbar the
 * plan measures (about 1041px of table).
 *
 * A picture of every screen is kept beside the report of the phase only when `BTL_TEAMS_PICTURES` names a folder.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_TEAMS_PICTURES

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
const QUEUE: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'verification.json'), 'utf-8'))
const TEMPLATE = QUEUE.find((one) => one.queue === 'teams') ?? {}

/* A proposal, a change and a logo, so every state of the column Tim and of Profil is drawn. */
const TEAM_ITEMS = [
  { ...TEMPLATE, id: '901', date: '2026-12-17', kind: '', subjectId: '', subject: 'Fruškogorski vukovi', city: 'Sremski Karlovci' },
  { ...TEMPLATE, id: '902', date: '2026-12-18', kind: 'teamEdit', subjectId: '3', subject: 'Vardarski krug', city: 'Skoplje', country: 'MK' },
  { ...TEMPLATE, id: '903', date: '2026-12-16', kind: 'teamLogo', subjectId: '2', subject: 'Nišavski maraton klub' },
]

const SAMPLE: Answers = {
  ...ALL,
  '/api/verification': [...QUEUE.filter((one) => one.queue !== 'teams'), ...TEAM_ITEMS],
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

const TEAMS: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'teams.json'), 'utf-8'))

/** The widest data: the longest name and town of a team, a long country, on every row. */
const LONG: Answers = {
  ...SAMPLE,
  '/api/teams': TEAMS.map((one) => ({
    ...one,
    name: 'Subotički trkački klub „Palić” Ludaš i okolina',
    city: 'Sremski Karlovci',
    country: 'BA',
  })),
}

const DESKTOPS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 500 }, name: '1280' },
  { at: { width: 1366, text: 100, height: 500 }, name: '1366' },
]

const LANGUAGES = [
  { path: '/sr/administracija/timovi', all: /^Svi timovi/, language: 'sr' },
  { path: '/en/administracija/timovi', all: /^All teams/, language: 'en' },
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
          const actions = [...line.querySelectorAll('.team-table__action, .team-table__link, .team-table__icon')]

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

      /* THE SYMBOL CENTRED BY ITS DRAWING (the plan: „Simbol u dugmetu akcije je centriran po okviru samog crteža”):
         the box of the paths, not of the svg, against the box of the button. */
      const symbols = [...row.querySelectorAll('.team-table__icon')].map((button) => {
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
  for (const { path, all, language } of LANGUAGES) {
    for (const [what, answers] of [
      ['the sample', SAMPLE],
      ['the longest names and towns', LONG],
    ] as const) {
      test(`the table of the teams stands in two lines with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', answers)

        await page.getByRole('button', { name: all }).click()
        await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')
        await page.mouse.move(1, 1)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const content = await page.evaluate(() => document.querySelector('.two-lines')?.getBoundingClientRect().width ?? 0)

        expect(content, 'the table has the room the plan measured for it').toBeGreaterThanOrEqual(1040)

        const rows = await readTheRows(page)

        expect(rows.length, 'every team and the proposal is a row').toBe(5)

        for (const row of rows) {
          expect(Math.abs(row.height - (ROW_HEIGHT + 1)), `a row ${row.height}px tall`).toBeLessThanOrEqual(0.5)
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
          /* The measures themselves, for the report of the phase: the least room an action leaves, the widest gap of the
             lines of one row, and the farthest a symbol stands off its middle. */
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
        }

        if (PICTURES !== undefined && what === 'the sample') {
          await page.screenshot({ path: join(PICTURES, `svi-${language}-${name}.png`) })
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
  for (const { path, all, language } of LANGUAGES) {
    test(`the teams are cards below about 1040px of content, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', SAMPLE)

      await page.getByRole('button', { name: all }).click()
      await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')
      await page.mouse.move(1, 1)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const shape = await page.evaluate(() => {
        const row = document.querySelector('table.two-lines__table tbody tr')
        const word = document.querySelector('.team-table__icon-word')

        return {
          row: row === null ? '' : getComputedStyle(row).display,
          word: word === null ? 'none' : getComputedStyle(word).display,
        }
      })

      expect(shape.row, 'a row is a card, not a row of a table').not.toBe('table-row')
      expect(shape.word, 'the action of a card does not carry its words').not.toBe('none')

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `kartice-${language}-${String(at.width)}.png`), fullPage: true })
      }
    })
  }
}

/**
 * HOW AN ACTION WENT IS SEEN WHERE THE READER IS (owner, 28.12.2026, PDL „Poruke o ishodu na strani Timovi u administraciji”:
 * under a table longer than the screen the sentence was out of sight). Two dozen teams, one deleted from the middle of them: the
 * bubble is on the screen whole, nothing on the page moves when it comes or goes, also at the very end of the page, and the end
 * of the page can be read above it. The list is answered as it was, so that what moves is not a row that went.
 */
const MANY: Answers = {
  ...SAMPLE,
  '/api/teams': Array.from({ length: 24 }, (_, i) => ({ ...TEAMS[i % TEAMS.length], id: 101 + i, name: `Tim ${101 + i}`, logo: null })),
  '/api/teams/112': {},
}

const OUTCOME = [
  { at: { width: 360, text: 100, height: 640 }, of: LANGUAGES[0] },
  { at: { width: 768, text: 100, height: 800 }, of: LANGUAGES[0] },
  { at: { width: 1280, text: 100, height: 720 }, of: LANGUAGES[0] },
  { at: { width: 360, text: 200, height: 640 }, of: LANGUAGES[1] },
  { at: { width: 768, text: 200, height: 800 }, of: LANGUAGES[1] },
  { at: { width: 1280, text: 200, height: 720 }, of: LANGUAGES[1] },
] as const

for (const { at, of } of OUTCOME) {
  test(`the outcome of an action is on the screen under a long table and moves nothing, ${of.language}, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, of.path, 'table.two-lines__table tbody tr', MANY)
    const where = () =>
      page.evaluate(() => ({
        rows: [...document.querySelectorAll('table.two-lines__table tbody tr')].map((one) => Math.round(one.getBoundingClientRect().top)),
        page: document.documentElement.scrollHeight,
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }))

    await page.getByRole('button', { name: of.all }).click()
    await page.locator('tr', { hasText: 'Tim 112' }).locator('.team-table__icon').click()
    const before = await where()

    await answer(page.getByRole('dialog').locator('button').first())
    const bubble = page.locator('.toast__bubble')

    await expect(bubble).toBeVisible()
    expect(before.rows.at(-1), 'the table ends below the screen, so the case measures something').toBeGreaterThan(at.height)
    expect(await where(), 'something moved when the bubble came').toEqual(before)
    expect(before.sideways).toBe(0)
    await expect(bubble).toBeInViewport({ ratio: 1 })

    /* The end of the page, above the bubble, and it stays there when the bubble goes. */
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const room = await page.evaluate(() => ({
      footer: Math.max(...[...document.querySelectorAll('footer a')].map((one) => one.getBoundingClientRect().bottom)),
      bubble: document.querySelector('.toast__bubble')?.getBoundingClientRect().top ?? NaN,
    }))
    const atTheEnd = await where()

    expect(room.footer, 'the footer ends above the bubble').toBeLessThanOrEqual(room.bubble)
    await expect(bubble).toHaveCount(0, { timeout: 6000 })
    expect(await where(), 'the page moved when the bubble went').toEqual(atTheEnd)
  })
}
