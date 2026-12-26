import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE COLUMNS OF THE TABLE OF RESULTS ON A PROFILE, ASKED OF CHROME (owner, 29.11.2026, from a screenshot of a
 * profile on a wide screen: „Pogledaj koliko je bezrazložno široka kolona za naziv trke, a zaglavlje za uspon i
 * spust se prelomilo u dva reda. Možeš li to lepo rešiti?").
 *
 * <ol>
 * <li><b>The heads of the figures are one line</b>, at the browser's own text, on every width at which the
 * columns of the climb and the fall are drawn (700px and up): the words of every head stand on one line and do
 * not run out of their cell.
 * <li><b>The five figures are one width from 780px</b> (the length, the climb, the fall, the time and the
 * points, within a pixel), the head and the cells of a column the same, and <b>the race is not wider than what
 * the figures leave</b>: the table less the date less five shares of 12,5%. The share is the rule written in
 * `Profile.css`; the old rule left the race 580px of a table of 1068.
 * <li><b>A race name is not broken inside a word</b> and no cell of the race runs out of its column, at every
 * width from 700px; the page does not move sideways and, at the browser's own text, neither does the box of
 * the table (PDL P24: the box scrolls only at an enlarged text).
 * </ol>
 *
 * Between 700 and 780px the figures keep their own floors and may differ (the length needs more than the
 * points); that is written in `Profile.css` and is not asked here, except that the heads are one line.
 *
 * <p><b>A telephone draws three columns</b> (owner, 26.12.2026): the race, the distance with the time under it
 * under „Km / vreme" in one line, and the points; every name of a race is one line, cut where it is longer.
 *
 * <p><b>Relations, never pixels</b>, but for the 12,5% and the date column, which are the rule itself.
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

const EVERY: Answers = everyAnswer()

/** The member with the most runs of the sample, so the names of the races are the many of the league. */
const PATH = '/sr/takmicar/000021?sezona=sve'

const SHARE = 0.125

const WIDTHS: At[] = [360, 700, 768, 780, 1000, 1280, 1600].flatMap((width) =>
  ([100, 200] as const).map((text): At => ({ width, text })),
)

for (const at of WIDTHS) {
  test(`the table of results on a profile: heads in one line, figures one width, race not wider than needed, ${label(at)}`, async ({
    open,
  }) => {
    const { page, probe } = await open(at, PATH, '#profile-results', EVERY)

    const seen = await page.evaluate(() => {
      const table = document.querySelector('.profile__results .table')
      const box = document.querySelector('.profile__results .table-scroll')

      if (table === null || box === null) {
        return null
      }

      const heads = [...table.querySelectorAll('thead th')].map((th) => {
        const range = document.createRange()

        range.selectNodeContents(th)

        return {
          text: (th.textContent ?? '').trim(),
          width: th.getBoundingClientRect().width,
          lines: new Set([...range.getClientRects()].map((one) => Math.round(one.top))).size,
          overflow: th.scrollWidth - th.clientWidth,
        }
      })
      const cells = (column: number) => [...table.querySelectorAll(`tbody td:nth-child(${column})`)]

      return {
        heads,
        table: table.getBoundingClientRect().width,
        boxOverflow: box.scrollWidth - box.clientWidth,
        rows: table.querySelectorAll('tbody tr').length,
        /* The widths of the cells of a column, which a fixed table gives every row alike. */
        cellWidths: [1, 2, 3, 4, 5, 6, 7].map((column) => cells(column).map((cell) => cell.getBoundingClientRect().width)),
        /* What a telephone draws: the heads that have a box, how many lines the head of the distance takes,
           how tall the tallest link of a race is in lines of its own text, and how many times are drawn under
           a distance. */
        drawnHeads: [...table.querySelectorAll('thead th')].filter((th) => th.getClientRects().length > 0).length,
        lengthHeadLines: (() => {
          const range = document.createRange()
          const word = table.querySelector('thead th:nth-child(3) .table__phone-only')

          range.selectNodeContents(word ?? table)

          return new Set([...range.getClientRects()].map((one) => Math.round(one.top))).size
        })(),
        nameLines: Math.max(
          ...[...table.querySelectorAll('tbody td:nth-child(2) a')].map((link) =>
            Math.round(
              (Math.max(...[...link.getClientRects()].map((one) => one.top)) -
                Math.min(...[...link.getClientRects()].map((one) => one.top))) /
                Number.parseFloat(getComputedStyle(link).fontSize),
            ),
          ),
        ),
        cutNames: cells(2).filter((cell) => cell.scrollWidth > cell.clientWidth).length,
        times: [...table.querySelectorAll('tbody td:nth-child(3) .table__phone-only')].filter(
          (one) => one.getClientRects().length > 0,
        ).length,
        /* How far the letters of the distance and of the time under it end from the right edge a cell leaves them. */
        fromTheRight: cells(3).flatMap((cell) => {
          const edge = cell.getBoundingClientRect().right - Number.parseFloat(getComputedStyle(cell).paddingRight)
          const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
          const gaps: number[] = []

          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            const range = document.createRange()

            range.selectNodeContents(node)

            const boxes = [...range.getClientRects()]

            /* The words for a reader are clipped to a pixel, and no line of figures is that narrow. */
            if (node.parentElement?.closest('.visually-hidden') === null && boxes.length > 0) {
              gaps.push(edge - Math.max(...boxes.map((one) => one.right)))
            }
          }

          return gaps
        }),
        raceOverflow: Math.max(...cells(2).map((cell) => cell.scrollWidth - cell.clientWidth)),
      }
    })

    expect(seen, 'the profile drew no table of results').not.toBeNull()

    if (seen === null) {
      return
    }

    expect(seen.rows, 'rows to read').toBeGreaterThan(10)
    expect(probe.widened, 'the page was widened by the table').toBe(0)
    expect(probe.sideways, 'the page scrolls sideways').toBe(0)
    expect(seen.heads, 'seven heads').toHaveLength(7)

    const figures = seen.heads.slice(2)

    if (at.width < 700) {
      expect(seen.drawnHeads, 'a telephone draws three columns').toBe(3)
      expect(seen.times, 'a time under every distance').toBe(seen.rows)
      if (at.text === 100) {
        expect(seen.fromTheRight.length, 'a distance and a time in every row').toBeGreaterThanOrEqual(2 * seen.rows)
        expect(Math.max(...seen.fromTheRight.map(Math.abs)), 'a distance or a time does not end at the right').toBeLessThanOrEqual(1)
      }
      expect(seen.nameLines, 'a name of a race takes a second line').toBe(0)
      /* The set-up holds names longer than their column, or one line would be no news. */
      if (at.text === 100) {
        expect(seen.cutNames, 'no name is longer than its column').toBeGreaterThan(0)
        expect(seen.lengthHeadLines, '„Km / vreme" breaks into lines').toBe(1)
      }
    }

    if (at.text === 100) {
      expect(seen.boxOverflow, 'the box of the table scrolls at the browser\'s own text').toBeLessThanOrEqual(SLACK)

      for (const head of at.width >= 700 ? seen.heads : []) {
        expect(head.lines, `the head „${head.text}" breaks into lines`).toBe(1)
        expect(head.overflow, `the head „${head.text}" runs out of its cell`).toBeLessThanOrEqual(SLACK)
      }

      /* A telephone cuts the name to an ellipsis on purpose (PDL P24), so only the wide layout is asked. */
      if (at.width >= 700) {
        expect(seen.raceOverflow, 'a name of a race runs out of its column, which is a word broken or a word cut').toBeLessThanOrEqual(SLACK)
      }
    }

    /* The query that makes them one width is in `em` (48,75em), so it moves with the text. */
    if (at.width >= 780 * (at.text / 100)) {
      const widths = figures.map((head) => head.width)

      expect(Math.max(...widths) - Math.min(...widths), `the five figures are not one width: ${widths.join(', ')}`).toBeLessThanOrEqual(1)

      for (const column of [2, 3, 4, 5, 6]) {
        const cells = seen.cellWidths[column] ?? []

        expect(Math.max(...cells) - Math.min(...cells), `the cells of column ${column + 1} differ among the rows`).toBeLessThanOrEqual(SLACK)
        expect(Math.abs((cells[0] ?? 0) - (figures[column - 2]?.width ?? 0)), `column ${column + 1}: the head and the body differ`).toBeLessThanOrEqual(SLACK)
      }

      if (at.text === 100) {
        const date = seen.heads[0]?.width ?? 0
        const race = seen.heads[1]?.width ?? 0

        expect(Math.abs((widths[0] ?? 0) - seen.table * SHARE), 'a figure is not 12,5% of the table').toBeLessThanOrEqual(1)
        expect(race, 'the race is wider than the table less the date less five shares').toBeLessThanOrEqual(
          seen.table - date - 5 * seen.table * SHARE + 1,
        )
      }
    }
  })
}
