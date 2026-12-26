import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { clockTheNextItem, inItsMoment, missedTheHalfSecond } from './support/moment.ts'

/**
 * A HELD LETTER IN THE WINDOWS OF THE WORK LISTS OF „TAKMIČARI” AND „TIMOVI” IS ONE PRESS, A LETTER HEARS NOTHING UNTIL THE CARD
 * IT IS PRESSED AT HAS BEEN DRAWN, AND A QUICK SECOND PRESS OF THE LETTER BEFORE IS NOT COUNTED, ASKED OF CHROME (owner,
 * 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (d), (e) and (f): „Isto pravilo (držano slovo i brz drugi pritisak) važi i
 * na radnim listama Takmičara i Timova”). The same questions `heldLetterInTheWindow.geometry.ts` asks of the windows of
 * „Događaji”, over `PendingQueue` and the box `useTheLettersOfAQueue` draws around it.
 *
 * <p>**The held key is Playwright's own** (`keyboard.down` again and again without `up`, which Chrome sends as `repeat`), and
 * **the letter before the frame is sent from inside the page**, in the task of the focus that reaches the card, which runs before
 * the frame that draws it: nothing outside can be that fast, and a case says it measured nothing where the focus never came.
 * The first card is decided with the pointer where the case asks about a letter at the next card, so that the quick second press
 * of (e) cannot stand in for the gate.
 */

test.use({ theDay: '2026-10-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(join(MOCK, `${name}.json`), 'utf-8'))

  return read
}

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

const ADMIN = { role: 'superadmin', account: 41, membershipBasis: null }
const ROSTER: { seasonOnSale: number; competitors: Record<string, unknown>[] } = sample('roster')
const VERIFICATION = sample<Record<string, unknown>[]>('verification')

/** Three biographies of one member waiting, so the window of „Takmičari” has a next card to give the focus to. */
const BIOGRAPHIES = Array.from({ length: 3 }, (_, at) => ({
  ...VERIFICATION.find((one) => one.id === 'ver-bio-1'),
  id: `ver-bio-${String(at + 1)}`,
  memberNumber: '000010',
  date: `2026-12-1${String(at + 1)}`,
}))

/** Three proposals of teams waiting, of members who lead no team, so each is a window of its own when the one before is decided. */
const PROPOSALS = Array.from({ length: 3 }, (_, at) => ({
  ...VERIFICATION.find((one) => one.queue === 'teams'),
  id: String(20 + at),
  date: `2026-12-${String(17 + at)}`,
  kind: '',
  subjectId: '',
  subject: `Tim ${String(20 + at)}`,
  memberNumber: `00090${String(at)}`,
  who: `Član ${String(20 + at)}`,
}))

const TAKMICARI: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': ADMIN,
  '/api/verification': BIOGRAPHIES,
  '/api/roster': {
    seasonOnSale: ROSTER.seasonOnSale,
    competitors: ROSTER.competitors.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one)),
  },
}

const TIMOVI: Answers = { ...everyAnswer(), '/api/frozen-seasons': [], '/api/me': ADMIN, '/api/verification': PROPOSALS }

const SCREENS: At[] = [
  { width: 360, text: 100 },
  /* 600px high, so the page is taller than the window and the desktop draws its scrollbar, which the harness asks for
     (`support/harness.ts`): since phase 4 of „Događaji” the strip has eleven entries and no longer makes every screen of the
     administration taller than 900px. Headless Chrome reserves the gutter of `scrollbar-gutter: stable` only for a page that
     scrolls, measured 21.12.2026. */
  { width: 1280, text: 100, height: 600 },
]

const TWO_FRAMES = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))

/** Every decision the page sent; each is answered with 200. */
async function decisionsOf(page: Page): Promise<string[]> {
  const sent: string[] = []

  await page.route('**/api/verification/*/decision', (route) => {
    sent.push(new URL(route.request().url()).pathname)

    return route.fulfill({ status: 200, json: {} })
  })

  return sent
}

async function takmicari(page: Page) {
  await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()
  const window = page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

  await window.waitFor({ state: 'visible' })
  await window.locator('li[tabindex]').first().focus()
  await page.evaluate(TWO_FRAMES)

  return window
}

for (const at of SCREENS) {
  const where = `${String(at.width)}px, text ${String(at.text)}%`

  test(`„Takmičari”: an O held down decides one card and no more, at ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)

    await takmicari(page)

    for (let repeat = 0; repeat < 12; repeat += 1) {
      await page.keyboard.down('o')
      await page.waitForTimeout(100)
    }

    await page.keyboard.up('o')
    await page.waitForTimeout(300)

    expect(sent).toHaveLength(1)
  })

  test(`„Takmičari”: a second O in the first moments of the next card decides nothing, and after half a second it does, at ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
      const sent = await decisionsOf(page)

      await takmicari(page)
      await clockTheNextItem(page)
      await page.keyboard.press('o')
      await expect.poll(() => sent.length).toBe(1)
      await page.waitForTimeout(60)
      await page.keyboard.press('o')
      await page.waitForTimeout(150)

      const missed = await missedTheHalfSecond(page)

      if (missed !== null) {
        return missed
      }

      expect(sent).toHaveLength(1)

      await page.waitForTimeout(540)
      await page.keyboard.press('o')
      await expect.poll(() => sent.length).toBe(2)

      return null
    })
  })

  test(`„Takmičari”: another letter in the first moments of the next card is a press of its own, at ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)

    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await page.evaluate(TWO_FRAMES)
    await page.waitForTimeout(60)
    /* V is not the letter that decided the card before: the half second of (e) is about the same letter alone. */
    await page.keyboard.press('v')
    await expect(window.locator('li[tabindex]').first().getByRole('textbox')).toBeVisible()
    expect(sent).toHaveLength(1)
  })

  test(`„Takmičari”: an O sent when the focus reaches the next card, before a frame, decides nothing, at ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
      const sent = await decisionsOf(page)
      const window = await takmicari(page)

      await page.evaluate(() => {
        const seen = { removedAt: -1, pressed: false, framesAtPress: -1 }
        let frames = 0

        Reflect.set(window, 'atTheNextCard', seen)

        const count = (): void => {
          frames += 1
          requestAnimationFrame(count)
        }

        requestAnimationFrame(count)

        /* The frame in which the decided card left, so the press knows how many have gone since (review of PR 965, N1). */
        new MutationObserver((changes, watch) => {
          const left = changes.some((change) => [...change.removedNodes].some((node) => node instanceof HTMLElement && node.matches('li[tabindex]')))

          if (left) {
            seen.removedAt = frames
            watch.disconnect()
          }
        }).observe(document.body, { childList: true, subtree: true })

        document.addEventListener(
          'focusin',
          (focused) => {
            if (!seen.pressed && focused.target instanceof HTMLElement && focused.target.matches('li[tabindex]')) {
              seen.pressed = true

              /* A microtask of the task that moved the focus: before any frame whatever the load, where a message heard in a later task could
                 arrive two frames on and measure a gate that had already opened. */
              queueMicrotask(() => {
                seen.framesAtPress = frames - seen.removedAt
                ;(document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }))
              })
            }
          },
          true,
        )
      })

      /* With the pointer, so that the letter sent at the next card is no quick second press of the one before it. */
      await window.getByRole('button', { name: /^Odobri/ }).first().click()
      await page.waitForTimeout(600)

      const seen: { removedAt: number; pressed: boolean; framesAtPress: number } = await page.evaluate(() => {
        const read = Reflect.get(window, 'atTheNextCard')

        return {
          removedAt: Number(Reflect.get(read, 'removedAt')),
          pressed: Reflect.get(read, 'pressed') === true,
          framesAtPress: Number(Reflect.get(read, 'framesAtPress')),
        }
      })

      if (!seen.pressed || seen.removedAt < 0) {
        return 'the focus never reached a next card, so no letter was sent at it'
      }

      /* The gate is two frames: a focus that came later than that would make this a case about another moment. */
      if (seen.framesAtPress >= 2) {
        return `the focus reached the next card ${String(seen.framesAtPress)} frames after the decided one had gone`
      }

      expect(sent).toHaveLength(1)

      return null
    })
  })

  test(`„Timovi”: the card of the next window hears an O only once it is drawn and the half second has gone, at ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/timovi?prikaz=akcija', '.team-table table tbody tr', TIMOVI)
      const sent = await decisionsOf(page)

      await page.getByRole('button', { name: 'Tim 20' }).filter({ visible: true }).first().click()
      await page.getByRole('dialog', { name: 'Predlog tima: Tim 20' }).locator('li[tabindex]').first().focus()
      await page.evaluate(TWO_FRAMES)
      await clockTheNextItem(page)
      await page.keyboard.press('o')
      await expect.poll(() => sent.length).toBe(1)

      const next = page.getByRole('dialog', { name: 'Predlog tima: Tim 21' })

      await next.waitFor({ state: 'visible' })

      /* The card is given the focus and an O, and a repeat of it, are sent in the same task: nothing has been drawn. */
      await next.locator('li[tabindex]').first().evaluate((card) => {
        if (card instanceof HTMLElement) {
          card.focus()
          card.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }))
          card.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true, repeat: true }))
        }
      })
      await page.waitForTimeout(150)
      expect(sent).toHaveLength(1)

      /* Drawn, but a second press of the letter that decided the card before, in the first moments: not counted. The half second is
         counted from the window put on the page, so no pause is added here that a slow machine could stretch past it. */
      await page.keyboard.press('o')
      await page.waitForTimeout(150)

      const missed = await missedTheHalfSecond(page)

      if (missed !== null) {
        return missed
      }

      expect(sent).toHaveLength(1)

      await page.waitForTimeout(540)
      await page.keyboard.down('o')
      await page.keyboard.down('o')
      await page.keyboard.up('o')
      await expect.poll(() => sent.length).toBe(2)
      await page.waitForTimeout(300)
      expect(sent).toHaveLength(2)

      return null
    })
  })
}
