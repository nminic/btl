import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { label, SLACK, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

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

const ANSWERS: Answers = everyAnswer()

const WIDTHS: At[] = [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  /* 500px high, so the page is taller than the window and the desktop draws its scrollbar, which the harness asks for
     (`support/harness.ts`): the month of the calendar is shorter than a window of 900px (owner, 27.12.2026, PR 1098). */
  { width: 1280, text: 100, height: 500 },
]

/* THE ROOM BEFORE THE ARROW IS THE ROOM AFTER IT (owner, 20.12.2026: „koliko ima između strelice i desne linije, da
   ima i između strelice i zastavice”). Asked of the drawn chevron (its line runs from 3/24 to 21/24 of its box),
   from the thing before it (the flag on a telephone, the code on a desktop) and from the inside of the right line. */
for (const language of ['sr', 'en'] as const) {
  for (const at of WIDTHS) {
    test(`the room before the arrow of the language is the room after it, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `/${language}/kalendar`, 'header .brand', ANSWERS)
      const room = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
        const button = box('.lang__btn')
        const caret = box('.lang__caret')
        /* THE DRAWN FLAG AND NOT ITS WRAPPER, so room the wrapper takes beside it counts as room (review of PR 939, N1). */
        const flag = box('.lang__btnflag .lang__flag')
        const code = box('.lang__code')
        const edge = parseFloat(getComputedStyle(document.querySelector('.lang__btn') ?? document.body).borderRightWidth)

        if (!button || !caret || !flag || !code) {
          return null
        }

        const before = code.width > 1 ? code.right : flag.right
        const inset = caret.width / 8

        return { before: caret.left + inset - before, after: button.right - edge - (caret.right - inset) }
      })

      expect(room, 'the button was not drawn').not.toBeNull()
      expect(Math.abs((room?.before ?? Number.NaN) - (room?.after ?? Number.NaN)), JSON.stringify(room)).toBeLessThanOrEqual(SLACK)
      expect(room?.after, 'no room').toBeGreaterThan(4)
    })
  }
}
