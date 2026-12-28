import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { test } from './support/harness.ts'
import { inItsMoment } from './support/moment.ts'
import type { At } from './support/harness.ts'

/**
 * WHAT IS PRESSED AT A THING THAT HAS JUST CHANGED, ASKED OF CHROME (review of PR 1116): a click made while another
 * decision is out and a letter held over the change keep the silence going, and the answer to a press the silence
 * swallowed is on the screen wherever the button stands. What only a browser answers is what it brings into sight
 * (`scrollIntoView`, which jsdom does not have) and what a key held down sends.
 */

test.use({ theDay: '2026-10-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(join(MOCK, `${name}.json`), 'utf-8'))

  return read
}

const ADMIN = { role: 'superadmin', account: 41, membershipBasis: null }
const ROSTER: { seasonOnSale: number; competitors: Record<string, unknown>[] } = sample('roster')
const VERIFICATION = sample<Record<string, unknown>[]>('verification')

const EVERY_ANSWER = Object.fromEntries(
  ['events', 'races', 'results', 'competitors', 'teams', 'pairs'].map((name) => [`/api/${name}`, sample(name)]),
)

const BIOGRAPHIES = Array.from({ length: 2 }, (_, at) => ({
  ...VERIFICATION.find((one) => one.id === 'ver-bio-1'),
  id: `ver-bio-${String(at + 1)}`,
  memberNumber: '000010',
  date: `2026-12-1${String(at + 1)}`,
}))

const ANSWERS = {
  ...EVERY_ANSWER,
  '/api/me': ADMIN,
  '/api/frozen-seasons': [],
  '/api/statements/lines': [],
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

const CHANGED = 'Tekst je promenjen, pogledaj ga ponovo.'

const TWO_FRAMES = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))

/**
 * The window of the biographies, where the first decision is refused as one about a text written over, the list read after
 * it arrives `late` milliseconds later with other words, and a second decision is refused `second` milliseconds after that.
 */
async function aWindowThatChanges(page: Page, late: number, second: number): Promise<{ sent: string[]; window: Locator }> {
  const sent: string[] = []

  await page.route(
    (url) => url.pathname === '/api/verification',
    async (route) => {
      const changed = sent.length > 0

      if (changed) {
        await new Promise((done) => setTimeout(done, late))
      }

      return route.fulfill({ json: BIOGRAPHIES.map((one) => ({ ...one, body: changed ? 'Nove reči.' : 'Stare reči.' })) })
    },
  )
  await page.route('**/api/verification/*/decision', async (route) => {
    sent.push(String(route.request().postData()))

    if (sent.length === 1) {
      return route.fulfill({ status: 409, json: { reason: CHANGED } })
    }

    await new Promise((done) => setTimeout(done, second))

    return route.fulfill({ status: 409, json: { reason: CHANGED } })
  })
  await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()

  const window = page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

  await window.waitFor({ state: 'visible' })
  await window.locator('li[tabindex]').first().focus()
  await page.evaluate(TWO_FRAMES)
  await page.waitForTimeout(600)

  return { sent, window }
}

/** A click where the button stands now, a button that says it cannot act included, which `click()` would wait for. */
async function pressAt(page: Page, button: Locator): Promise<void> {
  await button.scrollIntoViewIfNeeded()

  const box = await button.boundingBox()

  if (box === null) {
    throw new Error('the button draws no box')
  }

  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

for (const at of SCREENS) {
  const where = `${String(at.width)}px`

  test(`clicks made while another decision is out keep a changed card silent, ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', ANSWERS)
      const { sent, window } = await aWindowThatChanges(page, 500, 1200)
      const second = window.locator('li[tabindex]').nth(1)
      const approve = second.getByRole('button', { name: 'Odobri' })

      await window.locator('li[tabindex]').first().getByRole('button', { name: 'Odobri' }).click()
      await expect.poll(() => sent.length).toBe(1)
      await expect.poll(() => approve.getAttribute('aria-disabled')).toBe('false')
      /* The words of this card have not changed yet: its decision goes, and is out while they do. */
      await pressAt(page, approve)
      await expect.poll(() => sent.length).toBe(2)
      await second.getByText('Nove reči.').waitFor({ state: 'attached' })

      let last = Date.now()
      let longest = 0

      /* From before one press to after the next: what a slow machine spends inside a press is rest of the hand too. */
      for (let press = 0; press < 9; press += 1) {
        const begun = Date.now()

        await pressAt(page, approve)
        longest = Math.max(longest, Date.now() - last)
        last = begun
        await page.waitForTimeout(180)
      }

      if (longest >= 450) {
        return `the hand rested for ${String(longest)} ms between two clicks`
      }

      expect(sent).toHaveLength(2)
      await expect(second.getByText(CHANGED)).toBeInViewport()

      await page.waitForTimeout(700)
      await pressAt(page, approve)
      await expect.poll(() => sent.length).toBe(3)
      expect(sent[2]).toContain('Nove reči.')

      return null
    })
  })

  test(`an O held over the change keeps the card silent, ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', ANSWERS)
      const { sent, window } = await aWindowThatChanges(page, 300, 0)
      const second = window.locator('li[tabindex]').nth(1)

      await second.focus()
      await page.evaluate(TWO_FRAMES)

      let last = Date.now()
      let longest = 0

      /* The first press of the held key is the decision the server refuses; the rest are repeats over the change. */
      for (let repeat = 0; repeat < 28; repeat += 1) {
        const begun = Date.now()

        await page.keyboard.down('o')
        longest = Math.max(longest, Date.now() - last)
        last = begun
        await page.waitForTimeout(50)
      }

      await page.keyboard.up('o')
      await page.waitForTimeout(30)
      await page.keyboard.press('o')
      longest = Math.max(longest, Date.now() - last)

      if (longest >= 450) {
        return `the key rested for ${String(longest)} ms`
      }

      await expect(second.getByText('Nove reči.')).toBeAttached()
      await page.waitForTimeout(200)
      expect(sent).toHaveLength(1)
      await expect(second.getByText(CHANGED)).toBeInViewport()

      await page.waitForTimeout(700)
      await page.keyboard.press('o')
      await expect.poll(() => sent.length).toBe(2)
      expect(sent[1]).toContain('Nove reči.')

      return null
    })
  })
}

const RACE = sample<{ id: number; name: string; date: string }[]>('races')[0]

const NEW_RACE = {
  ...VERIFICATION.find((one) => one.queue === 'comments'),
  id: '9401',
  queue: 'results',
  kind: '',
  subjectId: '',
  body: '',
  memberNumber: '000003',
  who: 'Član 1',
  subject: 'Nova trka 1',
  raceId: null,
  raceDate: RACE?.date,
  raceKind: 'length',
  distanceKm: 10,
  ascentM: 50,
  descentM: 50,
  seconds: 3600,
  eventKind: 'race',
  eventName: 'Nova trka 1',
  city: 'Beograd',
  country: 'RS',
}

/* The button that stands furthest under the sentence, and the panel it stands over. */
for (const at of [...SCREENS, { width: 360, text: 200 } satisfies At]) {
  const where = `${String(at.width)}px, text ${String(at.text)}%`

  test(`the answer to a press swallowed far from its sentence is brought into sight, at ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/dogadjaji?prikaz=akcija', '.event-table__table tbody tr', {
        ...ANSWERS,
        '/api/verification': [NEW_RACE],
      })
      const sent: string[] = []

      await page.route(
        (url) => url.pathname === '/api/verification',
        (route) => route.fulfill({ json: [{ ...NEW_RACE, runSentAt: sent.length === 0 ? '2026-07-08T07:00:00Z' : '2026-07-09T07:00:00Z' }] }),
      )
      await page.route('**/api/verification/*/decision', (route) => {
        sent.push(String(route.request().postData()))

        return route.fulfill({ status: 409, json: { reason: 'Prijava je izmenjena.' } })
      })
      await page.getByRole('button', { name: /^Upiši trku: / }).filter({ visible: true }).first().click()

      const window = page.getByRole('dialog', { name: /^Upiši trku: / })

      await window.waitFor({ state: 'visible' })
      /* A press made at once from where the window was opened answers nothing (`Prompt`). */
      await page.waitForTimeout(600)
      await window.getByRole('button', { name: /^Odbij, uz razlog/ }).click()
      await window.getByRole('textbox', { name: /Razlog odbijanja/ }).fill('Nema dokaza')

      const approve = window.getByRole('button', { name: /^Odobri sa ovom trkom/ })

      await approve.scrollIntoViewIfNeeded()
      await window.getByRole('button', { name: 'Odbij uz ovaj razlog' }).click()
      await window.getByText('Prijava je izmenjena.').waitFor({ state: 'attached' })
      /* The panel is put on the page anew for the run sent again, so the button may be taken away while it is reached. */
      await expect(() => approve.scrollIntoViewIfNeeded({ timeout: 1000 })).toPass({ intervals: [20], timeout: 10_000 })

      const started = Date.now()

      await approve.click()

      if (Date.now() - started >= 450) {
        return `the press was made ${String(Date.now() - started)} ms after the changed run`
      }

      await page.waitForTimeout(200)

      const why = window.getByText('Prijava je promenjena, pogledaj je ponovo.')

      expect(sent).toHaveLength(1)
      /* All of it but what a fraction of a pixel at the edge it was brought to leaves out. */
      await expect(why).toBeInViewport({ ratio: 0.98 })
      await expect(approve).toBeFocused()

      return null
    })
  })
}
