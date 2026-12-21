import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { SLACK, label, test } from './support/harness.ts'
import type { At, Geometry } from './support/harness.ts'

/**
 * THE LIST OF EVENTS IN THE NEW ADMINISTRATION, measured in Chrome over the built portal (owner, 28.11.2026:
 * „Odobravam ekrane", the approved draft `predlozi/admin/nacrti/05-dogadjaji.html`; O2 and O3 of the plan).
 *
 * - From 1000px one row of about 40px (plan 7.2), thirteen of them on a first screen of 1280×800 where seven stood
 *   before; the pencil and the x are 32px (`--row-control`) and stand in the last column.
 * - Below 1000px a row of two lines with the pencil and the x BESIDE the words (O3: „radnje ostaju vidljive u
 *   redu"), about 53px, eight rows on a first screen of 360×740 where two stood before; the buttons are 40px.
 * - At 200% text a name is never broken inside a word (PDL, 20.10.2026), and where a word and the buttons do not
 *   fit side by side the buttons go under the words.
 * - Nothing scrolls sideways, neither the page nor the box of the table, at 360, 768 and 1280, at 100% and 200%,
 *   but for one exception the owner made: a word of the name of an event that is longer than the box is never
 *   broken and may hang out of it by up to 12px, on a telephone at enlarged text only (owner, 29.11.2026, PDL
 *   „Ekran Događaji (PR 859): isti izuzetak važi i za naziv događaja", the exception of 28.11.2026 for the surname
 *   of a moderator). The allowance is the shape `adminFlaws.geometry.ts` gives the surnames, and it is held to the
 *   name: whatever else of a row comes out of the box (the buttons, the line under the name) is still nought.
 *
 * - From 1000px at 200% text the words of the table go onto a second line by whole words, no name is cut to three
 *   dots and the box does not scroll at all (owner, 29.11.2026, PDL „tekst u tabeli Događaja se prelama po celim
 *   rečima"); at 100% the row stays 41px. At 1000 to 1160 the words do not fit the box (`DO_NOT_FIT`).
 *
 * On the second day the suite is read as the list is searched for „a" before it is read, so it holds sixty events (the
 * list starts from the day it is read, and on the second day only three are still ahead).
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every sample answer the portal reads, by the path it is asked at (the shape `adminStrip.geometry.ts` uses). */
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

const ANSWERS = { ...everyAnswer(), '/api/me': { role: 'superadmin', account: 11, mailLanguage: 'sr' } }

const SCREEN = '/sr/administracija/dogadjaji'
const ROW = 'table[aria-label], table'

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number }

/** The day on which the list, as it opens, holds forty nine events ahead (`src/test/theDay.ts`). */
const THE_DAY = '2026-09-30'

/** The longest word of a name in the sample the list draws on that day („Trka Samoprevazilaženja"), the word the
 *  allowance is for: wider than the box of a telephone at 200% in the typeface of the CI runner (8px). */
const LONGEST = 'Samoprevazilaženja'

/**
 * AND A WORD LONGER THAN THE ALLOWANCE, a real name the review of PR 591 used (`resultsRow.geometry.ts`), added as one
 * more event later than both days, so that the list carries it as it opens on either day. Its word „Weihnachtsmarathon"
 * is wider than the box at 200% in any typeface, so it is the one case where a word that is not broken has to be
 * shown to be not broken; how far it hangs out is not asked of it, since no word wider than the box and the allowance
 * together can be both whole and inside them, and the owner's rule puts whole first (PDL, 20.10.2026).
 */
const LONG_NAME = 'Langenzersdorfer Weihnachtsmarathon'
const SAMPLE_EVENTS: Record<string, unknown>[] = JSON.parse(readFileSync(join(MOCK, 'events.json'), 'utf-8'))
const WITH_A_LONG_NAME = {
  ...ANSWERS,
  '/api/events': [
    ...SAMPLE_EVENTS,
    {
      id: 99001,
      slug: 'langenzersdorfer-weihnachtsmarathon-2027',
      name: LONG_NAME,
      date: '2027-12-26',
      city: 'Langenzersdorf',
      country: 'AT',
      kind: 'race',
      featured: false,
      highlighted: false,
      description: '',
      link: '',
      copiedFrom: null,
    },
  ],
}

/** How far a name may hang out of the box of the table: up to 12px on a telephone at enlarged text, nought anywhere
 *  else (owner, 29.11.2026), in the shape `adminFlaws.geometry.ts` gives the surname of a moderator. */
const allowed = (at: At) => (at.width < 1000 && at.text === 200 ? 12 : 0)

/**
 * Opens the list and reads every row's boxes at once. On the day the list holds forty nine events as it opens,
 * which is what the first screen is measured on; on the other day only three are still ahead, so the list is
 * searched for „a" first and holds sixty (the sentence of the count is then longer, and is measured too).
 */
async function opened(open: Geometry['open'], at: At, theDay: string, answers: Record<string, unknown> = ANSWERS) {
  const { page, probe } = await open(at, SCREEN, ROW, answers)

  if (theDay !== THE_DAY && answers === ANSWERS) {
    await page.getByRole('searchbox', { name: 'Pretraga' }).fill('a')
    await expect(page.getByText(/^Prikazano: 60 /)).toBeVisible()
  }

  return { page, probe, seen: await rows(page) }
}

async function rows(page: Page) {
  return page.evaluate(() => {
    const box = (one: Element): Box => {
      const r = one.getBoundingClientRect()

      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    }
    const table = document.querySelector('table')
    const scroll = table?.closest('.table-scroll')

    return {
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      tableDisplay: table === null ? 'none' : getComputedStyle(table).display,
      scroll:
        scroll === null || scroll === undefined
          ? null
          : {
              width: scroll.clientWidth,
              scrollWidth: scroll.scrollWidth,
              /* The right edge of what the box shows, without its scrollbar. */
              edge: scroll.getBoundingClientRect().left + scroll.clientLeft + scroll.clientWidth,
            },
      head: (() => {
        const head = document.querySelector('thead')

        return head === null ? 'none' : getComputedStyle(head).display
      })(),
      rows: [...document.querySelectorAll('tbody tr')].map((row) => {
        const cells = [...row.querySelectorAll('td')]
        const name = cells[1]
        const title = name?.querySelector('[title]') ?? null
        /* The line under the name is the one child of the cell that is not the title. */
        const line = name === undefined ? null : ([...name.children].find((one) => one !== title) ?? null)
        const buttons = [...row.querySelectorAll('button')]
        const act = cells[5]

        /* How many lines each word of the name stands on: one, or it was broken inside the word. A word joined by a
           hyphen may break at its hyphen and nowhere else, as a double barrelled surname does on the portal
           (`pages/admin/Rights.css`, `Verification.css`), so each part between hyphens is a word here. */
        const broken: string[] = []

        if (title !== null && title.firstChild !== null) {
          const text = title.textContent ?? ''
          let from = 0

          for (const word of text.split(/[ -]/)) {
            const range = document.createRange()

            range.setStart(title.firstChild, from)
            range.setEnd(title.firstChild, from + word.length)

            const tops = new Set([...range.getClientRects()].map((one) => Math.round(one.top)))

            if (tops.size > 1) {
              broken.push(word)
            }

            from += word.length + 1
          }
        }

        return {
          row: box(row),
          name: name === undefined ? null : box(name),
          title: title === null ? null : box(title),
          line: line === null ? null : { box: box(line), shown: getComputedStyle(line).display !== 'none' },
          buttons: buttons.map(box),
          act: act === undefined ? null : box(act),
          words: (title?.textContent ?? '').split(/[ -]/),
          broken,
          /* How much of the name the box of the name hides: more than nought is a name cut to the three dots. */
          cut: title === null ? 0 : Math.max(0, title.scrollWidth - title.clientWidth),
        }
      }),
    }
  })
}

type Seen = Awaited<ReturnType<typeof rows>>

/**
 * What comes out of the box of the table, and from where: how far the box scrolls, how far the furthest name hangs
 * out of it, and how far anything else of a row does (the buttons and their cell past the box, the line under the
 * name past the name it stands under). The allowance of the owner's exception is for the NAME; every other part is
 * held at nought, so a box that scrolls by 12px for a button is caught even though 12px is allowed.
 */
function overhang(seen: Seen) {
  const edge = seen.scroll?.edge ?? 0
  const name = Math.max(0, ...seen.rows.map((one) => (one.title?.right ?? 0) - edge))
  const others = Math.max(
    0,
    ...seen.rows.flatMap((one) => [
      ...one.buttons.map((button) => button.right - edge),
      (one.act?.right ?? 0) - edge,
      one.line?.shown === true ? (one.line.box.right ?? 0) - Math.max(edge, one.title?.right ?? 0) : 0,
    ]),
  )

  return { box: (seen.scroll?.scrollWidth ?? 0) - (seen.scroll?.width ?? 0), name, others }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((left, right) => left - right)

  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

/** The rows whose bottom edge is on the first screen, which is what „in the first screen" means in the plan. */
const onTheFirstScreen = (seen: { rows: { row: Box }[] }, height: number) =>
  seen.rows.filter((one) => one.row.bottom <= height + SLACK).length

test('from 1000px one row of about 40px, thirteen on the first screen of 1280×800, the buttons 32px in the last column', async ({ open, theDay }) => {
  const at: At = { width: 1280, text: 100, height: 800 }
  const { probe, seen } = await opened(open, at, theDay)
  const heights = seen.rows.map((one) => one.row.height)

  console.log(`MEASURED 1280x800: row median ${String(median(heights))}px (${String(Math.min(...heights))}-${String(Math.max(...heights))}), first row top ${String(seen.rows[0]?.row.top)}, on the first screen ${String(onTheFirstScreen(seen, 800))}`)

  expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with sixty rows').toBeLessThanOrEqual(0)
  expect(seen.tableDisplay).toBe('table')
  expect(seen.head).toBe('table-header-group')
  expect(seen.scroll?.scrollWidth, 'the box of the table does not scroll').toBeLessThanOrEqual((seen.scroll?.width ?? 0) + SLACK)
  expect(seen.rows.length).toBeGreaterThanOrEqual(40)
  expect(median(heights)).toBeGreaterThanOrEqual(38)
  expect(median(heights)).toBeLessThanOrEqual(41)
  expect(onTheFirstScreen(seen, 800)).toBeGreaterThanOrEqual(12)

  for (const one of seen.rows) {
    /* The line a telephone reads is not drawn here: the cells say it. */
    expect(one.line?.shown).toBe(false)
    expect(one.buttons).toHaveLength(2)

    for (const button of one.buttons) {
      expect(button.width).toBeCloseTo(32, 0)
      expect(button.height).toBeCloseTo(32, 0)
      expect(button.top >= one.row.top - SLACK && button.bottom <= one.row.bottom + SLACK, 'the button inside its row').toBe(true)
    }

    const [pencil, cross] = one.buttons

    /* The pencil, then the x a step further on (plan 7.4: 8px), at the end of the row. */
    expect((cross?.left ?? 0) - (pencil?.right ?? 0)).toBeCloseTo(8, 0)
    expect(one.row.right - (cross?.right ?? 0)).toBeLessThanOrEqual(8 + SLACK)
  }
})

test('the table is drawn from 1000px and the rows of two lines at 999px', async ({ open, theDay }) => {
  const wide = await opened(open, { width: 1000, text: 100 }, theDay)

  expect(wide.seen.tableDisplay).toBe('table')
  expect(wide.probe.sideways).toBe(0)
  expect(wide.seen.scroll?.scrollWidth).toBeLessThanOrEqual((wide.seen.scroll?.width ?? 0) + SLACK)

  const narrow = await opened(open, { width: 999, text: 100 }, theDay)

  expect(narrow.seen.tableDisplay).toBe('block')
  expect(narrow.seen.head).toBe('none')
  expect(narrow.probe.sideways).toBe(0)
})

for (const at of [
  { width: 360, text: 100, height: 740 },
  { width: 768, text: 100, height: 1024 },
] satisfies At[]) {
  test(`below 1000px a row of two lines with the pencil and the x beside the words, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay)
    const heights = seen.rows.map((one) => one.row.height)

    console.log(`MEASURED ${String(at.width)}x${String(at.height)}: row median ${String(median(heights))}px (${String(Math.min(...heights))}-${String(Math.max(...heights))}), first row top ${String(seen.rows[0]?.row.top)}, on the first screen ${String(onTheFirstScreen(seen, at.height))}`)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with sixty rows').toBeLessThanOrEqual(0)
    expect(seen.tableDisplay).toBe('block')
    expect(seen.scroll?.scrollWidth, 'the box of the table does not scroll').toBeLessThanOrEqual((seen.scroll?.width ?? 0) + SLACK)
    expect(median(heights)).toBeLessThanOrEqual(56)

    if (at.width === 360) {
      expect(onTheFirstScreen(seen, at.height)).toBeGreaterThanOrEqual(7)
    }

    for (const one of seen.rows) {
      expect(one.line?.shown, 'the line under the name').toBe(true)
      /* The line under the name, not beside it. */
      expect((one.line?.box.top ?? 0) >= (one.title?.bottom ?? 0) - SLACK).toBe(true)
      expect(one.buttons).toHaveLength(2)

      for (const button of one.buttons) {
        expect(button.width).toBeCloseTo(40, 0)
        expect(button.height).toBeCloseTo(40, 0)
        /* BESIDE the words: on the line of the name, to the right of the words, inside the row. Asked of the
           boxes, since being in the same row of the document says nothing about where a button is drawn. */
        expect(button.left >= (one.name?.right ?? 0) - SLACK, 'right of the words').toBe(true)
        expect(Math.abs(button.top - (one.name?.top ?? 0)), 'on the line of the name').toBeLessThanOrEqual(1)
        expect(button.right <= one.row.right + SLACK).toBe(true)
      }

      expect(one.broken, 'a word of the name broken').toEqual([])
    }
  })
}

for (const at of [
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 200, height: 1024 },
  { width: 1280, text: 200, height: 800 },
] satisfies At[]) {
  test(`at 200% text nothing scrolls sideways and no name is broken inside a word, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay)
    const heights = seen.rows.map((one) => one.row.height)

    console.log(`MEASURED ${String(at.width)} at 200%: row median ${String(median(heights))}px, display ${seen.tableDisplay}`)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with sixty rows').toBeLessThanOrEqual(0)
    expect(probe.widened, 'widened').toBe(0)
    /* THE BOX SCROLLS BY NO MORE THAN THE OWNER ALLOWS A NAME (29.11.2026), AND ONLY BECAUSE OF A NAME: up to 12px on a
       telephone, nought at 1280; the box scrolls no further than the furthest name hangs out, and nothing else of a row
       hangs out at all. Asked with the word the allowance is for in the list, on the day the list carries it. */
    const out = overhang(seen)

    console.log(`MEASURED ${String(at.width)} at 200%: box scrolls ${String(out.box)}px, a name hangs out ${String(out.name)}px, the rest ${String(out.others)}px`)

    if (theDay === THE_DAY) {
      expect(seen.rows.some((one) => one.words.includes(LONGEST)), `the list carries „${LONGEST}"`).toBe(true)
    }

    expect(out.box, 'the box of the table scrolls by more than the owner allows a name').toBeLessThanOrEqual(allowed(at) + SLACK)
    expect(out.name, 'a name hangs out of the box by more than the owner allows').toBeLessThanOrEqual(allowed(at) + SLACK)
    expect(out.box, 'the box scrolls for something that is not a name').toBeLessThanOrEqual(out.name + SLACK)
    expect(out.others, 'something of a row other than its name hangs out of the box').toBeLessThanOrEqual(SLACK)
    /* In pixels: a 1280 screen keeps its table at 200% text (`styles/scale.test.ts`). */
    expect(seen.tableDisplay).toBe(at.width >= 1000 ? 'table' : 'block')

    for (const one of seen.rows) {
      expect(one.broken, 'a word of the name broken').toEqual([])

      for (const button of one.buttons) {
        expect(button.right <= one.row.right + SLACK, 'the button inside its row').toBe(true)
        expect(button.left >= one.row.left - SLACK).toBe(true)
      }

      if (at.width < 1000) {
        /* Beside the words where they fit, under them where they do not; never over them. */
        for (const button of one.buttons) {
          const beside = button.left >= (one.name?.right ?? 0) - SLACK
          const under = button.top >= (one.name?.bottom ?? 0) - SLACK

          expect(beside || under, 'a button over the words').toBe(true)
        }
      }
    }
  })
}

for (const at of [
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 200, height: 1024 },
] satisfies At[]) {
  test(`a word of a name wider than the box is never broken, and only the name hangs out, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay, WITH_A_LONG_NAME)
    const long = seen.rows.find((one) => one.words.join(' ') === LONG_NAME)
    const out = overhang(seen)

    console.log(`MEASURED ${String(at.width)} at 200%, „${LONG_NAME}": a name hangs out ${String(out.name)}px, the rest ${String(out.others)}px`)

    expect(long, `the list carries „${LONG_NAME}"`).toBeDefined()
    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with the long name').toBeLessThanOrEqual(0)
    /* Whole, whatever it costs the box: the owner's rule puts the word first (PDL, 20.10.2026). */
    expect(seen.rows.flatMap((one) => one.broken), 'a word of a name broken').toEqual([])
    /* And what comes out of the box is the name and nothing else. */
    expect(out.box, 'the box scrolls for something that is not a name').toBeLessThanOrEqual(out.name + SLACK)
    expect(out.others, 'something of a row other than its name hangs out of the box').toBeLessThanOrEqual(SLACK)
  })
}

/**
 * FROM 1000px AT 200% TEXT THE NAME IS WRAPPED BY WHOLE WORDS, NOT CUT, AND THE BOX DOES NOT SCROLL (owner, 29.11.2026,
 * PDL „tekst u tabeli Događaja se prelama po celim rečima": „Na 1000 do 1199 px pri uvećanom tekstu tekst u tabeli
 * Događaja se prelama po celim rečima, bez tri tačke, pa kutija ne klizi; pri običnom tekstu desktop ostaje isti (red
 * od 41 px)."). The exception for a word of a name (12px) is for a telephone only, so from 1000px the box scrolls by
 * nought.
 */
/**
 * FROM 1263px (A BOX OF 37em) THE TABLE KEEPS ITS SHAPE AT 200% AND WRAPS BY WHOLE WORDS; UNDER IT, FROM 1000px, WHERE WHOLE WORDS DO
 * NOT FIT THE BOX EITHER (the words of the real row of event 866 need 1141px, the box has 921 at 1000px), THE ROW TAKES THE SHAPE OF TWO
 * LINES IT HAS ON A TELEPHONE (owner, 29.11.2026, PDL „Gde ni prelamanje po rečima ne staje"). The exception of 12px for
 * a name is for a telephone only (`allowed`), so in neither shape does the box scroll at all.
 */
const TABLE = [1263, 1280]
const TWO_LINES = [1000, 1080, 1120, 1160, 1198, 1199, 1200, 1262]

for (const width of [...TWO_LINES, ...TABLE]) {
  const at: At = { width, text: 200, height: 900 }
  const table = TABLE.includes(width)

  test(`at 200% text from 1000px the box does not scroll, no name is cut to three dots or broken, ${table ? 'the table stays' : 'the row has two lines'}, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay)
    const out = overhang(seen)
    const cut = seen.rows.filter((one) => one.cut > SLACK).length

    console.log(`MEASURED ${String(width)} at 200%: ${seen.tableDisplay}, box scrolls ${String(out.box)}px, ${String(cut)} of ${String(seen.rows.length)} names cut, the rest ${String(out.others)}px`)

    expect(seen.tableDisplay).toBe(table ? 'table' : 'block')
    expect(seen.head).toBe(table ? 'table-header-group' : 'none')
    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.sideways, 'sideways with sixty rows').toBeLessThanOrEqual(0)
    expect(out.box, 'the box of the table scrolls').toBeLessThanOrEqual(SLACK)
    expect(out.name, 'a name hangs out of the box').toBeLessThanOrEqual(SLACK)
    expect(out.others, 'something of a row hangs out of the box').toBeLessThanOrEqual(SLACK)
    expect(cut, 'names cut to three dots').toBe(0)

    for (const one of seen.rows) {
      expect(one.line?.shown, 'the line under the name').toBe(!table)
      expect(one.broken, 'a word of the name broken').toEqual([])
      expect(one.buttons).toHaveLength(2)

      for (const button of one.buttons) {
        expect(button.right <= one.row.right + SLACK, 'the button inside its row').toBe(true)
        expect(button.top >= one.row.top - SLACK && button.bottom <= one.row.bottom + SLACK, 'the button inside its row').toBe(true)

        if (!table) {
          /* Beside the words where they fit, under them where they do not; never over them. */
          const beside = button.left >= (one.name?.right ?? 0) - SLACK
          const under = button.top >= (one.name?.bottom ?? 0) - SLACK

          expect(beside || under, 'a button over the words').toBe(true)
        }
      }
    }
  })
}

/**
 * THE LONGEST REAL ROW (review of the fix, 30.11.2026). Of the 1366 events on production (read 30.11.2026) the longest
 * unbreakable words are in event 866: „Langenzersdorfer Weihnachtsmarathon" in „Langenzersdorf" (18 and 14 letters, the
 * next row has 13 and 13), which is `WITH_A_LONG_NAME` above. The line between the table and the two lines is drawn for
 * THIS row, not for the sample: its words need 1141px in the typeface of this machine and about 1170px in the runner's,
 * and the box at 200% is 1184px from a window of 1263px (37em). Below that window the row has two lines; from it the
 * table does not scroll even with this row. At 1280px, the widest screen at 200%, the table is kept (the box is 1201px).
 */
for (const width of [1000, 1198, 1199, 1262, 1263, 1280]) {
  const at: At = { width, text: 200, height: 900 }
  const table = width >= 1263

  test(`the longest real row (event 866) does not scroll the box, ${table ? 'in the table' : 'in two lines'}, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay, WITH_A_LONG_NAME)
    const long = seen.rows.find((one) => one.words.join(' ') === LONG_NAME)
    const out = overhang(seen)

    console.log(`MEASURED ${String(width)} at 200%, event 866: ${seen.tableDisplay}, box scrolls ${String(out.box)}px, the rest ${String(out.others)}px`)

    expect(long, `the list carries „${LONG_NAME}"`).toBeDefined()
    expect(seen.tableDisplay).toBe(table ? 'table' : 'block')
    expect(probe.sideways, 'sideways').toBe(0)
    expect(out.box, 'the box of the table scrolls').toBeLessThanOrEqual(SLACK)
    expect(out.name, 'a name hangs out of the box').toBeLessThanOrEqual(SLACK)
    expect(out.others, 'something of a row hangs out of the box').toBeLessThanOrEqual(SLACK)
    expect(seen.rows.flatMap((one) => one.broken), 'a word of a name broken').toEqual([])
    expect(seen.rows.filter((one) => one.cut > SLACK), 'names cut to three dots').toHaveLength(0)
  })
}

/** At 100% text the desktop is what it was: one row of 41px at every width from 1000px. */
for (const width of [1000, 1100, 1280]) {
  const at: At = { width, text: 100, height: 900 }

  test(`from 1000px at 100% text every row stays 41px, at ${label(at)}`, async ({ open, theDay }) => {
    const { probe, seen } = await opened(open, at, theDay)
    const heights = seen.rows.map((one) => one.row.height)

    console.log(`MEASURED ${String(width)} at 100%: rows ${String(Math.min(...heights))}-${String(Math.max(...heights))}px, ${String(seen.rows.filter((one) => one.cut > SLACK).length)} names cut`)

    expect(probe.sideways, 'sideways').toBe(0)
    expect(seen.tableDisplay).toBe('table')
    expect(Math.max(...heights), 'the tallest row').toBeLessThanOrEqual(41 + SLACK)
    expect(Math.min(...heights), 'the lowest row').toBeGreaterThanOrEqual(41 - SLACK)
    expect(seen.scroll?.scrollWidth).toBeLessThanOrEqual((seen.scroll?.width ?? 0) + SLACK)
  })
}

/**
 * „NOVI DOGAĐAJ" WEARS THE LETTERS OF THE PORTAL AND THE HAND, as on every screen where the button is the child of
 * the bar of the list (review of PR 859, 29.11.2026): there `.entity-bar > .button` gives it `font: inherit` and
 * `cursor: pointer`, and on the events it stands in the end of the bar of the table, where that rule does not reach, so
 * it drew in Arial with an arrow. Read off the button on the screen of the moderators, where it is the child of the bar,
 * so no typeface is written out here (the leagues, read until 21.12.2026, have a screen of their own since).
 */
test('„Novi događaj" has the letters and the hand of the same button on the moderators', async ({ open }) => {
  const read = (page: Page) =>
    page.getByRole('button', { name: /^Nov/ }).first().evaluate((one) => {
      const style = getComputedStyle(one)

      return { family: style.fontFamily, cursor: style.cursor }
    })

  const events = await open({ width: 1280, text: 100, height: 900 }, SCREEN, ROW, ANSWERS)
  const here = await read(events.page)
  const moderators = await open({ width: 1280, text: 100, height: 900 }, '/sr/administracija/moderatori', '.entity-bar__new', ANSWERS)
  const there = await read(moderators.page)

  expect(there.cursor, 'the hand on the moderators').toBe('pointer')
  expect(here.family, 'the letters of the portal').toBe(there.family)
  expect(here.cursor, 'the hand').toBe(there.cursor)
})
