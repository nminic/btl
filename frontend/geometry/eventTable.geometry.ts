import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE SCREEN „DOGAĐAJI”, PHASE 1, ASKED OF CHROME (the plan of 20.12.2026, „Kriterijumi prihvatanja”, G01: „Ikonice
 * Akcija staju u svim nivoima, simbol centriran do 0,5 px; nijedna radnja nije skraćena; nema bočnog klizanja”, and the
 * brief of the phase: „rezerva akcije najmanje 8 px; podredovi poravnati do 1 px; centriranje do 0,5 px; brojevi na
 * telefonu isti kao na računaru”).
 *
 * 1. **Every row is one line of its own height**: an event and a race 38px, a result 34px (the plan, „Red događaja i
 *    red trke su visoki 38 px, red rezultata 34 px”), and in a row every cell's words stand on one middle, to a pixel.
 * 2. **No action is cut, and each leaves at least 8px to the edge of its cell**, on Serbian and English, at 1280 and
 *    1366, the longest names of the sample included.
 * 3. **Every symbol of „Akcije” is centred by the box of its drawing** in the box of its button, to half a pixel.
 * 4. **The page never scrolls sideways**, and below about 1040px of content the rows are cards that say the same
 *    numbers as the table.
 *
 * A picture of every screen is kept beside the report of the phase only when `BTL_EVENTS_PICTURES` names a folder.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_EVENTS_PICTURES

/** Every answer of the sample, under the address it answers (`roster.geometry.ts`). */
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

type Served = Record<string, unknown> & { id: number; name: string; city: string; date: string }

const EVENTS: Served[] = JSON.parse(readFileSync(join(MOCK, 'events.json'), 'utf-8'))
const RACES: Served[] = JSON.parse(readFileSync(join(MOCK, 'races.json'), 'utf-8'))
const RUNNERS: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'results/runners.json'), 'utf-8'))

/** The widest data the sample can carry: the longest names of an event, a race, a town and a member, on every row. */
const LONG: Answers = {
  ...SAMPLE,
  '/api/events': EVENTS.map((one) => ({ ...one, name: `${one.name} Ultra Trail Fruška gora Memorijal`, city: 'Sremski Karlovci' })),
  '/api/races': RACES.map((one) => ({ ...one, name: `${one.name} Ultra Trail Fruška gora Memorijal 108K` })),
  '/api/results/runners': RUNNERS.map((one) => ({ ...one, lastName: 'Karađorđević-Obrenović-Hadživukašinović' })),
}

const DESKTOPS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 800 }, name: '1280x800' },
  { at: { width: 1366, text: 100, height: 768 }, name: '1366x768' },
]

const LANGUAGES = [
  { path: '/sr/administracija/dogadjaji-pregled', unfold: /^Raširi/, add: /^\+ Rezultat/, language: 'sr' },
  { path: '/en/administracija/dogadjaji-pregled', unfold: /^Expand/, add: /^\+ Result/, language: 'en' },
] as const

const READY = '.event-table__table tbody tr'

/** Unfolds the first event of the page that has a result, and opens the row that enters a result under its first race. */
async function unfoldTheFirst(page: Page, unfold: RegExp, add: RegExp): Promise<void> {
  const first = page.locator('.event-table__row--event').filter({ hasText: /· [1-9]\d* (rezultat|result)/ }).first()

  await first.getByRole('button', { name: unfold }).click()
  await expect(page.locator('.event-table__row--race').first()).toBeVisible()
  await page.locator('.event-table__row--race').filter({ hasText: /[1-9]\d* (rezultat|result)/ }).first().getByRole('button', { name: add }).click()
  await expect(page.locator('.event-table__row--entry')).toHaveCount(1)
  await page.mouse.move(1, 1)
}

/** What every row of the table says of its height, its middles, the room its actions leave and its symbols. */
async function readTheRows(page: Page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('.event-table__table tbody tr:not(.event-table__row--entry)')]

    return rows.map((row) => {
      const kind = row.classList.contains('event-table__row--event')
        ? 'event'
        : row.classList.contains('event-table__row--race')
          ? 'race'
          : 'result'
      /* The middle of the words of every cell that holds any, as the eye reads a line. */
      const middles = [...row.querySelectorAll('td')]
        .map((cell) => {
          const range = document.createRange()

          range.selectNodeContents(cell)

          const boxes = [...range.getClientRects()].filter((one) => one.height > 0 && one.width > 0)

          return boxes.length === 0 ? null : (Math.min(...boxes.map((one) => one.top)) + Math.max(...boxes.map((one) => one.bottom))) / 2
        })
        .filter((one): one is number => one !== null)
      const spare: { room: number; words: string }[] = []
      const cut: string[] = []

      for (const cell of row.querySelectorAll('td')) {
        const style = getComputedStyle(cell)
        const inner = cell.getBoundingClientRect().right - parseFloat(style.paddingRight)

        for (const one of cell.querySelectorAll('.event-table__link, .event-table__time, .event-table__icon')) {
          if (one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5) {
            cut.push(one.textContent ?? '')
          }

          spare.push({ room: inner - one.getBoundingClientRect().right, words: one.getAttribute('aria-label') ?? one.textContent ?? '' })
        }
      }

      const symbols = [...row.querySelectorAll('.event-table__icon')].map((button) => {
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

        return { x: left + width / 2 - (box.left + box.width / 2), y: top + height / 2 - (box.top + box.height / 2) }
      })

      return { kind, height: row.getBoundingClientRect().height, middles, spare, cut, symbols }
    })
  })
}

/** The numbers a screen says of every event, race and result, read off the words of the column „Rezultati”. */
async function theNumbers(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.event-table__results')].map((cell) =>
      [...(cell.textContent ?? '').matchAll(/\d+(?:[:.,]\d+)*/g)].map((one) => one[0]).join(' '),
    ),
  )
}

for (const { at, name } of DESKTOPS) {
  for (const { path, unfold, add, language } of LANGUAGES) {
    for (const [what, answers] of [
      ['the sample', SAMPLE],
      ['the longest names', LONG],
    ] as const) {
      test(`the events stand in one line a row with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, answers)

        await unfoldTheFirst(page, unfold, add)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

        const rows = await readTheRows(page)

        expect(rows.filter((row) => row.kind === 'event').length, 'a page of fifty events').toBe(50)
        expect(rows.some((row) => row.kind === 'result'), 'the unfolded event shows its results').toBe(true)

        for (const row of rows) {
          const tall = row.kind === 'result' ? 34 : 38

          expect(Math.abs(row.height - tall), `a row of ${row.kind} ${row.height}px tall`).toBeLessThanOrEqual(0.5)
          expect(Math.max(...row.middles) - Math.min(...row.middles), `the words of a row of ${row.kind} on one middle`).toBeLessThanOrEqual(1)
          expect(row.cut, 'an action is cut').toEqual([])

          for (const one of row.spare) {
            expect(one.room, `„${one.words}” leaves ${one.room.toFixed(1)}px in its cell`).toBeGreaterThanOrEqual(8)
          }

          for (const one of row.symbols) {
            expect(Math.abs(one.x), 'the symbol stands off the middle of its button, across').toBeLessThanOrEqual(0.5)
            expect(Math.abs(one.y), 'the symbol stands off the middle of its button, down').toBeLessThanOrEqual(0.5)
          }
        }

        if (PICTURES !== undefined && what === 'the sample') {
          mkdirSync(PICTURES, { recursive: true })
          await page.screenshot({ path: join(PICTURES, `dogadjaji-${language}-${name}.png`) })
        }
      })
    }
  }
}

const NARROW: At[] = [
  { width: 768, text: 100, height: 1024 },
  { width: 360, text: 100, height: 812 },
  { width: 360, text: 200, height: 812 },
]

for (const at of NARROW) {
  for (const { path, unfold, add, language } of LANGUAGES) {
    test(`the events are cards below about 1040px of content and say the numbers of the table, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, READY, SAMPLE)

      await unfoldTheFirst(page, unfold, add)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const shape = await page.evaluate(() => {
        const box = document.querySelector('.event-table__frame')
        const row = document.querySelector('.event-table__table tbody tr')

        return {
          content: box?.getBoundingClientRect().width ?? 0,
          row: row === null ? '' : getComputedStyle(row).display,
          words: [...document.querySelectorAll('.event-table__icon-word')].filter((one) => one.getBoundingClientRect().width > 0).length,
          clipped: [...document.querySelectorAll('.event-table__icon, .event-table__link, .event-table__time')]
            .filter((one) => one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5)
            .map((one) => one.textContent),
        }
      })

      expect(shape.content, 'the content is narrower than the table needs').toBeLessThan(1040)
      expect(shape.row, 'a row is a card, not a row of a table').not.toBe('table-row')
      expect(shape.words, 'an action of a card carries its words').toBeGreaterThan(0)
      expect(shape.clipped, 'an action of a card is cut').toEqual([])

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `kartice-${language}-${at.width}-${at.text}.png`), fullPage: false })
      }
    })
  }
}

test('a card says the same numbers as the table, sr, at 360px against 1280px', async ({ open }) => {
  const wide = await open({ width: 1280, text: 100, height: 800 }, LANGUAGES[0].path, READY, SAMPLE)

  await unfoldTheFirst(wide.page, LANGUAGES[0].unfold, LANGUAGES[0].add)

  const onTheComputer = await theNumbers(wide.page)
  const narrow = await open({ width: 360, text: 100, height: 812 }, LANGUAGES[0].path, READY, SAMPLE)

  await unfoldTheFirst(narrow.page, LANGUAGES[0].unfold, LANGUAGES[0].add)

  expect(await theNumbers(narrow.page)).toEqual(onTheComputer)
  expect(onTheComputer.length, 'numbers were read').toBeGreaterThan(50)
})

/**
 * THE ROW THAT ENTERS A RESULT, ON A FREE RACE: the member and the six small boxes (the course and the three of the
 * time, owner, 20.12.2026: „tri mala polja koja se prelaze tabom”). Every race of the sample is served as a free one,
 * which is the widest row the screen draws.
 */
const FREE: Answers = { ...LONG, '/api/races': RACES.map((one) => ({ ...one, kind: 'free' })) }

/** The boxes of the open row: where each stands, and the sentences read out for them. */
async function theBoxesOfTheEntry(page: Page) {
  return page.evaluate(() => {
    const inputs = [...document.querySelectorAll('.event-table__entry input')].filter((one) => one instanceof HTMLInputElement)
    const tops = inputs.map((one) => one.getBoundingClientRect().top)

    return {
      count: inputs.length,
      names: inputs.map((one) => one.closest('label')?.querySelector('.event-table__figure-word')?.textContent ?? one.getAttribute('aria-label') ?? ''),
      spread: Math.max(...tops) - Math.min(...tops),
      overshoot: Math.max(...inputs.map((one) => one.getBoundingClientRect().right)) - document.documentElement.clientWidth,
      undershoot: Math.min(...inputs.map((one) => one.getBoundingClientRect().left)),
      small: inputs.filter((one) => one.getBoundingClientRect().width < 20).length,
    }
  })
}

test('the row of a free race stands in one line on 1280px, six small boxes after the member, sr', async ({ open }) => {
  const { page, probe } = await open({ width: 1280, text: 100, height: 800 }, LANGUAGES[0].path, READY, FREE)

  await unfoldTheFirst(page, LANGUAGES[0].unfold, LANGUAGES[0].add)

  const boxes = await theBoxesOfTheEntry(page)

  expect(probe.sideways, 'the page scrolls sideways').toBe(0)
  expect(boxes.count, 'the member and six boxes').toBe(7)
  expect(boxes.names.slice(1), 'the boxes of a free race, in the order of the event page').toEqual([
    'Pređeno (km)',
    'Uspon (m)',
    'Spust (m)',
    'Sati',
    'Minuti',
    'Sekunde',
  ])
  expect(boxes.spread, 'the boxes stand on one line').toBeLessThanOrEqual(1)
  expect(boxes.small, 'a box too narrow to read').toBe(0)
})

for (const at of NARROW.slice(1)) {
  test(`the row of a free race keeps its six boxes inside the screen, one under another, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, LANGUAGES[0].path, READY, FREE)

    await unfoldTheFirst(page, LANGUAGES[0].unfold, LANGUAGES[0].add)

    const boxes = await theBoxesOfTheEntry(page)

    expect(probe.sideways, 'the page scrolls sideways').toBe(0)
    expect(boxes.count).toBe(7)
    expect(boxes.overshoot, 'a box leaves the screen on the right').toBeLessThanOrEqual(0)
    expect(boxes.undershoot, 'a box leaves the screen on the left').toBeGreaterThanOrEqual(0)
  })
}
