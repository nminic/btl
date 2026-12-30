import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Locator, type Page } from '@playwright/test'
import { label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE FIELD OF A TIME WITH ITS CHOICE STANDING OPEN, ASKED OF CHROME (owner, 27.12.2026, PDL „Unos vremena”: two boxes
 * in one frame with a fixed colon and a choice of the portal's own beside them), on the form of an event, which holds a
 * start and a limit on the card of every race, and on the form of a training, which has one hour in the form itself.
 *
 * What a component test cannot see and this holds, at 360, 768 and 1280 px, at 360 with the text at 200 %, in both
 * languages:
 *
 * 1. the page and the window the form is in do not scroll sideways, with the choice open or closed;
 * 2. the choice stands whole within the screen, over everything: the point in the middle of each of its first and last
 *    buttons is that button and nothing drawn over it, and nothing of it is cut by the card or the window it opens from;
 * 3. every button of it, and the one that opens it, is 40 px each way (`--control-height` holds the fields beside it);
 * 4. the field is one frame as tall as the box beside it, with its figures inside it and no figure cut (with the text at
 *    200 % on a telephone the button stands under the figures, so there the frame is taller).
 *
 * And the time of a result, which keeps its three boxes: on the form of a result they stand edge to edge at one height,
 * and only the first and the last have an edge of their own.
 *
 * A picture of each is kept only when `BTL_TIME_PICTURES` names a folder.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))
const PICTURES = process.env.BTL_TIME_PICTURES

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

type Served = Record<string, unknown> & { id: number; eventId: number }

const RACES: Served[] = JSON.parse(readFileSync(join(MOCK, 'races.json'), 'utf-8'))
const EVENTS: Served[] = JSON.parse(readFileSync(join(MOCK, 'events.json'), 'utf-8'))

/** An event of three races, each with hours of its own: one that ends the same day, one the next, one with no limit. */
const EVENT = 629
const HOURS = [
  { startTime: '09:30', cutoffSeconds: 10800 },
  { startTime: '20:00', cutoffSeconds: 46 * 3600 },
  { startTime: '10:53', cutoffSeconds: 0 },
]
const mine = RACES.filter((one) => one.eventId === EVENT)

if (mine.length !== HOURS.length) {
  throw notMeasured(`the sample has ${String(mine.length)} races of event ${String(EVENT)}`)
}

const ANSWERS: Answers = {
  ...SAMPLE,
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/races': RACES.map((one) => ({ ...one, ...HOURS[mine.indexOf(one)] })),
}

/** The same event as a training, which has an hour and no races. */
const A_TRAINING: Answers = {
  ...ANSWERS,
  '/api/events': EVENTS.map((one) => (one.id === EVENT ? { ...one, kind: 'training', startTime: '18:30' } : one)),
  '/api/races': RACES.filter((one) => one.eventId !== EVENT),
}

const SCREENS: At[] = [
  { width: 360, text: 100, height: 740 },
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
]

const LANGUAGES = [
  { language: 'sr', start: /^Izaberi vreme: Start/, limit: /^Izaberi limit: Limit/ },
  { language: 'en', start: /^Choose the time: Start/, limit: /^Choose the time limit: Time limit/ },
] as const

/** What stands on the screen with the choice open. */
async function read(field: Locator) {
  return field.evaluate((one) => {
    const pop = one.querySelector('.timebox__pop')
    const frame = one.querySelector('.timebox__frame')

    if (pop === null || frame === null) {
      return null
    }

    const box = (each: Element) => {
      const { left, right, top, bottom, width, height } = each.getBoundingClientRect()

      return { left, right, top, bottom, width, height }
    }
    const buttons = [...pop.querySelectorAll('button')]
    /** Whether the middle of a button is the button's own, once it is scrolled to inside the choice. */
    const reached = (each: Element) => {
      each.scrollIntoView({ block: 'nearest' })

      const at = box(each)
      const met = document.elementFromPoint((at.left + at.right) / 2, (at.top + at.bottom) / 2)

      return met !== null && each.contains(met)
    }
    const covered = buttons.filter((each) => !reached(each)).map((each) => each.textContent)

    pop.scrollTop = 0

    const dialog = one.closest('[role="dialog"]')
    const outer = box(frame)

    return {
      screen: { width: document.documentElement.clientWidth, height: window.innerHeight },
      pop: box(pop),
      popSideways: pop.scrollWidth - pop.clientWidth,
      covered,
      small: [...buttons, ...one.querySelectorAll('.timebox__open')]
        .map((each) => ({ words: each.textContent || each.getAttribute('aria-label'), ...box(each) }))
        .filter((each) => each.width < 40 || each.height < 40)
        .map((each) => `${String(each.words)} ${each.width.toFixed(1)}x${each.height.toFixed(1)}`),
      cutWords: buttons.filter((each) => each.scrollWidth > each.clientWidth + 0.5).map((each) => each.textContent),
      frame: outer,
      cutFigures: [...frame.querySelectorAll('input')]
        .filter((each) => each.scrollWidth > each.clientWidth + 0.5)
        .map((each) => each.value),
      outsideTheFrame: [...frame.children]
        .filter((each) => box(each).right > outer.right + 0.5 || box(each).left < outer.left - 0.5)
        .map((each) => each.className),
      dialogSideways: dialog === null ? null : dialog.scrollWidth - dialog.clientWidth,
      pageSideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      popped: { hours: pop.querySelectorAll('.timebox__one').length },
    }
  })
}

async function hold(page: Page, opener: Locator, choices: number, picture: string) {
  const field = opener.locator('xpath=ancestor::*[@role="group"][1]')

  await opener.scrollIntoViewIfNeeded()
  await opener.click()
  await expect(field.locator('.timebox__pop')).toBeVisible()

  const seen = await read(field)

  if (seen === null) {
    throw notMeasured('the choice is not on the screen')
  }

  if (PICTURES !== undefined) {
    mkdirSync(PICTURES, { recursive: true })
    await page.screenshot({ path: join(PICTURES, `${picture}.png`) })
  }

  expect(seen.popped.hours, 'the choice does not offer what it should').toBe(choices)
  expect(seen.pageSideways, 'the page scrolls sideways').toBeLessThanOrEqual(0)
  expect(seen.dialogSideways ?? 0, 'the window scrolls sideways').toBeLessThanOrEqual(0)
  expect(seen.popSideways, 'the choice scrolls sideways').toBeLessThanOrEqual(0)
  expect(seen.pop.left, 'the choice leaves the screen on the left').toBeGreaterThanOrEqual(0)
  expect(seen.pop.right, 'the choice leaves the screen on the right').toBeLessThanOrEqual(seen.screen.width + 0.5)
  expect(seen.pop.top, 'the choice leaves the screen at the top').toBeGreaterThanOrEqual(0)
  expect(seen.pop.bottom, 'the choice leaves the screen at the bottom').toBeLessThanOrEqual(seen.screen.height + 0.5)
  expect(seen.covered, 'something of the choice cannot be pressed').toEqual([])
  expect(seen.small, 'a button is smaller than 40 px').toEqual([])
  expect(seen.cutWords, 'the words of a button are cut').toEqual([])
  expect(seen.cutFigures, 'a figure is cut in its box').toEqual([])
  expect(seen.outsideTheFrame, 'something of the field stands out of its frame').toEqual([])

  /* The keyboard way out, and the focus is back in the field it came from. */
  await page.keyboard.press('Escape')
  await expect(field.locator('.timebox__pop')).toHaveCount(0)
  expect(await field.evaluate((one) => one.contains(document.activeElement)), 'the focus left the field').toBe(true)
}

for (const { language, start, limit } of LANGUAGES) {
  for (const at of SCREENS) {
    const name = `${language}-${String(at.width)}${at.text === 100 ? '' : `-${String(at.text)}`}`

    test(`the choice of a start and of a limit stands whole over the races of an event, ${language}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/${language}/administracija/dogadjaji?izmena=${String(EVENT)}`, '.race__runs', ANSWERS)

      /* As tall as the boxes beside it, which on every width is the height a control of the portal has. */
      const heights = await page.evaluate(() =>
        [...document.querySelectorAll('.entity-races .timebox__frame')].map((frame) => {
          const beside = frame.closest('.race__row')?.querySelector('.field__control')

          return frame.getBoundingClientRect().height - (beside?.getBoundingClientRect().height ?? NaN)
        }),
      )

      expect(heights.length, 'no field of time beside another box').toBeGreaterThan(0)
      expect(Math.min(...heights), 'the field is shorter than the box beside it').toBeGreaterThanOrEqual(-1)

      if (at.text === 100) {
        expect(Math.max(...heights), 'the field is taller than the box beside it').toBeLessThanOrEqual(1)
      }

      await hold(page, page.getByRole('button', { name: start }).first(), 36, `start-${name}`)
      await hold(page, page.getByRole('button', { name: limit }).nth(1), 12, `limit-${name}`)
    })

    test(`the choice of the hour of a training stands whole over its form, ${language}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/${language}/administracija/dogadjaji?izmena=${String(EVENT)}`, '.timebox', A_TRAINING)

      await hold(page, page.getByRole('button', { name: start }), 36, `trening-${name}`)
    })
  }
}

const MEMBER = {
  memberNumber: '000001',
  country: 'RS',
  firstSeason: 2014,
  membershipBasis: 'payment',
  active: true,
  referralCode: '7f07b38ff7ee7543',
  referredCount: 4,
  firstName: 'Vladan',
  lastName: 'Đurišić',
  gender: 'M',
  city: 'Beograd',
  ageBand: '40-54',
  beginner: false,
  categorySeason: 2027,
  categories: [{ season: 2027, ageBand: '40-54', beginner: false }],
  bio: '',
  profileHidden: false,
  birthdayShown: 'none',
  address: 'Bulevar Pupina 10',
  phone: '+381 60 123 456',
  shirtSize: 'L',
}

const A_MEMBER: Answers = {
  ...ANSWERS,
  '/api/me': { role: 'competitor', account: 1, member: MEMBER, mailLanguage: 'sr', seasonsOpenForAReport: [2026, 2027] },
  '/api/me/result-submissions': [],
}

for (const { language } of LANGUAGES) {
  for (const at of SCREENS) {
    test(`the time of a result is three boxes of one frame, ${language}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/${language}/rezultat/novi`, '.timeparts input', A_MEMBER)
      const frame = page.locator('.timeparts')

      await frame.scrollIntoViewIfNeeded()

      const seen = await frame.evaluate((one) => ({
        boxes: [...one.querySelectorAll('input')].map((box) => {
          const { left, right, top, height } = box.getBoundingClientRect()
          const style = getComputedStyle(box)

          return { left, right, top, height, edges: [style.borderLeftWidth, style.borderRightWidth] }
        }),
        labels: [...one.querySelectorAll('label')].filter((each) => each.scrollWidth > each.clientWidth + 0.5).map((each) => each.textContent),
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      }))
      const [first, second, third] = seen.boxes

      if (first === undefined || second === undefined || third === undefined) {
        throw notMeasured('the time of a result has fewer than three boxes')
      }

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `rezultat-${language}-${String(at.width)}${at.text === 100 ? '' : `-${String(at.text)}`}.png`) })
      }

      expect(seen.sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0)
      expect(seen.labels, 'the name of a box is cut').toEqual([])
      expect(Math.abs(second.left - first.right), 'the first two boxes stand apart').toBeLessThanOrEqual(0.5)
      expect(Math.abs(third.left - second.right), 'the last two boxes stand apart').toBeLessThanOrEqual(0.5)
      expect(seen.boxes.map((box) => Math.round(box.top - first.top)), 'the boxes are not on one line').toEqual([0, 0, 0])
      expect(seen.boxes.map((box) => Math.round(box.height - first.height)), 'the boxes are not of one height').toEqual([0, 0, 0])
      expect(seen.boxes.map((box) => box.edges)).toEqual([
        ['1px', '0px'],
        ['0px', '0px'],
        ['0px', '1px'],
      ])
    })
  }
}

/* A CLICK IN A BOX OF THE TIME, THE ONE THE CURSOR IS IN AS WELL, WRITES THAT BOX AND NO OTHER, with a real mouse: Chrome takes
   the marking off a box pressed inside its marking after the click, which no component test sees. */
for (const at of SCREENS) {
  test(`a box of the time clicked again is written over, ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/rezultat/novi', '.timeparts input', A_MEMBER)
    const stands = () => page.locator('.timeparts input').evaluateAll((all) => all.map((box) => (box instanceof HTMLInputElement ? box.value : null)))
    const boxes = page.locator('.timeparts input')

    await boxes.nth(0).click()
    await page.keyboard.type('4530')
    await boxes.nth(2).click()
    await page.keyboard.type('59')
    expect(await stands(), 'the seconds the cursor was walked into').toEqual(['', '45', '59'])

    await boxes.nth(1).click()
    /* Longer than a double click, or the second press marks the word by itself. */
    await page.waitForTimeout(600)
    await boxes.nth(1).click()
    await page.keyboard.type('38')
    expect(await stands(), 'the minutes clicked twice').toEqual(['', '38', '59'])
  })
}

/* EVERY ROW OF THE FORM OF A RESULT ENDS WHERE THE EVENT ENDS (30.12.2026), the time apart, which is as wide as its figures;
   and the names of a pair stand on one line, in the size of the rest. Three names in a third of a telephone may be smaller. */
for (const { language } of LANGUAGES) {
  for (const at of SCREENS) {
    test(`the rows of the form of a result end at one edge, ${language}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/${language}/rezultat/novi`, '.timeparts input', A_MEMBER)
      const seen = await page.locator('form.form').evaluate((form) => {
        const boxes = [...form.querySelectorAll('.field__control, .datepicker')].filter((box) => box.closest('.timeparts') === null)
        const rows = new Map<number, number>()

        for (const box of boxes) {
          const { top, right, width } = box.getBoundingClientRect()

          if (width > 1) {
            rows.set(Math.round(top), Math.max(rows.get(Math.round(top)) ?? 0, right))
          }
        }

        return {
          ends: [...rows.values()],
          pairs: [...form.querySelectorAll('.form__row--together, .field--place')]
            .filter((row) => row.querySelectorAll('.field__label').length === 2)
            .map((row) => [...row.querySelectorAll('.field__label')].map((name) => {
              const { left, top, height } = name.getBoundingClientRect()

              return { left, top, height, size: getComputedStyle(name).fontSize }
            })),
          size: getComputedStyle(form.querySelector('.field__label') ?? form).fontSize,
        }
      })

      if (seen.ends.length < 5 || seen.pairs.length !== 2) {
        throw notMeasured(`the form has ${String(seen.ends.length)} rows and ${String(seen.pairs.length)} pairs`)
      }

      expect(Math.max(...seen.ends) - Math.min(...seen.ends), 'a row ends elsewhere').toBeLessThanOrEqual(0.5)
      expect(seen.pairs.flat().map((name) => name.size)).toEqual([seen.size, seen.size, seen.size, seen.size])

      /* With the text at 200 % on a telephone the two stand one under the other. */
      if (at.text === 100) {
        expect(seen.pairs.map(([one, other]) => Math.round((one?.top ?? 0) - (other?.top ?? 0))), 'the names of a pair stand apart').toEqual([0, 0])
        expect(new Set(seen.pairs.flat().map((name) => Math.round(name.height))).size, 'a name of a pair breaks').toBe(1)
        expect(Math.abs((seen.pairs[0]?.[1]?.left ?? 0) - (seen.pairs[1]?.[1]?.left ?? 1)), 'the two pairs part at two places').toBeLessThanOrEqual(0.5)
      }
    })
  }
}
