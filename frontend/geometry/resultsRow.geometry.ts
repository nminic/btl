import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE TABLE „REZULTATI ČLANOVA" ON THE PAGE OF AN EVENT (`ResultsTable.tsx`): one centre for every cell of a row, figures
 * of one width, no word cut, and no sideways scroll.
 *
 * Owner, 20.10.2026, with a screenshot of QA: „Red sa rezultatom člana nije centriran, ikonice su niže nego vrednosti u
 * redu"; and of the figures, the same day: „Ove ostale kolone desno od toga slozi ekonomicno i jednakih sirina". Of the
 * names, the same day: „imena ostaju cela". And PDL P24: „Tabele na telefonu nemaju horizontalni skrol".
 *
 * **Asked in Chrome and not in jsdom**, which lays nothing out. Since 26.12.2026 the table is written out for the band it
 * is read in: on a telephone the time, the points and the two buttons stand under one another in one cell, on a tablet the
 * length and the climb stand under the race, and from 1000px every figure has a column.
 *
 * The question of the x is a sheet over the page since 24.10.2026, so the row cannot be widened by it; the case with it
 * open stays, because the table must still fit its box while the sheet stands over it.
 */

/** A day after the event was run, so the results are drawn. */
test.use({ theDay: '2026-10-20' })

/** The event with the most runs in the sample of the file, so there are many rows to read. */
const SLUG = 'zimski-nocni-polumaraton-2020'

function sample<T>(name: string): T {
  const read: T = JSON.parse(
    readFileSync(fileURLToPath(new URL(`../src/test/mock/${name}.json`, import.meta.url)), 'utf-8'),
  )

  return read
}

const COMPETITORS = sample<Record<string, unknown>[]>('competitors')

/** Somebody who checks results: a superadmin, who may do everything (`useMay`). */
const ANSWERS: Answers = {
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/events': sample('events'),
  '/api/races': sample('races'),
  '/api/results': sample('results'),
  '/api/competitors': COMPETITORS,
  '/api/unscored-results': [],
  '/api/comments': [],
  '/api/frozen-seasons': [],
  '/api/attendance': [],
}

/** The same members with the longest names a family has: a name that wraps is a taller cell in the row. */
/** The fields of a served `runner`, read without asserting its type (an object is spread, anything else gives none). */
function fieldsOf(runner: unknown): Record<string, unknown> {
  return typeof runner === 'object' && runner !== null ? Object.fromEntries(Object.entries(runner)) : {}
}

const LONG: Answers = {
  ...ANSWERS,
  '/api/competitors': COMPETITORS.map((one) => ({
    ...one,
    firstName: 'Aleksandar Konstantin',
    lastName: 'Papadopulos-Karamanlis',
  })),
  /* The row names its runner from the result's own `runner` (`ResultsTable.tsx`), so the long names are served there. */
  '/api/results': sample<Record<string, unknown>[]>('results').map((one) => ({
    ...one,
    runner: one.runner === null ? null : {
      ...fieldsOf(one.runner),
      firstName: 'Aleksandar Konstantin',
      lastName: 'Papadopulos-Karamanlis',
    },
  })),
}

const WIDTHS: At[] = [
  { width: 360, text: 100 },
  { width: 620, text: 100 },
  { width: 768, text: 100 },
  { width: 1000, text: 100 },
  { width: 1280, text: 100 },
  { width: 1920, text: 100 },
]

/** One pixel, which is what „agree" means in the owner's report. On a telephone the second cell is three lines over one
 *  another with the buttons at its foot: what is measured there begins with letters, whose box is not the box of their line,
 *  and ends with a square, so half of that difference (1,2px) is of the measure and not of the row. */
const AGREE = 1
const agreeAt = (width: number) => (width < 700 ? 1.5 : AGREE)

/** The widest a figure column may be, 6rem: what a tablet gives them, and 9% of the widest table the portal draws. */
const CAP = 96 + 1

/**
 * THE NAMES THE REVIEW OF PR 591 USED, which are real ones (20.10.2026): a race whose longest word is
 * 23 letters, a German event with an 18-letter word, and three Serbian surnames of 16, 14 and 15 letters.
 * Cycled over every member and every result, so that a row of the table carries one of each wherever it
 * is read. **Whole words are the owner's decision** („imena ostaju cela"): nothing may break a name or a
 * race inside a word, so a column of words that cannot give up room takes it from the figures instead
 * (`AfterRace.css`, the note over `.ran-table__figure`), and the case below asks both what the figures come
 * to and that no word was broken.
 */
const REAL_NAMES = [
  ['Ana', 'Hadživukašinović'],
  ['Aleksandra', 'Konstantinović'],
  ['Konstantin', 'Hadžiantonović'],
] as const
const REAL_RACES = ['Trka samoprevazilaženja', 'Langenzersdorfer Weihnachtsmarathon'] as const

const REAL: Answers = {
  ...ANSWERS,
  '/api/competitors': COMPETITORS.map((one, index) => {
    const [firstName, lastName] = REAL_NAMES[index % REAL_NAMES.length] ?? REAL_NAMES[0]

    return { ...one, firstName, lastName }
  }),
  '/api/results': sample<Record<string, unknown>[]>('results').map((one, index) => ({
    ...one,
    raceName: REAL_RACES[index % REAL_RACES.length],
    /* The name the row shows is the result's own `runner` (`ResultsTable.tsx`), not the member's record. */
    runner:
      one.runner === null
        ? null
        : {
            ...fieldsOf(one.runner),
            firstName: (REAL_NAMES[index % REAL_NAMES.length] ?? REAL_NAMES[0])[0],
            lastName: (REAL_NAMES[index % REAL_NAMES.length] ?? REAL_NAMES[0])[1],
          },
  })),
}

/**
 * THE LONGEST TIMES THE SAMPLE HAS (round 3 of the review of PR 591): 29:21:31, one of 168 results of
 * 3528 that run ten hours or more and eight characters long, and 144:00:00, the longest, nine. Served on
 * every result, alternately, so a row of the table carries each wherever it is read. **Only the column of
 * times may be wider than the others, and only as far as its times need it** (owner, 20.10.2026); the
 * case asks that the others are still one width, that the times fit, and that nothing scrolls sideways.
 */
const LONG_TIMES: Answers = {
  ...ANSWERS,
  '/api/results': sample<Record<string, unknown>[]>('results').map((one, index) => ({
    ...one,
    seconds: index % 2 === 0 ? 105691 : 518400,
  })),
}

const VISITOR = (given: Answers): Answers =>
  Object.fromEntries(Object.entries(given).filter(([name]) => name !== '/api/me'))

const READERS = [
  ['a visitor', VISITOR(ANSWERS), false],
  ['a visitor, with real names', VISITOR(REAL), false],
  ['a visitor, with long times', VISITOR(LONG_TIMES), false],
  ['whoever checks results', ANSWERS, true],
  ['whoever checks results, with long names', LONG, true],
  ['whoever checks results, with real names', REAL, true],
  ['whoever checks results, with long times', LONG_TIMES, true],
] as const

for (const at of WIDTHS) {
  for (const [who, answers, checks] of READERS) {
    test(`a row of the results is on one centre and its figures are one width, with ${who}, at ${label(at)}`, async ({
      open,
    }) => {
      const { page, probe } = await open(at, `/sr/kalendar/${SLUG}`, '.ran-table tbody tr', answers)

      const seen = await page.evaluate(() => {
        const table = document.querySelector('.ran-table')
        const box = table?.closest('.table-scroll')

        if (table === null || box === null || box === undefined) {
          return null
        }

        /* The words of a cell as the browser set them, without what only a screen reader is told: that is clipped to a
           pixel, and a range over it answers where its letters would stand unclipped. */
        const drawn = (cell: Element) => {
          const parts: DOMRect[] = []
          const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)

          for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
            if (node.parentElement?.closest('.visually-hidden, .run-tools') === null) {
              const range = document.createRange()

              range.selectNodeContents(node)
              parts.push(range.getBoundingClientRect())
            }
          }

          parts.push(...[...cell.querySelectorAll('.run-tools > *, .portrait')].map((one) => one.getBoundingClientRect()))

          const seenParts = parts.filter((one) => one.width > 0)

          return {
            what: (cell.textContent ?? '').trim().slice(0, 40),
            top: Math.min(...seenParts.map((one) => one.top)),
            bottom: Math.max(...seenParts.map((one) => one.bottom)),
            left: Math.min(...seenParts.map((one) => one.left)),
            right: Math.max(...seenParts.map((one) => one.right)),
          }
        }

        const said: string[] = []
        const broken: string[] = []

        for (const cell of table.querySelectorAll('tbody th, .ran-table__race')) {
          const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)

          for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
            if (node.parentElement?.closest('.visually-hidden, .portrait') !== null) {
              continue
            }

            for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
              const range = document.createRange()

              range.setStart(node, word.index)
              range.setEnd(node, word.index + word[0].length)
              said.push(word[0])

              if (new Set([...range.getClientRects()].map((one) => Math.round(one.top / 4))).size > 1) {
                broken.push(word[0])
              }
            }
          }
        }

        const rows = [...table.querySelectorAll('tbody tr')].map((row) =>
          [...row.children].map((cell) => {
            const style = getComputedStyle(cell)
            const { left, right } = cell.getBoundingClientRect()
            const words = drawn(cell)

            return {
              what: words.what,
              centre: (words.top + words.bottom) / 2,
              over: Math.max(
                0,
                left + Number.parseFloat(style.paddingLeft) - words.left,
                words.right - (right - Number.parseFloat(style.paddingRight)),
              ),
              gap: right - Number.parseFloat(style.paddingRight) - words.right,
            }
          }),
        )

        return {
          rows,
          said,
          broken,
          figures: [...table.querySelectorAll('col')]
            .map((col, index) => ({ col, head: table.querySelectorAll('thead th')[index] }))
            .filter(({ col }) => col.classList.contains('ran-table__figure'))
            .map(({ head }) => ({ name: (head?.textContent ?? '').trim(), width: head?.getBoundingClientRect().width ?? 0 })),
          tools: table.querySelectorAll('tbody .run-tools').length,
          inside: box.scrollWidth,
          outside: box.clientWidth,
        }
      })

      if (seen === null || seen.rows.length < 10) {
        throw notMeasured('the table of the results is not on the page, or has no rows to read')
      }

      const phone = at.width < 700
      const columns = phone ? 0 : (at.width < 1000 ? 2 : 5) + (checks ? 1 : 0)

      expect(seen.tools).toBe(checks ? seen.rows.length : 0)

      for (const row of seen.rows) {
        const centres = row.map((one) => one.centre)

        expect(row, JSON.stringify(row)).toHaveLength(phone ? 2 : 2 + columns)
        expect(Math.max(...centres) - Math.min(...centres), JSON.stringify(row)).toBeLessThanOrEqual(agreeAt(at.width))

        /* Every figure ends at the right of its cell, and nothing stands out of a cell. */
        expect(row.filter((one) => one.over > 0.5), 'words wider than their cell').toEqual([])
        expect(row.slice(phone ? 1 : 2).filter((one) => Math.abs(one.gap) > AGREE), 'figures not at the right of their cell').toEqual([])
      }

      /* The time alone may be wider than the others, and only as far as its times need it (owner, 20.10.2026). */
      const others = seen.figures.filter((one) => one.name !== 'Vreme').map((one) => one.width)

      expect(seen.figures).toHaveLength(columns)

      if (!phone) {
        const time = seen.figures.find((one) => one.name === 'Vreme')?.width ?? Number.NaN

        expect(Math.max(...others) - Math.min(...others), JSON.stringify(seen.figures)).toBeLessThanOrEqual(AGREE)
        expect(time, JSON.stringify(seen.figures)).toBeGreaterThanOrEqual(Math.max(...others) - AGREE)
        expect(Math.max(...others), JSON.stringify(seen.figures)).toBeLessThanOrEqual(CAP)
      }

      expect(seen.said.length).toBeGreaterThan(10)

      if (who.includes('real names')) {
        expect(seen.said).toContain('Hadživukašinović')
        expect(seen.said).toContain('Weihnachtsmarathon')
      }

      expect(seen.broken, 'words broken inside the word').toEqual([])
      expect(seen.inside, 'the box of the table scrolls').toBeLessThanOrEqual(seen.outside)
      expect(probe.sideways).toBe(0)
    })
  }

  test(`the table fits its box while the question of the x stands over it, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `/sr/kalendar/${SLUG}`, '.ran-table tbody tr', ANSWERS)

    await page.locator('.ran-table').getByRole('button', { name: /^Obriši: / }).first().click()
    await page.getByRole('dialog', { name: 'Obriši rezultat?' }).waitFor({ state: 'visible' })

    const [inside, outside] = await page
      .locator('.table-scroll:has(> .ran-table)')
      .evaluate((box) => [box.scrollWidth, box.clientWidth])

    expect(inside).toBeLessThanOrEqual(outside ?? 0)
  })
}
