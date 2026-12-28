import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, answer, label, test } from './support/harness.ts'
import type { At } from './support/harness.ts'
import { visitsOf } from './support/visits.ts'

/**
 * THE SCREEN „POSETE” OF THE ADMINISTRATION (PDL, 27.12.2026, „Statistika poseta se pravi po predlogu”), measured in Chrome
 * over the built portal: nothing sideways and nothing past the edge of its card, the six numbers two in a row on a telephone
 * and three from there up, the two stacks side by side on a big screen, a bar never wider than 24 pixels, no word of a chart
 * over another or outside it, and the box over a bar inside the chart at every bar.
 *
 * With `BTL_VISITS_PICTURES` set to a folder, the screen is photographed into it, to be put beside the drawing.
 */

test.use({ theDay: '2027-03-17' })

const PICTURES = process.env.BTL_VISITS_PICTURES
const SINCE = '2027-01-20'
const READY = '.visit-count__heat'
const MONTH = { from: '2027-02-16', to: '2027-03-17', since: SINCE }

const answers = (visits: object) => ({ '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' }, '/api/visits': visits })

async function picture(page: Page, name: string): Promise<void> {
  if (PICTURES !== undefined) {
    mkdirSync(PICTURES, { recursive: true })
    await page.screenshot({ path: join(PICTURES, `${name}.png`), fullPage: true })
  }
}

/** Where everything of the screen stands. */
const boxes = (page: Page) =>
  page.evaluate(() => {
    const box = (one: Element) => {
      const { left, right, top, bottom, width, height } = one.getBoundingClientRect()

      return { left, right, top, bottom, width, height }
    }
    const past: string[] = []
    const cards = [...document.querySelectorAll('.visit-count__card')]

    for (const card of cards) {
      const edge = box(card)

      for (const one of card.querySelectorAll('*')) {
        const at = box(one)
        /* What scrolls in a box of its own is held by that box. */
        const scrolled = one.closest('.table-scroll') !== null && !one.classList.contains('table-scroll')

        if (!scrolled && at.width > 1 && (at.left < edge.left - 0.5 || at.right > edge.right + 0.5)) {
          past.push(`${one.tagName} ${one.textContent.slice(0, 40)}`)
        }
      }
    }

    const charts = [...document.querySelectorAll('.visits-chart')].map((chart) => ({
      at: box(chart),
      words: [...chart.querySelectorAll('svg text')].map((one) => ({ word: one.textContent, ...box(one) })),
      bars: [...chart.querySelectorAll('.visits-chart__quiet, .visits-chart__marked')].map((one) => box(one).width),
    }))

    /* A number of the squares of the week that does not fit its square lies over its neighbour. */
    const spilled = [...document.querySelectorAll('.visit-count__heat th, .visit-count__heat td')].flatMap((cell) => {
      const words = document.createRange()

      words.selectNodeContents(cell)

      const [its, of] = [words.getBoundingClientRect(), box(cell)]
      const shown = !(cell.firstElementChild?.classList.contains('visually-hidden') ?? false)

      return shown && (its.left < of.left - 0.5 || its.right > of.right + 0.5) ? [cell.textContent] : []
    })

    /* The hours over the squares of the week: on how many lines each stands, and the room between the words of two. */
    const hours = [...document.querySelectorAll('.visit-count__heat thead th')].slice(1).map((cell) => {
      const words = document.createRange()

      words.selectNodeContents(cell)

      const rects = [...words.getClientRects()]

      return { lines: new Set(rects.map((one) => Math.round(one.top))).size, left: Math.min(...rects.map((one) => one.left)), right: Math.max(...rects.map((one) => one.right)) }
    })

    return {
      spilled,
      hours,
      lead: document.querySelector('.visit-count__lead')?.getBoundingClientRect().bottom,
      past,
      charts,
      /* A number, or the name of a post, that stands on more lines than its words ask for. */
      broken: [...document.querySelectorAll('.visit-count__tile strong')].filter((one) => box(one).height > 2 * parseFloat(getComputedStyle(one).fontSize)).map((one) => one.textContent),
      names: [...document.querySelectorAll('.visit-count__name')].map((one) => box(one).width / parseFloat(getComputedStyle(one).fontSize)),
      tiles: [...document.querySelectorAll('.visit-count__tile')].map(box),
      stacks: [...document.querySelectorAll('.visit-count__stack')].map(box),
      scrolling: [...document.querySelectorAll('.visit-count__card .table-scroll')]
        .filter((one) => one.closest('details') === null && one.scrollWidth > one.clientWidth + 1)
        .map((one) => one.textContent.slice(0, 60)),
    }
  })

/** The words of a chart that lie over another word of it, or stand outside it. */
function wrongWords(seen: Awaited<ReturnType<typeof boxes>>): string[] {
  return seen.charts.flatMap(({ at, words }) => [
    ...words
      .filter((one) => one.left < at.left - SLACK || one.right > at.right + SLACK || one.top < at.top - SLACK || one.bottom > at.bottom + SLACK)
      .map((one) => `${one.word} stands outside, by ${Math.min(one.left - at.left, at.right - one.right, one.top - at.top, at.bottom - one.bottom).toFixed(1)}`),
    ...words.flatMap((one, i) =>
      words
        .slice(i + 1)
        .filter((other) => one.left < other.right && other.left < one.right && one.top + 2 < other.bottom && other.top + 2 < one.bottom)
        .map((other) => `${one.word} lies over ${other.word}`),
    ),
  ])
}

const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
  { width: 1280, text: 200 },
]

for (const at of SCREENS) {
  for (const locale of ['sr', 'en']) {
    test(`everything stands inside its card at ${label(at)}, in ${locale}`, async ({ open }) => {
      const { page, probe } = await open(at, `/${locale}/administracija/posete`, READY, answers(visitsOf(MONTH)))
      const seen = await boxes(page)
      /* The width in letters, which is what the breakpoints of the screen are written in. */
      const letters = at.width / ((16 * at.text) / 100)

      expect(probe, 'the page is pushed sideways').toEqual({ widened: 0, sideways: 0 })
      expect(seen.past, 'something runs past the edge of its card').toEqual([])
      expect(wrongWords(seen)).toEqual([])
      expect(seen.spilled, 'numbers of the week lie over one another').toEqual([])
      expect(seen.hours).toHaveLength(8)
      expect(
        Math.min(...seen.hours.slice(1).map((one, i) => one.left - (seen.hours[i]?.right ?? 0))),
        'the hours of two columns read as one',
      ).toBeGreaterThanOrEqual(4)

      if (at.text === 100) {
        expect(seen.hours.map((one) => one.lines), 'an hour is broken over two lines').toEqual(seen.hours.map(() => 1))
      }

      if (at.text === 100) {
        expect(seen.scrolling, 'a table is wider than its card').toEqual([])
      }

      expect(seen.lead, 'the days stand over the numbers').toBeLessThanOrEqual(seen.tiles[0]?.top ?? 0)
      expect(seen.tiles).toHaveLength(6)
      expect(seen.broken, 'a number is broken over two lines').toEqual([])
      expect(Math.min(...seen.names), 'the name of a post is a column of letters').toBeGreaterThan(5)
      expect(seen.tiles.filter((one) => one.top === seen.tiles[0]?.top), 'numbers in the first row').toHaveLength(letters < 15 ? 1 : letters < 35 ? 2 : 3)

      const [wide, narrow] = seen.stacks

      expect(wide !== undefined && narrow !== undefined && wide.top === narrow.top, 'the two stacks stand side by side').toBe(letters >= 62.5)

      expect(seen.charts).toHaveLength(2)

      for (const { bars } of seen.charts) {
        expect(bars.length).toBeGreaterThan(30)
        expect(Math.min(...bars)).toBeGreaterThanOrEqual(3 - SLACK)
        expect(Math.max(...bars)).toBeLessThanOrEqual(24 + SLACK)
      }

      await picture(page, `posete-${at.width}-${at.text}-${locale}`)
    })
  }
}

for (const at of SCREENS) {
  test(`the box over a bar stays inside the chart at every bar, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/posete', READY, answers(visitsOf(MONTH)))
    const chart = page.locator('.visits-chart').first()
    const outside: string[] = []

    await chart.focus()

    for (let step = 0; step < 30; step += 1) {
      await page.keyboard.press('ArrowLeft')

      outside.push(
        ...(await chart.evaluate((whole) => {
          const box = whole.querySelector('.visits-chart__box')
          const [its, all] = [box?.getBoundingClientRect(), whole.getBoundingClientRect()]

          return its !== undefined && its.left >= all.left - 0.5 && its.right <= all.right + 0.5 ? [] : [String(box?.textContent)]
        })),
      )

      if (step === 3) {
        await picture(page, `posete-${at.width}-${at.text}-stubic`)
      }
    }

    expect(outside).toEqual([])
    await expect(chart.locator('.visits-chart__box-title'), 'the arrows went to the first day').toHaveText('utorak, 16. februara')
  })
}

for (const text of [100, 200] as const) {
  for (const [which, period] of [
    ['first', { from: '2027-02-18', to: '2027-03-17' }],
    ['last', { from: '2027-01-20', to: '2027-02-18' }],
  ] as const) {
    test(`the number over the ${which} bar, the tallest, stays inside the chart, at 360px, text ${text}%`, async ({ open }) => {
      const { page } = await open({ width: 360, text }, '/sr/administracija/posete', READY, answers(visitsOf({ ...period, since: SINCE })))

      expect(wrongWords(await boxes(page))).toEqual([])
    })
  }
}

for (const locale of ['sr', 'en']) {
  for (const times of [1, 40]) {
    /* The letters of the reader's own system are not those of this machine: on Linux the table of the posts stood out of its card
       by the width of a few letters while it had room to spare here (CI, 27.12.2026). Arial has the widths Linux draws with. */
    test(`the tables fit in wider letters as well, on a telephone, in ${locale}, times ${String(times)}`, async ({ open }) => {
      const { page } = await open({ width: 360, text: 100 }, `/${locale}/administracija/posete`, READY, answers(visitsOf({ ...MONTH, times })))

      await page.addStyleTag({ content: '* { font-family: Arial, "Liberation Sans" !important }' })

      const seen = await boxes(page)

      expect(seen.scrolling).toEqual([])
      expect(seen.past).toEqual([])
    })
  }
}

test('numbers in the thousands stay in their places on a telephone', async ({ open }) => {
  const { page, probe } = await open({ width: 360, text: 100 }, '/sr/administracija/posete', READY, answers(visitsOf({ ...MONTH, times: 40 })))
  const seen = await boxes(page)

  expect(probe).toEqual({ widened: 0, sideways: 0 })
  expect(seen.past).toEqual([])
  expect(seen.scrolling).toEqual([])
  expect(wrongWords(seen)).toEqual([])
  await picture(page, 'posete-360-hiljade')
})

for (const width of [360, 1280]) {
  test(`the season is drawn by week from the first counted day, at ${width}px`, async ({ open }) => {
    const { page } = await open({ width, text: 100 }, '/sr/administracija/posete', READY, answers(visitsOf(MONTH)))

    await page.route('**/api/visits?*', (route) => {
      const asked = new URL(route.request().url()).searchParams

      return route.fulfill({ json: visitsOf({ from: asked.get('from') ?? '', to: asked.get('to') ?? '', since: SINCE }) })
    })
    await page.getByRole('button', { name: 'Sezona' }).click()
    await page.getByRole('heading', { name: 'Posete po nedeljama' }).waitFor()

    const seen = await boxes(page)

    expect(seen.past).toEqual([])
    expect(wrongWords(seen)).toEqual([])
    await expect(page.locator('.visits-chart').first().locator('.visits-chart__bar')).toHaveCount(9)
    await picture(page, `posete-${width}-sezona`)
  })

  test(`the name of a post is written in a window that fits, at ${width}px`, async ({ open }) => {
    const { page } = await open({ width, text: 100 }, '/sr/administracija/posete', READY, answers(visitsOf(MONTH)))

    await answer(page.getByRole('button', { name: 'Upiši naziv, Objava od 15. marta', exact: true }))

    const sheet = page.getByRole('dialog', { name: 'Naziv objave' })

    await expect(sheet.getByRole('textbox', { name: 'Naziv' })).toBeFocused()

    /* The height every control of a form has (`forms/controlHeight.test.tsx`, which counts this window). */
    expect((await sheet.getByRole('textbox', { name: 'Naziv' }).boundingBox())?.height).toBeCloseTo(48, 1)

    const box = await sheet.boundingBox()

    expect(box !== null && box.x >= 0 && box.x + box.width <= width).toBe(true)
    await picture(page, `posete-${width}-naziv`)
  })
}

/* The fullest squares the sample can make, at the largest letters on the narrowest screen (review of PR 1095). */
for (const text of [100, 150, 200] as const) {
  test(`the numbers of the week each keep their own square at 360px, text ${text}%, in the thousands`, async ({ open }) => {
    const { page, probe } = await open({ width: 360, text }, '/sr/administracija/posete', READY, answers(visitsOf({ ...MONTH, times: 40 })))

    expect(probe, 'the page is pushed sideways').toEqual({ widened: 0, sideways: 0 })
    expect((await boxes(page)).spilled).toEqual([])
    await picture(page, `posete-360-${text}-nedelja`)
  })
}

test('the table under a chart scrolls in its own box on a telephone', async ({ open }) => {
  const { page } = await open({ width: 360, text: 200 }, '/sr/administracija/posete', READY, answers(visitsOf(MONTH)))
  const folded = page.locator('details').first()

  await folded.getByText('Isto u tabeli').click()

  const box = folded.locator('.table-scroll')

  expect(await box.evaluate((one) => one.scrollHeight - one.clientHeight), 'the rows are more than the box shows').toBeGreaterThan(100)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  await picture(page, 'posete-360-200-tabela')
})
