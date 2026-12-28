import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { ROW_HEIGHT, TWO_LINES } from '../src/components/twoLinesMeasures.ts'

/**
 * THE SCREEN „TAKMIČARI”, ASKED OF CHROME (owner, 19.12.2026, PDL „Ekran „Takmičari” u administraciji”, the points
 * the owner accepted: „Poravnanje pod konac”, „Akcioni linkovi se nikad ne skraćuju”, „Rezerva širine: ... svaka kolona
 * ima bar oko 8 px rezerve na 1280 px, na oba jezika i u fontu portala”, „Kartice umesto tabele ispod oko 1040 px
 * raspoložive širine sadržaja”).
 *
 * 1. **Every row is as tall as the two lines make it**, and in every row every first line stands on one line and every
 *    second line on another, whatever a cell holds (a box, a link, nothing).
 * 2. **No action is cut**, and every line that carries an action leaves at least 8px between its last action and the
 *    edge of its cell, on Serbian and on English, at 1280, 1366, 1440 and 1920.
 * 3. **The page never scrolls sideways**, and below about 1040px of content the rows are cards.
 * 4. **No action, no telephone and no age of a registration is cut in the narrowest table, a window of 1260px, and
 *    in the cards a window of 1160px is given instead.**
 *
 * A picture of every screen is kept beside the report of the phase (`BTL_ROSTER_PICTURES`, the coordinator's
 * brief: „Snimi screenshotove”), and only when that folder is named, so CI keeps none.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_ROSTER_PICTURES

/** Every answer of the sample, under the address it answers. */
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

const SERVED: { seasonOnSale: number; competitors: Record<string, unknown>[] } = JSON.parse(
  readFileSync(join(MOCK, 'roster.json'), 'utf-8'),
)

/** The widest data the sample can carry: the longest name and towns, on every row. */
const LONG: Answers = {
  ...SAMPLE,
  '/api/roster': {
    seasonOnSale: SERVED.seasonOnSale,
    competitors: SERVED.competitors.map((one) => ({
      ...one,
      lastName: 'Karađorđević-Obrenović-Hadživukašinović',
      city: 'Sremski Karlovci',
      country: 'BA',
    })),
  },
}

const DESKTOPS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 800 }, name: '1280x800' },
  { at: { width: 1366, text: 100, height: 768 }, name: '1366x768' },
  { at: { width: 1440, text: 100, height: 900 }, name: '1440x900' },
  /* Shorter than a real screen of this width, because the harness measures only a page that scrolls (a page
     with no scrollbar is as wide as no reader's): ten rows do not fill 1080px. */
  { at: { width: 1920, text: 100, height: 700 }, name: '1920x700' },
]

const LANGUAGES = [
  { path: '/sr/administracija/takmicari', all: /^Svi takmičari/, language: 'sr' },
  { path: '/en/administracija/takmicari', all: /^All competitors/, language: 'en' },
] as const

/** What every row of the table says of its two lines, its height and the room its actions leave. */
async function readTheRows(page: Page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('table.two-lines__table tbody tr')]

    return rows.map((row) => {
      const firsts = [...row.querySelectorAll('.two-lines__first')].map((one) => one.getBoundingClientRect())
      const seconds = [...row.querySelectorAll('.two-lines__second')].map((one) => one.getBoundingClientRect())
      const cells = [...row.querySelectorAll('td')]
      /* The room an action leaves in its cell, and whether an action is cut. */
      const spare: { column: number; room: number; words: string }[] = []
      const cut: string[] = []

      cells.forEach((cell, column) => {
        const style = getComputedStyle(cell)
        const inner = cell.getBoundingClientRect().right - parseFloat(style.paddingRight)

        for (const line of cell.querySelectorAll('.two-lines__first, .two-lines__second')) {
          const actions = [...line.querySelectorAll('.roster__action, .roster__box, .roster__check, .roster__icon')]

          if (actions.length === 0) {
            continue
          }

          for (const one of actions) {
            if (one instanceof HTMLElement && one.scrollWidth > one.clientWidth + 0.5) {
              cut.push(one.textContent ?? '')
            }
          }

          const last = Math.max(...[...line.children].map((one) => one.getBoundingClientRect().right))

          spare.push({ column, room: inner - last, words: (line.textContent ?? '').trim() })
        }
      })

      /* THE SYMBOLS OF THE COLUMN AKCIJE ARE CENTRED IN THEIR BUTTONS (owner, 20.12.2026: „Simboli u dugmićima akcija su
         vertikalno centrirani”, measured by the box of the drawing against the box of the button, at most 0.5px). */
      const offCentre = [...row.querySelectorAll('.roster__icon')].flatMap((button) => {
        const drawing = button.querySelector('svg')

        if (drawing === null) {
          return [`${button.getAttribute('aria-label') ?? ''}: no drawing`]
        }

        const outer = button.getBoundingClientRect()
        const inner = drawing.getBoundingClientRect()
        const down = Math.abs(inner.top + inner.height / 2 - (outer.top + outer.height / 2))
        const across = Math.abs(inner.left + inner.width / 2 - (outer.left + outer.width / 2))

        return down > 0.5 || across > 0.5 ? [`${button.getAttribute('aria-label') ?? ''}: ${down.toFixed(2)} ${across.toFixed(2)}`] : []
      })
      /* THE FOUR PLACES OF AKCIJE (the notes of the administration are the third since 27.12.2026) STAND ONE UNDER ANOTHER DOWN THE TABLE (the plan: „Mesto bez komande ostaje prazno, pa
         ikonice stoje jedna ispod druge u svim redovima”): the left edge of each place. */
      const places = [...row.querySelectorAll('.roster__act')].map((one) => one.getBoundingClientRect().left)

      return {
        offCentre,
        places,
        height: row.getBoundingClientRect().height,
        firstTops: firsts.map((one) => one.top),
        secondTops: seconds.map((one) => one.top),
        firstHeights: firsts.map((one) => one.height),
        secondHeights: seconds.map((one) => one.height),
        spare,
        cut,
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
      test(`the table of the competitors stands in two lines with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', answers)

        await page.getByRole('button', { name: all }).click()
        /* The choice is written into the address (`prikaz`) and drawn when the router has taken it, a moment after the press. */
        await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')
        await page.mouse.move(1, 1)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

        const rows = await readTheRows(page)

        expect(rows.length, 'every competitor of the sample is a row').toBe(10)

        for (const row of rows) {
          /* The two lines, the space between them and the padding, and the row's own border. */
          expect(Math.abs(row.height - (ROW_HEIGHT + 1)), `a row ${row.height}px tall`).toBeLessThanOrEqual(0.5)
          expect(Math.max(...row.firstTops) - Math.min(...row.firstTops), 'the first lines of one row on one line').toBeLessThanOrEqual(0.5)
          expect(Math.max(...row.secondTops) - Math.min(...row.secondTops), 'the second lines of one row on one line').toBeLessThanOrEqual(0.5)
          expect(row.firstHeights.every((one) => Math.abs(one - TWO_LINES.first) <= 0.5)).toBe(true)
          expect(row.secondHeights.every((one) => Math.abs(one - TWO_LINES.second) <= 0.5)).toBe(true)
          expect(row.cut, 'an action is cut').toEqual([])
          expect(row.offCentre, 'a symbol is not centred in its button').toEqual([])
          expect(row.places, 'the four places of Akcije').toHaveLength(4)

          for (const one of row.spare) {
            expect(one.room, `„${one.words}” leaves ${one.room.toFixed(1)}px in its cell`).toBeGreaterThanOrEqual(8)
          }
        }

        for (const place of [0, 1, 2, 3]) {
          const lefts = rows.map((row) => row.places[place] ?? 0)

          expect(Math.max(...lefts) - Math.min(...lefts), `place ${place + 1} of Akcije down the table`).toBeLessThanOrEqual(0.5)
        }

        if (PICTURES !== undefined && what === 'the sample') {
          mkdirSync(PICTURES, { recursive: true })
          await page.screenshot({ path: join(PICTURES, `svi-${language}-${name}.png`) })
          await page.getByRole('button', { name: language === 'sr' ? /^Zahteva akciju/ : /^Needs action/ }).click()
          await page.mouse.move(1, 1)
          await page.screenshot({ path: join(PICTURES, `zahteva-akciju-${language}-${name}.png`) })
        }
      })
    }
  }
}

/* THE NARROWEST TABLE, AND THE CARDS JUST UNDER IT: a window of 1260px leaves the content just over the width below which
   the rows of this screen are cards (`Roster.css`), so there every column is at its smallest, and at 1160px there are
   cards. The name, the number and the town may be cut; what is done and who is called may not. Asked of every line, and
   of the telephone's own box, which is cut inside its line. The registrations of the sample are dated back, so the
   age has three figures on both days the suite is read as. */
const LONG_AGO: Answers = {
  ...SAMPLE,
  '/api/roster': {
    seasonOnSale: SERVED.seasonOnSale,
    competitors: SERVED.competitors.map((one) => ({ ...one, registeredOn: '2026-03-01' })),
  },
}

for (const { width, row } of [
  { width: 1260, row: 'table-row' },
  { width: 1160, row: 'grid' },
]) {
  for (const { path, all, language } of LANGUAGES) {
    test(`nothing that must be read whole is cut, ${language}, at ${width}x800`, async ({ open }) => {
      const { page, probe } = await open({ width, text: 100, height: 800 }, path, 'table.two-lines__table tbody tr', LONG_AGO)

      await page.getByRole('button', { name: all }).click()
      await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')
      await page.mouse.move(1, 1)
      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const read = await page.evaluate(() => {
        /* The cells of the columns Datum prijave and Telefon, and every line that carries an action. */
        const lines = [...document.querySelectorAll('table.two-lines__table tbody tr')].flatMap((one) =>
          [...one.querySelectorAll('td')].flatMap((cell, column) =>
            [...cell.querySelectorAll('.two-lines__first, .two-lines__second')].filter(
              (line) => column === 1 || column === 3 || line.querySelector('.roster__action, .roster__box, .roster__icon') !== null,
            ),
          ),
        )
        const whole = (one: Element) => one.scrollWidth <= one.clientWidth + 0.5

        return {
          row: getComputedStyle(document.querySelector('table.two-lines__table tbody tr') ?? document.body).display,
          lines: lines.length,
          ages: lines.filter((line) => /· \d{3} d\./.test(line.textContent ?? '')).length,
          cut: lines
            .filter((line) => !whole(line) || [...line.querySelectorAll('.two-lines__datum')].some((one) => !whole(one)))
            .map((line) => (line.textContent ?? '').trim()),
        }
      })

      expect(read.row, 'a table just over the width, cards under it').toBe(row)
      expect(read.lines, 'no line was asked').toBeGreaterThan(50)
      expect(read.ages, 'no age of three figures was asked').toBeGreaterThan(0)
      expect(read.cut, 'cut').toEqual([])
    })
  }
}

/* ORDINARY NAMES ARE READ WHOLE (review of PR 1104): the columns that carry actions have room to spare, and the name had
   been left without it, so five of these twelve were cut at 1280px. Drawn in the widths Linux draws with (Arial, Liberation
   Sans), so the case asks the same of every machine. */
const ORDINARY = [
  ['Aleksandar', 'Stojanović'], ['Katarina', 'Milosavljević'], ['Jelena', 'Radosavljević'], ['Marko', 'Petrović'],
  ['Nikola', 'Jovanović'], ['Milica', 'Nikolić'], ['Stefan', 'Đorđević'], ['Ana', 'Ilić'], ['Vladimir', 'Pavlović'],
  ['Dragana', 'Stanković'], ['Miloš', 'Marković'], ['Snežana', 'Todorović'],
]

test('twelve ordinary names are each read whole in the table, at 1366x800', async ({ open }) => {
  const answers: Answers = {
    ...SAMPLE,
    '/api/roster': {
      seasonOnSale: SERVED.seasonOnSale,
      competitors: ORDINARY.map(([firstName, lastName], at) => ({
        ...SERVED.competitors[at % SERVED.competitors.length],
        competitorId: 9000 + at,
        firstName,
        lastName,
      })),
    },
  }
  const { page } = await open({ width: 1366, text: 100, height: 800 }, '/sr/administracija/takmicari', 'table.two-lines__table tbody tr', answers)

  await page.getByRole('button', { name: /^Svi takmičari/ }).click()
  /* Read only once all twelve are drawn: a slower machine still showed the work list the screen opens on. */
  await expect(page.locator('table.two-lines__table tbody tr')).toHaveCount(12)
  await page.addStyleTag({ content: '* { font-family: Arial, "Liberation Sans" !important }' })

  const read = await page.evaluate(() => {
    const names = [...document.querySelectorAll('table.two-lines__table tbody tr td:first-child .two-lines__first')]

    return {
      asked: names.length,
      cut: names
        .filter((line) => [line, ...line.querySelectorAll('.two-lines__datum')].some((one) => one.scrollWidth > one.clientWidth + 0.5))
        .map((line) => line.textContent),
    }
  })

  expect(read.asked).toBe(12)
  expect(read.cut, 'an ordinary name is cut').toEqual([])
})

const NARROW: At[] = [
  { width: 1024, text: 100, height: 768 },
  { width: 375, text: 100, height: 812 },
  /* A telephone at 200% text (19.12.2026): the box is eleven ems wide, and the head of a pair took all of it. */
  { width: 360, text: 200, height: 812 },
]

for (const at of NARROW) {
  for (const { path, all, language } of LANGUAGES) {
    test(`the competitors are cards below about 1040px of content, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', SAMPLE)

      await page.getByRole('button', { name: all }).click()
      /* The choice is written into the address (`prikaz`) and drawn when the router has taken it, a moment after the press. */
      await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')
      await page.mouse.move(1, 1)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const shape = await page.evaluate(() => {
        const box = document.querySelector('.two-lines')
        const row = document.querySelector('table.two-lines__table tbody tr')
        const head = document.querySelector('table.two-lines__table thead')

        return {
          content: box?.getBoundingClientRect().width ?? 0,
          row: row === null ? '' : getComputedStyle(row).display,
          head: head?.getBoundingClientRect().height ?? -1,
        }
      })

      expect(shape.content, 'the content is narrower than the table needs').toBeLessThan(1040)
      expect(shape.row, 'a row is a card, not a row of a table').not.toBe('table-row')
      expect(shape.head, 'the head of the table is not drawn over cards').toBeLessThanOrEqual(1)

      /* Every datum of a card is drawn in room of its own: a value left a width of nought sits outside its cell and
         is clipped, which no other measure here sees. */
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll('.two-lines__row .two-lines__cell')]
          .filter((cell) => getComputedStyle(cell).display !== 'none')
          .flatMap((cell) => [...cell.querySelectorAll('.two-lines__first:not(:empty), .two-lines__second:not(:empty)')])
          .filter((line) => line.getBoundingClientRect().width < 8)
          .map((line) => line.textContent),
      )

      expect(clipped, 'a datum of a card has no room').toEqual([])

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `kartice-${language}-${at.width}.png`), fullPage: at.width < 500 })
      }
    })
  }
}
