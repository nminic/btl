import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { answer, label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE WINDOW OF THE GROUP REVIEW OF „DOGAĐAJI”, ASKED OF CHROME (the plan `grupni-pregled-plan-v1.html`, „Šta se meri pre
 * spajanja svake faze”: „grupe se slažu po stvarnoj visini posle učitavanja slova i slika … sve na 1280, 1366 i 360 px, na
 * srpskom i engleskom, bez skraćenih akcija”).
 *
 * 1. **The page and the window never scroll sideways**, and the window stands inside the screen.
 * 2. **A group holds whole items**: what it shows fits the room it is given, unless one item alone is taller than it,
 *    and then that item stands alone with its own scroll.
 * 3. **No button of the window is cut, and each leaves at least 8px in the row it stands in** (the rule of 19.12.2026:
 *    „Akcija se nikad ne skraćuje tačkama i ima bar 8 px rezerve”).
 * 4. **The window is 820px wide on a desktop** (the plan: „pravog prozora (820 px)”).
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

type Served = Record<string, unknown> & { id: number; eventId: number; name: string; date: string }

const RACES: Served[] = JSON.parse(readFileSync(join(MOCK, 'races.json'), 'utf-8'))
const WAITING: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'verification.json'), 'utf-8'))
const COMMENT = WAITING.find((one) => one.queue === 'comments') ?? {}

/** Six reports on six races, one of them carrying words long enough to be taller than any window on its own. */
const LONG_WORDS = 'Trčao sam po kiši i blatu, a sat je stao na samom cilju, pa šaljem i link ka zvaničnim rezultatima. '.repeat(30)
const RUNS = RACES.slice(0, 6).map((race, at) => ({
  ...COMMENT,
  id: String(900 + at),
  queue: 'results',
  kind: '',
  date: '2026-07-0' + String(at + 1),
  memberNumber: `0009${String(10 + at)}`,
  who: `Takmičar Sa Dugim Imenom Karađorđević ${String(at + 1)}`,
  subject: `${race.name} Ultra Trail Fruška gora Memorijal 108K`,
  subjectId: '',
  body: at === 3 ? LONG_WORDS : 'Prvi put na ovoj stazi.',
  rating: { organisation: 0, value: 0, ambience: 0 },
  raceId: race.id,
  raceDate: race.date,
  raceKind: 'distance',
  distanceKm: 21.1,
  ascentM: 250,
  descentM: 250,
  seconds: 6300 + at,
  link: 'https://rezultati.example/2027/polumaraton',
  eventId: null,
  eventName: null,
  eventKind: 'race',
  photoId: null,
}))

const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/verification': [...WAITING, ...RUNS],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

const SCREENS: { at: At; path: string; open: string; onward: RegExp; approve: RegExp }[] = [
  { at: { width: 1280, text: 100, height: 800 }, path: '/sr/administracija/dogadjaji?prikaz=akcija', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, approve: /^Odobri sve pregledane/ },
  { at: { width: 1280, text: 100, height: 800 }, path: '/en/administracija/dogadjaji?prikaz=akcija', open: 'Approve all', onward: /^(Reviewed \(\d+\), next|Next)$/, approve: /^Approve all reviewed/ },
  { at: { width: 1366, text: 100, height: 768 }, path: '/sr/administracija/dogadjaji?prikaz=akcija', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, approve: /^Odobri sve pregledane/ },
  { at: { width: 768, text: 100, height: 1024 }, path: '/sr/administracija/dogadjaji?prikaz=akcija', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, approve: /^Odobri sve pregledane/ },
  { at: { width: 360, text: 100, height: 812 }, path: '/sr/administracija/dogadjaji?prikaz=akcija', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, approve: /^Odobri sve pregledane/ },
]

/** What the window says of itself: where it stands, whether it is pushed sideways, and the room of every button. */
async function readTheWindow(page: Page) {
  return page.evaluate(() => {
    const sheet = document.querySelector('.prompt__sheet')
    const group = document.querySelector('.group-review__group')
    const shown = [...document.querySelectorAll('.group-review__item:not(.group-review__item--away)')]
    /* THE ROOM A BUTTON'S WHOLE LABEL LEAVES IN ITS ROW: the button as wide as its words on one line (a copy, out of the
       flow), against the inner width of the row it stands in. A button that grows to fill its row is not measured by the
       width it grew to, which leaves nothing by construction, but by what its words ask for. And it never pokes out of
       its row. */
    const buttons = [...(sheet?.querySelectorAll('button') ?? [])].map((button) => {
      const row = button.parentElement ?? button
      const style = getComputedStyle(row)
      const box = row.getBoundingClientRect()
      const left = box.left + parseFloat(style.paddingLeft)
      const right = box.right - parseFloat(style.paddingRight)
      const copy = button.cloneNode(true)

      if (!(copy instanceof HTMLElement)) {
        return { words: button.textContent ?? '', spare: -Infinity, out: 0, cut: true }
      }

      copy.style.cssText = 'position:absolute;visibility:hidden;width:max-content;white-space:nowrap;flex:none'
      row.append(copy)

      const natural = copy.getBoundingClientRect().width

      copy.remove()

      const own = button.getBoundingClientRect()

      return {
        words: button.textContent ?? '',
        spare: right - left - natural,
        out: Math.max(left - own.left, own.right - right),
        cut: button.scrollWidth > button.clientWidth + 0.5,
      }
    })
    const box = sheet?.getBoundingClientRect()

    return {
      left: box?.left ?? -1,
      right: box?.right ?? Infinity,
      width: box?.width ?? 0,
      viewport: document.documentElement.clientWidth,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      groupSideways: group === null ? 0 : group.scrollWidth - group.clientWidth,
      room: group?.clientHeight ?? 0,
      heights: shown.map((one) => one.getBoundingClientRect().height),
      buttons,
    }
  })
}

for (const { at, path, open, onward, approve } of SCREENS) {
  test(`the window of the group review holds whole items, cuts no button and stands inside the screen, ${path.slice(1, 3)}, at ${label(at)}`, async ({ open: openThe }) => {
    const { page, probe } = await openThe(at, path, '.event-table__table tbody tr', SAMPLE)

    await page.getByRole('button', { name: open, exact: true }).click()
    await page.locator('.group-review__group').waitFor({ state: 'visible' })
    await page.evaluate(async () => {
      await document.fonts.ready
    })

    let seen = 0
    let alone = 0

    for (let step = 0; step < 20; step += 1) {
      const read = await readTheWindow(page)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)
      expect(read.sideways, 'the page scrolls sideways under the window').toBe(0)
      expect(read.groupSideways, 'the group scrolls sideways').toBeLessThanOrEqual(0)
      expect(read.left, 'the window leaves the screen on the left').toBeGreaterThanOrEqual(0)
      expect(read.right, 'the window leaves the screen on the right').toBeLessThanOrEqual(read.viewport + 0.5)

      if (at.width >= 1280) {
        expect(Math.abs(read.width - 820), `the window is ${read.width}px wide`).toBeLessThanOrEqual(0.5)
      }

      if (read.heights.length > 1) {
        expect(read.heights.reduce((sum, one) => sum + one, 0), 'a group of several items is taller than its room').toBeLessThanOrEqual(read.room + 0.5)
      }

      for (const one of read.buttons) {
        expect(one.cut, `„${one.words}” is cut`).toBe(false)
        expect(one.spare, `„${one.words}” leaves ${one.spare.toFixed(1)}px in its row`).toBeGreaterThanOrEqual(8)
        expect(one.out, `„${one.words}” pokes out of its row`).toBeLessThanOrEqual(0.5)
      }

      seen += read.heights.length
      alone += read.heights.length === 1 && (read.heights[0] ?? 0) > read.room ? 1 : 0

      const next = page.getByRole('dialog').getByRole('button', { name: onward })

      if ((await next.count()) === 0) {
        break
      }

      await answer(next)
    }

    expect(seen, 'the groups showed every report and comment that may go into one').toBeGreaterThanOrEqual(6)
    expect(alone, 'the item taller than the room stood alone in its group').toBeGreaterThanOrEqual(1)
    await expect(page.getByRole('dialog').getByRole('button', { name: approve })).toBeVisible()

    const confirmation = await readTheWindow(page)

    expect(confirmation.sideways).toBe(0)
    expect(confirmation.right).toBeLessThanOrEqual(confirmation.viewport + 0.5)

    for (const one of confirmation.buttons) {
      expect(one.cut, `„${one.words}” is cut`).toBe(false)
      expect(one.spare, `„${one.words}” leaves ${one.spare.toFixed(1)}px in its row`).toBeGreaterThanOrEqual(8)
      expect(one.out, `„${one.words}” pokes out of its row`).toBeLessThanOrEqual(0.5)
    }
  })
}
