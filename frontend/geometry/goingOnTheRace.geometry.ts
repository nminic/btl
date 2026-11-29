import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/*
 * WHO IS GOING TO A RACE, AS CIRCLES IN THE ROW OF THE RACE, MEASURED WITH THIRTY OF THEM (owner, 28.11.2026, PDL
 * P6: „u redu trke se pojavljuju kružići sa slikama ili inicijalima članova ko dolazi na tu trku"; „stoje svi
 * kružići, prelamaju se u više redova kad ih je mnogo").
 *
 * What is measured at 360, 768 and 1280: the page never scrolls sideways; the circles wrap onto more than one line
 * inside the row and never past the edge of the table's box; every circle is a target of at least 24px (WCAG 2.2
 * SC 2.5.8); and on a telephone the row of who is going stands under its race and not beside it. And the tile of
 * the calendar carries the small number of members going, inside its own day.
 */

test.use({ theDay: '2026-08-01' })

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(fileURLToPath(new URL(`../src/test/mock/${name}.json`, import.meta.url)), 'utf-8'))

  return read
}

type Member = Record<string, unknown> & { memberNumber: string; firstName: string; lastName: string }

const EVERYBODY = sample<Member[]>('competitors').filter((one) => Reflect.get(one, 'active') !== false)

/* Thirty members on the long race of Beogradski maraton (race 126), the first of them signed in; and three on
   the short one, so the event has two races of different crowds. */
const THIRTY = EVERYBODY.slice(0, 30)
const READER = THIRTY[0]

const ANSWERS: Answers = {
  '/api/me': {
    role: 'competitor',
    account: 1,
    member: { memberNumber: READER?.memberNumber, firstName: READER?.firstName, lastName: READER?.lastName, active: true },
    seasonsOpenForAReport: [2027],
  },
  '/api/events': sample('events'),
  '/api/races': sample('races'),
  '/api/competitors': EVERYBODY,
  '/api/results': [],
  '/api/unscored-results': [],
  '/api/comments': [],
  '/api/frozen-seasons': [],
  '/api/attendance': [
    ...THIRTY.map((one) => ({ raceId: 126, memberNumber: one.memberNumber })),
    ...THIRTY.slice(5, 8).map((one) => ({ raceId: 125, memberNumber: one.memberNumber })),
  ],
}

const WIDTHS = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  /* The narrowest screen the table shape is drawn at (`Profile.css`, 51.25em), where the column of who is going
     has the least room the figures leave it. */
  { width: 820, text: 100 },
  { width: 1280, text: 100 },
  /* And the largest text the portal is measured at, where the figures take the most of the box. */
  { width: 1280, text: 200 },
  { width: 1700, text: 200 },
] satisfies At[]

/** From this width up the table is a table and who is going stands in the row of its race (owner, 28.11.2026:
 *  „Na desktopu u istom redu, na mobilnom ispod"). */
const THE_TABLE_SHAPE = 820

for (const at of WIDTHS) {
  test(`thirty circles wrap inside the row of their race and the page does not move sideways, ${label(at)}`, async ({ open }) => {
    if (THIRTY.length < 30 || READER === undefined) {
      throw notMeasured(`the generated list has ${String(EVERYBODY.length)} active members, fewer than thirty`)
    }

    /* Short enough that the page scrolls, which is what a desktop reader has and what the harness asks for. */
    /* Ready by the table, and the circles waited for as being there and not as being seen: a column squeezed to
       nothing draws circles nobody sees, and that is a finding of the measurements below and not a page that did
       not load. */
    const { page, probe } = await open({ ...at, height: 480 }, '/sr/kalendar/beogradski-maraton-2027', '.table--races', ANSWERS)

    await page.locator('.going__faces').first().waitFor({ state: 'attached', timeout: 10_000 })

    const seen = await page.evaluate(() => {
      const box = document.querySelector('.event-races')?.getBoundingClientRect()
      const lists = [...document.querySelectorAll('.going__faces')]
      const crowded = lists.find((one) => one.children.length >= 30)
      const faces = [...(crowded?.querySelectorAll('.going__face') ?? [])].map((one) => one.getBoundingClientRect())
      const cell = crowded?.closest('td')?.getBoundingClientRect()
      const name = crowded?.closest('tr')?.querySelector('.event-races__name')?.getBoundingClientRect()
      const table = document.querySelector('.table--races')?.getBoundingClientRect()

      return {
        box: box === undefined ? null : { left: box.left, right: box.right },
        count: faces.length,
        lines: new Set(faces.map((one) => Math.round(one.top))).size,
        smallest: Math.min(...faces.map((one) => Math.min(one.width, one.height))),
        listWidth: crowded?.getBoundingClientRect().width ?? 0,
        left: Math.min(...faces.map((one) => one.left)),
        right: Math.max(...faces.map((one) => one.right)),
        cell: cell === undefined ? null : { top: cell.top, bottom: cell.bottom, left: cell.left },
        name: name === undefined ? null : { top: name.top, bottom: name.bottom, right: name.right },
        tableRight: table?.right ?? null,
        switches: document.querySelectorAll('button[aria-pressed]').length,
      }
    })

    if (seen.box === null || seen.count === 0 || seen.cell === null || seen.name === null || seen.tableRight === null) {
      throw notMeasured(`the race table drew ${String(seen.count)} circles in a box of ${JSON.stringify(seen.box)}`)
    }

    /* The break is in `em`, so at 200% text it moves to twice the width and a 1280px screen draws blocks. */
    const tableShape = at.width >= (THE_TABLE_SHAPE * at.text) / 100

    expect(seen.count, 'every one of the thirty is drawn').toBe(30)
    expect(seen.lines, 'thirty circles stand on one line, so they did not wrap').toBeGreaterThan(1)
    expect(seen.smallest, 'a circle is smaller than the 24px a target owes').toBeGreaterThanOrEqual(24)
    expect(seen.left, 'a circle stands left of the box of the table').toBeGreaterThanOrEqual(seen.box.left - SLACK)

    /* WHAT THIS DOES NOT HOLD, and it is the table's own boundary and not this column's: at 200% text in the
       table shape the figures' floors alone are wider than the box (`Profile.css`, „at 200% text a member's
       table is wider than its box … inside the box and with the page still, which PDL P24 allows"), so the
       column of who is going has no room left and its circles stand past the box inside the table's own scroll
       box. The page itself does not move, which is asked below of every width. */
    if (!(tableShape && at.text === 200)) {
      /* Room for at least two circles side by side, or the column was squeezed to nothing. */
      expect(seen.listWidth, 'the circles have no room in their cell').toBeGreaterThanOrEqual(2 * seen.smallest)
      expect(seen.right, 'a circle stands right of the box of the table').toBeLessThanOrEqual(seen.box.right + SLACK)
      expect(seen.tableRight, 'the table runs past its box').toBeLessThanOrEqual(seen.box.right + SLACK)
    }

    if (tableShape) {
      /* In the same row: the cell of who is going is level with the name of its race and right of it. */
      expect(seen.cell.top, 'who is going does not stand in the row of its race').toBeLessThan(seen.name.bottom)
      expect(seen.cell.bottom, 'who is going does not stand in the row of its race').toBeGreaterThan(seen.name.top)
      expect(seen.cell.left, 'who is going stands left of the name of its race').toBeGreaterThanOrEqual(seen.name.right - SLACK)
    } else {
      /* Under it: the cell starts below the name of its race. */
      expect(seen.cell.top, 'who is going does not stand under its race').toBeGreaterThanOrEqual(seen.name.bottom - SLACK)
    }
    /* One switch per race still ahead, and the event has two. */
    expect(seen.switches).toBe(2)
    expect(probe.sideways).toBe(0)
  })

  test(`the tile of the calendar carries the number of members going inside its own day, ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, '/sr/kalendar?mesec=2027-04', '.chip__going', ANSWERS)

    const seen = await page.evaluate(() => {
      const number = [...document.querySelectorAll('.chip__going')].find((one) => one.getBoundingClientRect().width > 0)
      const chip = number?.closest('.chip')?.getBoundingClientRect()
      const drawn = number?.getBoundingClientRect()

      return {
        text: number?.querySelector('[aria-hidden="true"]')?.textContent ?? null,
        inside: chip !== undefined && drawn !== undefined && drawn.left >= chip.left - 0.5 && drawn.right <= chip.right + 0.5,
      }
    })

    if (seen.text === null) {
      throw notMeasured('no tile drew the number of members going')
    }

    /* Thirty on the long race and three of them on the short one: thirty different members. */
    expect(seen.text).toBe('30')
    expect(seen.inside, 'the number stands outside its tile').toBe(true)
    expect(probe.sideways).toBe(0)
  })
}
