import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { answer, label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE SCREEN „ČLANOVI" OF THE NEW ADMINISTRATION, ASKED OF CHROME (owner, 28.11.2026: „Odobravam ekrane", the approved
 * draft `04-clanovi`, and O3 and O7 of the plan of administration): one table in two shapes (`AdminMembers.css`).
 *
 * Measured before the change, with the sample, on the same widths: the row was 70px at 1280 (5 in the first screen),
 * 95px at 768 and 999, and 199px at 360 (none in the first screen); at 360 with the text at 200% the table stood
 * 590px inside a box of 296.
 *
 * 1. **Neither the page nor the table's box scrolls sideways, at any width and at 200% text** (PDL P24; the
 *    coordinator's measure for this screen: „ni strana ni kutija tabele ne smeju bočno da klize"): 360, 768, 820,
 *    912, 999, 1000, 1100 and 1280, and 360, 768, 999, 1000 and 1280 at 200%, with the members of the sample, with
 *    long names, and with the widest rows.
 * 2. **The shape each width draws**: the five heads over five cells a row from 62.5em (1000px at the ordinary text),
 *    every cell under its own head; below it no head and the row of a telephone, with its arrow.
 * 3. **The rows are as tall as the owner chose** (O7: „red 52 px"; O3: „red oko 96 px"), with a margin for the
 *    fonts of the runner of CI: at most 56px at 1000 and 1280, at most 104px at 360.
 * 4. **No word of a name, a town, a head or a word of the row is broken inside the word** (owner, 20.10.2026), at
 *    every width and at 200%, and the line under the name is one line (cut at its end on a telephone).
 * 5. **The mark Viber is in the line of the number on a desktop, never a third line** (plan of administration 8.3,
 *    approved with the drafts), and on a telephone only in the row its arrow opened.
 * 6. **What the arrow opens is seen whole**: the country, the mark Viber and the list of seasons, with no button of
 *    its own, every season inside the box; and on a desktop the list opens under its button and is seen whole too.
 *    Which boxes act is the frozen seasons' (owner, 24.11.2026).
 */

/** The day the moderation of the members is read on. */
test.use({ theDay: '2026-10-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every answer of the sample, under the address it answers, so no counter of the strip says a source is down and
 *  draws its alarm over the screen being measured (`actionTip.geometry.ts` is the shape). */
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

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(join(MOCK, `${name}.json`), 'utf-8'))

  return read
}

const MEMBERS = sample<Record<string, unknown>[]>('members')

/** Somebody who moderates the members: a superadmin, who may do everything (`useMay`). */
const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

/** The names the review of PR 591 used, which are real ones, and the longest surname of the sample. */
const REAL_NAMES = [
  ['Ana', 'Hadživukašinović'],
  ['Aleksandra', 'Konstantinović'],
  ['Konstantin', 'Hadžiantonović'],
  ['Konstantin', 'Karađorđević-Obrenović'],
] as const

/** Four seasons, on all three bases, the fourth the one on sale, so every list holds four boxes. */
const FOUR_SEASONS = [
  { season: 2027, basis: 'feeExempt' },
  { season: 2028, basis: 'payment' },
  { season: 2029, basis: 'balance' },
  { season: 2030, basis: 'feeExempt' },
]

/** 2027 and 2028 frozen, 2029 ended and not, 2030 on sale: the three states of a box in one open list. */
const FROZEN = [{ season: 2027 }, { season: 2028 }]

function renamed(one: Record<string, unknown>, index: number) {
  const [firstName, lastName] = REAL_NAMES[index % REAL_NAMES.length] ?? REAL_NAMES[0]

  return { ...one, firstName, lastName, city: 'Sremski Karlovci', country: 'BA', seasonOnSale: 2030 }
}

const LONG: Answers = {
  ...SAMPLE,
  '/api/frozen-seasons': FROZEN,
  '/api/members': MEMBERS.map((one, index) => ({ ...renamed(one, index), seasons: FOUR_SEASONS })),
}

/** The widest rows: the long names and town, four seasons on the exemption, and the basis of the season on sale on
 *  the exemption but the one row paid, which keeps „Promeni osnov u oslobođenje" in its list. */
const WORST: Answers = {
  ...SAMPLE,
  '/api/frozen-seasons': FROZEN,
  '/api/members': MEMBERS.map((one, index) => ({
    ...renamed(one, index),
    seasons: FOUR_SEASONS.map((held) => ({ ...held, basis: 'feeExempt' })),
    ...(one.membershipBasis === undefined || one.membershipBasis === 'payment'
      ? { seasons: FOUR_SEASONS.map((held) => ({ ...held, basis: held.season === 2030 ? 'payment' : 'feeExempt' })), membershipBasis: 'payment', membershipSeason: 2030 }
      : { membershipBasis: 'feeExempt', membershipSeason: 2030 }),
  })),
}

const CASES = [
  ['the members of the sample', SAMPLE],
  ['long names and four seasons', LONG],
  ['the widest rows, four seasons', WORST],
] as const

/** The heads of the five columns, in order. */
const ALL = ['Ime i prezime', 'Mesto', 'Osnov', 'Sezone', 'Opcije']

/** Whether a width draws the table's shape: from 62.5em, which moves with the text. */
const wide = (at: At) => at.width / (at.text / 100) >= 1000

/** Opens the screen with every member on it. */
async function openTheScreen(open: (at: At, path: string, ready: string, answers: Answers) => Promise<{ page: Page; probe: { sideways: number; widened: number } }>, at: At, answers: Answers) {
  const { page, probe } = await open(at, '/sr/administracija/clanovi', 'table.members-table tbody tr', answers)

  await page.getByRole('combobox').first().selectOption('all')
  await page.waitForLoadState('networkidle')

  return { page, probe }
}

/** Opens what a row shows only when asked: the list of seasons on a desktop, the row itself on a telephone. The row
 *  is found by its number, which the sample gives one member each. */
async function openRowOf(page: Page, memberNumber: string) {
  const row = page.locator('table.members-table tbody tr').filter({ hasText: memberNumber })
  /* Whichever of the two the page draws, found by being drawn and not by the width asked for, so a page that drew
     the wrong shape fails the assertions about the shape below and not a wait for a button that is not there. */
  const arrow = row.getByRole('button', { name: /^Prikaži: / })

  await ((await arrow.isVisible()) ? arrow : row.getByRole('button', { name: /^Sezone, / })).click()
  await page.mouse.move(1, 1)
}

/** What the table says of itself, read once everything asked for is open. */
async function readTheTable(page: Page) {
  return page.evaluate(() => {
    const table = document.querySelector('table.members-table')
    const box = table?.closest('.table-scroll')

    if (table === null || table === undefined || box === null || box === undefined) {
      throw new Error('the table of the members is not on the page in a box of its own')
    }

    const drawn = (one: Element) => getComputedStyle(one).display !== 'none' && one.getClientRects().length > 0
    const rows = [...table.querySelectorAll('tbody tr')]
    const heads = [...table.querySelectorAll('thead th')]
    const drawnHeads = heads.filter(drawn)
    const named = (one: Element | undefined) => (one?.textContent ?? '').trim()

    /* Every word drawn in the table but the symbols' (their words are clipped to a pixel), cut where the portal may
       cut it (a space, a hyphen), and the ones whose letters stand on more than one line. */
    const said: string[] = []
    const broken: string[] = []
    const walk = document.createTreeWalker(table, NodeFilter.SHOW_TEXT)

    for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
      const parent = node.parentElement

      if (parent === null || !drawn(parent) || parent.closest('.members-actions') !== null || parent.closest('.visually-hidden') !== null) {
        continue
      }

      for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
        const range = document.createRange()

        range.setStart(node, word.index)
        range.setEnd(node, word.index + word[0].length)

        const lines = new Set([...range.getClientRects()].map((one) => Math.round(one.top / 4)))

        said.push(word[0])

        if (lines.size > 1) {
          broken.push(word[0])
        }
      }
    }

    /* Every drawn cell against the head drawn over it, found by where the two stand and not by their order. */
    const misplaced = drawnHeads.length === 0 ? [] : rows.flatMap((row, index) => {
      const all = [...row.children]
      const shown = all.filter(drawn)
      const wrong: string[] = []

      if (shown.length !== drawnHeads.length) {
        wrong.push(`row ${String(index)}: ${String(shown.length)} cells under ${String(drawnHeads.length)} heads`)
      }

      for (const cell of shown) {
        const { left, right } = cell.getBoundingClientRect()
        const middle = (left + right) / 2
        const over = drawnHeads.find((head) => {
          const edges = head.getBoundingClientRect()

          return middle >= edges.left && middle <= edges.right
        })

        if (over !== heads[all.indexOf(cell)]) {
          wrong.push(`row ${String(index)}: the cell of „${named(heads[all.indexOf(cell)])}" stands under „${named(over)}"`)
        }
      }

      return wrong
    })

    /* The mark Viber where it is drawn, and whether it stands on the line of the number. */
    const vibers = [...table.querySelectorAll('tbody tr')].flatMap((row) =>
      [...row.querySelectorAll('*')]
        .filter((one) => one.children.length === 0 && one.textContent === 'Viber' && drawn(one))
        .map((mark) => {
          const number = [...row.querySelectorAll('span')].find((one) => /^\d{6}$/.test(one.textContent ?? ''))
          const top = (one: Element | undefined) => Math.round(one?.getBoundingClientRect().top ?? -1)

          return { onTheLineOfTheNumber: top(mark) === top(number), open: row.className.includes('--open') }
        }),
    )

    /* Every opened list of seasons is seen whole, and which of its boxes act. */
    const outer = box.getBoundingClientRect()
    const lists = [...table.querySelectorAll('.members-seasons__list')].filter(drawn)
    const clipped = lists.flatMap((list, index) => {
      const own = list.getBoundingClientRect()
      const wrong: string[] = []

      if (list.scrollHeight > list.clientHeight + 0.5 || list.scrollWidth > list.clientWidth + 0.5) {
        wrong.push(`list ${String(index)} scrolls inside itself`)
      }

      for (const item of list.querySelectorAll('li')) {
        const at = item.getBoundingClientRect()

        if (at.top < own.top - 0.5 || at.bottom > own.bottom + 0.5 || at.left < outer.left - 0.5 || at.right > outer.right + 0.5) {
          wrong.push(`list ${String(index)}: „${(item.textContent ?? '').trim()}" is not seen whole`)
        }
      }

      return wrong
    })
    const acting = lists.map((list) =>
      [...list.querySelectorAll('input[type="checkbox"]')]
        .filter((one) => one instanceof HTMLInputElement && !one.disabled)
        .map((one) => (one.closest('label')?.textContent ?? '').trim())
        .join(' '),
    )
    const heights = rows.map((one) => one.getBoundingClientRect().height).sort((left, right) => left - right)
    /* THE LINE UNDER THE NAME IS ONE LINE (the approved draft: „drugi red ... da se seče mesto"), cut at its end on a
       telephone and whole on a desktop, never two lines: counted by the line boxes of its words. */
    const lines = [...table.querySelectorAll('tbody tr td:first-child > span:nth-child(2)')]
      .filter(drawn)
      .filter((line) => {
        /* Its words as they are drawn, not the ones put out of sight for a reader (`.visually-hidden`), which stand
           in a box of one pixel and so on a line of their own each. */
        const tops: number[] = []
        const walk = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)

        for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
          const parent = node.parentElement

          if (parent === null || !drawn(parent) || parent.closest('.visually-hidden') !== null || (node.textContent ?? '').trim() === '') {
            continue
          }

          const range = document.createRange()

          range.selectNodeContents(node)

          for (const one of range.getClientRects()) {
            tops.push(one.top)
          }
        }

        /* Two lines stand a line apart; words of one line differ in their tops by a pixel or two at most. */
        return tops.length > 0 && Math.max(...tops) - Math.min(...tops) > 8
      }).length

    return {
      rows: rows.length,
      heads: drawnHeads.map((one) => named(one)),
      misplaced: misplaced.slice(0, 6),
      arrows: [...table.querySelectorAll('button[aria-label^="Prikaži: "], button[aria-label^="Sakrij: "]')].filter(drawn).length,
      seasonButtons: [...table.querySelectorAll('button[aria-label^="Sezone, "]')].filter(drawn).length,
      vibers,
      lists: lists.length,
      clipped: clipped.slice(0, 6),
      acting: [...new Set(acting)],
      countries: [...table.querySelectorAll('tbody tr')].filter((row) => [...row.querySelectorAll('dd')].some((one) => drawn(one))).length,
      median: heights[Math.floor(heights.length / 2)] ?? 0,
      lines,
      /* Lines under a name that are cut: wider inside than the box that shows them. */
      cut: [...table.querySelectorAll('tbody tr td:first-child > span:nth-child(2)')]
        .filter((line) => drawn(line) && line.scrollWidth > line.clientWidth + 0.5)
        .map((line) => (line.textContent ?? '').trim()),
      inside: box.scrollWidth,
      outside: box.clientWidth,
      said,
      broken,
    }
  })
}

const WIDTHS: At[] = [360, 768, 820, 912, 999, 1000, 1100, 1280].map((width) => ({ width, text: 100 }))
const LARGE: At[] = [360, 768, 999, 1000, 1280].map((width) => ({ width, text: 200 }))

for (const at of [...WIDTHS, ...LARGE]) {
  for (const [what, answers] of CASES) {
    if (at.text === 200 && what === 'the members of the sample') {
      continue
    }

    test(`the screen of the members fits, in the shape its width draws, with ${what}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await openTheScreen(open, at, answers)

      /* The row of the member who asked for Viber in the sample, and in the long ones the row of a payment, which holds
         „Promeni osnov u oslobođenje": the two widest things an open row can carry. */
      await openRowOf(page, what === 'the members of the sample' ? '000006' : '000027')

      const seen = await readTheTable(page)

      expect(probe.sideways).toBe(0)
      expect(probe.widened).toBe(0)
      expect(seen.rows).toBe(MEMBERS.length)
      expect(seen.inside, `the table's box scrolls: ${String(seen.inside)} inside ${String(seen.outside)}`).toBeLessThanOrEqual(seen.outside)
      expect(seen.broken, 'words broken inside the word').toEqual([])
      expect(seen.lines, 'lines under a name that stand on more than one line').toBe(0)
      expect(seen.said.length).toBeGreaterThan(MEMBERS.length * 2)

      if (what !== 'the members of the sample') {
        expect(seen.said).toContain('Hadživukašinović')
        expect(seen.said).toContain('Karađorđević')
      }

      if (wide(at)) {
        expect(seen.heads).toEqual(ALL)
        expect(seen.misplaced, 'cells that do not stand under their own head').toEqual([])
        expect(seen.arrows, 'arrows drawn on a desktop').toBe(0)
        /* On a desktop the line under the name is never cut: the mark Viber and the telephone in it are what the owner
           reads it for (PDL P36), and the town gives way instead (`AdminMembers.css`). */
        expect(seen.cut, 'lines under a name cut on a desktop').toEqual([])
        expect(seen.seasonButtons).toBe(MEMBERS.length)
      } else {
        expect(seen.heads).toEqual([])
        expect(seen.arrows).toBe(MEMBERS.length)
        /* On a telephone the list has no button: the arrow opened it. */
        expect(seen.seasonButtons).toBe(0)
        expect(seen.countries, 'rows that show the country').toBe(1)
      }

      /* One list open, seen whole; with four seasons, 2027 and 2028 frozen, 2029 ended and 2030 on sale, exactly the
         frozen two and the one on sale act. */
      expect(seen.lists).toBe(1)
      expect(seen.clipped, 'the opened list of seasons is not seen whole').toEqual([])

      if (what !== 'the members of the sample') {
        expect(seen.acting).toEqual(['2027 2028 2030'])
        await expect(page.getByRole('button', { name: 'Promeni osnov u oslobođenje' })).toBeVisible()
      }

      if (what === 'the members of the sample') {
        /* The mark Viber: on the line of the number on a desktop, and only in the open row on a telephone. */
        expect(seen.vibers.length).toBe(1)
        expect(seen.vibers.every((one) => (wide(at) ? one.onTheLineOfTheNumber : one.open))).toBe(true)
      }
    })
  }
}

/* THE HEIGHT OF A ROW, closed, with the sample (O7: 52px; O3: about 96px). */
for (const [at, most] of [
  [{ width: 1280, text: 100, height: 800 }, 56],
  [{ width: 1000, text: 100, height: 800 }, 56],
  [{ width: 360, text: 100, height: 740 }, 104],
] as const) {
  test(`a closed row of the members is as tall as the owner chose, at ${label(at)}`, async ({ open }) => {
    const { page } = await openTheScreen(open, at, SAMPLE)
    const seen = await readTheTable(page)

    expect(seen.median, JSON.stringify({ median: seen.median })).toBeLessThanOrEqual(most)
  })
}

/* WHAT THE CELL OF THE SYMBOLS HOLDS IS CUT AT ITS SPACES (review of PR 861, round 2, high): the rule that keeps every
   cell of the row to one line (`AdminMembers.css`, from 62.5em) was written on that cell too, and the server's word
   under a refused symbol and the sheets of the questions stand inside it, so on 1000 and 1280 they drew on one line
   (179px of box, 345px of words) and pushed the table's box 145px sideways. Asked here by the refusal of a deletion
   (`DELETE` answered 409, the member's account administering the portal), and by the sheet itself. */
const REFUSAL = 'Nalog ovog člana administrira portal, pa se član ne može obrisati odavde.'
const SAID = 'Ovaj nalog je administrator portala i ne briše se odavde.'

for (const width of [1000, 1280]) {
  const at: At = { width, text: 100 }

  test(`a refused deletion is said in more than one line and moves nothing sideways, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/clanovi', 'table.members-table tbody tr', SAMPLE)

    await page.route('**/api/**', (route) =>
      route.request().method() === 'GET'
        ? route.fallback()
        : route.fulfill({ status: 409, json: { reason: REFUSAL } }),
    )
    await page.getByRole('combobox').first().selectOption('all')
    await page.waitForLoadState('networkidle')

    const cross = page.getByRole('button', { name: /^Obriši: / }).nth(2)

    await cross.scrollIntoViewIfNeeded()
    await cross.click()

    const sheet = page.getByRole('dialog', { name: 'Obriši člana?' })

    await sheet.waitFor({ state: 'visible' })

    /* The sheet standing in the cell, read while it is open: its words are cut at spaces like any sentence. */
    const sheetSpaces = await sheet.evaluate((one) => ({
      own: getComputedStyle(one).whiteSpace,
      words: [...one.querySelectorAll('p, h1, h2, h3, span')].map((word) => getComputedStyle(word).whiteSpace),
    }))

    expect(sheetSpaces.own).toBe('normal')
    expect(sheetSpaces.words.filter((one) => one !== 'normal')).toEqual([])

    await answer(sheet.getByRole('button', { name: 'Obriši' }))

    const said = page.getByText(SAID)

    await expect(said, 'the refusal is not said on the screen').toBeVisible({ timeout: 15_000 })

    const seen = await said.evaluate((one) => {
      const box = one.closest('.table-scroll')
      const root = document.documentElement
      const lineHeight = Number.parseFloat(getComputedStyle(one).lineHeight)

      return {
        whiteSpace: getComputedStyle(one).whiteSpace,
        lines: Math.round(one.getBoundingClientRect().height / (Number.isNaN(lineHeight) ? 16 : lineHeight)),
        boxInside: box?.scrollWidth ?? -1,
        boxOutside: box?.clientWidth ?? -1,
        pageSideways: Math.max(0, root.scrollWidth - root.clientWidth),
      }
    })

    expect(seen.whiteSpace).toBe('normal')
    expect(seen.lines, 'the sentence stands on one line').toBeGreaterThan(1)
    expect(seen.boxInside, `the table's box scrolls: ${String(seen.boxInside)} inside ${String(seen.boxOutside)}`).toBeLessThanOrEqual(seen.boxOutside)
    expect(seen.pageSideways).toBe(0)
  })
}
