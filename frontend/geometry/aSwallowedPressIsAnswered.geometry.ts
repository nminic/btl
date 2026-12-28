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

/** Keeps, on the page's own clock, when the new words were put on the second card and when every click after that came. */
async function timeTheClicksFromTheChange(page: Page): Promise<void> {
  await page.evaluate(() => {
    const moments: number[] = []

    Reflect.set(globalThis, 'moments', moments)
    new MutationObserver(() => {
      const second = document.querySelectorAll('li.pending__item')[1]

      if (moments.length === 0 && second?.textContent?.includes('Nove reči.') === true) {
        moments.push(performance.now())
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
    document.addEventListener(
      'click',
      () => {
        if (moments.length > 0) {
          moments.push(performance.now())
        }
      },
      true,
    )
  })
}

/** The longest the hand rested since the change, or for ever where the change was never seen. */
async function longestRest(page: Page): Promise<number> {
  return page.evaluate(() => {
    const moments: number[] = Reflect.get(globalThis, 'moments')

    return moments.length < 2
      ? Number.MAX_SAFE_INTEGER
      : Math.max(...moments.slice(1).map((moment, at) => moment - (moments[at] ?? 0)))
  })
}

for (const at of SCREENS) {
  const where = `${String(at.width)}px`

  test(`clicks made while another decision is out keep a changed card silent, ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', ANSWERS)
      const { sent, window } = await aWindowThatChanges(page, 500, 1200)
      const second = window.locator('li[tabindex]').nth(1)
      const approve = second.getByRole('button', { name: 'Odobri' })

      /* Before the change, so that the moment it is drawn is read on the page and not when this case gets to see it. */
      await timeTheClicksFromTheChange(page)
      await window.locator('li[tabindex]').first().getByRole('button', { name: 'Odobri' }).click()
      await expect.poll(() => sent.length).toBe(1)
      await expect.poll(() => approve.getAttribute('aria-disabled')).toBe('false')
      /* The words of this card have not changed yet: its decision goes, and is out while they do. */
      await pressAt(page, approve)
      await expect.poll(() => sent.length).toBe(2)
      await second.getByText('Nove reči.').waitFor({ state: 'attached' })

      for (let press = 0; press < 9; press += 1) {
        await pressAt(page, approve)
        await page.waitForTimeout(180)
      }

      /* From the change to the first click and from each click to the next: the silence is counted from the change, so
         what a slow machine spends before the first click is rest of the hand too. */
      const longest = await longestRest(page)

      if (longest >= 450) {
        return `the hand rested for ${String(Math.round(longest))} ms after the change or between two clicks`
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

/* The small telephone with large letters and the low one (review of PR 1118, where the picture came under the finger), and
   the desktop. */
const LOW: At[] = [
  { width: 360, height: 640, text: 150 },
  { width: 360, height: 480, text: 100 },
  { width: 1280, text: 100 },
]

const PICTURE = {
  ...VERIFICATION.find((one) => one.id === 'ver-bio-1'),
  id: 'ver-ph-1',
  memberNumber: '000010',
  kind: 'photo',
  body: '',
  photoId: 9,
}

const TALL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800"><rect width="600" height="800" fill="#369"/></svg>'

const THREE = [...BIOGRAPHIES, { ...BIOGRAPHIES[0], id: 'ver-bio-3', date: '2026-12-13' }]

for (const at of LOW) {
  const where = `${String(at.width)}x${String(at.height ?? 900)}, text ${String(at.text)}%`

  test(`a quick second click that lands on the picture does not move the circle of a card just changed, ${where}`, async ({ open }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', {
        ...ANSWERS,
        '/api/verification': [PICTURE],
      })
      const sent: { crop?: unknown; seenCrop?: unknown }[] = []

      await page.route(
        (url) => url.pathname === '/api/verification',
        (route) =>
          route.fulfill({ json: [{ ...PICTURE, crop: { x: sent.length === 0 ? 0.2 : 0.3, y: 0.6, size: 0.6 } }] }),
      )
      await page.route('**/api/verification/*/photo*', (route) =>
        route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TALL }),
      )
      await page.route('**/api/verification/*/decision', (route) => {
        sent.push(route.request().postDataJSON())

        return route.fulfill({ status: 409, json: { reason: 'Slika je promenjena, pogledaj je ponovo.' } })
      })
      /* The window of her row, which holds what waits about her: here the one picture. */
      await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()

      const window = page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

      await window.waitFor({ state: 'visible' })
      await page.waitForTimeout(600)

      const approve = window.getByRole('button', { name: 'Odobri' })
      const sliders = window.locator('.crop__choosing input')
      const circle = async () => Promise.all((await sliders.all()).map((one) => one.inputValue()))

      await expect(approve).toHaveAttribute('aria-disabled', 'false')
      await pressAt(page, approve)
      await expect.poll(async () => (await circle())[0]).toBe('0.3')

      /* Pressed at once, so the press is swallowed and the screen may move to its sentence. */
      const box = await approve.boundingBox()

      if (box === null) {
        throw new Error('the button draws no box')
      }

      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      const started = Date.now()

      await page.mouse.click(x, y)

      const under = await page.evaluate(([px, py]) => document.elementFromPoint(px ?? 0, py ?? 0)?.className ?? '', [x, y])

      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 2, y + 2)
      await page.mouse.up()

      if (Date.now() - started >= 450) {
        return `the second click came ${String(Date.now() - started)} ms after the first`
      }

      /* On the two telephones the picture is what the screen brought under the finger. */
      if (at.width === 360) {
        expect(under).toContain('crop__')
      }

      expect(sent).toHaveLength(1)
      expect(await circle()).toEqual(['0.3', '0.6', '0.6'])

      /* A carry begun once the hand has rested moves it, as ever. */
      await page.waitForTimeout(700)

      const frame = window.getByText(/Na profilu se vidi deo slike u krugu/).locator('..')

      await frame.scrollIntoViewIfNeeded()

      const lit = await frame.boundingBox()

      if (lit === null) {
        throw new Error('the circle draws no box')
      }

      await page.mouse.move(lit.x + lit.width / 2, lit.y + lit.height / 2)
      await page.mouse.down()
      await page.mouse.move(lit.x + lit.width / 2 + 20, lit.y + lit.height / 2 - 20, { steps: 4 })
      await page.mouse.up()

      expect(await circle()).not.toEqual(['0.3', '0.6', '0.6'])
      await pressAt(page, approve)
      await expect.poll(() => sent.length).toBe(2)
      expect(sent[1]?.seenCrop).toEqual({ x: 0.3, y: 0.6, size: 0.6 })
      expect(sent[1]?.crop).not.toEqual(sent[1]?.seenCrop)

      return null
    })
  })

  for (const answered of ['taken', 'refused'] as const) {
    test(`the answer about the card that was out, ${answered}, leaves what was said about the other, ${where}`, async ({ open }) => {
      await inItsMoment(async () => {
        const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', ANSWERS)
        const sent: string[] = []
        let release: () => void = () => {}
        const held = new Promise<void>((done) => {
          release = done
        })

        await page.route(
          (url) => url.pathname === '/api/verification',
          (route) =>
            route.fulfill({
              json: THREE.map((one, place) => ({ ...one, body: place === 1 && sent.length > 0 ? 'Nove reči.' : 'Stare reči.' })),
            }),
        )
        await page.route('**/api/verification/*/decision', async (route) => {
          sent.push(route.request().url())

          if (sent.length === 1) {
            return route.fulfill({ status: 409, json: { reason: CHANGED } })
          }

          await held

          return answered === 'taken'
            ? route.fulfill({ json: { id: 1, state: 'approved' } })
            : route.fulfill({ status: 409, json: { reason: 'O stavci je već odlučeno.' } })
        })
        await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()

        const window = page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

        await window.waitFor({ state: 'visible' })
        await page.waitForTimeout(600)

        const first = window.locator('li[tabindex]').first()
        const second = window.locator('li[tabindex]').nth(1)
        /* The one that is out is a third card: a second press at the same button at once is not heard. */
        const third = window.locator('li[tabindex]').nth(2)

        await pressAt(page, first.getByRole('button', { name: 'Odobri' }))
        await second.getByText('Nove reči.').waitFor({ state: 'attached' })

        const started = Date.now()

        await pressAt(page, third.getByRole('button', { name: 'Odobri' }))
        await pressAt(page, second.getByRole('button', { name: 'Odobri' }))

        if (Date.now() - started >= 450) {
          return `the press at the other card came ${String(Date.now() - started)} ms after the change`
        }

        await expect(second.getByRole('alert')).toHaveText(CHANGED)
        expect(sent).toHaveLength(2)

        /* On a computer every card is open, so nothing is named over the list and nothing pushes the list down. */
        const line = window.locator('.pending__elsewhere')

        if (at.width === 1280) {
          await expect(line).toHaveText('')
        }

        release()

        if (answered === 'taken') {
          await expect(window.locator('li[tabindex]')).toHaveCount(2)
        } else {
          await expect(window.getByText('O stavci je već odlučeno.')).toBeAttached()
        }

        await expect(window.getByText(CHANGED)).toHaveCount(1)

        if (at.width === 1280) {
          await expect(line).toHaveText('')
        }

        return null
      })
    })
  }
}

/*
 * THE MOUSE IS HELD ON THE PICTURE WHEN THE LIST ARRIVES (review of PR 1121). The list is held back until the button is
 * down, so no machine is too slow for the order of the two.
 */
for (const at of SCREENS) {
  for (const circle of ['has moved', 'stands'] as const) {
    test(`a carry under way when the list arrives, where the member's circle ${circle}, ${String(at.width)}px`, async ({ open }) => {
      const before = { ...PICTURE, crop: { x: 0.2, y: 0.6, size: 0.6 } }
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', {
        ...ANSWERS,
        '/api/verification': [before],
      })
      const sent: { crop?: unknown; seenCrop?: unknown }[] = []
      const served = { x: circle === 'has moved' ? 0.3 : 0.2, y: 0.6, size: 0.6 }
      let release: () => void = () => {}
      const held = new Promise<void>((done) => {
        release = done
      })

      await page.route(
        (url) => url.pathname === '/api/verification',
        async (route) => {
          if (sent.length === 0) {
            return route.fulfill({ json: [before] })
          }

          await held

          return route.fulfill({ json: [{ ...PICTURE, crop: served }] })
        },
      )
      await page.route('**/api/verification/*/photo*', (route) =>
        route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TALL }),
      )
      await page.route('**/api/verification/*/decision', (route) => {
        sent.push(route.request().postDataJSON())

        return route.fulfill({ status: 409, json: { reason: 'Stavku trenutno drži drugi moderator.' } })
      })
      await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()

      const window = page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

      await window.waitFor({ state: 'visible' })
      await page.waitForTimeout(600)

      const approve = window.getByRole('button', { name: 'Odobri' })
      const sliders = window.locator('.crop__choosing input')
      const drawn = async () => Promise.all((await sliders.all()).map((one) => one.inputValue()))

      await expect(approve).toHaveAttribute('aria-disabled', 'false')
      await expect.poll(async () => (await drawn())[0]).toBe('0.2')
      await pressAt(page, approve)
      await window.getByText('Stavku trenutno drži drugi moderator.').waitFor({ state: 'attached' })

      const frame = window.getByText(/Na profilu se vidi deo slike u krugu/).locator('..')

      await frame.scrollIntoViewIfNeeded()

      const lit = await frame.boundingBox()

      if (lit === null) {
        throw new Error('the circle draws no box')
      }

      const x = lit.x + lit.width / 2
      const y = lit.y + lit.height / 2

      await page.mouse.move(x, y)
      await page.mouse.down()

      const listRead = page.waitForResponse((one) => new URL(one.url()).pathname === '/api/verification')

      release()
      await listRead
      await expect.poll(async () => (await drawn())[0]).toBe(String(served.x))
      /* Past the silence of the change, so that nothing but the change itself is what lets go. */
      await page.waitForTimeout(700)
      await page.mouse.move(x + 1, y)

      if (circle === 'has moved') {
        expect(await drawn()).toEqual(['0.3', '0.6', '0.6'])
        await page.mouse.move(x + 20, y - 20, { steps: 4 })
        await page.mouse.up()
        expect(await drawn()).toEqual(['0.3', '0.6', '0.6'])
        await pressAt(page, approve)
        await expect.poll(() => sent.length).toBe(2)
        expect(sent[1]?.seenCrop).toEqual(served)
        expect(sent[1]?.crop).toBeUndefined()
      } else {
        await page.mouse.move(x + 20, y - 20, { steps: 4 })
        await page.mouse.up()
        expect(await drawn()).not.toEqual(['0.2', '0.6', '0.6'])
        await pressAt(page, approve)
        await expect.poll(() => sent.length).toBe(2)
        expect(sent[1]?.seenCrop).toEqual(served)
        expect(sent[1]?.crop).not.toBeUndefined()
      }
    })
  }
}

/*
 * A REFUSAL THE ROUTE SENT IS IN SIGHT ON ONE OF THE TWO, the card or the line over the cards (review of PR 1124). The
 * moderator writes a reason on the other card when the answer comes, and on a window taller than the screen the refused
 * card is out of sight though nothing folds it.
 */
const HELD = 'Stavku trenutno drži drugi moderator.'

const PATHS = [
  { at: { width: 1280, text: 100 }, first: 'picture', refused: 'biography' },
  { at: { width: 1280, text: 100 }, first: 'biography', refused: 'picture' },
  { at: { width: 1280, height: 720, text: 100 }, first: 'picture', refused: 'biography' },
  { at: { width: 1280, height: 720, text: 100 }, first: 'biography', refused: 'picture' },
  { at: { width: 360, height: 740, text: 100 }, first: 'biography', refused: 'picture' },
] satisfies { at: At; first: string; refused: string }[]

for (const { at, first, refused } of PATHS) {
  const where = `${String(at.width)}x${String(at.height ?? 900)}`

  test(`the refusal of the ${refused} is in sight while he writes on the other card, ${first} first, ${where}`, async ({ open }) => {
    const bio = { ...VERIFICATION.find((one) => one.id === 'ver-bio-1'), id: 'ver-bio-1', memberNumber: '000010', body: 'Trčim od 2010. godine i volim duge staze. '.repeat(8) }
    const picture = { ...PICTURE, crop: { x: 0.2, y: 0.6, size: 0.6 } }
    const list =
      first === 'picture'
        ? [{ ...picture, date: '2026-12-11' }, { ...bio, date: '2026-12-12' }]
        : [{ ...bio, date: '2026-12-11' }, { ...picture, date: '2026-12-12' }]
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', {
      ...ANSWERS,
      '/api/verification': list,
    })
    let release: () => void = () => {}
    const held = new Promise<void>((done) => {
      release = done
    })

    await page.route(
      (url) => url.pathname === '/api/verification',
      (route) => route.fulfill({ json: list }),
    )
    await page.route('**/api/verification/*/photo*', (route) =>
      route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TALL }),
    )
    await page.route('**/api/verification/*/decision', async (route) => {
      await held

      return route.fulfill({ status: 409, json: { reason: HELD } })
    })
    await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()

    const window = page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

    await window.waitFor({ state: 'visible' })
    await page.waitForTimeout(600)

    const cards = window.locator('li.pending__item')
    const has = { has: page.locator('.pending__picture') }
    const pictured = cards.filter(has)
    const written = cards.filter({ hasNot: page.locator('.pending__picture') })
    const [asked, other] = refused === 'picture' ? [pictured, written] : [written, pictured]

    await expect(pictured.getByRole('button', { name: 'Odobri' })).toHaveAttribute('aria-disabled', 'false')
    await pressAt(page, asked.getByRole('button', { name: 'Odobri' }))
    await other.getByRole('button', { name: /^(Odbij|Vrati)/ }).first().click()

    const box = window.getByRole('textbox').last()

    await box.scrollIntoViewIfNeeded()
    await box.fill('Razlog koji pišem')
    release()
    await expect(window.getByText(HELD)).toBeAttached()

    const inSight = (one: Element) => {
      const drawn = one.getBoundingClientRect()

      return drawn.height > 0 && drawn.top >= 0 && drawn.bottom <= innerHeight
    }

    await expect
      .poll(async () => {
        const onTheCard = await window.getByText(HELD).evaluate(inSight)
        const overTheCards = await window.locator('.pending__elsewhere').evaluate(inSight)

        return onTheCard || overTheCards
      })
      .toBe(true)
  })
}

/*
 * THE NEW SENTENCE OF A SUBMISSION THAT CHANGED (owner, 28.12.2026), in the two places it stands: over the list for a
 * press swallowed on a folded card, and where a card that changed and left used to be. With a long name and with letters
 * twice as large, where it must wrap and not push the window sideways.
 */
const LONG_NAME = 'Aleksandra-Konstantina Stojanović-Radosavljević'

const NAMED = [
  { ...BIOGRAPHIES[0], id: 'ver-bio-1', date: '2026-12-11' },
  { ...BIOGRAPHIES[0], id: 'ver-bio-2', date: '2026-12-12', who: LONG_NAME, subject: LONG_NAME },
  { ...BIOGRAPHIES[0], id: 'ver-bio-3', date: '2026-12-13' },
]

const SAID = `Prijava "${LONG_NAME}" je promenjena, pogledaj je ponovo.`

/** Whether the sentence is drawn whole inside its window, which is not pushed sideways, and can be brought into sight. */
async function standsWhole(window: Locator, sentence: Locator): Promise<void> {
  await sentence.scrollIntoViewIfNeeded()
  expect(
    await sentence.evaluate((one) => {
      const drawn = one.getBoundingClientRect()
      const frame = (one.closest('dialog, [role="dialog"]') ?? document.body).getBoundingClientRect()

      return {
        height: drawn.height > 0,
        inside: drawn.left >= frame.left - 0.5 && drawn.right <= frame.right + 0.5,
        uncut: one.scrollWidth <= one.clientWidth,
      }
    }),
  ).toEqual({ height: true, inside: true, uncut: true })
  expect(
    await window.evaluate((one) =>
      [one, ...one.querySelectorAll('*')]
        .filter((each) => /auto|scroll/.test(getComputedStyle(each).overflowX) && each.scrollWidth > each.clientWidth)
        .map((each) => each.className),
    ),
  ).toEqual([])
}

async function theNamedWindow(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Odobri biografiju' }).filter({ visible: true }).first().click()

  const window = page.getByRole('dialog', { name: 'Moderacija profila: Jovana Radić' })

  await window.waitFor({ state: 'visible' })
  await page.waitForTimeout(600)

  return window
}

for (const at of [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
] satisfies At[]) {
  test(`a press swallowed on a folded card is said over the list as a change, ${String(at.width)}px at ${String(at.text)}%`, async ({
    open,
  }) => {
    await inItsMoment(async () => {
      const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', {
        ...ANSWERS,
        '/api/verification': NAMED.map((one) => ({ ...one, body: 'Stare reči.' })),
      })
      const sent: string[] = []

      await page.route(
        (url) => url.pathname === '/api/verification',
        (route) =>
          route.fulfill({
            json: NAMED.map((one, place) => ({ ...one, body: place === 1 && sent.length > 0 ? 'Nove reči.' : 'Stare reči.' })),
          }),
      )
      await page.route('**/api/verification/*/decision', (route) => {
        sent.push(route.request().url())

        return route.fulfill({ status: 409, json: { reason: CHANGED } })
      })

      const window = await theNamedWindow(page)
      const cards = window.locator('li.pending__item')

      await cards.nth(2).getByRole('button', { name: /^Prikaži: / }).click()
      await pressAt(page, cards.first().getByRole('button', { name: 'Odobri' }))
      await cards.nth(1).getByText('Nove reči.').waitFor({ state: 'attached' })

      const started = Date.now()

      await pressAt(page, cards.nth(1).getByRole('button', { name: 'Odobri' }))

      if (Date.now() - started >= 450) {
        return `the press came ${String(Date.now() - started)} ms after the change`
      }

      const line = window.locator('.pending__elsewhere')

      await expect(line).toHaveText(SAID)
      expect(sent).toHaveLength(1)
      await standsWhole(window, line)

      return null
    })
  })
}

for (const at of [...SCREENS, { width: 360, text: 200 }] satisfies At[]) {
  test(`a card that changed and left is named where it stood, ${String(at.width)}px at ${String(at.text)}%`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/takmicari?prikaz=akcija', 'table tbody tr', {
      ...ANSWERS,
      '/api/verification': [NAMED[0], NAMED[1]],
    })
    let pressed = false

    await page.route(
      (url) => url.pathname === '/api/verification',
      (route) => route.fulfill({ json: pressed ? [NAMED[0]] : [NAMED[0], NAMED[1]] }),
    )
    await page.route('**/api/verification/*/decision', (route) => {
      pressed = true

      return route.fulfill({ status: 409, json: { reason: CHANGED } })
    })

    const window = await theNamedWindow(page)

    await pressAt(page, window.locator('li.pending__item').nth(1).getByRole('button', { name: 'Odobri' }))
    await expect(window.locator('li.pending__item')).toHaveCount(1)

    /* Where the card stood; the bubble says it too while that is out of sight (`aRefusalIsInSight.geometry.ts`). */
    const sentence = window.locator('.field__error').filter({ hasText: SAID })

    await expect(sentence).toBeVisible()
    await standsWhole(window, sentence)
  })
}
