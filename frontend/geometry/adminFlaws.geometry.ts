import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { test } from './support/harness.ts'
import type { Answers } from './support/harness.ts'

/**
 * A SMALL FAULT OF THE ADMINISTRATION, ASKED OF CHROME (the UX agent's survey of 28.11.2026, over the
 * screens as they stand): jsdom lays nothing out, so none of the four can be seen anywhere else.
 *
 * 1. **The names of the moderators are never broken inside a word**: moved to `moderatorsList.geometry.ts` with
 *    the screen of the approved draft (29.11.2026).
 * 2. **The box of the description of a proposed team is dressed as the boxes beside it** (the portal has one
 *    theme, the dark one): the same border, ground, colour and typeface as the input of the name.
 * 3. and 4. were asked of the screen of payments and of the queue of results, and went with them (the end of this file).
 *
 * Every case asks, as well, that what it measures was on the page: a table with no row would pass them all.
 */

function SAMPLE_OF<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(fileURLToPath(new URL(`../src/test/mock/${name}.json`, import.meta.url)), 'utf-8'))

  return read
}

const ME: Answers = { '/api/me': { role: 'superadmin', account: 41, membershipBasis: null } }

/* ---------------------------------------------------------------- 1. the moderators

   Asked since 29.11.2026 in `moderatorsList.geometry.ts`, with the screen the owner approved (draft `06-moderatori`):
   the same two samples, the same words that may never break, the box that may not slide, and the owner's allowance
   for the long surname (PDL, 28.11.2026, „Uz kvarove administracije (PR 850)"), at more widths and sizes of text. */

/* ---------------------------------------------------------------- 2. the box of a team's description */

test('the description of a proposed team is dressed as the boxes beside it', async ({ open }) => {
  const { page } = await open(
    /* 600px high, so the page is taller than the window and the desktop draws its scrollbar, which the harness asks for. */
    { width: 1280, text: 100, height: 600 },
    '/sr/administracija/timovi',
    '.team-table table tbody tr',
    {
      '/api/me': ME['/api/me'],
      '/api/verification': SAMPLE_OF<Record<string, unknown>[]>('verification').filter((one) => one.queue === 'teams'),
      '/api/competitors': [],
      '/api/teams': [],
    },
  )

  /* The card of a proposal is in the window of its item since phase 3 of the screen „Timovi”. */
  await page.getByRole('button', { name: /^Odobri predlog/ }).first().click()
  await page.getByRole('dialog', { name: /^Predlog tima:/ }).waitFor()

  /* The fields of a proposal are drawn on „Ispravi" (owner, 28.11.2026, O4; approved draft 07c). */
  await page.getByRole('button', { name: 'Ispravi' }).first().click()
  await page.locator('.pending__fields textarea').waitFor()

  const dressed = await page.evaluate(() => {
    const look = (selector: string) => {
      const one = document.querySelector(selector)

      if (one === null) {
        throw new Error(`nothing on the page matches ${selector}`)
      }

      const style = getComputedStyle(one)

      return {
        border: `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`,
        ground: style.backgroundColor,
        colour: style.color,
        font: style.fontFamily,
        radius: style.borderTopLeftRadius,
      }
    }

    return { box: look('.pending__fields textarea'), beside: look('.pending__fields input[type="text"]') }
  })

  expect(dressed.box).toEqual(dressed.beside)
})

/* THE MEMBER NUMBER UNDER THE NAME ON THE SCREEN OF PAYMENTS stood here, and went with that screen in phase 5d of „Takmičari”
   (22.12.2026).

   THE COLUMN OF THE MEMBER IN THE QUEUE OF RESULTS stood here, and went with that queue in phase 4 of „Događaji”
   (21.12.2026); the member of a run is a cell of the screen „Događaji”, measured in `eventTable.geometry.ts`. */
