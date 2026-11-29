import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE QUEUE OF RESULTS AS THE OWNER APPROVED IT (28.11.2026, „Odobravam ekrane", draft `02-rezultati`), ASKED OF
 * CHROME, because jsdom lays nothing out:
 *
 * - **from 1000px one row of about 40px** (the draft, „red 40 px"), the name of the member whole and never broken
 *   inside a word (O6: „ime se ne skraćuje"; PDL, 20.10.2026: „Imena i nazivi trka se nikad ne lome usred reči"),
 *   the words and the buttons on one centre, and the dots taking what follows the race's name before the name;
 * - **below it the row of a telephone** (O3: „radnje ostaju vidljive u redu, red oko 96 px"): the buttons under
 *   the words where both do not fit and beside them where they do, and the line under the name cut in the race
 *   and never in the day;
 * - **the table never wider than its box at 360, 768, 1000 and 1280** (PDL 28.11.2026: the box slid at 360, 398 in
 *   328), nor the page sideways, at the ordinary text and at 200%;
 * - **and the roles of a table kept** where its rows are laid out as boxes, read off Chrome's own tree.
 *
 * The heights and the rows in the first screen are written to the report of each case (`annotations`), because
 * the PR states them.
 */

const NAMES = [
  'Vladan Đurišić',
  'Relja Momčilović',
  'Anđelija Vukotić',
  'Konstantin Karađorđević-Obrenović',
  'Bogoljub Nikolajević',
  'Ivona Stamenkovska',
  'Strahinja Vukićević',
  'Ognjen Perišić',
  'Milica Bogdanović',
  'Miloje Stanojlović',
  'Ana Hadživukašinović',
  'Aleksandra Konstantinović',
  'Konstantin Hadžiantonović',
  'Radoslav Milovanović',
]

const RACES = [
  '10K Belgrade',
  '5K@ADA Virtual Challenge',
  'Avala Trail 2023',
  'Barcelona marathon',
  'Beljanica trail',
  'Beogradski maraton',
  'Beogradski maraton',
  'Beogradski polumaraton',
  'Bokeški maraton',
  'Čačanski polumaraton',
  'Dunavske čarolije',
  'Fruškogorski maraton',
  'Ivanjica trail',
  'Južni pripravnički FG maraton',
]

const RUNS = NAMES.map((who, at) => ({
  queue: 'results',
  id: 950 + at,
  subjectId: '',
  who,
  memberNumber: String(at + 1).padStart(6, '0'),
  subject: RACES[at] ?? '',
  kind: at === 4 ? 'correction' : '',
  date: `2027-0${String((at % 8) + 1)}-1${String(at % 9)}`,
  raceId: 100 + at,
  raceDate: `2027-0${String((at % 9) + 1)}-0${String((at % 8) + 1)}`,
  raceKind: 'length',
  distanceKm: [10, 5, 21.1, 42.2][at % 4],
  ascentM: 17 + at * 23,
  descentM: 17 + at * 21,
  seconds: 3300 + at * 977,
  link: at % 2 === 0 ? 'https://primer.rs/rezultati' : '',
  body: at % 2 === 1 ? 'Startni broj 412, rezultat sa sata' : '',
  city: '',
  country: '',
  photoId: null,
  crop: null,
  rating: { organisation: 0, value: 0, ambience: 0 },
  eventId: null,
  eventName: null,
  eventKind: null,
}))

/** One run whose race and words are far longer than any column: the dots have something to take. */
const LONG = {
  ...RUNS[0],
  id: 999,
  memberNumber: '000099',
  who: 'Ana Anić',
  subject: 'Međunarodni polumaraton kroz Košutnjak, Topčider i Adu Ciganliju',
  link: 'https://primer.rs/rezultati',
  body: 'Sat je pokazivao 1:30:00 na cilju, zvanična lista još nije objavljena, a startni broj je 4123',
}

const ANSWERS: Answers = {
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/competitors': [],
  '/api/teams': [],
  '/api/races': [],
  '/api/events': [],
  '/api/verification': RUNS,
}

const WITH_THE_LONG: Answers = { ...ANSWERS, '/api/verification': [LONG, ...RUNS] }

const PATH = '/sr/administracija/verifikacija/rezultati'

/** What the table, its box and its rows take up. */
const measured = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('.table-scroll')
    const rows = [...document.querySelectorAll<HTMLElement>('.review-table tbody tr')]

    if (box === null || rows.length === 0) {
      throw new Error('the queue of results is not on the page')
    }

    const heights = rows.map((one) => one.getBoundingClientRect().height).sort((a, b) => a - b)
    /* A word broken inside itself is a word whose letters stand on two lines. */
    const broken: string[] = []

    for (const name of document.querySelectorAll('.review-table .review__who')) {
      const walk = document.createTreeWalker(name, NodeFilter.SHOW_TEXT)

      for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
        for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
          const range = document.createRange()

          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)

          if (new Set([...range.getClientRects()].map((one) => Math.round(one.top / 4))).size > 1) {
            broken.push(word[0])
          }
        }
      }
    }

    /* A name cut with dots or clipped: wider inside than the box that shows it. */
    const cut = [...document.querySelectorAll<HTMLElement>('.review-table td.review-table__member')]
      .filter((one) => one.scrollWidth > one.clientWidth + 0.5)
      .map((one) => one.textContent ?? '')

    return {
      inside: box.scrollWidth,
      outside: box.clientWidth,
      heights,
      median: heights[Math.floor(heights.length / 2)] ?? 0,
      tallest: heights[heights.length - 1] ?? 0,
      /* Rows whose bottom edge is in the window without a scroll. */
      firstScreen: rows.filter((one) => one.getBoundingClientRect().bottom <= innerHeight).length,
      firstRowTop: rows[0]?.getBoundingClientRect().top ?? 0,
      broken,
      cut,
    }
  })

const WIDTHS: At[] = [
  { width: 360, text: 100, height: 740 },
  { width: 768, text: 100, height: 1024 },
  { width: 1000, text: 100, height: 800 },
  { width: 1280, text: 100, height: 800 },
  { width: 360, text: 200, height: 740 },
  { width: 1280, text: 200, height: 800 },
]

for (const at of WIDTHS) {
  test(`the queue of results fits its box and holds every name whole, at ${label(at)}`, async ({ open }, info) => {
    const { page, probe } = await open(at, PATH, '.review-table tbody tr', ANSWERS)
    const seen = await measured(page)

    info.annotations.push({
      type: 'measured',
      description: `${label(at)}: row median ${seen.median.toFixed(1)} (${(seen.heights[0] ?? 0).toFixed(1)}-${seen.tallest.toFixed(1)}), first row at ${seen.firstRowTop.toFixed(0)}, ${String(seen.firstScreen)} rows in the first screen, box ${String(seen.inside)}/${String(seen.outside)}`,
    })

    expect(probe.sideways).toBe(0)
    expect(probe.widened).toBe(0)
    expect(seen.broken).toEqual([])
    /* At 200% the table may scroll inside its box rather than lose a name (PDL P24, 12.08.2026); at the ordinary
       text it may not. */
    if (at.text === 100) {
      expect(seen.inside, JSON.stringify(seen)).toBeLessThanOrEqual(seen.outside)
      expect(seen.cut).toEqual([])
    }

    if (at.text === 100 && at.width >= 1000) {
      /* One row of about 40px. */
      expect(seen.tallest, JSON.stringify(seen.heights)).toBeLessThanOrEqual(42)
    }

    if (at.text === 100 && at.width === 1280) {
      expect(seen.firstScreen).toBeGreaterThanOrEqual(12)
    }

    if (at.text === 100 && at.width === 360) {
      /* About 96px, and the climb, the fall and the day it was sent on a line of their own (ReviewQueue.tsx). */
      expect(seen.tallest, JSON.stringify(seen.heights)).toBeLessThanOrEqual(120)
      expect(seen.firstScreen, JSON.stringify(seen)).toBeGreaterThanOrEqual(4)
    }
  })
}

for (const at of [WIDTHS[2], WIDTHS[3]].flatMap((one) => (one === undefined ? [] : [one]))) {
  test(`the words and the buttons of a row share one centre, and the dots take what follows the race first, at ${label(at)}`, async ({
    open,
  }) => {
    const { page } = await open(at, PATH, '.review-table tbody tr', WITH_THE_LONG)

    const seen = await page.evaluate(() => {
      const rows = [...document.querySelectorAll<HTMLElement>('.review-table tbody tr')]
      const off = rows.map((row) => {
        const name = row.querySelector('.review__who')?.getBoundingClientRect()
        const buttons = row.querySelector('.review__decide')?.getBoundingClientRect()

        return name === undefined || buttons === undefined
          ? Number.POSITIVE_INFINITY
          : Math.abs(name.top + name.height / 2 - (buttons.top + buttons.height / 2))
      })
      const first = rows[0]
      const name = first?.querySelector<HTMLElement>('.review-table__name')
      const rest = first?.querySelector<HTMLElement>('.review-table__rest')

      if (name === null || name === undefined || rest === null || rest === undefined) {
        throw new Error('the race of the long run is not in two parts')
      }

      const box = document.querySelector('.table-scroll')

      return {
        inside: box?.scrollWidth ?? 0,
        outside: box?.clientWidth ?? 0,
        off: Math.max(...off),
        nameCut: name.scrollWidth > name.clientWidth + 0.5,
        restCut: rest.scrollWidth > rest.clientWidth + 0.5,
        restShown: rest.clientWidth,
        title: first?.querySelectorAll('td')[2]?.getAttribute('title') ?? '',
      }
    })

    expect(seen.off).toBeLessThanOrEqual(1.5)
    /* And a race longer than its column is cut and never makes the table wider than its box: the name of the race
       asks its column for nothing (`ReviewQueue.css`). */
    expect(seen.inside, JSON.stringify(seen)).toBeLessThanOrEqual(seen.outside)
    /* What follows the name is cut, and cut first: while any of it shows, the name is whole. */
    expect(seen.restCut).toBe(true)
    expect(seen.nameCut && seen.restShown > 0).toBe(false)
    expect(seen.title).toContain('Sat je pokazivao 1:30:00 na cilju')
  })
}

test('on a telephone the line under the name is cut in the race and never in the day, and the buttons go under the words', async ({
  open,
}) => {
  const { page } = await open({ width: 360, text: 100, height: 740 }, PATH, '.review-table tbody tr', WITH_THE_LONG)

  const seen = await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('.review-table tbody tr')
    const line = row?.querySelector<HTMLElement>('.review-table__line')
    const member = row?.querySelector('td.review-table__member')?.getBoundingClientRect()
    const act = row?.querySelector('td.review-table__act')?.getBoundingClientRect()

    if (line === null || line === undefined || member === undefined || act === undefined) {
      throw new Error('the row of a telephone is not drawn')
    }

    /* The last text before the race is the day: its right edge inside the line. */
    const texts: Text[] = []
    const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)

    for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
      if (node instanceof Text) {
        texts.push(node)
      }
    }

    const race = texts[texts.length - 1]
    const day = texts[texts.length - 3]
    const edge = (node: Text | undefined) => {
      const range = document.createRange()

      range.selectNodeContents(node ?? line)

      return range.getBoundingClientRect().right
    }

    return {
      cut: line.scrollWidth > line.clientWidth + 0.5,
      dayRight: edge(day),
      raceRight: edge(race),
      lineRight: line.getBoundingClientRect().right,
      day: day?.textContent ?? '',
      under: act.top >= member.bottom - 0.5,
    }
  })

  expect(seen.cut).toBe(true)
  expect(seen.day).toMatch(/\d\.\s\d+\.\s2027\./u)
  expect(seen.dayRight, JSON.stringify(seen)).toBeLessThanOrEqual(seen.lineRight + 0.5)
  expect(seen.raceRight).toBeGreaterThan(seen.lineRight)
  expect(seen.under).toBe(true)
})

test('at 768 the buttons stand beside the words where both fit', async ({ open }) => {
  const { page } = await open({ width: 768, text: 100, height: 1024 }, PATH, '.review-table tbody tr', ANSWERS)

  const beside = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.review-table tbody tr')].map((row) => {
      const member = row.querySelector('td.review-table__member')?.getBoundingClientRect()
      const act = row.querySelector('td.review-table__act')?.getBoundingClientRect()

      return member !== undefined && act !== undefined && act.top < member.bottom && act.left >= member.right - 0.5
    }),
  )

  expect(beside.every(Boolean)).toBe(true)
})

test('the arrow opens the race of a row on a telephone, and the page still does not move sideways', async ({ open }) => {
  const { page, probe } = await open({ width: 360, text: 100, height: 740 }, PATH, '.review-table tbody tr', WITH_THE_LONG)

  await page.locator('.review-table tbody tr').first().getByRole('button', { name: /^Prikaži: / }).click()

  const seen = await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('.review-table tbody tr')
    const race = row?.querySelector<HTMLElement>('.review-table__trk')
    const box = document.querySelector('.table-scroll')

    return {
      shown: (race?.getBoundingClientRect().height ?? 0) > 0,
      height: row?.getBoundingClientRect().height ?? 0,
      inside: box?.scrollWidth ?? 0,
      outside: box?.clientWidth ?? 0,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })

  expect(seen.shown).toBe(true)
  expect(seen.inside).toBeLessThanOrEqual(seen.outside)
  expect(Math.max(0, seen.sideways)).toBe(0)
  expect(probe.sideways).toBe(0)
})

for (const width of [360, 1280]) {
  test(`Chrome keeps the roles of a table, at ${String(width)}px`, async ({ open }) => {
    const { page } = await open({ width, text: 100, height: 800 }, PATH, '.review-table tbody tr', ANSWERS)
    const devtools = await page.context().newCDPSession(page)
    const { nodes } = await devtools.send('Accessibility.getFullAXTree')
    const roles = nodes.filter((one) => one.ignored !== true).map((one) => String(one.role?.value ?? ''))
    const count = (role: string) => roles.filter((one) => one === role).length

    const wide = width >= 1000

    expect(count('table')).toBe(1)
    /* Fourteen runs, and the head where it is drawn. */
    expect(count('row')).toBe(wide ? 15 : 14)
    /* Nine cells to a row on a desktop. On a telephone the two the row draws, the member and the buttons, and
       NO head over them: nine heads over two cells would name the buttons by the head of the second column. */
    expect(count('cell')).toBe(14 * (wide ? 9 : 2))
    expect(count('columnheader')).toBe(wide ? 9 : 0)
  })
}

/* A NAME OF ONE LONG WORD, at a width where the buttons would just fit beside eleven rem of words: the words of a
   row are never narrower than their longest word, so the buttons go under the name rather than the name running
   under the buttons (the approved draft: „Tekst nikad uži od svoje najduže reči"). */
test('a name of one long word sends the buttons under it rather than running under them, at 440px', async ({ open }) => {
  const WORD = 'Hadživukašinovićkonstantinović'
  const { page, probe } = await open({ width: 440, text: 100, height: 800 }, PATH, '.review-table tbody tr', {
    ...ANSWERS,
    '/api/verification': [{ ...RUNS[1], id: 998, memberNumber: '000098', who: WORD }],
  })

  const seen = await page.evaluate(() => {
    const row = document.querySelector<HTMLElement>('.review-table tbody tr')
    const name = row?.querySelector('.review__who')?.getBoundingClientRect()
    const act = row?.querySelector('.review__decide')?.getBoundingClientRect()

    if (name === undefined || act === undefined) {
      throw new Error('the row is not drawn')
    }

    return { name: [name.left, name.right, name.top, name.bottom], act: [act.left, act.right, act.top, act.bottom] }
  })
  const [, nameRight = 0, , nameBottom = 0] = seen.name
  const [actLeft = 0, , actTop = 0] = seen.act

  expect(nameRight <= actLeft + 0.5 || actTop >= nameBottom - 0.5, JSON.stringify(seen)).toBe(true)
  expect(probe.sideways).toBe(0)
})
