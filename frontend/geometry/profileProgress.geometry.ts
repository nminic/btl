import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE RECORDS, THE STANDING AND THE BARS OF A PROFILE, ASKED OF CHROME at 360, 768 and 1280, and at 360 and 1280
 * with the text at 200% (owner, 25.12.2026, PDL „profil takmičara", over the approved drawing v5).
 *
 * <ol>
 * <li><b>Nothing pushes the page sideways and nothing leaves its card</b>, with places of three digits, with twelve
 * months, and with eighteen years, which is one more than the longest history the portal has.
 * <li><b>A record is one row</b> (owner: „slozi u jedan red... nema razloga da prelazi u dva"), on a telephone as
 * well, at the usual size of the text.
 * <li><b>The standing and the bars stand beside each other on a desk</b>, their titles on one line, and under each
 * other on a tablet and a telephone; with more years than twelve the bars take a row of their own.
 * <li><b>The legend stands to the right of the title at its height</b> where the two fit (owner: „gore desno kao
 * legenda u visini naslova").
 * <li><b>No number of a line lies over another number</b>, and no value of a bar over another.
 * <li><b>The bars are as long as what they stand for</b>: the longest is the highest value and a half of it is half.
 * <li><b>The mark „lični rekord" is drawn once in a row</b>, under the day on a telephone and beside the race elsewhere.
 * <li><b>The ring of focus of the race of a record is drawn whole</b> (WCAG 2.4.7, review of PR 1020), and its name is
 * still cut where it does not fit.
 * </ol>
 */

test.use({ theDay: '2027-12-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))
const HE = '000002'

const run = (id: number, date: string, distanceKm: number, points: number, raceName = `Trka sa dužim imenom ${id}`) => ({
  id,
  memberNumber: HE,
  raceId: id,
  raceName,
  eventName: raceName,
  eventSlug: `trka-${id}`,
  date,
  distanceKm,
  ascentM: 100,
  descentM: 100,
  seconds: 3600 * 3 + id,
  points,
  category: 'short',
  inItsSeason: true,
  inItsStanding: true,
  runner: null,
})

/** A run in every month of 2027 but February, two of them in March: 20 points in January, 40 in March. */
const THE_YEAR = [
  run(1, '2027-01-24', 10, 20),
  run(2, '2027-03-14', 21.1, 25),
  run(3, '2027-03-28', 5, 15),
  ...[4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => run(month, `2027-${String(month).padStart(2, '0')}-10`, 42.2, 30)),
].reverse()

const EIGHTEEN_YEARS = [...THE_YEAR, ...Array.from({ length: 17 }, (_, at) => run(100 + at, `${2026 - at}-05-10`, 12, 1000 + at))]

const standing = {
  records: [
    { distanceKm: 5, result: 3 },
    { distanceKm: 10, result: 1 },
    { distanceKm: 21.1, result: 2 },
    { distanceKm: 42.2, result: 4 },
  ],
  seasons: [
    {
      season: 2027,
      frozen: false,
      category: 'M40-54',
      overallOf: 240,
      categoryOf: 71,
      months: [182, 187, 176, 160, 158, 149, 142, 138, 131, 129, 125, 118].map((overall, at) => ({
        month: at + 1,
        overall,
        category: Math.round(overall / 3),
      })),
    },
  ],
}

const answers = (runs: unknown[]): Answers => ({
  '/api/competitors': JSON.parse(readFileSync(join(MOCK, 'competitors.json'), 'utf-8')),
  '/api/teams': [],
  '/api/pairs': [],
  '/api/results': runs,
  '/api/unscored-results': [],
  '/api/frozen-seasons': [],
  [`/api/competitors/${HE}/standing`]: standing,
})

const measure = (page: Page) =>
  page.evaluate(() => {
    const box = (one: Element) => {
      const { left, right, top, bottom, width, height } = one.getBoundingClientRect()

      return { left, right, top, bottom, width, height }
    }
    const drawn = (one: Element) =>
      one.closest('.progress__heard, .visually-hidden') === null &&
      one.getClientRects().length > 0 &&
      getComputedStyle(one).visibility !== 'hidden'
    const all = (selector: string) => [...document.querySelectorAll(selector)].filter(drawn)
    const cards = all('.progress__card')

    return {
      cards: cards.map(box),
      titles: cards.map((card) => {
        const title = card.querySelector('.profile__card-title')

        return title === null ? null : box(title)
      }),
      /* A name of a race is cut by its own box, so what is under that box is not asked. */
      outside: cards.flatMap((card) => {
        const edge = card.getBoundingClientRect()

        return [...card.querySelectorAll('*')]
          .filter((one) => drawn(one) && one.closest('.records__race a') === null)
          .filter((one) => {
            const own = one.getBoundingClientRect()

            return own.width > 0 && (own.left < edge.left - 0.5 || own.right > edge.right + 0.5 || own.bottom > edge.bottom + 0.5)
          })
          .map((one) => `${one.getAttribute('class') ?? one.tagName} „${(one.textContent ?? '').slice(0, 20)}"`)
      }),
      records: all('.records li').map((row) => [...row.children].filter(drawn).map(box)),
      legend: all('.progress__key').map(box),
      numbers: all('.places__dot b').map((one) => ({ said: one.textContent, ...box(one) })),
      values: all('.bars__value').map((one) => ({ said: one.textContent, ...box(one) })),
      bars: all('.bars__bar').map(box),
      marks: all('.profile__results tbody tr').map((row) => [...row.querySelectorAll('.record-mark')].filter(drawn).map((one) => one.closest('td')?.cellIndex)),
    }
  })

type Named = { said: string | null; left: number; right: number; top: number; bottom: number }

/** The pairs that lie over each other by more than the room of their own line height. */
const over = (all: Named[]): string[] =>
  all.flatMap((one, at) =>
    all.slice(at + 1).flatMap((other) => {
      const across = Math.min(one.right, other.right) - Math.max(one.left, other.left)
      const down = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top)

      return one.said !== '' && other.said !== '' && across > SLACK && down > 3 ? [`${one.said} over ${other.said}`] : []
    }),
  )

const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
  { width: 360, text: 200 },
  { width: 1280, text: 200 },
]

for (const at of SCREENS) {
  for (const [name, runs, query, years] of [
    ['twelve months', THE_YEAR, '?sezona=2027', false],
    ['eighteen years', EIGHTEEN_YEARS, '', true],
  ] as const) {
    test(`the records, the standing and the bars of ${name} keep to their cards at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, `/sr/takmicar/${HE}${query}`, '.bars', answers([...runs]))
      const seen = await measure(page)
      const [records, places, bars] = seen.cards

      if (records === undefined || places === undefined || bars === undefined) {
        throw notMeasured(`${String(seen.cards.length)} cards are drawn and not three`)
      }

      expect(probe.sideways, 'the page is pushed sideways').toBe(0)
      expect(probe.widened, 'the page grew').toBe(0)
      expect(seen.outside, 'something leaves its card').toEqual([])
      expect(seen.numbers.length, 'no number of the lines was measured').toBeGreaterThan(1)
      expect(over(seen.numbers), 'numbers of the lines lie over each other').toEqual([])
      expect(over(seen.values), 'values of the bars lie over each other').toEqual([])

      /* One mark in each of the four rows that are records, and none in the others. */
      const phone = at.width === 360

      expect(seen.marks.filter((row) => row.length > 0)).toEqual([[phone ? 0 : 1], [phone ? 0 : 1], [phone ? 0 : 1], [phone ? 0 : 1]])

      if (at.text === 100) {
        expect(seen.records).toHaveLength(4)

        for (const row of seen.records) {
          const middles = row.map((one) => (one.top + one.bottom) / 2)

          expect(row.length, 'a record is a length, a time, a race and a day').toBe(4)
          expect(Math.max(...middles) - Math.min(...middles), 'a record takes a second line').toBeLessThan(4)
        }
      }

      const beside = at.width === 1280 && at.text === 100 && !years

      expect(Math.abs(places.top - bars.top) <= SLACK, 'the standing and the bars beside each other').toBe(beside)

      if (beside) {
        expect(Math.abs((seen.titles[1]?.top ?? 0) - (seen.titles[2]?.top ?? 999)), 'their titles are not on one line').toBeLessThanOrEqual(SLACK)
      }

      if (at.width >= 768 && at.text === 100) {
        const title = seen.titles[1]
        const legend = seen.legend[0]

        if (title === null || title === undefined || legend === undefined) {
          throw notMeasured('the standing has no title or no legend')
        }

        expect(Math.abs((title.top + title.bottom) / 2 - (legend.top + legend.bottom) / 2), 'the legend is not at the height of the title').toBeLessThan(2)
        expect(legend.left, 'the legend is not to the right of the title').toBeGreaterThan(title.right)
      }

      /* THE LENGTH OF A BAR IS WHAT IT STANDS FOR: January is 20 points and March 40, and a bar lies on a telephone
         and stands elsewhere. */
      if (!years) {
        const lies = seen.bars.every((one) => Math.abs(one.left - (seen.bars[0]?.left ?? 0)) <= SLACK)
        const long = seen.bars.map((one) => (lies ? one.width : one.height))

        expect(lies, 'the bars lie in a narrow card and stand in a wide one').toBe(phone)
        expect(Math.max(...long)).toBeCloseTo(long[1] ?? 0, 1)
        expect((long[0] ?? 0) / (long[1] ?? 1)).toBeCloseTo(0.5, 1)
      }
    })
  }
}

for (const at of SCREENS) {
  test(`the ring of focus of the race of a record is not clipped at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/takmicar/${HE}?sezona=2027`, '.bars', answers(THE_YEAR))

    await page.keyboard.press('Tab')

    const seen = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.records__race a')].map((link) => {
        link.focus()

        const style = getComputedStyle(link)
        const ringWidth = Number.parseFloat(style.outlineWidth)
        const grow = ringWidth + Number.parseFloat(style.outlineOffset)
        const box = link.getBoundingClientRect()
        const row = link.closest('li')
        let cut = 0

        for (let up = link.parentElement; up !== null && up !== document.documentElement; up = up.parentElement) {
          const own = getComputedStyle(up)

          if (own.overflowX !== 'visible' || own.overflowY !== 'visible') {
            const clip = up.getBoundingClientRect()

            cut = Math.max(cut, clip.left - box.left + grow, box.right + grow - clip.right, clip.top - box.top + grow, box.bottom + grow - clip.bottom)
          }
        }

        const over = [...(row?.children ?? [])].filter((one) => !one.contains(link) && one.getClientRects().length > 0).filter((one) => {
          const other = one.getBoundingClientRect()

          return Math.min(other.right, box.right) - Math.max(other.left, box.left) > 0.5 && Math.min(other.bottom, box.bottom) - Math.max(other.top, box.top) > 0.5
        })

        return { ringWidth, cut, over: over.length, shortened: link.scrollWidth > link.clientWidth, focused: document.activeElement === link }
      }),
    )

    expect(seen, 'no race of a record was measured').toHaveLength(4)

    for (const one of seen) {
      expect(one.focused).toBe(true)
      expect(one.ringWidth, 'the race has no ring of focus').toBeGreaterThan(0)
      expect(one.cut, 'the ring of focus is clipped').toBeLessThanOrEqual(SLACK)
      expect(one.over, 'the name lies over another part of its row').toBe(0)
    }

    if (at.width === 360 && at.text === 100) {
      expect(seen.some((one) => one.shortened), 'no name is long enough to be cut').toBe(true)
    }
  })
}
