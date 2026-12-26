import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { notMeasured, settle, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { readPng } from './support/pixels.ts'
import { THE_PAGES } from './support/writtenPages.ts'

/**
 * THE LINE OF AN OUTLINED PILL, AS CHROME DRAWS IT ON A SCREEN AT 150% (owner, 25.12.2026: „Ovo se graficki raspada,
 * provali razliku u debljini okvira”; the reason and the measurement stand at `--line-pill` in `tokens.css`).
 *
 * Chrome is launched with the ratio forced, because only then is a border or an outline snapped to device pixels, and
 * the computed width is what is drawn. So the cascade is Chrome's: a second rule that writes the line thinner is seen,
 * and a thicker line, or one written in `rem`, is no fault.
 *
 * 1. **Every pill named below has a line of at least two device pixels** (the chips of the administration and the
 *    segmented control, on the public screens too).
 * 2. **On those screens of the administration no other visible pill has a thinner one**, so a new chip cannot be
 *    drawn with `1px`. A pill is wider than it is tall by a fifth at least and round to its ends; a circle is not one.
 * 3. **The line of the segmented control lies inside its box**, where its border was, and the border that keeps
 *    the room is one device pixel on every side, so the control takes no more room than it did.
 * 4. **The ring of focus of every button of that control is painted over its line.**
 *
 * Every screen is opened on a desktop and on a telephone, but the list of the leagues, which is measured as
 * the telephone draws it.
 *
 * NOT HELD: the outlined pills of the public screens other than the segmented control, and a chip that appears only in
 * a state no case here opens.
 */

const SCALE = 1.5

test.use({
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'], args: [`--force-device-scale-factor=${SCALE}`] },
})

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every answer of the sample, under the address it answers (`roster.geometry.ts` is the shape). */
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

const VISITOR: Answers = { ...everyAnswer(), '/api/frozen-seasons': [] }
const ADMIN: Answers = { ...VISITOR, '/api/me': { role: 'superadmin', account: 41, membershipBasis: null } }

/* Short, so that every desktop screen here scrolls and keeps its scrollbar. */
const DESKTOP: At = { width: 1280, text: 100, height: 400, ownScale: true }
const PHONE: At = { width: 360, text: 100, ownScale: true }

type Screen = {
  name: string
  at: At
  path: string
  ready: string
  answers: Answers
  /** Each has to be drawn: a screen that lost one measured nothing about it. */
  pills: readonly string[]
  /** Dots that have to be as wide as they are tall. */
  rounds?: readonly string[]
  /** A screen of the administration, where every other pill is asked too. */
  admin: boolean
  act?: (page: Page) => Promise<void>
}

const SCREENS: readonly Screen[] = [
  { name: 'front page', at: DESKTOP, path: '/sr', ready: '.home__next .seg', answers: VISITOR, pills: ['.seg'], admin: false },
  { name: 'BTL tables', at: DESKTOP, path: '/sr/tabela', ready: '.seg__b', answers: VISITOR, pills: ['.seg'], admin: false },
  { name: 'profile', at: DESKTOP, path: '/sr/takmicar/000002?sezona=sve', ready: '.profile__results .seg', answers: VISITOR, pills: ['.seg'], admin: false },
  {
    name: 'members, the panel open',
    at: DESKTOP,
    path: '/sr/administracija/takmicari?prikaz=svi&drzava=RS&mesto=Beograd&redosled=drzava-obrnuto',
    ready: 'table.two-lines__table tbody tr',
    answers: ADMIN,
    pills: ['.seg', '.roster-choice__chip', '.roster-panel__mark', '.roster-panel__order'],
    admin: true,
    act: async (page) => {
      await page.locator('.roster-panel__button').click()
      await page.locator('.roster-panel__sheet').waitFor()

      /* On a telephone a filter is a line that opens on a press, and the chosen town stands inside it. */
      for (const line of await page.locator('.roster-panel__toggle').filter({ hasText: /^Mesto/ }).all()) {
        await line.click()
      }
    },
  },
  { name: 'members', at: DESKTOP, path: '/sr/administracija/takmicari', ready: '.filter-row .seg', answers: ADMIN, pills: ['.seg', '.filter-row__kind'], admin: true },
  { name: 'events', at: DESKTOP, path: '/sr/administracija/dogadjaji', ready: '.filter-row .seg', answers: ADMIN, pills: ['.seg', '.filter-row__kind'], admin: true },
  { name: 'teams', at: DESKTOP, path: '/sr/administracija/timovi', ready: '.filter-row .seg', answers: ADMIN, pills: ['.seg', '.filter-row__kind'], admin: true },
  { name: 'leagues', at: PHONE, path: '/sr/administracija/lige?godina=2027', ready: 'table.two-lines__table tbody tr', answers: ADMIN, pills: ['.league-table__chip'], admin: true },
  { name: 'price list', at: DESKTOP, path: '/sr/administracija/cenovnik', ready: 'table.two-lines__table tbody tr .price-table__link', answers: ADMIN, pills: [], admin: true },
  { name: 'moderators', at: DESKTOP, path: '/sr/administracija/moderatori', ready: 'table.moderators tbody tr', answers: ADMIN, pills: [], admin: true },
  { name: 'sponsors', at: DESKTOP, path: '/sr/administracija/sponzori', ready: 'table.two-lines__table tbody tr .sponsor-switch', answers: ADMIN, pills: ['.sponsor-switch__track'], rounds: ['.sponsor-switch__knob'], admin: true },
  {
    name: 'window of writing',
    at: DESKTOP,
    path: '/sr/administracija/strane',
    ready: 'table.two-lines__table tbody tr .page-table__link',
    answers: THE_PAGES,
    pills: ['.seg'],
    admin: true,
    act: async (page) => {
      await page.getByRole('button', { name: /^Opšti pravilnik/ }).filter({ visible: true }).first().click()
      await page.getByRole('dialog').locator('.seg').first().waitFor()
    },
  },
]

/** What a desktop screen draws, asked of a telephone too, where a sheet may write a pill of its own. */
const EVERY_SCREEN: readonly Screen[] = SCREENS.flatMap((screen) =>
  screen.at === DESKTOP ? [screen, { ...screen, name: `${screen.name}, telephone`, at: PHONE }] : [screen],
)

/** Every visible pill with a line, the thicker of its border and its outline in device pixels. */
function readThePills(page: Page, named: readonly string[]) {
  return page.evaluate((selectors) => {
    const seen = (colour: string) => colour !== 'transparent' && !/^rgba\(.*, 0\)$/.test(colour)

    const lineOf = (element: Element) => {
      const style = getComputedStyle(element)
      const border = style.borderTopStyle !== 'none' && seen(style.borderTopColor) ? parseFloat(style.borderTopWidth) : 0
      const outline = style.outlineStyle !== 'none' && seen(style.outlineColor) ? parseFloat(style.outlineWidth) : 0

      return Math.max(border, outline) * devicePixelRatio
    }

    const said = (element: Element) => `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}`

    return {
      ratio: devicePixelRatio,
      named: selectors.map((selector) => ({
        selector,
        lines: [...document.querySelectorAll(selector)]
          .filter((element) => element.checkVisibility())
          .map(lineOf),
      })),
      thin: [...document.querySelectorAll('body *')]
        .filter((element) => {
          const box = element.getBoundingClientRect()

          return (
            element.checkVisibility() &&
            box.width >= box.height * 1.2 &&
            box.height > 2 &&
            parseFloat(getComputedStyle(element).borderTopLeftRadius) >= box.height / 2 - 0.5
          )
        })
        .filter((element) => lineOf(element) > 0 && lineOf(element) < 1.99)
        .map((element) => `${said(element)} ${lineOf(element).toFixed(2)}`),
      offsets: [...document.querySelectorAll('.seg')].map((element) => {
        const style = getComputedStyle(element)

        return parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
      }),
      /* The room the clear border keeps, on each side, in device pixels. */
      borders: [...document.querySelectorAll('.seg')].flatMap((element) => {
        const style = getComputedStyle(element)

        return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].map(
          (width) => Math.round(parseFloat(width) * devicePixelRatio * 100) / 100,
        )
      }),
    }
  }, named)
}

for (const screen of EVERY_SCREEN) {
  test(`the line of every pill is two device pixels at 150%: ${screen.name}`, async ({ open }) => {
    const { page } = await open(screen.at, screen.path, screen.ready, screen.answers)

    if (screen.act !== undefined) {
      await screen.act(page)
      await settle(page, screen.ready)
    }

    const read = await readThePills(page, screen.pills)

    if (read.ratio !== SCALE) {
      throw notMeasured(`Chrome draws at a ratio of ${read.ratio} and not at the forced ${SCALE}`)
    }

    /* A dot is as wide as it is tall at this density too: its height follows the line round it. */
    for (const selector of screen.rounds ?? []) {
      const sizes = await page.locator(selector).filter({ visible: true }).evaluateAll((all) =>
        all.map((one) => {
          const { width, height } = one.getBoundingClientRect()

          return { width, apart: Math.abs(width - height) }
        }),
      )

      expect(sizes.length, `no ${selector} is drawn`).toBeGreaterThan(0)
      expect(Math.max(...sizes.map((one) => one.apart)), `the difference of the two sides of ${selector}`).toBeLessThan(0.1)
      /* A dot of no size would be as wide as it is tall too. */
      expect(Math.min(...sizes.map((one) => one.width)), `the width of ${selector}`).toBeGreaterThan(4)
    }

    for (const { selector, lines } of read.named) {
      expect(lines.length, `no ${selector} is drawn`).toBeGreaterThan(0)
      expect(Math.min(...lines), `the line of ${selector}, in device pixels`).toBeGreaterThanOrEqual(1.99)
    }

    if (screen.admin) {
      expect(read.thin, 'a pill with a thinner line').toEqual([])
    }

    for (const beyond of read.offsets) {
      expect(Math.abs(beyond), 'the line of the segmented control does not lie inside its box').toBeLessThanOrEqual(0.01)
    }

    expect(
      read.borders.filter((width) => Math.abs(width - 1) > 0.01),
      'the segmented control keeps more or less room than a border of one device pixel',
    ).toEqual([])
  })
}

test('the ring of focus of every button of the segmented control is painted over its line', async ({ open }) => {
  const { page } = await open(DESKTOP, '/sr/tabela', '.seg__b', VISITOR)
  const buttons = page.locator('.seg').first().locator('.seg__b')
  const count = await buttons.count()

  if (count < 3) {
    throw notMeasured(`the filter drew ${count} buttons, so there is no first, middle and last to ask about`)
  }

  /* By the keyboard, so the ring is drawn. */
  await buttons.first().focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Shift+Tab')

  for (let i = 0; i < count; i += 1) {
    const button = buttons.nth(i)

    if (i > 0) {
      await page.keyboard.press('Tab')
    }

    const box = await button.boundingBox()

    if (box === null || !(await button.evaluate((one) => one === document.activeElement && one.matches(':focus-visible')))) {
      throw notMeasured(`button ${i + 1} of the filter shows no ring of focus`)
    }

    /* The ring stands 2px off the button and is 2px wide, and the line of the group runs from 3px off it inwards: a
       column of the picture across both, over the middle of the button. */
    const shot = readPng(
      await page.screenshot({ clip: { x: box.x + box.width / 2, y: box.y - 4, width: 1, height: 2 } }),
    )
    const accent = await button.evaluate((one) => getComputedStyle(one).outlineColor)
    const drawn = Array.from({ length: shot.height }, (_, row) => `rgb(${shot.at(0, row).join(', ')})`)

    expect(drawn, `the line of the group is painted across the ring of focus of button ${i + 1}`).toEqual(
      drawn.map(() => accent),
    )
  }
})
