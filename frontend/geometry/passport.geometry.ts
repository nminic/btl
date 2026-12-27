import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE BUTTON AND THE WINDOW OF THE RUNNING PASSPORT, ASKED OF CHROME (the approved draft of 26.12.2026: the button at the right of
 * the name on a desktop and under what is known about him on a telephone; ADL A63). What the two do is `profile/passport.test.tsx`.
 *
 * 1. **The button stands where the draft draws it**, inside the page, and the parts are under it.
 * 2. **The whole picture is seen at once with both buttons**, in either shape, on a low telephone too, and choosing the other shape
 *    moves nothing. At 200% text the window is taller than the screen and scrolls, and only then.
 * 3. **Nothing of the window runs off its side**, and neither the page nor the window scrolls sideways.
 */

const read = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../src/test/mock/${name}.json`, import.meta.url), 'utf-8'))

const HIM = '000009'
const members = read('competitors')
const his = (Array.isArray(members) ? members : []).find((one: unknown) => Reflect.get(Object(one), 'memberNumber') === HIM)

const ANSWERS: Answers = {
  '/api/me': { role: 'competitor', account: 1, mailLanguage: 'sr', seasonsOpenForAReport: [], member: his },
  '/api/competitors': members,
  '/api/teams': read('teams'),
  '/api/pairs': [],
  '/api/results': read('results'),
  '/api/unscored-results': read('unscored-results'),
  '/api/ducats': read('ducats'),
  '/api/frozen-seasons': [],
}

const WIDTHS: At[] = [
  { width: 360, height: 664, text: 100 },
  { width: 360, height: 740, text: 200 },
  { width: 768, height: 1024, text: 100 },
  /* Low, as a laptop with the bars of its browser: higher, the widest the picture gets fits whatever the screen says. */
  { width: 1280, height: 560, text: 100 },
  { width: 1280, height: 800, text: 200 },
]

/** A picture of the size the server draws, which is all that is asked of it here. */
const drawn = (height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="${height}"><rect width="100%" height="100%" fill="#fff"/></svg>`

const box = async (page: Page, selector: string) =>
  page.locator(selector).evaluate((one) => {
    const { left, top, right, bottom } = one.getBoundingClientRect()

    return { left, top, right, bottom }
  })

for (const at of WIDTHS) {
  test(`the running passport: its button and the whole of its picture, ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, `/sr/takmicar/${HIM}-milica-bogdanovic`, '.passport-open', ANSWERS)

    await page.route('**/api/me/passport/**', (route) =>
      route.fulfill({ contentType: 'image/svg+xml', body: drawn(route.request().url().includes('/story/') ? 1920 : 1350) }),
    )

    const button = await box(page, '.passport-open')
    const name = await box(page, '.profile__title h1')
    const known = await box(page, '.profile__meta')
    const parts = await box(page, '.profile__belt')
    /* The width the draft changes at is asked in the letters of the reader's browser, as the sheet asks it. */
    const beside = at.width / (16 * (at.text / 100)) >= 43.75

    if (beside) {
      expect(button.left, 'the button is not at the right of the name').toBeGreaterThanOrEqual(name.right - SLACK)
      expect(button.top < name.bottom && button.bottom > name.top, 'the button is not level with the name').toBe(true)
      expect(Math.abs(button.right - parts.right), 'the button does not end where the head ends').toBeLessThanOrEqual(SLACK)
    } else {
      expect(button.top, 'the button is not under what is known about him').toBeGreaterThanOrEqual(known.bottom - SLACK)
      expect([button.left, button.right], 'the button is not as wide as the head').toEqual([parts.left, parts.right])
    }

    expect(button.bottom, 'the button stands in the row of the parts').toBeLessThanOrEqual(parts.top + SLACK)
    expect([probe.widened, probe.sideways], 'the page scrolls sideways').toEqual([0, 0])

    await page.locator('.passport-open').click()

    const choice = await page.locator('.passport__which .seg').evaluate((one) => {
      const { height } = one.getBoundingClientRect()
      const rows = new Set([...one.children].map((child) => (child instanceof HTMLElement ? child.offsetTop : 0))).size

      return { height, rows, radius: parseFloat(getComputedStyle(one).borderTopLeftRadius) }
    })

    /* Beside the picture the choices are buttons of their own and the group has no round corners at all. */
    if (at.width / (16 * (at.text / 100)) < 48.75) {
      if (choice.rows === 1) {
        expect(choice.radius * 2, 'a single row lost its round ends').toBeGreaterThanOrEqual(choice.height - SLACK)
      } else {
        expect(choice.radius, 'the two rows of the choice are drawn as an ellipse').toBeLessThanOrEqual(24 * (at.text / 100))
      }
    }

    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: 'Trkački pasoš' }).focus()
    await page.keyboard.press('Enter')

    const shapes = []

    for (const [choice, height] of [
      ['Facebook / Instagram', 1350],
      ['TikTok / priče', 1920],
    ] as const) {
      await page.getByRole('button', { name: choice }).focus()
      await page.keyboard.press('Enter')
      await page.waitForFunction(
        (tall) => document.querySelector<HTMLImageElement>('.passport__picture img')?.naturalHeight === tall,
        height,
      )

      const window = await page.locator('.prompt').evaluate((back) => {
        const sheet = back.querySelector('.prompt__sheet')
        const edges = (one: Element) => {
          const { left, top, right, bottom } = one.getBoundingClientRect()

          return { left, top, right, bottom }
        }

        return {
          sheet: sheet === null ? null : edges(sheet),
          inside: [...back.querySelectorAll('.prompt__sheet button, .prompt__sheet img')].map(edges),
          down: back.scrollHeight - back.clientHeight,
          sideways: back.scrollWidth - back.clientWidth,
        }
      })

      expect(window.inside.length, 'the picture, the cross, the two choices and „Sačuvaj sliku" are there').toBeGreaterThanOrEqual(5)

      for (const one of window.inside) {
        expect(one.left, 'something runs off the left of the window').toBeGreaterThanOrEqual((window.sheet?.left ?? 0) - SLACK)
        expect(one.right, 'something runs off the right of the window').toBeLessThanOrEqual((window.sheet?.right ?? 0) + SLACK)
      }

      expect(window.sideways, 'the window scrolls sideways').toBe(0)

      if (at.text === 100) {
        expect(window.down, 'the picture and its buttons are not seen at once').toBe(0)
      }

      shapes.push(window.inside)
    }

    expect(shapes[1], 'the window moves when the other shape is chosen').toEqual(shapes[0])
  })
}
