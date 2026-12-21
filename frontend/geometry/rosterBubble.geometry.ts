import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE BUBBLE OF AN ACTION'S OUTCOME ON „TAKMIČARI”, ASKED OF CHROME (owner, 19.12.2026, PDL anchor „Poruka o ishodu
 * radnje na Takmičarima je oblačić”: „Ovako neka poruka ne sme da se pojavi i gurne celu tabelu nanize”).
 *
 * 1. **The table is where it was**: the first row stands at the same height before the message and while it is shown.
 * 2. **The bubble is inside the screen** and the page does not scroll sideways, at 360, 768 and 1280.
 * 3. **It is in the lower corner on a computer and the whole width at the bottom on a telephone.**
 * 4. **A click goes through it** to the control under it (owner, 20.12.2026, PDL anchor „Klik prolazi kroz oblačić”).
 * 5. **The footer can be scrolled above it**, and the page does not move when the message comes and goes at the bottom.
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

const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  /* The first row of the sample is the member whose wish for Viber is ticked below. */
  '/api/members/000003/data': {},
}

const SCREENS: { at: At; corner: boolean }[] = [
  { at: { width: 360, text: 100, height: 640 }, corner: false },
  { at: { width: 768, text: 100, height: 800 }, corner: true },
  { at: { width: 1280, text: 100, height: 800 }, corner: true },
]

for (const { at, corner } of SCREENS) {
  test(`the outcome of an action is a bubble over the screen and the table does not move, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, '/sr/administracija/takmicari', 'table.two-lines__table tbody tr', SAMPLE)

    await page.getByRole('button', { name: /^Svi takmičari/ }).click()
    await expect(page.getByRole('button', { name: /^Svi takmičari/ })).toHaveAttribute('aria-pressed', 'true')
    await page.mouse.move(1, 1)

    const before = await page.evaluate(() => document.querySelector('tbody tr')?.getBoundingClientRect().top ?? NaN)

    await page.getByRole('checkbox', { name: /^Viber,/ }).first().click()
    const bubble = page.locator('.toast__bubble')

    await expect(bubble).toBeVisible()
    await page.mouse.move(1, 1)

    const after = await page.evaluate(() => document.querySelector('tbody tr')?.getBoundingClientRect().top ?? NaN)
    const box = await bubble.boundingBox()
    const view = await page.evaluate(() => ({ width: document.documentElement.clientWidth, height: window.innerHeight }))

    expect(Math.abs(after - before), 'the table moved when the message came').toBeLessThanOrEqual(0.5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
    expect(box, 'the bubble has a box').not.toBeNull()
    expect(box?.x).toBeGreaterThanOrEqual(0)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(view.width + 0.5)
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(view.height + 0.5)
    expect(probe.sideways, 'the page scrolls sideways').toBe(0)

    if (corner) {
      expect((box?.x ?? 0) + (box?.width ?? 0), 'in the right corner').toBeGreaterThan(view.width - 40)
      expect(box?.width ?? 0, 'not the whole width').toBeLessThan(view.width / 2)
    } else {
      expect(box?.width ?? 0, 'the whole width less the gutter').toBeGreaterThan(view.width - 40)
    }
  })
}

for (const { at } of SCREENS) {
  test(`a click goes through the bubble, and the foot of the page can be scrolled above it, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari', 'table.two-lines__table tbody tr', SAMPLE)

    await page.getByRole('button', { name: /^Svi takmičari/ }).click()
    await expect(page.getByRole('button', { name: /^Svi takmičari/ })).toHaveAttribute('aria-pressed', 'true')
    await page.mouse.move(1, 1)
    await page.getByRole('checkbox', { name: /^Viber,/ }).first().click()

    const bubble = page.locator('.toast__bubble')

    await expect(bubble).toBeVisible()

    /* A control of the page is scrolled to the height of the bubble and pressed where the two overlap. The pointer must
       reach the control, and never the bubble. */
    const reached = await page.evaluate(() => {
      const box = document.querySelector('.toast__bubble')?.getBoundingClientRect()

      if (box === undefined) {
        return { overlapped: 0, reached: 0, missed: [] }
      }

      let overlapped = 0
      let reachedIt = 0
      const missed: string[] = []

      for (const control of document.querySelectorAll<HTMLElement>('main button, main input, main a')) {
        const now = control.getBoundingClientRect()
        window.scrollTo(0, window.scrollY + now.top + now.height / 2 - (box.top + box.height / 2))
        const rect = control.getBoundingClientRect()
        const left = Math.max(rect.left, box.left)
        const right = Math.min(rect.right, box.right)
        const top = Math.max(rect.top, box.top)
        const bottom = Math.min(rect.bottom, box.bottom)

        /* The overlap is in both directions: a control that shares the bubble's columns but is above or below it
           is not under it (review of PR 935, N4). */
        if (right - left < 4 || bottom - top < 4) {
          continue
        }

        overlapped += 1

        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
        const label = control.closest('label')

        /* A label that is `null` on both sides is not a label that matches (review of PR 935, N4). */
        if (
          hit !== null &&
          !hit.closest('.toast') &&
          (hit === control || control.contains(hit) || (label !== null && hit.closest('label') === label))
        ) {
          reachedIt += 1
        } else {
          missed.push(`${control.getAttribute('aria-label') ?? control.textContent ?? ''} -> ${hit?.className.toString() ?? 'nothing'}`)
        }
      }

      return { overlapped, reached: reachedIt, missed }
    })

    expect(reached.overlapped, 'a control stood under the bubble, so the case measures something').toBeGreaterThan(0)
    expect(reached.missed, 'every control under the bubble was reached by the pointer').toEqual([])
    expect(reached.reached).toBe(reached.overlapped)

    /* The foot of the page: scrolled to the end, the last link of the footer ends above the bubble. */
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const room = await page.evaluate(() => ({
      footer: Math.max(...[...document.querySelectorAll('footer a')].map((one) => one.getBoundingClientRect().bottom)),
      bubble: document.querySelector('.toast__bubble')?.getBoundingClientRect().top ?? NaN,
    }))

    expect(room.footer, 'the footer ends above the bubble').toBeLessThanOrEqual(room.bubble)

    /* The page does not move at the bottom when the message goes. */
    const before = await page.evaluate(() => window.scrollY)

    await expect(bubble).toBeHidden({ timeout: 6000 })
    expect(await page.evaluate(() => window.scrollY), 'the page moved when the message went').toBe(before)
  })
}
