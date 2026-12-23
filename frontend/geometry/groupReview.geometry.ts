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
 * 5. **On a telephone the groups are said in one line**, so thirty one of them leave the button where one does (owner,
 *    22.12.2026).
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
      const parent = button.parentElement ?? button
      /* Where the row has no box of its own (beside a photograph on a telephone) the button stands in the column of the name. */
      const row = getComputedStyle(parent).display === 'contents' ? (parent.firstElementChild ?? parent) : parent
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
 * THE SAME WINDOW OPENED FROM „TIMOVI” (22.12.2026), with what only it holds: the warning of two items of which one can pass, the
 * five fields of a change, and the circles of a logo now and asked for, whose picture arrives while the window stands. Asked of a
 * real picture taller than it is wide, since a circle that grew with it would lay the groups out again under the hand.
 */
const TEAM_ITEM = WAITING.find((one) => one.queue === 'teams') ?? {}
const teamItem = (id: number, over: Record<string, unknown>) => ({
  ...TEAM_ITEM,
  id: String(id),
  date: `2026-07-${String(id - 940).padStart(2, '0')}`,
  kind: '',
  subjectId: '',
  photoId: null,
  crop: { x: 0.5, y: 0.25, size: 0.5 },
  city: 'Sremska Kamenica',
  country: 'BA',
  body: 'Devet ljudi iz Zaječara i Knjaževca, trče zajedno od 2019.',
  link: 'https://www.runtrace.example/timovi/timocka-trkacka-druzina-iz-zajecara',
  ...over,
})
const LONG_NAME = 'Timočka trkačka družina Karađorđević Šumadijsko-pomoravskog okruga'
const TEAMS_SAMPLE: Answers = {
  ...SAMPLE,
  '/api/verification': [
    teamItem(941, { memberNumber: '000004', who: 'Časlav Radenković', subject: LONG_NAME }),
    teamItem(942, { memberNumber: '000004', who: 'Časlav Radenković', subject: 'Moravski maratonci', body: LONG_WORDS }),
    teamItem(943, { memberNumber: '000008', who: 'Ognjen Perišić', subject: LONG_NAME.toUpperCase() }),
    teamItem(951, { kind: 'teamEdit', subjectId: '3', memberNumber: '000003', who: 'Anđelija Vukotić', subject: 'Vardarski krug Skoplje' }),
    teamItem(961, { kind: 'teamLogo', subjectId: '2', memberNumber: '000005', who: 'Bogoljub Nikolajević', subject: 'Nišavski maraton klub', photoId: 17 }),
    teamItem(962, { kind: 'teamLogo', subjectId: '1', memberNumber: '000001', who: 'Vladan Đurišić', subject: 'Dunavski trkači', photoId: 18 }),
  ],
}
const TALL_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="2400" viewBox="0 0 1080 2400"><rect width="1080" height="2400" fill="rgb(40,120,200)"/></svg>'

const EVERY_SCREEN: typeof SCREENS = [
  ...SCREENS,
  { at: { width: 360, text: 100, height: 812 }, path: '/en/', open: 'Approve all', onward: /^(Reviewed \(\d+\), next|Next)$/, approve: /^Approve all reviewed \(6\)/ },
  { at: { width: 360, text: 200, height: 812 }, path: '/sr/', open: 'Odobri sve', onward: /^(Pregledane \(\d+\), dalje|Dalje)$/, approve: /^Odobri sve pregledane/ },
]
/* A desktop as low as 600px, so the page behind the window scrolls and draws the scrollbar a reader has: the harness
   measures nothing without one, and the list of the teams that wait ends above 800px since the bar of the
   administration lost its second section (phase 5d of „Takmičari”). */
const TEAM_SCREENS = EVERY_SCREEN.map((one) => ({
  ...one,
  at: one.at.width >= 1000 ? { ...one.at, height: 600 } : one.at,
  path: `${one.path.slice(0, 4)}administracija/timovi?prikaz=akcija`,
}))

/** Every word of the items on the screen, in the places asked, that stands on more than one line, and how many were asked. A word with an
 *  address or a hyphen in it may break, and one wider than the whole card, which no layout holds on a line. */
async function wordsBrokenByTheirLetters(page: Page, places: string) {
  return page.evaluate((asked) => {
    const here = '.group-review__item:not(.group-review__item--away) .group-review__card'
    const found: string[] = []
    const pen = document.createElement('canvas').getContext('2d')
    let count = 0

    for (const place of document.querySelectorAll(`${here} ${asked}`)) {
      const walker = document.createTreeWalker(place, NodeFilter.SHOW_TEXT)

      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
          const card = place.closest('.group-review__card')
          const style = getComputedStyle(node.parentElement ?? place)

          if (pen !== null) {
            pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
          }

          if (/[./-]/.test(word[0].slice(0, -1)) || (pen?.measureText(word[0]).width ?? 0) > (card?.clientWidth ?? 0)) {
            continue
          }

          const range = document.createRange()

          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)

          if (range.getClientRects().length > 0) {
            count += 1

            if (range.getClientRects().length > 1) {
              found.push(word[0])
            }
          }
        }
      }
    }

    return { asked: count, found }
  }, places)
}

for (const { at, path, open, onward, approve } of TEAM_SCREENS) {
  test(`the group review of the teams holds whole items and circles of one size, ${path.slice(1, 3)}, at ${label(at)}`, async ({ open: openThe }) => {
    const { page } = await openThe(at, path, '.team-table table tbody tr', TEAMS_SAMPLE)
    let release = (): void => undefined
    const held = new Promise<void>((go) => {
      release = go
    })

    await page.route('**/api/verification/*/photo*', async (route) => {
      await held
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TALL_LOGO })
    })
    await page.getByRole('button', { name: open, exact: true }).click()
    await page.locator('.group-review__group').waitFor({ state: 'visible' })
    await page.evaluate(async () => {
      await document.fonts.ready
    })

    const circles = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.group-review__logos .team-mark')].map((one) => {
          const box = one.getBoundingClientRect()

          return { width: box.width, height: box.height, arrived: (one.querySelector('img')?.naturalWidth ?? 0) > 0 }
        }),
      )
    const itemHeights = () =>
      page.evaluate(() => [...document.querySelectorAll('[data-group-item]')].map((one) => one.getBoundingClientRect().height))
    const before = { circles: await circles(), heights: await itemHeights() }

    expect(before.circles, 'the two circles of each of the two logos').toHaveLength(4)
    release()
    await expect.poll(async () => (await circles()).filter((one) => one.arrived).length, { message: 'the new logos never arrived' }).toBeGreaterThanOrEqual(2)

    const after = await circles()

    for (const [nth, one] of after.entries()) {
      expect(Math.abs(one.width - one.height), 'a logo is not in a circle').toBeLessThanOrEqual(0.5)
      expect(Math.abs(one.width - (before.circles[nth]?.width ?? 0)), 'the circle grew with its picture').toBeLessThanOrEqual(0.5)
      expect(one.width, 'the circle is not the size a logo is judged at').toBeGreaterThanOrEqual(95)
    }

    for (const [nth, height] of (await itemHeights()).entries()) {
      expect(Math.abs(height - (before.heights[nth] ?? 0)), 'an item changed its height as the logo came').toBeLessThanOrEqual(0.5)
    }

    let warned = 0
    let stacked = 0
    let labelled = 0
    let words = 0
    let seen = 0

    for (let step = 0; step < 20; step += 1) {
      const read = await readTheWindow(page)

      expect(read.sideways, 'the page scrolls sideways under the window').toBe(0)
      expect(read.groupSideways, 'the group scrolls sideways').toBeLessThanOrEqual(0)
      expect(read.left).toBeGreaterThanOrEqual(0)
      expect(read.right).toBeLessThanOrEqual(read.viewport + 0.5)

      /* Nothing of an item is cut by the item, nor scrolls inside of it: a change says all five fields without a scroll of its own. At 200% of the text
         on a phone the table may scroll in its own box, as every wide table of the portal does: the other way is columns of one letter. */
      const cut = await page.evaluate((large) =>
        [...document.querySelectorAll('.group-review__item:not(.group-review__item--away) :is(.table-scroll, .group-review__facts, .group-review__clash, dd, td)')]
          .filter((one) => one.scrollWidth > one.clientWidth + 1 && !(large && one.matches('.table-scroll')))
          .map((one) => `${one.className || one.tagName}: ${String(one.scrollWidth)} in ${String(one.clientWidth)}`), at.text > 100)

      expect(cut, 'something in an item is wider than its place').toEqual([])

      /* The name of a field and the word „promenjeno” stand on one line, never broken by its letters, and a warning keeps its room from what is under it. */
      const drawn = await page.evaluate(() => {
        const here = '.group-review__item:not(.group-review__item--away)'
        const lines = [...document.querySelectorAll(`${here} .team-table__compare :is(tbody th, .team-table__changed-word)`)].map((one) => {
          const words = document.createRange()

          words.selectNodeContents(one)

          return { words: one.textContent, lines: words.getClientRects().length }
        })
        const rooms = [...document.querySelectorAll(`${here} :is(.group-review__clash, .group-review__team)`)].map(
          (one) => (one.nextElementSibling?.getBoundingClientRect().top ?? Infinity) - one.getBoundingClientRect().bottom,
        )

        return { lines, rooms }
      })

      labelled += drawn.lines.length

      /* NO WORD OF WHAT IS SAID OF A TEAM IS BROKEN BY ITS LETTERS, at 200% on a telephone among them („Mes/to”, „Vard/arski”; the
         review of PR 967, S2). A word with an address or a hyphen in it may break, and one wider than the whole card,
         which no layout holds on a line. */
      const broken = await wordsBrokenByTheirLetters(page, ':is(dt, dd, th, td, .group-review__team)')

      words += broken.asked
      expect(broken.found, 'a word is broken by its letters').toEqual([])

      for (const one of drawn.lines) {
        expect(one.lines, `„${one.words ?? ''}” is broken over lines`).toBe(1)
      }

      for (const room of drawn.rooms) {
        expect(room, 'a warning or a name leans on what is under it').toBeGreaterThanOrEqual(7.5)
      }

      if (read.heights.length > 1) {
        expect(read.heights.reduce((sum, one) => sum + one, 0), 'a group of several items is taller than its room').toBeLessThanOrEqual(read.room + 0.5)
      }

      /* The rule of the 8px is of the reader's own text (19.12.2026); „Preskoči” at 360px and 200% is the shared window's. */
      for (const one of at.text === 100 ? read.buttons : []) {
        expect(one.cut, `„${one.words}” is cut`).toBe(false)
        expect(one.spare, `„${one.words}” leaves ${one.spare.toFixed(1)}px in its row`).toBeGreaterThanOrEqual(8)
        expect(one.out, `„${one.words}” pokes out of its row`).toBeLessThanOrEqual(0.5)
      }

      /* WHERE THE TWO VALUES OF A CHANGE STAND ONE UNDER THE OTHER, EACH SAYS WHICH IT IS („Sada”, „Traži”; review of
         PR 971, N3), since the heads of the columns are not over them there. */
      const values = await page.evaluate(() =>
        [...document.querySelectorAll('.group-review__item:not(.group-review__item--away) .team-table__compare tbody tr')].flatMap((row) => {
          const cells = [...row.querySelectorAll('td')]
          const [first, second] = cells.map((one) => one.getBoundingClientRect())

          return first === undefined || second === undefined || second.top < first.bottom - 0.5
            ? []
            : cells.map((one) => ({ head: one.getAttribute('data-head') ?? '', said: getComputedStyle(one, '::before').content }))
        }),
      )

      stacked += values.length

      for (const one of values) {
        expect(one.head).not.toBe('')
        expect(one.said, 'a value of a change does not say which it is').toBe(JSON.stringify(one.head))
      }

      seen += read.heights.length
      warned += await page.locator('.group-review__item:not(.group-review__item--away) .group-review__clash').count()

      const next = page.getByRole('dialog').getByRole('button', { name: onward })

      if ((await next.count()) === 0) {
        break
      }

      await answer(next)
    }

    expect(seen, 'the groups showed each of the six items once').toBe(6)
    expect(labelled, 'the five fields of the one change, each changed').toBe(10)
    expect(words, 'no word was asked whether it broke').toBeGreaterThanOrEqual(60)
    expect(warned, 'the member of two proposals and the two of one name are each told').toBe(4)
    await expect(page.getByRole('dialog').getByRole('button', { name: approve })).toContainText('(6)')
  })
}

/**
 * THE SAME WINDOW OPENED FROM „TAKMIČARI” (22.12.2026): the words of a biography, and the photograph with the circle the member
 * drew on it. The owner, 27.09.2026: „Moderator mora da vidi sliku koju odobrava, i to kao isečak sa zatamnjenim ostatkom, a
 * ostatak se nazire.” So of a picture taller than the screen and of one wider than it, the whole picture and the whole circle
 * stand inside of the place kept for it, and that place is of one height before and after the picture came (or the groups would
 * be laid out again under the hand).
 */
const PROFILE_ITEM = WAITING.find((one) => one.queue === 'profiles') ?? {}
const SERVED_ROSTER: { competitors: Record<string, unknown>[] } = JSON.parse(readFileSync(join(MOCK, 'roster.json'), 'utf-8'))
const person = (at: number, lastName: string, ...kinds: string[]) => ({
  ...SERVED_ROSTER.competitors[3],
  competitorId: 700 + at,
  memberNumber: `0007${String(at).padStart(2, '0')}`,
  firstName: 'Aleksandra',
  lastName,
  bio: kinds.includes('bio') ? 'waiting' : 'none',
  photo: kinds.includes('photo') ? 'waiting' : 'none',
  tasks: kinds.map((kind) => ({ kind, since: '2026-12-01' })),
})
const profileItem = (id: number, at: number, lastName: string, over: Record<string, unknown>) => ({
  ...PROFILE_ITEM,
  id: String(id),
  date: '2026-07-01',
  memberNumber: `0007${String(at).padStart(2, '0')}`,
  who: `Aleksandra ${lastName}`,
  photoId: null,
  crop: null,
  ...over,
})
const LONG_SURNAME = 'Karađorđević Šumadijsko-pomoravska'
const PROFILES_SAMPLE: Answers = {
  ...SAMPLE,
  '/api/roster': {
    ...SERVED_ROSTER,
    competitors: [person(1, LONG_SURNAME, 'bio', 'photo'), person(2, 'Đurić', 'bio'), person(3, 'Nikolajević', 'bio', 'photo'), person(4, 'Perišić', 'photo'), ...SERVED_ROSTER.competitors],
  },
  '/api/verification': [
    ...WAITING,
    profileItem(971, 1, LONG_SURNAME, { kind: 'bio', body: 'Rekreativka iz Sremske Kamenice.\n\nVolim blato i duge uspone.' }),
    profileItem(972, 2, 'Đurić', { kind: 'bio', body: LONG_WORDS }),
    profileItem(973, 3, 'Nikolajević', { kind: 'bio', body: 'Trčim od 2015.' }),
    profileItem(981, 1, LONG_SURNAME, { kind: 'photo', photoId: 21, crop: { x: 0.5, y: 0, size: 1 } }),
    profileItem(982, 3, 'Nikolajević', { kind: 'photo', photoId: 22, crop: { x: 1, y: 1, size: 0.5 } }),
    profileItem(983, 4, 'Perišić', { kind: 'photo', photoId: 23, crop: { x: 0, y: 0.5, size: 1 } }),
  ],
}
/** Upright, square and lying down, each of the size a telephone or a camera makes. */
const PICTURE_OF: Record<string, [number, number]> = { 21: [1080, 2400], 22: [2000, 2000], 23: [4000, 1500] }
const pictured = ([width, height]: [number, number]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}"><rect width="100%" height="100%" fill="rgb(40,120,200)"/><circle cx="50%" cy="50%" r="20%" fill="rgb(240,200,120)"/></svg>`
/** Where the pictures of the window are kept, only when the folder is named. */
const PICTURES = process.env.BTL_GROUP_PICTURES

for (const { at, path: address, open, onward, approve } of EVERY_SCREEN) {
  const path = `${address.slice(0, 4)}administracija/takmicari?prikaz=akcija`

  test(`the group review of the competitors shows the whole picture with its circle in a place of one height, ${path.slice(1, 3)}, at ${label(at)}`, async ({ open: openThe }) => {
    const { page } = await openThe(at, path, 'table.two-lines__table tbody tr', PROFILES_SAMPLE)
    let release = (): void => undefined
    const held = new Promise<void>((go) => {
      release = go
    })
    const picture = async (name: string) => {
      if (PICTURES !== undefined) {
        await page.screenshot({ path: join(PICTURES, `${name}-${path.slice(1, 3)}-${String(at.width)}-${String(at.text)}.png`) })
      }
    }

    await page.route('**/api/verification/*/photo*', async (route) => {
      await held
      await route.fulfill({
        status: 200,
        contentType: 'image/svg+xml',
        body: pictured(PICTURE_OF[new URL(route.request().url()).searchParams.get('photo') ?? ''] ?? [1, 1]),
      })
    })
    await picture('spisak')
    await page.getByRole('button', { name: open, exact: true }).click()
    await page.locator('.group-review__group').waitFor({ state: 'visible' })
    await page.evaluate(async () => {
      await document.fonts.ready
    })

    const photographs = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.group-review__photo')].map((one) => {
          const box = (selector: string) => {
            const { left, top, right, bottom, width, height } = (one.querySelector(selector) ?? one).getBoundingClientRect()

            return { left, top, right, bottom, width, height }
          }
          const img = one.querySelector('img')

          return {
            natural: img === null || img.naturalHeight === 0 ? 0 : img.naturalWidth / img.naturalHeight,
            place: box('.group-review__photo-place'),
            picture: box('img'),
            link: getComputedStyle(one.querySelector('.group-review__photo-place a') ?? one).display,
            circle: box('.crop__frame'),
            circles: one.querySelectorAll('.crop__frame').length,
            who: one.closest('.group-review__card')?.querySelector('.group-review__who')?.getBoundingClientRect().left ?? -1,
          }
        }),
      )
    const itemHeights = () => page.evaluate(() => [...document.querySelectorAll('[data-group-item]')].map((one) => one.getBoundingClientRect().height))
    const before = await itemHeights()

    expect(before, 'the six items of the four people').toHaveLength(6)
    release()
    await expect
      .poll(async () => (await photographs()).filter((one) => one.natural > 0 && one.circles === 1).length, { message: 'the pictures and their circles never came' })
      .toBe(3)

    for (const [nth, height] of (await itemHeights()).entries()) {
      expect(Math.abs(height - (before[nth] ?? 0)), 'an item changed its height as the picture came').toBeLessThanOrEqual(0.5)
    }

    for (const [nth, one] of (await photographs()).entries()) {
      expect(Math.abs(one.picture.width / one.picture.height - one.natural), `picture ${String(nth)} is not drawn in its own shape`).toBeLessThanOrEqual(0.02)
      /* As large as its place lets it be: it reaches the one end of it or the other. */
      expect(Math.min(one.place.width - one.picture.width, one.place.height - one.picture.height), `picture ${String(nth)} is smaller than its place lets it be`).toBeLessThanOrEqual(1)

      /* The link a press and the keyboard reach is a box around the picture, so its ring goes around it (review of PR 973, N6). */
      expect(one.link, 'the link of a picture is not a box').toBe('block')

      for (const [what, inside, around] of [['picture', one.picture, one.place], ['circle', one.circle, one.picture]] as const) {
        expect(inside.left, `the ${what} ${String(nth)} leaves its place on the left`).toBeGreaterThanOrEqual(around.left - 1)
        expect(inside.right, `the ${what} ${String(nth)} leaves its place on the right`).toBeLessThanOrEqual(around.right + 1)
        expect(inside.top, `the ${what} ${String(nth)} leaves its place above`).toBeGreaterThanOrEqual(around.top - 1)
        expect(inside.bottom, `the ${what} ${String(nth)} leaves its place below`).toBeLessThanOrEqual(around.bottom + 1)
      }

      expect(Math.abs(one.circle.width - one.circle.height), 'the circle is not round').toBeLessThanOrEqual(1)
      expect(one.place.height, `the place of picture ${String(nth)} is not 120px tall`).toBeCloseTo(7.5 * 16 * (at.text / 100), 0)

      /* On the left of the name (the owner's choice), and under it only where the text is twice as large on a telephone. */
      if (at.text === 100) {
        expect(one.who - one.place.right, `the name does not stand to the right of picture ${String(nth)}`).toBeGreaterThanOrEqual(8)
      }

      /* Where there is room for it, one that lies has the 213px that nine by sixteen asks for at that height. */
      if (at.width >= 768 && one.natural > 16 / 9) {
        expect(one.picture.width, `picture ${String(nth)}, which lies, is narrow`).toBeGreaterThanOrEqual(213)
      }
    }

    let words = 0
    let seen = 0

    for (let step = 0; step < 20; step += 1) {
      const read = await readTheWindow(page)

      expect(read.sideways, 'the page scrolls sideways under the window').toBe(0)
      expect(read.groupSideways, 'the group scrolls sideways').toBeLessThanOrEqual(0)
      expect(read.left).toBeGreaterThanOrEqual(0)
      expect(read.right).toBeLessThanOrEqual(read.viewport + 0.5)

      if (read.heights.length > 1) {
        expect(read.heights.reduce((sum, one) => sum + one, 0), 'a group of several items is taller than its room').toBeLessThanOrEqual(read.room + 0.5)
      }

      const broken = await wordsBrokenByTheirLetters(page, ':is(.group-review__who, .pending__body, .group-review__note)')

      words += broken.asked
      expect(broken.found, 'a word is broken by its letters').toEqual([])

      for (const one of at.text === 100 ? read.buttons : []) {
        expect(one.cut, `„${one.words}” is cut`).toBe(false)
        expect(one.spare, `„${one.words}” leaves ${one.spare.toFixed(1)}px in its row`).toBeGreaterThanOrEqual(8)
        expect(one.out, `„${one.words}” pokes out of its row`).toBeLessThanOrEqual(0.5)
      }

      seen += read.heights.length
      await picture(`grupa-${String(step + 1)}`)

      const next = page.getByRole('dialog').getByRole('button', { name: onward })

      if ((await next.count()) === 0) {
        break
      }

      await answer(next)
    }

    expect(seen, 'the groups showed each of the six items once').toBe(6)
    expect(words, 'no word was asked whether it broke').toBeGreaterThanOrEqual(60)
    await expect(page.getByRole('dialog').getByRole('button', { name: approve })).toContainText('(6)')
  })
}

/**
 * HOW MANY PHOTOGRAPHS A GROUP HOLDS (owner, 22.12.2026, chosen between the outcomes offered: „Više manjih, visine 120 px”: three
 * at 1280 x 800, two on a smaller laptop and on a telephone), asked again with every letter wider by a tenth, since another
 * machine draws wider letters. The words over them stand once, with the room of the rest of the window above and below, and a
 * press and S open the photograph whole and leave the keyboard where it was.
 */
const FOUR_PHOTOGRAPHS = {
  ...PROFILES_SAMPLE,
  '/api/roster': { ...SERVED_ROSTER, competitors: [1, 2, 3, 4].map((at) => person(at, 'Nikolajević', 'photo')) },
  '/api/verification': [1, 2, 3, 4].map((at) => profileItem(920 + at, at, 'Nikolajević', { kind: 'photo', photoId: [21, 22, 23, 21][at - 1], crop: { x: 0.5, y: 0.2, size: 0.8 } })),
}
const HOW_MANY = [
  { width: 1280, height: 800, holds: 3 },
  { width: 1366, height: 650, holds: 2 },
  { width: 360, height: 812, holds: 2 },
].flatMap((one) => [
  { ...one, path: '/sr/administracija/takmicari?prikaz=akcija', open: 'Odobri sve' },
  { ...one, path: '/en/administracija/takmicari?prikaz=akcija', open: 'Approve all' },
])

for (const { width, height, holds, path, open } of HOW_MANY) {
  test(`a group holds ${String(holds)} photographs, ${path.slice(1, 3)}, at ${String(width)} x ${String(height)}, and a press and S open one whole`, async ({ open: openThe }) => {
    const { page } = await openThe({ width, text: 100, height }, path, 'table.two-lines__table tbody tr', FOUR_PHOTOGRAPHS)

    await page.context().route('**/api/verification/*/photo*', (route) =>
      route.fulfill({ status: 200, contentType: 'image/svg+xml', body: pictured(PICTURE_OF[new URL(route.request().url()).searchParams.get('photo') ?? ''] ?? [1, 1]) }),
    )
    await page.getByRole('button', { name: open, exact: true }).click()
    await expect(page.locator('.crop__frame')).toHaveCount(4)

    const onScreen = page.locator('.group-review__item:not(.group-review__item--away)')

    await expect(onScreen).toHaveCount(holds)

    const read = await page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect()
      const above = [...document.querySelectorAll('.group-review__head > *')].findLast((one) => one.getBoundingClientRect().height > 1)

      return {
        above: box('.group-review__note').top - (above?.getBoundingClientRect().bottom ?? Infinity),
        below: box('.group-review__group').top - box('.group-review__note').bottom,
        notes: document.querySelectorAll('.group-review__note').length,
      }
    })

    expect(read.notes).toBe(1)
    expect(read.above, 'the words over the group stand on what is above them').toBeGreaterThanOrEqual(11)
    expect(read.below, 'the words over the group stand on the line under them').toBeGreaterThanOrEqual(11)

    const link = onScreen.first().getByRole('link')

    for (const how of ['press', 'S'] as const) {
      const [whole] = await Promise.all([page.context().waitForEvent('page'), how === 'press' ? link.click() : page.keyboard.press('s')])

      await whole.waitForLoadState()
      expect(whole.url()).toMatch(/\/api\/verification\/921\/photo\?photo=21$/)
      await whole.close()
      await page.bringToFront()
      await expect(link, `the keyboard left the group after ${how}`).toBeFocused()
    }

    /* A mark in an item leaves its height as it was, so the groups are not laid out again. */
    const tall = async () => (await onScreen.first().boundingBox())?.height
    const unmarked = await tall()

    await onScreen.first().getByRole('button').click()
    await expect(onScreen.first().locator('.group-review__mark')).toBeVisible()
    expect(await tall(), 'a mark made the item taller').toBe(unmarked)

    if (PICTURES !== undefined) {
      await page.screenshot({ path: join(PICTURES, `fotografije-${path.slice(1, 3)}-${String(width)}x${String(height)}.png`) })
    }

    await page.addStyleTag({ content: '.group-review { letter-spacing: 0.055em; }' })
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await expect(onScreen, 'wider letters change what a group holds').toHaveCount(holds)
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

    const clicks: { detail: number; afterTheGroup: number }[] = []
    const box = document.querySelector('.group-review__group')

    document.addEventListener(
      'click',
      (one) => {
        /* Read as the click arrives and before the window answers it: read afterwards, a click that came late and moved the group
           would count from the group it brought itself, and would always look early. */
        clicks.push({ detail: one.detail, afterTheGroup: performance.now() - Number(document.documentElement.dataset.theChange ?? '-Infinity') })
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

  /**
   * One group forward and a second click right after it. A click that a busy machine brought later than the half second measured
   * nothing (it is somebody answering, and it moves a group: 554 ms, 22.12.2026), so it is asked again of the group it brought.
   */
  const askedInTime = async () => {
    const first = await theGroupOnTheScreen(page)

    await page.waitForTimeout(700)
    await click()
    await page.waitForFunction((was) => {
      const now = [...document.querySelectorAll('.group-review__item:not(.group-review__item--away) .group-review__who')].map((one) => one.textContent).join('|')

      return now !== was
    }, first)

    const brought = await theGroupOnTheScreen(page)

    await page.waitForTimeout(150)
    await click()
    await page.waitForTimeout(100)

    const clicks: { detail: number; afterTheGroup: number | null }[] = JSON.parse(await page.evaluate(() => document.documentElement.dataset.theClicks ?? '[]'))

    expect(clicks.slice(-2).map((one) => one.detail), 'the two clicks are not two separate clicks').toEqual([1, 1])

    return (clicks.at(-1)?.afterTheGroup ?? Infinity) < 500 ? brought : null
  }

  const second = (await askedInTime()) ?? (await askedInTime()) ?? (await askedInTime())

  expect(second, 'the second click came after the half second three times, so nothing is measured').not.toBeNull()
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
    /* Asked often: the steps the poll takes on its own (100, 250 ms) spend most of the half second before the click is made. */
    await expect.poll(() => theGroupOnTheScreen(page), { intervals: [20] }).not.toBe(was)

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

/**
 * THE GROUPS IN ONE LINE ON A TELEPHONE (owner, 22.12.2026: „Spisak grupa na telefonu je jedan red”, npr. „Grupa 3 od 31:
 * Logoi”, in every group review; „na računaru ostaje ceo spisak”): with thirty one groups the button that moves on stands
 * where it stands with one, and on the screen. Each item is taller than half the room, so each is a group of its own.
 */
const THIRTY_ONE_RUNS = Array.from({ length: 31 }, (_, at) => ({ ...RUNS[0], id: String(800 + at), body: LONG_WORDS + LONG_WORDS }))
const THIRTY_ONE_TEAMS = Array.from({ length: 31 }, (_, at) =>
  teamItem(800 + at, { date: '2026-07-01', memberNumber: `0008${String(10 + at)}`, subject: `Tim broj ${String(800 + at)}`, body: LONG_WORDS + LONG_WORDS }),
)
const THIRTY_ONE_PROFILES = Array.from({ length: 31 }, (_, at) => profileItem(1000 + at, 10 + at, 'Đurić', { kind: 'bio', body: LONG_WORDS + LONG_WORDS }))
/* Every one of the thirty one stands in the list, also where the queue holds one of them. */
const THIRTY_ONE_PEOPLE = { ...SERVED_ROSTER, competitors: Array.from({ length: 31 }, (_, at) => person(10 + at, 'Đurić', 'bio')) }
const ONE_LINE: { screen: string; queue: unknown[]; path: string; row: string; kind: string }[] = [
  { screen: 'događaji', queue: THIRTY_ONE_RUNS, path: '/sr/administracija/dogadjaji?prikaz=akcija', row: '.event-table__table tbody tr', kind: 'Prijave' },
  { screen: 'timovi', queue: THIRTY_ONE_TEAMS, path: '/sr/administracija/timovi?prikaz=akcija', row: '.team-table table tbody tr', kind: 'Novi timovi' },
  { screen: 'takmičari', queue: THIRTY_ONE_PROFILES, path: '/sr/administracija/takmicari?prikaz=akcija', row: 'table.two-lines__table tbody tr', kind: 'Biografije' },
]

for (const { screen, queue, path, row, kind } of ONE_LINE) {
  /* 768 as well: nothing else holds the width at which the line takes the place of the list (review of PR 971, N2). */
  for (const width of [360, 768, 1280]) {
    test(`the groups of a review of ${screen} at ${String(width)}px: ${width === 360 ? 'one line, and the button where one group leaves it' : 'the whole list'}`, async ({ open: openThe }) => {
      const read = async (waiting: unknown[]) => {
        const { page } = await openThe({ width, text: 100, height: 812 }, path, row, { ...SAMPLE, '/api/roster': THIRTY_ONE_PEOPLE, '/api/verification': waiting })

        await page.getByRole('button', { name: 'Odobri sve', exact: true }).click()
        await page.locator('.group-review__group').waitFor({ state: 'visible' })
        await page.evaluate(async () => {
          await document.fonts.ready
        })

        const next = page.getByRole('dialog').getByRole('button', { name: /^Pregledane \(1\), dalje$/ })

        await expect(next).toBeVisible()

        return {
          button: (await next.boundingBox()) ?? { y: -1, height: 0 },
          line: (await page.locator('.group-review__where').allTextContents()).join(),
          lineShown: await page.locator('.group-review__where').isVisible(),
          list: await page.getByRole('list', { name: 'Koraci pregleda' }).getByRole('listitem').count(),
        }
      }
      const many = await read(queue)

      if (width === 360) {
        const one = await read(queue.slice(0, 1))

        expect(many.lineShown, 'the one line is not on the screen').toBe(true)
        expect(many.line).toBe(`Grupa 1 od 31: ${kind}`)
        expect(one.line).toBe(`Grupa 1 od 1: ${kind}`)
        expect(many.list, 'the list of the groups stands beside the line').toBe(0)
        expect(Math.abs(many.button.y - one.button.y), `the button stands at ${String(many.button.y)} with 31 groups and at ${String(one.button.y)} with one`).toBeLessThanOrEqual(0.5)
      } else {
        expect(many.lineShown, 'the one line stands on a computer').toBe(false)
        expect(many.list, 'the list is not whole').toBe(32)
      }
    })
  }
}

/*
 * THE TWO WIDTHS OF THE BOX AT WHICH WHAT IS SAID OF AN ITEM CHANGES ITS SHAPE (reviews of PR 973, N6, and of PR 974,
 * N3). Asked of the box in its own letters, which the width of a screen alone never brings under 16em: a phone at 150% of the
 * text does, and one at 200% of its own text does not tell 16em from anything narrower that is wider than the box.
 */
for (const text of [100, 150] as const) {
  const beside = text === 100

  test(`the facts of an item stand ${beside ? 'beside their names, and the photograph beside its member' : 'under them'}, at ${label({ width: 360, text })}`, async ({ open: openThe }) => {
    const columns = async (path: string, row: string, answers: Answers, asked: string) => {
      const { page } = await openThe({ width: 360, text, height: 812 }, path, row, answers)

      await page.getByRole('button', { name: 'Odobri sve', exact: true }).click()
      await page.locator('.group-review__group').waitFor({ state: 'visible' })
      await page.evaluate(async () => {
        await document.fonts.ready
      })

      return page.evaluate((selector) => {
        const found = document.querySelector(`.group-review__item:not(.group-review__item--away) ${selector}`)

        return found === null ? 0 : getComputedStyle(found).display === 'grid' ? getComputedStyle(found).gridTemplateColumns.split(' ').length : 1
      }, asked)
    }

    expect(await columns('/sr/administracija/dogadjaji?prikaz=akcija', '.event-table__table tbody tr', SAMPLE, '.event-work__facts'), 'the facts of a report').toBe(beside ? 2 : 1)
    /* A photograph alone, so that it is on the first group. */
    const photograph = { ...PROFILES_SAMPLE, '/api/verification': [profileItem(3001, 4, 'Perišić', { kind: 'photo', photoId: 40, crop: { x: 0.25, y: 0.25, size: 0.5 } })] }

    expect(await columns('/sr/administracija/takmicari?prikaz=akcija', 'table.two-lines__table tbody tr', photograph, '.group-review__card:has(.group-review__photo)'), 'a photograph and its member').toBe(beside ? 2 : 1)
  })
}
