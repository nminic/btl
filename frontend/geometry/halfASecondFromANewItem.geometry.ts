import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { clockTheNextItem, inItsMoment, missedTheHalfSecond } from './support/moment.ts'

/**
 * THE HALF SECOND OF A QUICK SECOND PRESS IS COUNTED FROM A NEW ITEM AND FROM NOTHING ELSE, ASKED OF CHROME IN THE THREE WORK LISTS
 * „DOGAĐAJI”, „TAKMIČARI” AND „TIMOVI” (owner, 21.12.2026, PDL „Događaji faza 2 (radna lista)”, (g): „Pola sekunde iz (e) meri se
 * samo od pojave nove stavke; pomeranje fokusa po kartici koja je već na ekranu (strelica, Tab, klik) ne pokreće čekanje, pa
 * brzo „Tab, O” odmah radi”). Reviewers of PRs 951 and 952 measured, in these cases' own words: „↓ O” faster than half a second
 * swallowed (S2), „Tab, O” in „Timovi” swallowed (S3), a first O after a task decided with a click swallowed (S1), and the
 * clock counted from the window put on the page and not from the card shown (S4) with no case to say so.
 *
 * <p>Every case that answers a question about a second press is asked **with a hand that did not hold the key down**: one press
 * of the letter, a pause, then the case's own press. Where the case needs the letter NOT to be in the hand, the first card is
 * decided with the pointer.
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

const BIOGRAPHIES = Array.from({ length: 4 }, (_, at) => ({
  ...VERIFICATION.find((one) => one.id === 'ver-bio-1'),
  id: `ver-bio-${String(at + 1)}`,
  memberNumber: '000010',
  date: `2026-12-1${String(at + 1)}`,
}))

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

/* „Događaji”: comments of one event waiting, and reports of one race waiting. */
const RACES = sample<{ id: number; name: string; date: string; eventId: number }[]>('races')
const RESULTS = sample<{ raceId: number }[]>('results')
const EVENTS = sample<{ id: number; name: string }[]>('events')
const RACE = RACES.find((one) => RESULTS.some((result) => result.raceId === one.id))
const EVENT = EVENTS.find((one) => one.id === RACE?.eventId)
const COMMENT = VERIFICATION.find((one) => one.queue === 'comments')

const comment = (at: number) => ({
  ...COMMENT,
  id: String(9301 + at),
  queue: 'comments',
  kind: '',
  subjectId: String(EVENT?.id),
  subject: EVENT?.name,
  body: `Komentar broj ${String(at + 1)} koji čeka.`,
  who: `Autor ${String(at + 1)}`,
  date: `2026-07-0${String(at + 1)}`,
})

const report = (at: number) => ({
  ...COMMENT,
  id: String(9101 + at),
  queue: 'results',
  kind: '',
  subjectId: '',
  body: '',
  memberNumber: '000003',
  who: `Član ${String(at + 1)}`,
  subject: RACE?.name,
  raceId: RACE?.id,
  raceDate: RACE?.date,
  raceKind: 'length',
  distanceKm: 10,
  ascentM: 50,
  descentM: 50,
  seconds: 3600 + at,
  eventKind: 'race',
})

const EVERY = Object.fromEntries(['events', 'races', 'results', 'competitors', 'teams', 'pairs'].map((name) => [`/api/${name}`, sample(name)]))
const answersWith = (verification: unknown[]): Answers => ({ ...EVERY, '/api/me': ADMIN, '/api/frozen-seasons': [], '/api/verification': verification })
const COMMENTS: Answers = answersWith([0, 1, 2, 3].map(comment))
const REPORTS: Answers = answersWith([0, 1, 2, 3].map(report))
const DOGADJAJI = '/sr/administracija/dogadjaji?prikaz=akcija'
const DOGADJAJI_READY = '.event-table__table tbody tr'

const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 1280, text: 100 },
]

/* „Timovi” is measured 600px high at 1280: since phase 4 of „Događaji” the strip has eleven entries and no longer makes the
   screen taller than 900px, so a window that high draws no scrollbar and the harness says NOT MEASURED. Headless Chrome reserves
   the gutter of `scrollbar-gutter: stable` only for a page that scrolls, the same as in `adminStrip.geometry.ts`. */
const tallEnoughToScroll = (at: At): At => (at.width === 1280 ? { ...at, height: 600 } : at)

const TWO_FRAMES = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))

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

async function comments(page: Page) {
  await page.getByRole('button', { name: /^Komentari na čekanju: / }).filter({ visible: true }).first().click()
  const window = page.getByRole('dialog', { name: /^Komentari na čekanju: / })

  await window.waitFor({ state: 'visible' })
  await page.evaluate(TWO_FRAMES)

  return window
}

async function timovi(page: Page, name: string) {
  const window = page.getByRole('dialog', { name: `Predlog tima: ${name}` })

  await window.waitFor({ state: 'visible' })
  await page.evaluate(TWO_FRAMES)

  return window
}

/** Tab until the focus is on a card of the window, as the hand of a keyboard reaches it. */
async function tabToACard(page: Page): Promise<void> {
  for (let tabs = 0; tabs < 15; tabs += 1) {
    if (await page.evaluate(() => document.activeElement?.matches('li[tabindex]') === true)) {
      return
    }

    await page.keyboard.press('Tab')
  }

  throw new Error('NOT MEASURED: Tab never reached a card')
}

for (const at of SCREENS) {
  const where = `${String(at.width)}px, text ${String(at.text)}%`

  test(`„Takmičari”: an arrow, then an O at once, over a card on the page all along, decides it, at ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)

    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(3)
    await page.waitForTimeout(1500)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
  })

  test(`„Takmičari”: the first O at a card after a card decided with the pointer decides it though an O decided the one before, at ${where}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
    const sent = await decisionsOf(page)
    const window = await takmicari(page)

    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await page.waitForTimeout(800)
    await window.getByRole('button', { name: /^Odobri/ }).first().click()
    await expect.poll(() => sent.length).toBe(2)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await page.evaluate(TWO_FRAMES)
    await page.waitForTimeout(60)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(3)
  })

  test(`„Takmičari”: the half second runs from the card shown, not from the window put on the page, at ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI)
      const sent = await decisionsOf(page)
      const window = await takmicari(page)

      await page.waitForTimeout(1000)
      await clockTheNextItem(page)
      await page.keyboard.press('o')
      await expect.poll(() => sent.length).toBe(1)
      await expect.poll(() => window.locator('li[tabindex]').count()).toBe(3)
      await page.evaluate(TWO_FRAMES)
      await page.waitForTimeout(60)
      await page.keyboard.press('o')
      await page.waitForTimeout(400)

      const missed = await missedTheHalfSecond(page)

      if (missed !== null) {
        return missed
      }

      expect(sent).toHaveLength(1)

      return null
    })
  })

  test(`„Timovi”: Tab to a card of a window that has stood for a while, then an O at once, decides it, at ${where}`, async ({ open }) => {
    const { page } = await open(tallEnoughToScroll(at), '/sr/administracija/timovi?prikaz=akcija', '.team-table table tbody tr', TIMOVI)
    const sent = await decisionsOf(page)

    await page.getByRole('button', { name: 'Tim 20' }).filter({ visible: true }).first().click()
    await (await timovi(page, 'Tim 20')).locator('li[tabindex]').first().focus()
    await page.evaluate(TWO_FRAMES)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await timovi(page, 'Tim 21')
    await page.waitForTimeout(1500)
    await tabToACard(page)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
  })

  test(`„Timovi”: the first O at a window after a window decided with the pointer decides it though an O decided the one before, at ${where}`, async ({ open }) => {
    const { page } = await open(tallEnoughToScroll(at), '/sr/administracija/timovi?prikaz=akcija', '.team-table table tbody tr', TIMOVI)
    const sent = await decisionsOf(page)

    await page.getByRole('button', { name: 'Tim 20' }).filter({ visible: true }).first().click()
    await (await timovi(page, 'Tim 20')).locator('li[tabindex]').first().focus()
    await page.evaluate(TWO_FRAMES)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    const second = await timovi(page, 'Tim 21')

    await page.waitForTimeout(800)
    await second.getByRole('button', { name: /^Odobri/ }).first().click()
    await expect.poll(() => sent.length).toBe(2)
    const third = await timovi(page, 'Tim 22')

    await third.locator('li[tabindex]').first().focus()
    await page.waitForTimeout(60)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(3)
  })

  test(`„Događaji”: an arrow, then an O at once, over a comment on the page all along, decides it, at ${where}`, async ({ open }) => {
    const { page } = await open(at, DOGADJAJI, DOGADJAJI_READY, COMMENTS)
    const sent = await decisionsOf(page)
    const window = await comments(page)

    await window.locator('li[tabindex]').first().focus()
    await page.evaluate(TWO_FRAMES)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(3)
    await page.waitForTimeout(1500)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(2)
  })

  test(`„Događaji”: the first O at a comment after a comment decided with the pointer decides it, at ${where}`, async ({ open }) => {
    const { page } = await open(at, DOGADJAJI, DOGADJAJI_READY, COMMENTS)
    const sent = await decisionsOf(page)
    const window = await comments(page)

    await window.locator('li[tabindex]').first().focus()
    await page.evaluate(TWO_FRAMES)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await page.waitForTimeout(800)
    await window.getByRole('button', { name: /^Odobri/ }).first().click()
    await expect.poll(() => sent.length).toBe(2)
    await expect.poll(() => window.locator('li[tabindex]').count()).toBe(2)
    await page.evaluate(TWO_FRAMES)
    await page.waitForTimeout(60)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(3)
  })

  test(`„Događaji”: the half second of the comments runs from the comment shown, not from the window put on the page, at ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, DOGADJAJI, DOGADJAJI_READY, COMMENTS)
      const sent = await decisionsOf(page)
      const window = await comments(page)

      await window.locator('li[tabindex]').first().focus()
      await page.waitForTimeout(1000)
      await clockTheNextItem(page)
      await page.keyboard.press('o')
      await expect.poll(() => sent.length).toBe(1)
      await expect.poll(() => window.locator('li[tabindex]').count()).toBe(3)
      await page.evaluate(TWO_FRAMES)
      await page.waitForTimeout(60)
      await page.keyboard.press('o')
      await page.waitForTimeout(400)

      const missed = await missedTheHalfSecond(page)

      if (missed !== null) {
        return missed
      }

      expect(sent).toHaveLength(1)

      return null
    })
  })

  test(`„Događaji”: another letter in the first moments of the next report is a press of its own, at ${where}`, async ({ open }) => {
    const { page } = await open(at, DOGADJAJI, DOGADJAJI_READY, REPORTS)
    const sent = await decisionsOf(page)

    await page.getByRole('button', { name: /^Odobri prijavu: / }).filter({ visible: true }).first().click()
    const window = page.getByRole('dialog', { name: /^Prijava rezultata: / })

    await window.waitFor({ state: 'visible' })
    await page.evaluate(TWO_FRAMES)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect(window.getByText('Član 2')).toBeVisible()
    await page.evaluate(TWO_FRAMES)
    await page.waitForTimeout(60)
    /* V is not the letter that decided the report before: the half second is about the same letter alone. */
    await page.keyboard.press('v')
    await expect(window.getByRole('textbox', { name: /Razlog odbijanja/ })).toBeVisible()
    expect(sent).toHaveLength(1)
  })

  test(`„Događaji”: an O asked for in the frame after the next report stands is not heard, with no O in the hand, at ${where}`, async ({ open }) => {
    const { page } = await open(at, DOGADJAJI, DOGADJAJI_READY, REPORTS)
    const sent = await decisionsOf(page)

    await page.getByRole('button', { name: /^Odobri prijavu: / }).filter({ visible: true }).first().click()
    const window = page.getByRole('dialog', { name: /^Prijava rezultata: / })

    await window.waitFor({ state: 'visible' })
    await page.evaluate(TWO_FRAMES)
    await page.evaluate(() => {
      const who = () => document.querySelector('.event-work__who')?.textContent ?? ''
      const seen = { pressed: false }

      Reflect.set(window, 'asked', seen)
      new MutationObserver(() => {
        if (who().startsWith('Član 2') && !seen.pressed) {
          seen.pressed = true
          requestAnimationFrame(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true })))
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true })
    })
    /* With the pointer, so that no quick second press of an O stands in for the frames. */
    await window.locator('[data-key="o"]').click()
    await expect.poll(() => sent.length).toBe(1)
    await page.waitForTimeout(500)

    const asked: boolean = await page.evaluate(() => Reflect.get(Reflect.get(window, 'asked'), 'pressed') === true)

    expect(asked, 'NOT MEASURED: the next report never stood').toBe(true)
    expect(sent).toHaveLength(1)
  })

  test(`„Događaji”: the first O at a report after a report decided with the pointer decides it though an O decided the one before, at ${where}`, async ({ open }) => {
    const { page } = await open(at, DOGADJAJI, DOGADJAJI_READY, REPORTS)
    const sent = await decisionsOf(page)

    await page.getByRole('button', { name: /^Odobri prijavu: / }).filter({ visible: true }).first().click()
    const window = page.getByRole('dialog', { name: /^Prijava rezultata: / })

    await window.waitFor({ state: 'visible' })
    await page.evaluate(TWO_FRAMES)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(1)
    await expect(window.getByText('Član 2')).toBeVisible()
    await page.waitForTimeout(800)
    await window.locator('[data-key="o"]').click()
    await expect.poll(() => sent.length).toBe(2)
    await expect(window.getByText('Član 3')).toBeVisible()
    await page.evaluate(TWO_FRAMES)
    await page.waitForTimeout(60)
    await page.keyboard.press('o')
    await expect.poll(() => sent.length).toBe(3)
  })

  test(`„Događaji”: an O asked for in the frame after the next comment stands is not heard, with no O in the hand, at ${where}`, async ({ open }) => {
    const { page } = await open(at, DOGADJAJI, DOGADJAJI_READY, COMMENTS)
    const sent = await decisionsOf(page)
    const window = await comments(page)

    await window.locator('li[tabindex]').first().focus()
    await page.evaluate(() => {
      const seen = { pressed: false }

      Reflect.set(window, 'asked', seen)
      new MutationObserver(() => {
        if (!seen.pressed && !(document.body.textContent ?? '').includes('Komentar broj 1 koji')) {
          seen.pressed = true
          requestAnimationFrame(() => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true })))
        }
      }).observe(document.body, { subtree: true, childList: true, characterData: true })
    })
    /* With the pointer, so that no quick second press of an O stands in for the frames. */
    await window.getByRole('button', { name: /^Odobri/ }).first().click()
    await expect.poll(() => sent.length).toBe(1)
    await page.waitForTimeout(500)

    const asked: boolean = await page.evaluate(() => Reflect.get(Reflect.get(window, 'asked'), 'pressed') === true)

    expect(asked, 'NOT MEASURED: the next comment never stood').toBe(true)
    expect(sent).toHaveLength(1)
  })
}

/* THE BOX THAT HEARS THE LETTERS DRAWS NOTHING OF ITS OWN (the N2 of the review of PR 951): with the box and with its children
   put in its place the geometry of every element of the window and the tree of the reader are the same. */
for (const width of [360, 768, 1280]) {
  for (const [which, path, ready, answers, opener, name] of [
    ['the comments', DOGADJAJI, DOGADJAJI_READY, COMMENTS, /^Komentari na čekanju: /, /^Komentari na čekanju: /],
    ['„Takmičari”', '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', TAKMICARI, 'Odobri biografiju', 'Moderacija profila: Jovana Radić'],
  ] as const) {
    test(`the box of the letters changes nothing of the window of ${which} at ${String(width)}px`, async ({ open }) => {
      const { page } = await open({ width, text: 100 }, path, ready, answers)

      await page.getByRole('button', { name: opener }).filter({ visible: true }).first().click()
      const window = page.getByRole('dialog', { name })

      await window.waitFor({ state: 'visible' })
      await page.evaluate(TWO_FRAMES)

      const measure = () =>
        page.evaluate(() => {
          const dialog = document.querySelector('[role="dialog"]')

          return [...(dialog?.querySelectorAll('*') ?? [])]
            .filter((one) => !one.classList.contains('pending-letters'))
            .map((one) => {
              const box = one.getBoundingClientRect()

              return `${one.tagName}.${one.className}:${String(Math.round(box.x))},${String(Math.round(box.y))},${String(Math.round(box.width))},${String(Math.round(box.height))}`
            })
        })
      const before = await measure()
      const tree = await window.ariaSnapshot()

      expect(await page.locator('.pending-letters').count(), 'NOT MEASURED: the box was not on the page').toBe(1)
      await page.evaluate(() => {
        const box = document.querySelector('.pending-letters')

        if (box?.parentNode) {
          while (box.firstChild) {
            box.parentNode.insertBefore(box.firstChild, box)
          }

          box.remove()
        }
      })
      await page.evaluate(TWO_FRAMES)

      expect(await measure()).toEqual(before)
      expect(await window.ariaSnapshot()).toBe(tree)
    })
  }
}

/* THE HEADER IS THE SUM OF THE NUMBERS THE STRIP DRAWS, AND „TRKAČKI PROFIL” IS NOT IN THE STRIP (owner, 21.12.2026: „Sekcija
   „Verifikacija” nestaje iz trake kad u njoj ne ostane nijedna stavka”), because „Takmičari” counts what waited in it. Asked of the built portal for the
   superadmin, over every sample of the mock at once. */
test('the header says the sum of what the strip says, and there is no row „Trkački profil”', async ({ open }) => {
  const { page } = await open(
    { width: 1280, text: 100 },
    '/sr/administracija/takmicari',
    'table tbody tr',
    { ...everyAnswer(), '/api/frozen-seasons': [], '/api/me': ADMIN },
  )
  const said = (label: string | null) => Number(/(\d+) na čekanju$/.exec(label ?? '')?.[1] ?? 0)
  const labels = await page.evaluate(() => [...document.querySelectorAll('.adminsection__link')].map((one) => one.getAttribute('aria-label')))
  const header = await page.getByRole('link', { name: /^Administracija, \d+ na čekanju$/ }).first().getAttribute('aria-label')
  const profile = page.locator('.adminsection__link').filter({ hasText: 'Trkački profil' })

  expect(await profile.count()).toBe(0)
  expect(labels.filter((one) => said(one) > 0).length, 'NOT MEASURED: fewer than the three screens carry a number').toBe(3)
  expect(said(header)).toBeGreaterThan(0)
  expect(said(header)).toBe(labels.reduce((sum, one) => sum + said(one), 0))
})
