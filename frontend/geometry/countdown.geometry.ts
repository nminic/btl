import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/*
 * THE COUNTDOWN IN THE HEAD OF AN EVENT (owner, 27.12.2026: „pozicija dana i tački u vremenu ne sme da mrda levo desno").
 *
 * 1. **Nothing moves but the figures**: with every figure of the clock changed, the letter after the days, the colons and
 *    the places the figures stand in are on the pixels they were on.
 * 2. **The longest of them, „365 d 23:59:59", fits**, at every width and with letters twice as big: inside the head, over
 *    nothing, and the page does not scroll sideways.
 * 3. **The head keeps its lines**: the name begins where it began beside the days alone, and the figure ends (on a
 *    telephone, begins) on the line the words under it do.
 * 4. **The head does not move when the start comes** and the clock gives its place to the day of the race.
 */

test.use({ theDay: '2027-04-18' })

const SLUG = 'nasa-trka-2027'
const PATH = `/sr/kalendar/${SLUG}`

const answers = (date: string, startsAt: string, kind = 'race'): Answers => ({
  '/api/events': [
    {
      id: 10,
      slug: SLUG,
      name: 'Beogradski polumaraton na savskom keju',
      date,
      city: 'Beograd',
      country: 'RS',
      kind,
      description: '',
      link: 'https://primer.rs',
      copiedFrom: null,
      startTime: '',
      startsAt,
      featured: false,
      highlighted: false,
    },
  ],
  '/api/races': (kind === 'race' ? [1] : []).map((id) => (
    {
      id,
      eventId: 10,
      name: 'Polumaraton',
      renamed: false,
      date,
      kind: 'length',
      limitSeconds: 0,
      startTime: '',
      cutoffSeconds: 0,
      endsAt: '',
      startsAt,
      distanceKm: 21.1,
      ascentM: 14,
      descentM: 14,
      category: 'half',
      dots: ['half'],
    }
  )),
  '/api/results': [],
  '/api/unscored-results': [],
  '/api/competitors': [],
  '/api/comments': [],
  '/api/frozen-seasons': [],
  '/api/attendance': [],
})

/** The page is read at noon by the world's clock, so this is a second short of 366 days. */
const LONGEST = answers('2028-04-18', '2028-04-18T11:59:59Z')

const WIDTHS = [
  { width: 360, text: 100 },
  { width: 560, text: 100 },
  { width: 768, text: 100 },
  /* A desktop is measured with its scrollbar, and the page of a training is short. */
  { width: 1280, text: 100, height: 300 },
  { width: 360, text: 200 },
  { width: 768, text: 200 },
  { width: 1280, text: 200, height: 300 },
] satisfies At[]

/** Puts the clock on another instant and lets the page look at it, as a reader coming back to it does. */
async function at(page: Page, instant: string, shows: string) {
  await page.clock.setFixedTime(new Date(instant))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(page.locator('.event-count:not(.event-count--room)')).toContainText(shows)
}

const boxes = (page: Page) =>
  page.evaluate(() => {
    const figure = document.querySelector('.event-count:not(.event-count--room) .countdown__figure')
    const places = [...(figure?.querySelectorAll('.countdown__digit, .countdown__letter, .countdown__colon') ?? [])]

    return places.map((one) => {
      const box = one.getBoundingClientRect()

      return { what: one.className, left: box.left, right: box.right, top: box.top, letters: Number.parseFloat(getComputedStyle(one).fontSize) }
    })
  })

const head = (page: Page) =>
  page.evaluate(() => {
    const box = (one: string) => {
      const it = document.querySelector(one)?.getBoundingClientRect()

      return it === undefined ? null : { left: it.left, right: it.right, top: it.top, bottom: it.bottom, width: it.width }
    }

    return {
      name: box('.event-head h1'),
      words: box('.event-head__words'),
      head: box('.event-head'),
      figure: box('.event-count:not(.event-count--room) > b'),
      under: box('.event-count:not(.event-count--room) > span:last-child'),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }
  })

const there = <T>(one: T | null, what: string): T => {
  if (one === null) {
    throw notMeasured(`no ${what} on the page`)
  }

  return one
}

for (const width of WIDTHS) {
  test(`nothing moves but the figures, ${label(width)}`, async ({ open }) => {
    const { page } = await open(width, PATH, '.countdown__figure', LONGEST)
    const before = await boxes(page)

    /* Three of the days, a letter, and eight of the clock. */
    expect(before.map((one) => one.what.replace('countdown__', ''))).toEqual([
      ...['digit', 'digit', 'digit', 'letter'],
      ...['digit', 'digit', 'colon', 'digit', 'digit', 'colon', 'digit', 'digit'],
    ])

    for (const [instant, shows] of [
      ['2027-04-19T00:48:48Z', '365d11:11:11'],
      ['2027-10-08T03:55:55Z', '193d08:04:04'],
      ['2028-01-08T23:59:59Z', '100d12:00:00'],
    ] as const) {
      await at(page, instant, shows)

      const after = await boxes(page)

      expect(after.length).toBe(before.length)
      after.forEach((one, place) => {
        const was = there(before[place] ?? null, 'place')

        expect(Math.abs(one.left - was.left), `${shows}, place ${String(place)} (${one.what})`).toBeLessThan(0.02)
        expect(Math.abs(one.right - was.right), `${shows}, place ${String(place)} (${one.what})`).toBeLessThan(0.02)
      })
    }

    /* One width for every figure, which the letters of this machine alone would have given too, so it is asked for. */
    const wide = before.filter((one) => one.what === 'countdown__digit').map((one) => (one.right - one.left) / one.letters)

    expect(Math.max(...wide) - Math.min(...wide)).toBeLessThan(0.01)
    expect(Math.min(...wide)).toBeGreaterThanOrEqual(0.599)
  })

  test(`the longest countdown fits and the head keeps its lines, ${label(width)}`, async ({ open }) => {
    const alone = await open(width, PATH, '.event-count b', answers('2028-04-18', ''))
    const was = await head(alone.page)
    const { page, probe } = await open(width, PATH, '.countdown__figure', LONGEST)

    await expect(page.locator('.countdown__figure')).toHaveText('365d23:59:59')

    const now = await head(page)
    const figure = there(now.figure, 'figure')
    const under = there(now.under, 'words under the figure')
    const words = there(now.words, 'words of the head')
    const room = there(now.head, 'head')
    const name = there(now.name, 'name')

    expect(probe.widened, 'the page grew').toBeLessThanOrEqual(SLACK)
    expect(now.sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0)
    expect(Math.abs(name.left - there(was.name, 'name').left), 'the name moved').toBeLessThanOrEqual(SLACK)
    expect(figure.left).toBeGreaterThanOrEqual(room.left - SLACK)
    expect(figure.right).toBeLessThanOrEqual(room.right + SLACK)

    const beside = figure.top < words.bottom && figure.bottom > words.top

    if (beside) {
      expect(figure.left, 'the figure is over the name').toBeGreaterThanOrEqual(words.right - SLACK)
      expect(Math.abs(figure.right - under.right), 'the figure ends where its words do').toBeLessThanOrEqual(SLACK)
      expect(Math.abs(figure.right - there(was.figure, 'figure').right), 'the line the figure ends on').toBeLessThanOrEqual(SLACK)
    } else {
      expect(figure.top).toBeGreaterThanOrEqual(words.bottom - SLACK)
    }

    for (const one of await boxes(page)) {
      expect(one.left).toBeGreaterThanOrEqual(figure.left - SLACK)
      expect(one.right).toBeLessThanOrEqual(figure.right + SLACK)
    }
  })

  for (const [kind, words] of [['race', 'Danas je dan trke'], ['training', 'Danas je trening']] as const) {
    test(`the head stands still when the start of a ${kind} comes, ${label(width)}`, async ({ open }) => {
      /* A training is never waited for, so what is kept for it is the room of the countdown alone. */
      const { page } = await open(width, PATH, '.event-head:not(.event-head--held) .countdown__figure', answers('2027-04-18', '2027-04-18T12:00:02Z', kind))

      await expect(page.locator('.event-count:not(.event-count--room)')).toContainText('00:00:02')

      const before = there((await head(page)).name, 'name')

      await at(page, '2027-04-18T12:00:02Z', words)
      await expect(page.locator('.event-count:not(.event-count--room)')).not.toContainText(':')

      const after = await head(page)
      const name = there(after.name, 'name')

      expect(Math.abs(name.left - before.left)).toBeLessThanOrEqual(SLACK)
      expect(Math.abs(name.top - before.top)).toBeLessThanOrEqual(SLACK)
      expect(Math.abs(name.width - before.width)).toBeLessThanOrEqual(SLACK)
      expect(after.sideways).toBeLessThanOrEqual(0)
    })
  }
}
