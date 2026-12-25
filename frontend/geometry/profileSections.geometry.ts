import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, notMeasured, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE DISTANCES BETWEEN THE BLOCKS OF A PROFILE, AND THE NUMBER BESIDE „PLANIRANE TRKE", ASKED OF CHROME at 360,
 * 768 and 1280 (owner, 30.11.2026, PDL „Uz naslov „Planirane trke” stoji broj": „Rastojanje vertikalno između
 * boksa za Svojim rečima i Planiranih trka treba da bude isto kao od dugmića Rezultati / Priznanja do Svojim
 * rečima, a da toliko bude i od Planirane trke do Trke").
 *
 * <ol>
 * <li><b>A, the distance from the foot of the parts („Rezultati", „Priznanja") to the top of the box of the
 * words</b>, is the one the other two are asked against: from the foot of the last box of that row to the top of
 * the heading „Planirane trke", and from the foot of „Planirane trke" (folded: the foot of its heading; open: the
 * foot of its table) to the top of the heading „Trke". All within half a pixel.
 * <li><b>The same where there is nothing to plan</b>: the block is not drawn and the heading „Trke" stands at
 * A from the box of the words, as it does with the block between them.
 * <li><b>The same where the member has written no words about himself</b>: the box is drawn with the sentence
 * that says so, and every distance is the same.
 * <li><b>The headings of the two blocks are one height</b> (the button of the first is no taller than its words),
 * <b>the number is drawn beside the words while the block is folded</b>, and <b>a press 10px above the words still
 * opens it</b>: the button's reach is the finger's, 2.75rem, laid over the words and not made of room.
 * </ol>
 *
 * <p><b>Since 25.12.2026 three cards stand between that row and the two blocks</b> (the records, the standing and the
 * bars, `pages/profile/Progress.tsx`; owner: „stavi lične rekorde između gornja tri i nova dva widgeta"), so „the row"
 * the next block is asked against is the last of them, and the distances above and between the cards are asked to be
 * the one between the cards of the first row.
 *
 * <p><b>Relations, never pixels</b>, as in `settings.geometry.ts`: every distance is read from the page and
 * compared with the one distance the owner named.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every answer of the sample, under the address it answers. */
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

const SAMPLE: Answers = { ...everyAnswer(), '/api/frozen-seasons': [] }

const competitors = (): Record<string, unknown>[] => {
  const all: unknown = JSON.parse(readFileSync(join(MOCK, 'competitors.json'), 'utf-8'))

  if (!Array.isArray(all)) {
    throw notMeasured('the competitors of the sample are not a list')
  }

  return all
}

/** A member in good standing, who is shown who is going (`roles/activeMemberOrAdministration.ts`). */
const READER = '000003'

const meAs = (number: string): unknown => ({
  role: 'competitor',
  account: 1,
  mailLanguage: 'sr',
  seasonsOpenForAReport: [2027],
  member: competitors().find((one) => one.memberNumber === number),
})

/** Has words about himself and plans races. */
const WITH_WORDS = '000001'

/** Has no words about himself (`bio` is the empty string in the sample) and plans races. */
const WITHOUT_WORDS = '000002'

/** Has words and plans nothing. */
const PLANS_NOTHING = '000007'

const WIDTHS: At[] = [360, 768, 1280].map((width) => ({ width, text: 100 }))

type Seen = {
  /** The foot of the parts, which is where the owner measures from. */
  parts: number
  /** The top of the box of the words. */
  words: number
  /** The foot of what the next block stands under: the last card of the standing and the bars. */
  row: number
  /** The distances between the row of the words, the records, and the standing with the bars. */
  between: number[]
  /** The distance between two cards of the first row. */
  cards: number
  planned: { top: number; bottom: number; height: number; foot: number; count: { width: number; left: number } | null } | null
  results: { top: number; height: number }
}

/** Every edge the guard compares, in one pass over the page. */
const measure = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const edge = (selector: string): DOMRect => {
      const one = document.querySelector(selector)

      if (one === null) {
        throw new Error(`NOT MEASURED: ${selector} is not on the page`)
      }

      return one.getBoundingClientRect()
    }
    const tabs = [...document.querySelectorAll('nav[aria-label="Delovi profila"] a')].map((one) => one.getBoundingClientRect().bottom)
    const heading = document.querySelector('#profile-planned')
    const table = document.querySelector('.profile__planned .table-scroll')
    const open = document.querySelector('.profile__planned-toggle')?.getAttribute('aria-expanded') === 'true'
    const count = document.querySelector('#profile-planned .profile__count')?.getBoundingClientRect() ?? null

    return {
      parts: Math.max(...tabs),
      words: edge('.profile__bio').top,
      row: edge('.progress').bottom,
      cards: Number.parseFloat(getComputedStyle(document.querySelector('.profile__row--bio') ?? document.body).rowGap),
      between: [
        edge('.progress__card').top - edge('.profile__row--bio').bottom,
        edge('.progress').top - edge('.progress__card').bottom,
      ],
      planned:
        heading === null
          ? null
          : {
              top: heading.getBoundingClientRect().top,
              bottom: heading.getBoundingClientRect().bottom,
              height: heading.getBoundingClientRect().height,
              foot: open && table !== null ? table.getBoundingClientRect().bottom : heading.getBoundingClientRect().bottom,
              count: count === null ? null : { width: count.width, left: count.left },
            },
      results: { top: edge('#profile-results').top, height: edge('#profile-results').height },
    }
  })

const open = (page: Page) => page.getByRole('button', { name: /^Planirane trke/ })

for (const at of WIDTHS) {
  for (const [name, member, plans] of [
    ['a member with words and planned races', WITH_WORDS, true],
    ['a member with no words of his own and planned races', WITHOUT_WORDS, true],
    ['a member who plans nothing', PLANS_NOTHING, false],
  ] as const) {
    test(`the blocks of the profile of ${name} stand one distance apart, folded and open, at ${label(at)}`, async ({
      open: openPage,
    }) => {
      const { page, probe } = await openPage(at, `/sr/takmicar/${member}`, '#profile-results', {
        ...SAMPLE,
        '/api/me': meAs(READER),
      })

      if (plans) {
        await open(page).waitFor({ state: 'visible', timeout: 15_000 })
      } else {
        /* Give the three lists time to arrive: a block that is about to be drawn must not be missed. */
        await page.waitForTimeout(500)
      }

      const folded = await measure(page)
      const owed = folded.words - folded.parts

      expect(owed, 'the box of the words does not stand under the parts').toBeGreaterThan(0)

      for (const one of folded.between) {
        expect(Math.abs(one - folded.cards), 'the cards of the records and of the standing are not as far apart as the cards of the first row').toBeLessThanOrEqual(SLACK)
      }

      if (!plans) {
        expect(folded.planned, 'a member who plans nothing is drawn a block of planned races').toBeNull()
        expect(Math.abs(folded.results.top - folded.row - owed), 'the heading of the results is not one distance under the words').toBeLessThanOrEqual(SLACK)
        expect(probe.sideways).toBe(0)

        return
      }

      const block = folded.planned

      if (block === null) {
        throw notMeasured('the planned races are not drawn for a member who plans')
      }

      expect(Math.abs(block.top - folded.row - owed), 'FOLDED: „Planirane trke" is not as far under the words as the words are under the parts').toBeLessThanOrEqual(SLACK)
      expect(Math.abs(folded.results.top - block.foot - owed), 'FOLDED: „Trke" is not as far under „Planirane trke" as the words are under the parts').toBeLessThanOrEqual(SLACK)
      expect(Math.abs(block.height - folded.results.height), 'the heading of the planned races is not as high as the heading of the results').toBeLessThanOrEqual(SLACK)

      /* THE NUMBER, drawn while the block is folded and beside the words, as „Trke 283" has it. */
      expect(block.count, 'the number of the planned races is not drawn').not.toBeNull()
      expect(block.count?.width ?? 0, 'the number of the planned races has no width').toBeGreaterThan(0)

      /* THE REACH OF THE PRESS: a press 10px above the words, where the heading used to be tall enough to take it. */
      const toggle = open(page)

      /* Into the window first: a point outside it answers nothing. */
      await toggle.evaluate((one) => {
        one.scrollIntoView({ block: 'center' })
      })

      const words = await toggle.boundingBox()

      if (words === null) {
        throw notMeasured('the button of the planned races has no box')
      }

      const caught = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.closest('button')?.getAttribute('aria-expanded') ?? null,
        [words.x + 4, words.y - 10],
      )

      expect(caught, 'a press 10px above the words does not reach the button').toBe('false')

      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await page.locator('.profile__planned .table-scroll').waitFor({ state: 'visible' })

      const opened = await measure(page)
      const shown = opened.planned

      if (shown === null) {
        throw notMeasured('the planned races vanished when opened')
      }

      expect(Math.abs(shown.top - opened.row - owed), 'OPEN: „Planirane trke" is not as far under the words as the words are under the parts').toBeLessThanOrEqual(SLACK)
      expect(shown.foot, 'OPEN: the table is not under the heading').toBeGreaterThan(shown.bottom)
      expect(Math.abs(opened.results.top - shown.foot - owed), 'OPEN: „Trke" is not as far under the table as the words are under the parts').toBeLessThanOrEqual(SLACK)
      expect(probe.sideways).toBe(0)
    })
  }
}
