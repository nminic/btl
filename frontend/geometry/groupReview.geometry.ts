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

/**
 * V1 OF THE REVIEW OF PR 963 (`rec-963.md`): **a new group stands at its own top, and its top is on the screen.** The box of the
 * groups is one element for every group, so the scroll of an item read to its end stayed under the next group, whose member,
 * number and race then stood above the box, and the scroll of the window stayed where the press left it. Measured by the
 * reviewer at 360 × 640 (100 %), 1280 × 800 (200 %) and 360 × 812 (200 %); asked here of the same three, at each press of
 * „Pregledane (N), dalje” and „Nazad”, after the box and the window were scrolled to their ends.
 */
const THE_SCREENS_OF_V1: { at: At; path: string; open: string; onward: RegExp; back: RegExp }[] = [
  { at: { width: 360, text: 100, height: 640 }, path: '/sr/administracija/dogadjaji?prikaz=akcija', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, back: /^Nazad$/ },
  { at: { width: 1280, text: 200, height: 800 }, path: '/sr/administracija/dogadjaji?prikaz=akcija', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, back: /^Nazad$/ },
  { at: { width: 360, text: 200, height: 812 }, path: '/sr/administracija/dogadjaji?prikaz=akcija', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, back: /^Nazad$/ },
]

/** Where the group stands: the scroll of its box, and whether the words naming the member of its first item (`.group-review__who`) stand in the box and on the screen. */
async function readTheStartOfTheGroup(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector('.group-review__group')
    const head = document.querySelector('.group-review__item:not(.group-review__item--away) .group-review__who')
    const inside = box?.getBoundingClientRect()
    const asked = head?.getBoundingClientRect()

    return {
      scrolled: box?.scrollTop ?? -1,
      inTheBox: inside !== undefined && asked !== undefined && asked.top >= inside.top - 0.5 && asked.bottom <= inside.bottom + 0.5,
      onTheScreen: asked !== undefined && asked.top >= -0.5 && asked.bottom <= window.innerHeight + 0.5,
    }
  })
}

/** Scrolls the box of the group and the window to their ends, as a reader does who has read the item to the last line. */
async function readToTheEnd(page: Page): Promise<number> {
  return page.evaluate(() => {
    const box = document.querySelector('.group-review__group')
    const sheet = document.querySelector('.prompt__sheet')

    if (box instanceof HTMLElement) {
      box.scrollTop = box.scrollHeight
    }

    if (sheet instanceof HTMLElement) {
      sheet.scrollTop = sheet.scrollHeight
    }

    return box instanceof HTMLElement ? box.scrollTop : -1
  })
}

for (const { at, path, open, onward, back } of THE_SCREENS_OF_V1) {
  test(`a new group stands at its own top and on the screen after a long item was read to its end, at ${label(at)}`, async ({ open: openThe }) => {
    const { page } = await openThe(at, path, '.event-table__table tbody tr', SAMPLE)

    await page.getByRole('button', { name: open, exact: true }).click()
    await page.locator('.group-review__group').waitFor({ state: 'visible' })
    await page.evaluate(async () => {
      await document.fonts.ready
    })

    let moved = 0

    for (let step = 0; step < 20; step += 1) {
      const next = page.getByRole('dialog').getByRole('button', { name: onward })

      if ((await next.count()) === 0) {
        break
      }

      moved += (await readToTheEnd(page)) > 0 ? 1 : 0
      await answer(next)

      const read = await readTheStartOfTheGroup(page)

      if ((await page.getByRole('dialog').getByRole('button', { name: onward }).count()) === 0) {
        break
      }

      expect(read.scrolled, 'the box of the new group keeps the scroll of the item before it').toBe(0)
      expect(read.inTheBox, 'the member of the first item is not in the box').toBe(true)
      expect(read.onTheScreen, 'the member of the first item is not on the screen').toBe(true)
    }

    expect(moved, 'no group was scrolled at all, so nothing was measured').toBeGreaterThanOrEqual(1)

    /* The same question asked of the way back: from the confirmation to the last group, and from it to the one before. */
    for (const [from, why] of [['the confirmation', 'the last group'], ['the last group', 'the group before it']] as const) {
      await readToTheEnd(page)
      await answer(page.getByRole('dialog').getByRole('button', { name: back }))

      const behind = await readTheStartOfTheGroup(page)

      expect(behind.scrolled, `${why}, stepped back to from ${from}, keeps a scroll`).toBe(0)
      expect(behind.inTheBox, `${why}, stepped back to from ${from}: the member is not in the box`).toBe(true)
      expect(behind.onTheScreen, `${why}, stepped back to from ${from}: the member is not on the screen`).toBe(true)
    }
  })
}

/**
 * P1 OF THE REVIEW OF PR 963, ROUND 2 (`rec-963-k2.md`, point 3), AND THE OWNER'S (g) OF 22.12.2026: „Pola sekunde na
 * „Pregledane (N), dalje” važi za svaki drugi pritisak, tastaturom, mišem ili prstom”. Two separate clicks of a mouse 150 ms
 * apart, each of `detail` 1, moved two groups. Asked here of a real mouse in Chrome on the built page: the second press of the
 * half second moves nothing (and the premise is measured, not assumed: the click came less than half a second after the group
 * was put on the page, and both clicks were of `detail` 1), a press after the half second moves a group, and a double click
 * moves a group (that it is one and not two is the jsdom case of `detail` 2).
 */
async function theGroupOnTheScreen(page: Page): Promise<string> {
  return page.evaluate(() =>
    [...document.querySelectorAll('.group-review__item:not(.group-review__item--away) .group-review__who')].map((one) => one.textContent).join('|'),
  )
}

test('a second separate click of a mouse in the half second of a new group moves nothing, and one after it moves one group, at 1280 x 800', async ({ open: openThe }) => {
  const { page } = await openThe({ width: 1280, text: 100, height: 800 }, '/sr/administracija/dogadjaji?prikaz=akcija', '.event-table__table tbody tr', SAMPLE)

  await page.getByRole('button', { name: 'Odobri sve', exact: true }).click()
  await page.locator('.group-review__group').waitFor({ state: 'visible' })
  await page.evaluate(async () => {
    await document.fonts.ready

    const clicks: { at: number; detail: number }[] = []
    const box = document.querySelector('.group-review__group')

    document.addEventListener(
      'click',
      (one) => {
        clicks.push({ at: performance.now(), detail: one.detail })
        document.documentElement.dataset.theClicks = JSON.stringify(clicks)
      },
      true,
    )
    new MutationObserver(() => {
      document.documentElement.dataset.theChange = String(performance.now())
    }).observe(box?.parentElement ?? document.body, { subtree: true, childList: true, characterData: true })
  })

  const onwardButton = () => page.getByRole('dialog').getByRole('button', { name: /^Pregledane \(\d+\), dalje$/ })

  /** A click of a mouse in the middle of the button, after the mouse was away from it, so that no click is a second of a double. */
  const click = async () => {
    const box = await onwardButton().boundingBox()

    expect(box, 'the button of the group is not on the page').not.toBeNull()
    await page.mouse.move(2, 2)
    await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
  }

  const first = await theGroupOnTheScreen(page)

  await page.waitForTimeout(700)
  await click()
  await page.waitForFunction((was) => {
    const now = [...document.querySelectorAll('.group-review__item:not(.group-review__item--away) .group-review__who')].map((one) => one.textContent).join('|')

    return now !== was
  }, first)

  const second = await theGroupOnTheScreen(page)

  expect(second, 'the first press moved no group').not.toBe(first)
  await page.waitForTimeout(150)
  await click()
  await page.waitForTimeout(100)

  const premise = await page.evaluate(() => ({ clicks: document.documentElement.dataset.theClicks ?? '[]', changed: document.documentElement.dataset.theChange ?? '0' }))
  const clicks: { at: number; detail: number }[] = JSON.parse(premise.clicks)
  const turnedAway = clicks.at(-1)

  expect(clicks.slice(-2).map((one) => one.detail), 'the two clicks are not two separate clicks').toEqual([1, 1])
  expect((turnedAway?.at ?? Infinity) - Number(premise.changed), 'the second group stood for half a second before the second click, so nothing is measured').toBeLessThan(500)
  expect(await theGroupOnTheScreen(page), 'the second click, inside the half second, moved a group').toBe(second)

  /* After the half second it is somebody answering, and a double click is one press. */
  await page.waitForTimeout(700)
  await click()
  await page.waitForFunction((was) => {
    const now = [...document.querySelectorAll('.group-review__item:not(.group-review__item--away) .group-review__who')].map((one) => one.textContent).join('|')

    return now !== was
  }, second)

  const third = await theGroupOnTheScreen(page)

  if ((await onwardButton().count()) > 0) {
    await page.waitForTimeout(700)

    const box = await onwardButton().boundingBox()

    await page.mouse.move(2, 2)
    await page.mouse.dblclick((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
    await page.waitForTimeout(300)
    expect(await theGroupOnTheScreen(page), 'a double click moved no group').not.toBe(third)
  }
})

/**
 * THE OWNER'S (i) OF 22.12.2026: „Pola sekunde na „Pregledane (N), dalje” kreće samo od grupe koju je doneo pritisak
 * korisnika; kad se grupe preslože same …, pritisak se računa odmah.” Asked of a real mouse in Chrome: the group „Nazad”
 * brought turns away a click made at once; the groups laid out again by themselves (the items made shorter by a style, which
 * the window measures as any change of size) take a click made at once.
 */
test('the half second runs from the group a press brought, and not from groups laid out again by themselves, at 1280 x 800', async ({ open: openThe }) => {
  const { page } = await openThe({ width: 1280, text: 100, height: 800 }, '/sr/administracija/dogadjaji?prikaz=akcija', '.event-table__table tbody tr', SAMPLE)

  await page.getByRole('button', { name: 'Odobri sve', exact: true }).click()
  await page.locator('.group-review__group').waitFor({ state: 'visible' })
  await page.evaluate(async () => {
    await document.fonts.ready
  })

  const onwardButton = () => page.getByRole('dialog').getByRole('button', { name: /^Pregledane \(\d+\), dalje$/ })
  /* A click of the mouse in the middle of the button, with no wait of its own. */
  const atOnce = async (button: ReturnType<typeof onwardButton>) => {
    const box = await button.boundingBox()

    expect(box, 'the button is not on the page').not.toBeNull()
    await page.mouse.move(2, 2)
    await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
  }
  const changes = async (was: string) => {
    await expect.poll(() => theGroupOnTheScreen(page)).not.toBe(was)

    return theGroupOnTheScreen(page)
  }
  const first = await theGroupOnTheScreen(page)

  await answer(onwardButton())

  const second = await changes(first)

  await answer(page.getByRole('dialog').getByRole('button', { name: 'Nazad' }))

  const back = await changes(second)

  await atOnce(onwardButton())
  await page.waitForTimeout(100)
  expect(await theGroupOnTheScreen(page), 'a click at once after „Nazad” moved a group').toBe(back)

  await answer(onwardButton())

  const again = await changes(back)

  await page.waitForTimeout(700)

  const styled = Date.now()

  await page.addStyleTag({ content: '.group-review__card { max-block-size: 2rem; overflow: hidden; }' })

  const laidOut = await changes(again)

  await atOnce(onwardButton())
  expect(Date.now() - styled, 'half a second went by before the click, so nothing is measured').toBeLessThan(500)
  await changes(laidOut)
})
