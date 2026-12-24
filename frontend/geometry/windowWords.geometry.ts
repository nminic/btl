import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * WHAT A WINDOW OVER THE ADMINISTRATION HOLDS STAYS INSIDE IT, AT 360, 768 AND 1280 AND AT 200% TEXT (WCAG 2.2
 * SC 1.4.10; review of PR 997, N4 and N5): the body of a sheet that names a record whose name holds a word wider
 * than the sheet, and the copy of an event, whose date stands in one row with two days and the calendar. That the date box keeps room
 * for a date is `forms/datePickerStyle.test.ts`'s; nothing here depends on how wide the letters of a machine are.
 */

test.use({ theDay: '2026-10-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function sample(name: string): Record<string, unknown>[] {
  const read: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, `${name}.json`), 'utf-8'))

  return read
}

/* Twenty five wide letters and no place to break at: wider than a sheet at 360px and 200% text on any machine's fonts. */
const WORD = 'Mmmmmmmmmmmmmmmmmmmmmmmmm'

const ME = { role: 'superadmin', account: 41, membershipBasis: null }
const EVENTS = sample('events')

const ANSWERS: Answers = {
  '/api/me': ME,
  '/api/frozen-seasons': [],
  '/api/events': EVENTS.map((one) => ({ ...one, name: `${WORD} ${String(one.id)}` })),
  '/api/races': sample('races'),
  '/api/results/runners': JSON.parse(readFileSync(join(MOCK, 'results/runners.json'), 'utf-8')),
  '/api/results': sample('results'),
  '/api/comments': [],
  '/api/competitors': sample('competitors'),
  '/api/verification': [],
  '/api/teams': sample('teams').map((one) => ({ ...one, name: `${WORD} ${String(one.id)}` })),
  '/api/leagues': sample('leagues').map((one) => ({ ...one, name: `${WORD} ${String(one.id)}` })),
}

const WINDOWS = [
  { what: 'the deletion of a league', path: '/sr/administracija/lige', ready: 'table tbody tr', cross: /^Obriši ligu /, asks: 'Obriši ligu?' },
  { what: 'the deletion of a team', path: '/sr/administracija/timovi?prikaz=svi', ready: '.team-table table tbody tr', cross: /^Obriši tim /, asks: 'Obriši tim?' },
  { what: 'the deletion of an event', path: '/sr/administracija/dogadjaji?prikaz=dogadjaji', ready: '.event-table__table tbody tr', cross: /^Obriši događaj /, asks: 'Obriši događaj?' },
  { what: 'the copy of an event', path: '/sr/administracija/dogadjaji?prikaz=dogadjaji', ready: '.event-table__table tbody tr', cross: /^Kopiraj događaj /, asks: /^Kopija događaja/ },
] as const

/** What the open sheet holds past its own edges, and how far it and the page move sideways. */
async function read(page: Page) {
  return page.getByRole('dialog').evaluate((sheet) => {
    const rect = sheet.getBoundingClientRect()
    const right = rect.right - parseFloat(getComputedStyle(sheet).paddingRight)

    return {
      inner: sheet.scrollWidth - sheet.clientWidth,
      past: [...sheet.querySelectorAll('*')]
        .filter((one) => one.closest('.table-scroll, .visually-hidden') === null && one.getBoundingClientRect().right > right + 0.5)
        .map((one) => `${one.tagName.toLowerCase()}.${String(one.getAttribute('class'))} by ${(one.getBoundingClientRect().right - right).toFixed(1)}px`),
      /* The words of every paragraph, read off their own lines: a paragraph's box stays put while a word runs out of it. */
      /* The two days and the calendar button, on one line or two. */
      heights: [...sheet.querySelectorAll('.datepicker__tools button')].map((one) => one.getBoundingClientRect().height),
      words: [...sheet.querySelectorAll('.prompt__body p')].map((one) => one.scrollWidth - one.clientWidth).filter((by) => by > 0),
    }
  })
}

for (const one of WINDOWS) {
  for (const width of [360, 768, 1280]) {
    for (const text of [100, 200] as const) {
      const at: At = width >= 1000 ? { width, text, height: 600 } : { width, text }

      test(`${one.what} holds what it draws inside its sheet at ${label(at)}`, async ({ open }) => {
        const { page } = await open(at, one.path, one.ready, ANSWERS)
        const crosses = page.getByRole('button', { name: one.cross }).filter({ visible: true })

        await crosses.first().click()
        await page.getByRole('dialog', { name: one.asks }).waitFor({ state: 'visible' })
        await page.waitForFunction(() => document.getAnimations().length === 0)

        const seen = await read(page)

        expect(seen.words, 'a word runs out of its paragraph').toEqual([])
        expect(seen.past, 'something reaches past the sheet').toEqual([])
        expect(seen.inner, 'the sheet scrolls sideways').toBeLessThanOrEqual(0)

        /* „Dva dugmeta iste visine kao to dugme” (owner, 23.08.2026, PDL „Kopiranje događaja bira korak”). */
        if (one.what === 'the copy of an event') {
          expect(seen.heights).toHaveLength(3)
          expect(Math.max(...seen.heights) - Math.min(...seen.heights), 'the days are not as tall as the calendar button').toBeLessThanOrEqual(SLACK)
        }
      })
    }
  }
}
