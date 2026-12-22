import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE PROBES OF THE REVIEWER OF PR 957 (`rec-957.md`, R2), asked of Chrome as cases of decision (h) (owner, 21.12.2026, PDL „Događaji
 * faza 2 (radna lista)”, (h): „Pola sekunde štiti samo karticu koja se upravo pojavila: posle odluke o kartici 1, strelica do kartice
 * 3 koja je bila na ekranu sve vreme pa O u prvih pola sekunde odobrava karticu 3”).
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


const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 1280, text: 100 },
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


const ON_CARD = () => document.activeElement instanceof HTMLElement && document.activeElement.matches('li[tabindex]')

for (const at of SCREENS) {
  const where = `${String(at.width)}px`

  test(`R2 Takmicari: O, card 2 from the code, ArrowDown to card 3 on the page all along, O at once, ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)
    await page.waitForTimeout(800)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await expect.poll(() => page.evaluate(ON_CARD)).toBe(true)
    await page.evaluate(TWO_FRAMES)
    await page.waitForTimeout(60)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('o')
    await page.waitForTimeout(300)
    console.log(`R2 ${where}: poslato ${String(sent.length)}`)
    expect({ sent: sent.length }).toEqual({ sent: 2 })
  })

  test(`R1 Takmicari: O with a slow answer, ArrowDown to card 2 while it is out, O 100 ms after card 1 left, ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent: string[] = []

    await page.route('**/api/verification/*/decision', async (route) => {
      sent.push(new URL(route.request().url()).pathname)
      await new Promise((done) => setTimeout(done, 400))

      return route.fulfill({ status: 200, json: {} })
    })
    await takmicari(page)

    await page.waitForTimeout(800)
    await page.keyboard.press('o')
    await page.keyboard.press('ArrowDown')
    /* The change is waited for inside the page, frame by frame: `expect.poll` asks every 100, 250 and 500 ms, so it saw it
       some 600 ms late, past the half second, and the case measured nothing (review of PR 957, round 2, S3). */
    await page.waitForFunction(() => document.querySelectorAll('[role="dialog"] li[tabindex]').length === 2, undefined, {
      polling: 'raf',
    })
    await page.waitForTimeout(100)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
  })

  test(`R2c Takmicari: the same, O 600 ms after the arrow, ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)
    await page.waitForTimeout(800)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await expect.poll(() => page.evaluate(ON_CARD)).toBe(true)
    await page.waitForTimeout(600)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
  })
}
