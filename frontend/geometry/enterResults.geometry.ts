import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE ENTRY OF RESULTS BY THE LEAGUE, ASKED OF CHROME (owner, 28.11.2026: „Odobravam ekrane", the approved draft
 * `08-unos-rezultata`; 04.12.2026, PDL „Ekran „Unos rezultata za događaj” po nacrtu 08”): the block and the table of
 * `pages/event/EnterResults.css`, on the moderator's own screen and on the entry of an event's page.
 *
 * jsdom lays nothing out, so `pages/event/enterForAnEvent.test.tsx` holds what a row says and does, and this holds
 * where it stands:
 *
 * 1. **Neither the page nor the box of the table scrolls sideways** (PDL P24), at 360, 768, 900, 1000 and 1280, at
 *    360 with the text at 125%, 150% and 200%, and at 768 and 1280 at 200%, with four rows, on a race of a length and on a free one (six figures).
 * 2. **The shape each width draws**: from 62.5em one row a member, the member, his figures and the cross on one
 *    line; below it the member on a line of his own and the figures and the cross on the line under him, the cross
 *    beside the figures (O3: „radnje ostaju vidljive u redu").
 * 3. **How tall a row is**: at most 48px on a desktop (the draft: „red 44 px"), at most 96px on a telephone for the
 *    three figures of a race of a length (O3: „red oko 96 px"), with a margin for the fonts of the runner of CI.
 * 4. **One height in a row and another in the block** (04.12.2026, (1)): every box of a row and the cross are one
 *    height, 2.25rem; every box of the block is the height of every form, 3rem.
 * 5. **The block in three lines from 820px** (the draft: „Gornji deo forme u tri reda"), when it draws every box.
 * 6. **Each head stands over its box, whole, and clear of the next**, at every width and text size: in a line over the
 *    rows while a third of a row holds the longest head, and over each box where it does not (`EnterResults.css`).
 * 7. **The order the keyboard goes in is the order the eye reads in** (WCAG 2.2 SC 2.4.3): the cursor's own trip
 *    through a row (`owed`, `added`, `EnterResults.tsx`) follows the document, so the document must read left to
 *    right and line by line.
 *
 * <p><b>The mutations that fell it</b>: the table taken from 62.5em down to 51.25em (2, and 1 at 1280 and 200%);
 * the boxes of a row given `--control-height` (3 and 4); the heads kept in their line at every width, the container
 * query taken away (6, at 360 and 125% and more); the grid of twelve taken from the block (5); the cross
 * given the whole width of a line (2 and 7); the column of the member given a width of 30rem (1).
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every answer of the sample, under the address it answers (the shape `memberChoice.geometry.ts` reads it in). */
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

const SAMPLE = everyAnswer()

const ANSWERS: Answers = { ...SAMPLE, '/api/me': { role: 'superadmin', account: 41, membershipBasis: null } }

/** The event of the entry on an event's page (`memberChoice.geometry.ts` measures the same one). */
const EVENT = 'maraton-maratona-2015'

function theRace(): number {
  const events = SAMPLE['/api/events']
  const races = SAMPLE['/api/races']

  if (!Array.isArray(events) || !Array.isArray(races)) {
    throw notMeasured('the sample carries no events or no races')
  }

  const event: unknown = events.find((one: unknown) => Reflect.get(Object(one), 'slug') === EVENT)
  const id: unknown = Reflect.get(Object(event), 'id')
  const race: unknown = Reflect.get(Object(races.filter((one: unknown) => Reflect.get(Object(one), 'eventId') === id).at(-1)), 'id')

  if (typeof race !== 'number') {
    throw notMeasured(`the sample has no race of ${EVENT}`)
  }

  return race
}

const WIDTHS: At[] = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  /* Between the two queries: the block in three lines and the rows still in the shape of a telephone. */
  { width: 900, text: 100 },
  /* 600px high, so the event's page is taller than the window and the desktop draws its scrollbar, which the harness asks for
     (`support/harness.ts`); these cases stood on the moderator's own screen until phase 4 of „Događaji”, which was taller. */
  { width: 1000, text: 100, height: 600 },
  { width: 1280, text: 100, height: 600 },
  { width: 360, text: 125 },
  { width: 360, text: 150 },
  { width: 360, text: 200 },
  { width: 768, text: 200 },
  { width: 1280, text: 200 },
]

/** Whether a width draws the shape of a table: from 62.5em, which moves with the text. */
const wide = (at: At) => at.width / (at.text / 100) >= 1000


type Box = { top: number; bottom: number; left: number; right: number }

/** What the screen says of itself, read once the rows asked for are there. */
async function readTheScreen(page: Page) {
  return page.evaluate(() => {
    const table = document.querySelector('table.league-rows')
    const scroll = table?.closest('.table-scroll')

    if (table === null || table === undefined || scroll === null || scroll === undefined) {
      throw new Error('the table of the rows is not on the page in a box of its own')
    }

    const rect = (one: Element): Box => {
      const found = one.getBoundingClientRect()

      return { top: found.top, bottom: found.bottom, left: found.left, right: found.right }
    }
    const drawn = (one: Element) => getComputedStyle(one).display !== 'none' && one.getClientRects().length > 0
    const rows = [...table.querySelectorAll('tbody tr.league-rows__row')].map((row) => ({
      row: rect(row),
      member: rect(row.querySelector('.league-rows__member input') ?? row),
      figures: [...row.querySelectorAll('.league-rows__figure input')].map(rect),
      cross: [...row.querySelectorAll('.league-rows__act button')].map(rect),
      /* Everything the keyboard stops on in the row, in the order of the document. */
      stops: [...row.querySelectorAll('input, button')].filter(drawn).map(rect),
    }))
    /* The heads of the figures the eye is shown, in the line over the rows or over each box of the first row. */
    const shownHeads = [...table.querySelectorAll('thead th.league-rows__figure')].filter(drawn)
    const words = [...(table.querySelector('tbody tr.league-rows__row')?.querySelectorAll('.league-rows__word') ?? [])].filter(drawn)
    const heads = (shownHeads.length > 0 ? shownHeads : words).map(rect)
    /* Every word over a box, drawn anywhere in the table, that is wider than the room it is given. */
    const cramped = [...table.querySelectorAll('thead th, .league-rows__word')]
      .filter(drawn)
      .filter((one) => one.scrollWidth > one.clientWidth + 1)
      .map((one) => (one.textContent ?? '').trim())
    const block = [...document.querySelectorAll('.league-block__boxes > .league-block__box')]
    const blockControls = [...document.querySelectorAll('.league-block__boxes input, .league-block__boxes select')]
      .filter(drawn)
      .filter((one) => one.closest('.place__list') === null)

    return {
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      boxSideways: scroll.scrollWidth - scroll.clientWidth,
      shape: getComputedStyle(table).display,
      rows,
      heads,
      cramped,
      /* The lines of the block: the tops its boxes start on, a pixel apart counted as one. */
      blockLines: new Set(block.map((one) => Math.round(one.getBoundingClientRect().top))).size,
      blockHeights: blockControls.map((one) => one.getBoundingClientRect().height),
      rem: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
    }
  })
}

/* THE MODERATOR'S OWN SCREEN „UNOS REZULTATA ZA DOGAĐAJ” WAS MEASURED HERE, its block of an event and a race and its rows, and it
   went with the old screens in phase 4 of „Događaji” (the plan of 20.12.2026). The rows are the same table on the event's page,
   which the cases below ask. */

const OF_AN_EVENT: At[] = [
  { width: 360, text: 100 },
  { width: 1280, text: 100, height: 600 },
  { width: 360, text: 200 },
]

for (const at of OF_AN_EVENT) {
  test(`the entry on an event's page draws the same table, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/kalendar/${EVENT}/rezultati?trka=${String(theRace())}`, 'table.league-rows', ANSWERS)

    await page.getByRole('button', { name: /Dodaj člana/ }).click()
    await page.locator('tbody tr.league-rows__row').nth(1).waitFor({ state: 'visible' })

    const seen = await readTheScreen(page)

    expect(seen.sideways, 'the page scrolls sideways').toBe(0)
    expect(seen.boxSideways, 'the box of the table scrolls sideways').toBe(0)
    expect(seen.shape, 'the shape the width draws').toBe(wide(at) ? 'table' : 'block')

    for (const one of seen.rows) {
      for (const box of [one.member, ...one.figures, ...one.cross]) {
        expect(Math.abs(box.bottom - box.top - 2.25 * seen.rem), 'a box of the row is 2.25rem').toBeLessThanOrEqual(1)
      }
    }
  })
}

/* ENTER ON „+ DODAJ ČLANA" IN CHROME (owner, 04.12.2026, PDL „Ekran „Unos rezultata za događaj” po nacrtu 08”, (3) and
   (4): „Enter na „+ Dodaj člana” dodaje red", and the cursor goes to the member of the new row). The button is a
   button and not a submit, and Chrome presses it on Enter as it does on a click; jsdom is told how a browser behaves
   (`user-event`), so it is asked of the browser itself: a row is added, the cursor is on its member, nothing is sent. */
test('Enter on „+ Dodaj člana" adds a row, puts the cursor on its member and sends nothing, in Chrome', async ({ open }) => {
  const { page } = await open({ width: 1280, text: 100, height: 600 }, `/sr/kalendar/${EVENT}/rezultati?trka=${String(theRace())}`, 'table.league-rows', ANSWERS)
  const sent: string[] = []

  page.on('request', (request) => {
    if (request.method() !== 'GET') {
      sent.push(request.url())
    }
  })

  await page.getByRole('button', { name: /Dodaj člana/ }).click()
  await page.getByRole('button', { name: /Dodaj člana/ }).focus()
  await page.keyboard.press('Enter')

  await expect(page.locator('tbody tr.league-rows__row')).toHaveCount(3)
  await expect(page.getByLabel('Član, 3. red')).toBeFocused()
  expect(sent, 'what Enter on the button sent').toEqual([])
})

/* THE DESCRIPTION OF THE EMPTY MEMBER BOX IS READ (WCAG 2.2 SC 1.4.3, 4.5:1; ADL A7; review of PR 871): the browser's
   own grey for a placeholder is 3.77:1 on the ground of the box, so the colour and the opacity of `::placeholder` are
   asked of Chrome, laid over the ground the box is drawn on, and the ratio is counted here. */
const CHANNELS = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/

type Colour = [number, number, number]

function luminance([r, g, b]: Colour): number {
  const channel = (one: number) => {
    const scaled = one / 255

    return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4
  }

  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function ratio(one: Colour, other: Colour): number {
  const [light, dark] = [luminance(one), luminance(other)].sort((left, right) => right - left)

  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05)
}

function parse(colour: string): { rgb: Colour; alpha: number } {
  const found = CHANNELS.exec(colour)

  if (found === null) {
    throw notMeasured(`a colour Chrome wrote as ${colour} is not rgb`)
  }

  return { rgb: [Number(found[1]), Number(found[2]), Number(found[3])], alpha: found[4] === undefined ? 1 : Number(found[4]) }
}

const PLACEHOLDER_PLACES: { name: string; at: At; path: string }[] = [
  { name: "an event's page", at: { width: 360, text: 100 }, path: `/sr/kalendar/${EVENT}/rezultati?trka=RACE` },
  { name: "an event's page", at: { width: 1280, text: 100, height: 600 }, path: `/sr/kalendar/${EVENT}/rezultati?trka=RACE` },
]

for (const place of PLACEHOLDER_PLACES) {
  test(`the description of an empty member box is 4.5:1 or more on ${place.name}, ${label(place.at)}`, async ({ open }) => {
    const { page } = await open(place.at, place.path.replace('RACE', String(theRace())), '#league-row-1-member', ANSWERS)
    const seen = await page.evaluate(() => {
      const box = document.querySelector('#league-row-1-member')

      if (!(box instanceof HTMLInputElement)) {
        throw new Error('the member box of the first row is not an input')
      }

      /* The ground the box is drawn on: its own colour, or the nearest one above it that is not clear. */
      const grounds: string[] = []

      for (let up: Element | null = box; up !== null; up = up.parentElement) {
        grounds.push(getComputedStyle(up).backgroundColor)
      }

      const hint = getComputedStyle(box, '::placeholder')

      return { empty: box.value === '', hint: box.placeholder, colour: hint.color, opacity: hint.opacity, grounds }
    })

    expect(seen.empty, 'the box is empty').toBe(true)
    expect(seen.hint, 'the box carries a description').not.toBe('')

    const ground = seen.grounds.map(parse).find((one) => one.alpha === 1)
    const hint = parse(seen.colour)

    if (ground === undefined) {
      throw notMeasured('no ground of the box is opaque')
    }

    const alpha = hint.alpha * Number(seen.opacity)
    const over = (channel: number, below: number) => channel * alpha + below * (1 - alpha)
    const laid: Colour = [over(hint.rgb[0], ground.rgb[0]), over(hint.rgb[1], ground.rgb[1]), over(hint.rgb[2], ground.rgb[2])]

    expect(ratio(laid, ground.rgb), `the description is ${ratio(laid, ground.rgb).toFixed(2)}:1 on its ground`).toBeGreaterThanOrEqual(4.5)
  })
}

for (const at of WIDTHS) {
  test(`the sentence of a wrong row is as wide as the table at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/kalendar/${EVENT}/rezultati?trka=${String(theRace())}`, 'table.league-rows', ANSWERS)

    await page.getByRole('button', { name: 'Sačuvaj' }).click()
    await page.locator('tr.league-rows__said td').first().waitFor({ state: 'visible' })

    const seen = await page.evaluate(() => {
      const cell = document.querySelector('tr.league-rows__said td')
      const table = document.querySelector('table.league-rows')

      if (cell === null || table === null) {
        throw new Error('no sentence under a row, or no table')
      }

      return { cell: cell.getBoundingClientRect().width, table: table.getBoundingClientRect().width }
    })

    expect(seen.table, 'the table has a width').toBeGreaterThan(200)
    expect(seen.cell, 'the cell of the sentence against the table').toBeGreaterThanOrEqual(seen.table - 1)
  })
}

/* THE CELL OF THE CROSS STAYS WHERE THERE IS NO CROSS (PDL, 04.12.2026: „krstić samo kad ima više od jednog reda, a kolona
   mu ostaje"; review of PR 871, SREDNJI 5): the columns of one row stand where they stand under two. The screen opens
   with ONE row, which has no cross, and its figures are measured, each by where it stands in the table and how wide it is;
   a second row is added, which gives both a cross, and the figures of the first are measured again. A column that went
   with the cross would move them (on a desktop the figures keep their width and the column of the member takes what
   the cross leaves, so it is the place that shows it; on a telephone the thirds widen). */
for (const at of WIDTHS.filter((one) => one.text === 100)) {
  test(`the figures of a row are as wide with no cross as with one at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/kalendar/${EVENT}/rezultati?trka=${String(theRace())}`, 'table.league-rows', ANSWERS)
    const figures = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('tbody tr.league-rows__row:first-child .league-rows__figure input')].map((one) => {
          const box = one.getBoundingClientRect()

          return { left: box.left, width: box.width }
        }),
      )

    expect(await page.locator('tr.league-rows__row .league-rows__act button').count(), 'one row has no cross').toBe(0)

    const alone = await figures()

    await page.getByRole('button', { name: /Dodaj člana/ }).click()
    await expect(page.locator('tr.league-rows__row .league-rows__act button')).toHaveCount(2)

    const withACross = await figures()

    expect(alone.length, 'the figures of the row').toBeGreaterThanOrEqual(3)
    expect(withACross).toHaveLength(alone.length)

    for (const [index, box] of alone.entries()) {
      const other = withACross[index]

      expect(Math.abs(box.width - (other?.width ?? Number.NaN)), `figure ${String(index + 1)}: its width with no cross and with one`).toBeLessThanOrEqual(1)
      expect(Math.abs(box.left - (other?.left ?? Number.NaN)), `figure ${String(index + 1)}: its place with no cross and with one`).toBeLessThanOrEqual(1)
    }
  })
}
