import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * WHERE THE COLUMNS OF THE BLOCK „Mejlovi” STAND (`pages/admin/panel/MailBlock.tsx`), which no other test can see: a column is as
 * high as its share of the axis, no two names of days touch, the box of a day opens inside the block, and nothing pushes the page
 * sideways, for both periods, at 200% text and while the counting is only a few days old.
 */
const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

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

const ALL = { ...everyAnswer(), '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' } }
const NEW = {
  ...ALL,
  '/api/panel/mail': {
    today: '2027-03-27',
    since: '2027-03-25',
    limit: 300,
    days: [
      { day: '2027-03-25', sent: { account: 1, payment: 0, result: 0 }, refused: 0, spent: 1 },
      { day: '2027-03-26', sent: { account: 0, payment: 0, result: 0 }, refused: 0, spent: 0 },
      { day: '2027-03-27', sent: { account: 120, payment: 60, result: 58 }, refused: 5, spent: 296 },
    ],
  },
}

const WIDTHS: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
]

for (const language of ['sr', 'en']) {
  for (const at of WIDTHS) {
    for (const [what, answers] of Object.entries({ whole: ALL, new: NEW })) {
      test(`the letters by day, ${what}, ${language}, ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, `/${language}/administracija`, '.mail-block__days', answers)

        expect(probe.widened, 'the page was widened').toBe(0)
        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        for (const period of [14, 30]) {
          await page.locator('.mail-block__period button').nth(period === 14 ? 0 : 1).click()

          const found = await page.locator('.mail-block__plot').evaluate((plot) => {
            const box = (one: Element) => one.getBoundingClientRect()
            const names = [...plot.querySelectorAll('.mail-block__name')].map(box).filter((one) => one.width > 0)
            const whole = box(plot)
            const card = box(plot.closest('section') ?? plot)

            return {
              names: names.length,
              touching: names.filter((one, i) => i > 0 && one.left < (names[i - 1]?.right ?? 0)).length,
              outside: names.filter((one) => one.left < card.left || one.right > card.right).length,
              widest: Math.max(...[...plot.querySelectorAll('.mail-block__column')].map((one) => box(one).width)),
              heights: [...plot.querySelectorAll('.mail-block__column')].map((one) => box(one).height / whole.height),
              foot: Math.max(...[...plot.querySelectorAll('.mail-block__column')].map((one) => Math.abs(box(one).bottom - whole.bottom))),
              spilled: [...plot.querySelectorAll('.mail-block__stack')].filter((one) => one.scrollHeight > one.clientHeight + 1).length,
              sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            }
          })

          expect(found.names, 'the names of the days').toBeGreaterThan(0)
          expect(found.touching, 'two names of days touch').toBe(0)
          expect(found.outside, 'a name of a day stands outside the block').toBe(0)
          expect(found.widest).toBeLessThanOrEqual(20 + SLACK)
          expect(Math.max(...found.heights), 'the highest column').toBeGreaterThan(0.5)
          expect(Math.max(...found.heights), 'the highest column').toBeLessThanOrEqual(1.01)
          expect(found.foot, 'a column stands off the axis').toBeLessThanOrEqual(SLACK)
          expect(found.spilled, 'the parts of a day are more than the day').toBe(0)
          expect(found.sideways, 'the page scrolls sideways').toBe(0)
        }

        /* The first day and the last: the two that stand nearest the edges. */
        for (const day of [page.locator('.mail-block__day').first(), page.locator('.mail-block__day').last()]) {
          await day.hover()

          const tip = await day.locator('.mail-block__tip').boundingBox()

          /* No room for it there, and the table says the same. */
          if (at.width === 360 && at.text === 200) {
            expect(tip).toBeNull()
            continue
          }

          const card = await page.locator('section', { has: page.locator('.mail-block__plot') }).last().boundingBox()

          expect(tip, 'the box of a day opens under the pointer').not.toBeNull()
          expect(tip?.x ?? 0).toBeGreaterThanOrEqual((card?.x ?? 0) - SLACK)
          expect((tip?.x ?? 0) + (tip?.width ?? 0)).toBeLessThanOrEqual((card?.x ?? 0) + (card?.width ?? 0) + SLACK)
        }

        await page.locator('.mail-block__table summary').click()
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
          'the page scrolls sideways with the table open',
        ).toBe(0)

        if (process.env.MAIL_SHOTS !== undefined && at.text === 100 && language === 'sr') {
          await page.locator('.mail-block__table summary').click()
          await page.mouse.move(0, 0)
          await page.locator('section', { has: page.locator('.mail-block__plot') }).last().screenshot({ path: `${process.env.MAIL_SHOTS}/mejlovi-${what === 'new' ? 'prvi-dani-' : ''}${at.width}.png` })
        }
      })
    }
  }
}
