import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE PROBES OF THE REVIEWER OF PR 952, SECOND ROUND (`rec-952-k2.md`, V1, V2, S1, S2), asked of Chrome: the half second and the gate
 * belong to a new item and not to a focus (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (g)).
 *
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
  { width: 1280, text: 100 },
]

/* „Timovi” is measured 600px high at 1280: since phase 4 of „Događaji” the strip has eleven entries and no longer makes the
   screen taller than 900px, so a window that high draws no scrollbar and the harness says NOT MEASURED. Headless Chrome reserves
   the gutter of `scrollbar-gutter: stable` only for a page that scrolls, the same as in `adminStrip.geometry.ts`. */
const tallEnoughToScroll = (at: At): At => (at.width === 1280 ? { ...at, height: 600 } : at)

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


const ON_CARD = () => document.activeElement instanceof HTMLElement && document.activeElement.matches('li[tabindex]')

for (const at of SCREENS) {
  const where = `${String(at.width)}px`

  test(`Item C1 Takmicari klik pa O odmah odlucuje, ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await page.waitForTimeout(1500)
    await window.locator('li[tabindex]').nth(1).click({ position: { x: 4, y: 4 } })
    expect(await page.evaluate(ON_CARD)).toBe(true)
    await page.keyboard.press('o')
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(2)
  })

  test(`Item C1c Takmicari klik pa O posle 600 ms odlucuje (kontrola), ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await page.waitForTimeout(1500)
    await window.locator('li[tabindex]').nth(1).click({ position: { x: 4, y: 4 } })
    expect(await page.evaluate(ON_CARD)).toBe(true)
    await page.waitForTimeout(600)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
  })

  test(`Item C2 Takmicari strelica pa O odmah odlucuje, ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await page.waitForTimeout(1500)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('o')
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(2)
  })

  async function timoviNext(page: Page, sent: string[]) {
    await page.getByRole('button', { name: 'Tim 20' }).filter({ visible: true }).first().click()
    await page.getByRole('dialog', { name: 'Predlog tima: Tim 20' }).locator('li[tabindex]').first().focus()
    await page.evaluate(TWO_FRAMES)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    const next = page.getByRole('dialog', { name: 'Predlog tima: Tim 21' })
    await next.waitFor({ state: 'visible' })
    return next
  }

  async function tabToCard(page: Page) {
    for (let step = 0; step < 6 && !(await page.evaluate(ON_CARD)); step += 1) {
      await page.keyboard.press('Tab')
    }
    expect(await page.evaluate(ON_CARD)).toBe(true)
  }

  test(`Item C3 Timovi prozor stoji 1,5 s, Tab pa O odmah odlucuje, ${where}`, async ({ open }) => {
    const { page } = await open(tallEnoughToScroll(at), '/sr/administracija/timovi?prikaz=akcija', '.team-table table tbody tr', TIMOVI)
    const sent = await decisionsOf(page)
    await timoviNext(page, sent)
    await page.waitForTimeout(1500)
    await tabToCard(page)
    await page.keyboard.press('o')
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(2)
  })

  test(`Item C4 Timovi prozor stoji 1,5 s, klik na karticu pa O odmah odlucuje, ${where}`, async ({ open }) => {
    const { page } = await open(tallEnoughToScroll(at), '/sr/administracija/timovi?prikaz=akcija', '.team-table table tbody tr', TIMOVI)
    const sent = await decisionsOf(page)
    const next = await timoviNext(page, sent)
    await page.waitForTimeout(1500)
    await next.locator('li[tabindex]').first().click({ position: { x: 4, y: 4 } })
    expect(await page.evaluate(ON_CARD)).toBe(true)
    await page.keyboard.press('o')
    await page.waitForTimeout(400)
    expect(sent).toHaveLength(2)
  })

  test(`Item C5 Timovi prozor tek predat, Tab pa O u prvih 500 ms se ne racuna, posle da, ${where}`, async ({ open }) => {
    const { page } = await open(tallEnoughToScroll(at), '/sr/administracija/timovi?prikaz=akcija', '.team-table table tbody tr', TIMOVI)
    const sent = await decisionsOf(page)
    await timoviNext(page, sent)
    await tabToCard(page)
    await page.waitForTimeout(60)
    await page.keyboard.press('o')
    await page.waitForTimeout(150)
    expect(sent).toHaveLength(1)
    await page.waitForTimeout(540)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
  })

  test(`Item C6 Takmicari strelica, O, sledeca kartica stize iz koda; O 60 ms posle iscrtavanja se ne racuna, ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)
    await page.waitForTimeout(800)
    await page.evaluate(() => {
      const seen = { t0: 0, at: -1 }
      Reflect.set(window, 'k2', seen)
      document.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') seen.t0 = performance.now() }, true)
      document.addEventListener('focusin', (e) => {
        if (seen.t0 > 0 && seen.at < 0 && e.target instanceof HTMLElement && e.target.matches('li[tabindex]') && document.querySelectorAll('[role=dialog] li[tabindex]').length === 2) seen.at = performance.now() - seen.t0
      }, true)
    })
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await expect.poll(() => page.evaluate(ON_CARD)).toBe(true)
    await page.evaluate(TWO_FRAMES)
    await page.waitForTimeout(60)
    await page.keyboard.press('o')
    await page.waitForTimeout(300)
    const arrived: number = await page.evaluate(() => Reflect.get(Reflect.get(window, 'k2'), 'at'))
    console.log(`Item C6 ${where}: fokus iz koda ${String(Math.round(arrived))} ms posle strelice, poslato ${String(sent.length)}`)
    expect({ sent: sent.length }).toEqual({ sent: 1 })
  })
}
