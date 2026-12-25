import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE WINDOWS „PREPORUKE” AND „ISTORIJA BALANSA” OF PHASE 5b, ASKED OF CHROME, at 1280, 768 and 360 on both languages:
 * each window stands inside the screen, the page never scrolls sideways and the sheet never inside itself, and where the
 * sheet has room the book is a table with its head, while below that every line is two rows, what and how much on the
 * first and the balance after and who on the second (the draft of phase 5: „Na telefonu je svaka stavka u dva reda”).
 */

test.use({ theDay: '2026-12-19' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/* A picture of every window beside the report, where asked (`BTL_ROSTER_PICTURES`), as `rosterWindows.geometry.ts`. */
const PICTURES = process.env.BTL_ROSTER_PICTURES

async function picture(page: Page, name: string) {
  if (PICTURES !== undefined) {
    mkdirSync(PICTURES, { recursive: true })
    await page.screenshot({ path: join(PICTURES, name), fullPage: true })
  }
}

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

/* A name as long as the portal holds one and a line of the book as long as its words get, so the narrowest sheet is
   measured with the most it ever carries. */
const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/roster/105/referrals': {
    brought: [
      { competitorId: 201, memberNumber: '000045', firstName: 'Luka', lastName: 'Marić', seasons: [2027], reward: 600, rewardCurrency: 'RSD' },
      { competitorId: 202, memberNumber: '000058', firstName: 'Ivana', lastName: 'Đorđević-Vukmirović', seasons: [], reward: 600, rewardCurrency: 'RSD' },
      { competitorId: 203, memberNumber: '000061', firstName: 'Mira', lastName: 'Simić', seasons: [2027] },
    ],
    rewardsOfTheDeleted: 1,
    balance: { amount: 1800, currency: 'RSD' },
  },
  '/api/roster/105/balance': {
    lines: [
      { on: '2026-12-14', reason: 'reversal', season: 2027, amount: -1200, currency: 'RSD', after: 1800, recordedBy: 'Milena Savić' },
      { on: '2026-12-12', reason: 'overpayment', season: 2027, amount: 1200, currency: 'RSD', after: 3000, recordedBy: 'Milena Savić' },
      { on: '2026-12-01', reason: 'conversion', amount: 1800, currency: 'RSD', after: 1800, recordedBy: 'Ivana Đorđević-Vukmirović' },
      { on: '2026-12-01', reason: 'conversion', amount: -15, currency: 'EUR', after: 0, recordedBy: 'Ivana Đorđević-Vukmirović' },
      {
        on: '2026-11-12',
        reason: 'referral',
        amount: 600,
        currency: 'RSD',
        after: 600,
        recordedBy: 'Milena Savić',
        referred: { firstName: 'Ivana', lastName: 'Đorđević-Vukmirović', memberNumber: '000058' },
      },
    ],
    balance: { amount: 1800, currency: 'RSD' },
  },
}

const WIDTHS: { at: At; table: boolean }[] = [
  { at: { width: 1280, text: 100, height: 800 }, table: true },
  { at: { width: 768, text: 100, height: 1024 }, table: true },
  { at: { width: 360, text: 100, height: 780 }, table: false },
]

const LANGUAGES = [
  { path: '/sr/administracija/takmicari?prikaz=svi', language: 'sr' },
  { path: '/en/administracija/takmicari?prikaz=svi', language: 'en' },
] as const

/** The open window stands inside the screen, the page does not scroll sideways, and nothing in the sheet is wider than it. */
async function standsInside(page: Page, what: string) {
  const sheet = page.getByRole('dialog')

  await expect(sheet, `${what} is not open`).toBeVisible()

  const box = await sheet.boundingBox()
  const width = await page.evaluate(() => document.documentElement.clientWidth)

  expect(box, `${what} has no box`).not.toBeNull()
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= width + 0.5, `${what} stands outside the screen`).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('[role="dialog"] .roster-book')].map((one) => one.scrollWidth - one.clientWidth),
    ),
    `${what} scrolls inside itself`,
  ).toEqual([0])
}

/** Whether the head of the book is drawn, and the top of each cell of the first line, in the order of the cells. */
async function firstLine(page: Page): Promise<{ head: boolean; tops: number[] }> {
  return page.evaluate(() => {
    const table = document.querySelector('[role="dialog"] .roster-book__table')
    const head = table?.querySelector('thead')
    const cells = [...(table?.querySelector('tbody tr')?.querySelectorAll('td') ?? [])]

    return {
      head: head !== null && head !== undefined && head.getBoundingClientRect().height > 2,
      tops: cells.map((one) => Math.round(one.getBoundingClientRect().top)),
    }
  })
}

for (const { at, table } of WIDTHS) {
  for (const { path, language } of LANGUAGES) {
    test(`„Preporuke” and „Istorija balansa” stand inside the screen, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr, .two-lines__card', SAMPLE)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      await page.getByRole('button', { name: /(Preporuke|Referrals): Petar Lazić$/ }).click()
      await expect(page.getByRole('dialog').locator('tbody tr')).toHaveCount(3)
      await standsInside(page, '„Preporuke”')
      await picture(page, `preporuke-${language}-${at.width}.png`)

      const brought = await firstLine(page)

      expect(brought.head, 'the head of „Preporuke”').toBe(table)
      /* A table: the three cells on one line. Two rows: the name and the reward on the first, the standing under them. */
      expect(brought.tops[0], 'the name and the reward').toBe(brought.tops[2])
      expect((brought.tops[1] ?? 0) > (brought.tops[0] ?? 0), 'the standing under the name').toBe(!table)

      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      await page.getByRole('button', { name: /(Istorija balansa|Balance history): Petar Lazić$/ }).click()
      await expect(page.getByRole('dialog').locator('tbody tr')).toHaveCount(5)
      await standsInside(page, '„Istorija balansa”')
      await picture(page, `istorija-balansa-${language}-${at.width}.png`)

      const line = await firstLine(page)

      expect(line.head, 'the head of the book').toBe(table)
      /* A table: every cell of a line on one row. Two rows: the change and the amount on the first, the day, the balance
         after and who on the second, so a change of many words wraps in the width of the sheet. */
      expect(line.tops[1], 'the change and the amount').toBe(line.tops[2])
      expect(line.tops[3], 'the day and the balance after').toBe(line.tops[0])
      expect(line.tops[4], 'who beside the balance after').toBe(line.tops[3])
      expect((line.tops[0] ?? 0) > (line.tops[1] ?? 0), 'the day under the change').toBe(!table)
    })
  }
}

/**
 * ON A SLOW SERVER THE WINDOW IS THERE AT ONCE AND „ZATVORI” DOES NOT MOVE WHEN THE ANSWER ARRIVES (the draft of phase 5,
 * accepted 21.12.2026: „Prozor se otvara odmah, sa naslovom i sivim redovima visine stavke, da se ne pomera kad podaci
 * stignu”; review of PR 958, round 2, VISOK 1). The answer is held for 2 s, the window must stand within 400 ms saying
 * it reads, and the box of „Zatvori” must be the same one before and after.
 */
const SLOW_MS = 2000

for (const at of WIDTHS.filter((one) => !one.table || one.at.width === 1280)) {
  for (const { opener, count, name } of [
    { opener: /Preporuke: Petar Lazić$/, count: 3, name: '„Preporuke”' },
    { opener: /Istorija balansa: Petar Lazić$/, count: 5, name: '„Istorija balansa”' },
  ]) {
    test(`${name} is open at once on a slow server and „Zatvori” stays where it was, at ${label(at.at)}`, async ({ open }) => {
      const { page } = await open(at.at, '/sr/administracija/takmicari?prikaz=svi', 'table.two-lines__table tbody tr, .two-lines__card', SAMPLE)
      const slow = name === '„Preporuke”' ? '/api/roster/105/referrals' : '/api/roster/105/balance'

      await page.route(`**${slow}`, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, SLOW_MS))
        await route.fulfill({ status: 200, json: SAMPLE[slow] })
      })
      await page.getByRole('button', { name: opener }).filter({ visible: true }).first().click()

      const sheet = page.getByRole('dialog')

      await expect(sheet, `${name} is not open within 400 ms`).toBeVisible({ timeout: 400 })
      await expect(sheet.getByText('Učitava se…')).toBeVisible()

      const before = await sheet.getByRole('button', { name: 'Zatvori' }).boundingBox()

      await expect(sheet.locator('tbody tr')).toHaveCount(count, { timeout: SLOW_MS + 3000 })

      const after = await sheet.getByRole('button', { name: 'Zatvori' }).boundingBox()

      expect(before, 'no box for „Zatvori” while reading').not.toBeNull()
      expect(after?.y, '„Zatvori” moved when the answer arrived').toBe(before?.y)
      expect(after?.x).toBe(before?.x)
    })
  }
}

/**
 * AT 200% TEXT ON A TELEPHONE THE BOOK IS STILL READ (finding of 24.12.2026): the amount kept its own width beside the
 * change, so at 360px the change and the name of a member brought in got 55px and 77px and their words were cut in
 * pieces. They take the row of the card, no word of the book is drawn on two lines, the amount stands at the end of the
 * row under them, the day and the balance after start where the card starts, and an amount wider than the sheet wraps
 * instead of pushing the book sideways (the last line below is that long).
 */
const LARGE: Answers = {
  ...SAMPLE,
  '/api/roster/105/balance': {
    lines: [
      { on: '2026-12-14', reason: 'reversal', season: 2027, amount: -1200, currency: 'RSD', after: 1800, recordedBy: 'Milena Savić' },
      { on: '2026-12-01', reason: 'conversion', amount: 1128750.5, currency: 'RSD', after: 1128750.5, recordedBy: 'Milena Savić' },
    ],
    balance: { amount: 1800, currency: 'RSD' },
  },
}

/** The words of the book drawn on more than one line, the book's sideways overflow, and where the cells of its first line
 *  stand against the card: the ends of the named cell and of the amount, the starts of the day and the balance after. */
async function read(page: Page) {
  return page.evaluate(() => {
    const book = document.querySelector<HTMLElement>('[role="dialog"] .roster-book')

    if (book === null) {
      throw new Error('NOT MEASURED: no book is drawn')
    }

    const card = book.getBoundingClientRect()
    const broken: string[] = []
    const walker = document.createTreeWalker(book.querySelector('tbody') ?? book, NodeFilter.SHOW_TEXT)

    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      for (const word of (node.textContent ?? '').matchAll(/[\p{L}\p{N}]+/gu)) {
        const range = document.createRange()

        range.setStart(node, word.index)
        range.setEnd(node, word.index + word[0].length)

        if (new Set([...range.getClientRects()].map((one) => Math.round(one.top))).size > 1) {
          broken.push(word[0])
        }
      }
    }

    const at = (cell: string) => book.querySelector(`tbody .roster-book__${cell}`)?.getBoundingClientRect()

    return {
      broken,
      sideways: book.scrollWidth - book.clientWidth,
      what: Math.round(card.width - (at('what')?.width ?? 0)),
      amount: Math.round(card.right - (book.querySelector('tbody tr td.roster-book__money')?.getBoundingClientRect().right ?? 0)),
      on: at('on') === undefined ? null : Math.round((at('on')?.left ?? 0) - card.left),
      after: at('after') === undefined ? null : Math.round((at('after')?.left ?? 0) - card.left),
    }
  })
}

for (const width of [360, 412]) {
  for (const { path, language } of LANGUAGES) {
    const at: At = { width, text: 200, height: 800 }

    test(`the book of „Preporuke” and „Istorija balansa” is read, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr, .two-lines__card', LARGE)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      for (const { opener, count, name, file } of [
        { opener: /(Preporuke|Referrals): Petar Lazić$/, count: 3, name: '„Preporuke”', file: 'preporuke' },
        { opener: /(Istorija balansa|Balance history): Petar Lazić$/, count: 2, name: '„Istorija balansa”', file: 'istorija-balansa' },
      ]) {
        await page.getByRole('button', { name: opener }).filter({ visible: true }).first().click()
        await expect(page.getByRole('dialog').locator('tbody tr')).toHaveCount(count)
        await standsInside(page, name)

        const found = await read(page)
        const history = file === 'istorija-balansa'

        expect(found, name).toEqual({
          broken: [],
          sideways: 0,
          what: 0,
          amount: 0,
          on: history ? 0 : null,
          after: history ? 0 : null,
        })
        await page.locator('[role="dialog"] .roster-book').evaluate((one) => one.scrollIntoView())
        await picture(page, `${file}-${language}-${width}-200.png`)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
      }
    })
  }
}

/** Every line of the book drawn: how far its amount stands from the end of the card, and, in the history, how far its day
 *  stands from the start of the card and how far it reaches up into the amount's row. */
async function everyLine(page: Page) {
  return page.evaluate(() => {
    const book = document.querySelector('[role="dialog"] .roster-book')

    if (book === null) {
      throw new Error('NOT MEASURED: no book is drawn')
    }

    const card = book.getBoundingClientRect()

    return [...book.querySelectorAll('tbody tr')].map((line) => {
      const amount = line.querySelector('td.roster-book__money')?.getBoundingClientRect()
      const on = line.querySelector('.roster-book__on')?.getBoundingClientRect()

      return {
        amountFromTheEnd: Math.round(card.right - (amount?.right ?? 0)),
        amountFromTheStart: Math.round((amount?.left ?? 0) - card.left),
        dayFromTheStart: on === undefined ? 0 : Math.round(on.left - card.left),
        dayInTheAmountsRow: on === undefined || amount === undefined ? false : on.top < amount.bottom - 2,
      }
    })
  })
}

const BOOKS = [
  { opener: /(Preporuke|Referrals): Petar Lazić$/, name: '„Preporuke”', of: '/api/roster/105/referrals' },
  { opener: /(Istorija balansa|Balance history): Petar Lazić$/, name: '„Istorija balansa”', of: '/api/roster/105/balance' },
] as const

/* EVERY LINE, AT EVERY SIZE IN BETWEEN AS WELL (review of PR 1004, S1): at 150 and 175% the amount went under the change and
   the day stood beside it, the amount in the middle of the card. */
for (const width of [360, 412]) {
  for (const text of [100, 125, 150, 175, 200] as const) {
    for (const { path, language } of LANGUAGES) {
      const at: At = { width, text, height: 800 }

      /* The amounts over a million are asked from 150% on, where the amount has a row of its own; under that they stand
         as the last case of this file has them. */
      for (const [amounts, answers] of [['ordinary amounts', SAMPLE], ...(text < 150 ? [] : [['a million', LARGE] as const])] as const) {
      test(`every line of the two books keeps its amount at the end and its day under it, ${amounts}, ${language}, at ${label(at)}`, async ({ open }) => {
        const { page } = await open(at, path, 'table.two-lines__table tbody tr, .two-lines__card', answers)

        for (const { opener, name } of BOOKS) {
          await page.getByRole('button', { name: opener }).filter({ visible: true }).first().click()
          await expect(page.getByRole('dialog').locator('tbody tr').nth(1)).toBeVisible()

          const lines = await everyLine(page)

          expect(lines.length, `${name}: the lines read`).toBeGreaterThanOrEqual(2)
          expect(
            lines.filter((one) => one.amountFromTheEnd !== 0 || one.dayFromTheStart !== 0 || one.dayInTheAmountsRow),
            name,
          ).toEqual([])
          await page.keyboard.press('Escape')
          await expect(page.getByRole('dialog')).toHaveCount(0)
        }
      })
      }
    }
  }
}

/* AN AMOUNT WIDER THAN 7rem AT ORDINARY TEXT STANDS AS IT DID (review of PR 1004, N1): under the change at the start of the
   card, with the day beside it. */
for (const width of [360, 412]) {
  const at: At = { width, text: 100, height: 800 }

  test(`an amount over a million stands under its change with the day beside it, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, LANGUAGES[0].path, 'table.two-lines__table tbody tr, .two-lines__card', LARGE)

    await page.getByRole('button', { name: BOOKS[1].opener }).filter({ visible: true }).first().click()
    await expect(page.getByRole('dialog').locator('tbody tr')).toHaveCount(2)

    const million = (await everyLine(page))[1]

    expect(million?.amountFromTheStart).toBe(0)
    expect(million?.dayInTheAmountsRow).toBe(true)
  })
}
