/**
 * A CASE ABOUT A MOMENT THE MACHINE CAN MISS. Some guards press a key „before a frame” or „within half a second”, and
 * on a loaded machine the press comes later than that: the case then asked about another moment and measured nothing.
 * Seen on 26.12.2026 in CI, where the focus reached the next comment two frames late and the case failed on its own
 * precondition and stopped a delivery.
 */
import type { Page } from '@playwright/test'
import { notMeasured, test } from './harness.ts'

/** The half second of a second press (`SECOND_PRESS_WITHIN`, `components/Prompt.tsx` and `pages/admin/lettersHand.ts`). */
const WITHIN = 500

const ATTEMPTS = 5

/**
 * ASKS AGAIN, ON A NEW PAGE, WHERE THE MOMENT WAS MISSED AND ONLY THERE. `attempt` answers null when it measured, and
 * then everything it asserts has held; it answers why where the moment was missed, **which it says before it asserts
 * anything**. A failed assertion is thrown out of here at once and is never asked again, which is the difference from
 * Playwright's `retries` (`playwright.config.ts` has none).
 */
export async function inItsMoment(attempt: () => Promise<string | null>): Promise<void> {
  /* Room for every attempt. */
  test.slow()

  const missed: string[] = []

  while (missed.length < ATTEMPTS) {
    const why = await attempt()

    if (why === null) {
      return
    }

    missed.push(why)
  }

  throw notMeasured(`${missed.join('; ')} (${String(ATTEMPTS)} tries)`)
}

/**
 * KEEPS, FOR EVERY O PRESSED FROM NOW ON, HOW LONG AFTER THE LAST NEW ITEM IT CAME: a card of a list or a window put on
 * the page or taken from it. That is no later than the moment the item is shown, from which the portal counts its half
 * second, so a press read as inside it here was inside it there.
 */
export async function clockTheNextItem(page: Page): Promise<void> {
  await page.evaluate(() => {
    let arrivedAt = Number.NaN

    new MutationObserver((records) => {
      const item = 'li[tabindex], [role="dialog"]'
      const moved = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes].some(
          (node) => node instanceof HTMLElement && (node.matches(item) || node.querySelector(item) !== null),
        ),
      )

      if (moved) {
        arrivedAt = performance.now()
      }
    }).observe(document.body, { childList: true, subtree: true })

    document.addEventListener(
      'keydown',
      (pressed) => {
        if (pressed.key === 'o') {
          Reflect.set(window, 'afterTheItem', performance.now() - arrivedAt)
        }
      },
      true,
    )
  })
}

/** Why the last O was no press inside the half second of a new item, or null where it was one. */
export async function missedTheHalfSecond(page: Page): Promise<string | null> {
  const after = await page.evaluate(() => Number(Reflect.get(window, 'afterTheItem') ?? Number.NaN))

  return after < WITHIN ? null : `the second O came ${String(Math.round(after))} ms after the new item, not inside its half second`
}
