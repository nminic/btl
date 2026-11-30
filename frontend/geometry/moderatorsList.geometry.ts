import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE SCREEN OF THE MODERATORS AS THE OWNER APPROVED IT (28.11.2026, „Odobravam ekrane", draft `06-moderatori`),
 * ASKED OF CHROME, because jsdom lays nothing out:
 *
 * - **from 1000px the list is one row of about 40px and the matrix stands under it**; below 1000px the matrix is not
 *   drawn and each row folds, with its buttons in the row (O3: „radnje ostaju vidljive u redu, red oko 96 px");
 * - **no name of a moderator is broken inside a word** (PDL, 20.10.2026: „Imena i nazivi trka se nikad ne lome usred
 *   reči"), at any width and any size of the text;
 * - **the list never slides in its box**, at 360, 768, 999, 1000 and 1280, at 100, 150 and 200% (the finding of the
 *   review of PR 850: 360 at 150% 0 → 139, 360 at 200% 0 → 305, 768 at 200% 0 → 12), but for the one allowance the
 *   owner gave (PDL, 28.11.2026, „Uz kvarove administracije (PR 850)": the exception of 20.10.2026 for a very long
 *   surname of a moderator on a telephone, „do 12 px van kutije, ime se nikad ne lomi", holds for this list too):
 *   up to 12px, with the sample that carries a surname of one long word, on a telephone, at enlarged text. **The
 *   form is the one this list already had** (`adminFlaws.geometry.ts` until this change, `at.width < 700 ? 12 : 0`),
 *   narrowed to enlarged text, since at the ordinary size the row sends its buttons under the name and the
 *   surname fits;
 * - **the matrix fits its box at the ordinary text** from 1000px, and at enlarged text it may scroll in it and never
 *   moves the page (PDL, 30.07.2026, dopuna 13.08.2026: „Na širem ekranu matrica skroluje unutar svoje kutije kad je
 *   tekst uvećan");
 * - **an open row** draws its moderator's twelve boxes and nobody else's, and the page does not move.
 *
 * The heights, the rows in the first screen and the boxes are written to the report of each case (`annotations`),
 * because the PR states them.
 */

function SAMPLE_OF<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(fileURLToPath(new URL(`../src/test/mock/${name}.json`, import.meta.url)), 'utf-8'))

  return read
}

const ME: Answers = { '/api/me': { role: 'superadmin', account: 41, membershipBasis: null } }

const SAMPLE: Answers = { ...ME, '/api/moderators': SAMPLE_OF<Record<string, unknown>[]>('moderators') }

/* And the sample with one more moderator, whose surname is fourteen letters long and one word. */
const LONG: Answers = {
  ...ME,
  '/api/moderators': [
    ...SAMPLE_OF<Record<string, unknown>[]>('moderators'),
    {
      id: 90,
      firstName: 'Konstantin',
      lastName: 'Hadžiantonović',
      email: 'konstantin.hadziantonovic@primer.rs',
      rights: [],
    },
  ],
}

const PATH = '/sr/administracija/moderatori'
const ROWS = 'table.moderators tbody tr'

/** What the list, its box, its rows and the matrix take up, and every word of a name broken inside itself. */
const measured = (page: Page) =>
  page.evaluate(() => {
    const list = document.querySelector('table.moderators')
    const box = list?.closest('.table-scroll')
    const rows = [...document.querySelectorAll<HTMLElement>('table.moderators tbody tr')]

    if (list === null || box === null || box === undefined || rows.length === 0) {
      throw new Error('the list of the moderators is not on the page in a box of its own')
    }

    const drawn = (one: Element) => one.getClientRects().length > 0
    const heights = rows.map((one) => one.getBoundingClientRect().height).sort((a, b) => a - b)
    const said: string[] = []
    const broken: string[] = []

    /* Every word of every name drawn: the name of the row, and the surname in its own column. */
    for (const name of document.querySelectorAll('table.moderators .moderators__name, table.moderators .moderators__last')) {
      if (!drawn(name)) {
        continue
      }

      const walk = document.createTreeWalker(name, NodeFilter.SHOW_TEXT)

      for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
        if (node.parentElement === null || !drawn(node.parentElement)) {
          continue
        }

        for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
          const range = document.createRange()

          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)
          said.push(word[0])

          if (new Set([...range.getClientRects()].map((one) => Math.round(one.top / 4))).size > 1) {
            broken.push(word[0])
          }
        }
      }
    }

    const matrix = document.querySelector('table.rights')?.closest('.table-scroll') ?? null
    const note = document.querySelector('.moderators-bar__note')?.getBoundingClientRect()
    const add = document.querySelector('.entity-bar__new')?.getBoundingClientRect()

    return {
      inside: box.scrollWidth,
      outside: box.clientWidth,
      heights,
      median: heights[Math.floor(heights.length / 2)] ?? 0,
      tallest: heights[heights.length - 1] ?? 0,
      firstScreen: rows.filter((one) => one.getBoundingClientRect().bottom <= innerHeight).length,
      firstRowTop: rows[0]?.getBoundingClientRect().top ?? 0,
      said,
      broken,
      matrix: matrix === null || !drawn(matrix) ? null : { inside: matrix.scrollWidth, outside: matrix.clientWidth },
      arrows: [...document.querySelectorAll('table.moderators .moderators__toggle')].filter(drawn).length,
      matrixRows: [...document.querySelectorAll('table.rights tbody tr')]
        .filter(drawn)
        .map((one) => one.getBoundingClientRect().height),
      /* The sentence of the bar and „Nov moderator" on one line: the button starts above the sentence's foot. */
      barOneLine: note !== undefined && add !== undefined && add.top < note.bottom && note.top < add.bottom,
      /* The names in the matrix are read as the list reads them: from the start of their cell, at the size of the
         list's words, and not as a heading of a column. */
      matrixNames: [...document.querySelectorAll<HTMLElement>('table.rights .rights__name')].filter(drawn).map((one) => {
        const cell = one.closest('th')?.getBoundingClientRect()
        const words = document.createRange()

        words.selectNodeContents(one)

        return {
          fromStart: Math.round(words.getBoundingClientRect().left - (cell?.left ?? 0)),
          size: getComputedStyle(one).fontSize,
        }
      }),
      listSize: (() => {
        const one = document.querySelector('table.moderators td.moderators__last')

        return one === null ? '' : getComputedStyle(one).fontSize
      })(),
      buttons: [...document.querySelectorAll<HTMLElement>('table.moderators .moderators__buttons .action')]
        .filter(drawn)
        .map((one) => Math.round(one.getBoundingClientRect().width)),
    }
  })

const WIDTHS: At[] = [360, 768, 999, 1000, 1280].flatMap((width) =>
  ([100, 150, 200] as const).map((text) => ({ width, text, height: width === 768 ? 1024 : width === 360 ? 740 : 800 })),
)

const CASES = [
  ['the sample', SAMPLE, 'Aleksandra', () => 0],
  ['a surname of fourteen letters', LONG, 'Hadžiantonović', (at: At) => (at.width < 700 && at.text > 100 ? 12 : 0)],
] as const

for (const at of WIDTHS) {
  for (const [what, answers, longest, allowed] of CASES) {
    test(`the list of moderators fits its box and holds every name whole, ${what}, at ${label(at)}`, async ({ open }, info) => {
      const { page, probe } = await open(at, PATH, ROWS, answers)
      const seen = await measured(page)

      info.annotations.push({
        type: 'measured',
        description: `${label(at)}, ${what}: row median ${seen.median.toFixed(1)} (${(seen.heights[0] ?? 0).toFixed(1)}-${seen.tallest.toFixed(1)}), first row at ${seen.firstRowTop.toFixed(0)}, ${String(seen.firstScreen)} rows in the first screen, list box ${String(seen.inside)}/${String(seen.outside)}, matrix box ${seen.matrix === null ? 'not drawn' : `${String(seen.matrix.inside)}/${String(seen.matrix.outside)}`}`,
      })

      expect(probe.sideways).toBe(0)
      expect(probe.widened).toBe(0)
      expect(seen.said).toContain(longest)
      expect(seen.broken).toEqual([])
      expect(seen.inside - seen.outside, JSON.stringify(seen)).toBeLessThanOrEqual(allowed(at))

      if (at.width >= 1000) {
        /* The matrix is drawn, and the rows carry no arrow: the boxes are the matrix's. */
        expect(seen.matrix, 'the matrix is drawn').not.toBeNull()
        expect(seen.arrows).toBe(0)
        /* Two rem, so they grow with the text. */
        expect(seen.buttons.every((one) => one === (32 * at.text) / 100), JSON.stringify(seen.buttons)).toBe(true)
      } else {
        expect(seen.matrix, 'the matrix is not drawn below 1000px').toBeNull()
        expect(seen.arrows).toBe(seen.heights.length)
        /* 40px on a telephone (plan of administration: „Na telefonu 40 px"). */
        expect(seen.buttons.every((one) => one === (40 * at.text) / 100), JSON.stringify(seen.buttons)).toBe(true)
      }

      if (at.text === 100) {
        /* The bar is one line at the ordinary text, a telephone included (the approved draft). */
        expect(seen.barOneLine, 'the sentence and „Nov moderator" on one line').toBe(true)
      }

      if (at.text === 100 && at.width >= 1000) {
        /* One row of about 40px in the list and in the matrix, and the matrix in its box at the ordinary text. */
        expect(seen.tallest, JSON.stringify(seen.heights)).toBeLessThanOrEqual(42)
        expect(seen.matrixRows.length).toBe(seen.heights.length)
        expect(Math.max(...seen.matrixRows), JSON.stringify(seen.matrixRows)).toBeLessThanOrEqual(42)
        expect(seen.matrixNames.length).toBe(seen.heights.length)
        expect(seen.matrixNames.every((one) => one.fromStart <= 10 && one.size === seen.listSize), JSON.stringify(seen)).toBe(true)
        expect(seen.matrix?.inside, JSON.stringify(seen.matrix)).toBeLessThanOrEqual(seen.matrix?.outside ?? 0)
      }

      if (at.text === 100 && at.width < 1000) {
        /* About 96px at most (O3), the long surname with its buttons under it included. */
        expect(seen.tallest, JSON.stringify(seen.heights)).toBeLessThanOrEqual(100)
      }
    })
  }
}

/* AN OPEN ROW, where a telephone sets a moderator's rights: his twelve boxes are the only boxes a reader meets, they
   stand in the row, and nothing slides. The last moderator of the sample, whose surname is the longest. */
for (const at of [
  { width: 360, text: 100, height: 740 },
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 100, height: 1024 },
  { width: 999, text: 150, height: 800 },
] as const) {
  test(`an open row draws its moderator's twelve boxes and nobody else's, at ${label(at)}`, async ({ open }, info) => {
    const { page, probe } = await open(at, PATH, ROWS, SAMPLE)

    await page.getByRole('button', { name: 'Prikaži: Aleksandra Milovanović-Stefanović' }).click()
    await page.getByRole('button', { name: 'Sakrij: Aleksandra Milovanović-Stefanović' }).waitFor()

    const boxes = page.getByRole('checkbox')
    const names = await boxes.evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? ''))

    expect(names).toHaveLength(12)
    expect(names.every((one) => one.startsWith('Aleksandra Milovanović-Stefanović, '))).toBe(true)

    const seen = await page.evaluate(() => {
      const open = document.querySelector<HTMLElement>('.moderators__row--open')
      const box = document.querySelector('table.moderators')?.closest('.table-scroll')

      if (open === null || box === null || box === undefined) {
        throw new Error('the open row is not on the page')
      }

      const row = open.getBoundingClientRect()
      const who = open.querySelector('.moderators__who')?.getBoundingClientRect()
      const act = open.querySelector('.moderators__act')?.getBoundingClientRect()
      const out = [...open.querySelectorAll('input[type="checkbox"]')]
        .map((one) => one.getBoundingClientRect())
        .filter((one) => one.left < row.left - 0.5 || one.right > row.right + 0.5)

      const page = document.documentElement

      return {
        height: row.height,
        inside: box.scrollWidth,
        outside: box.clientWidth,
        out: out.length,
        sideways: Math.max(0, page.scrollWidth - page.clientWidth),
        /* The buttons stand beside the words, on the same top, as they did while the row was closed. */
        beside: who !== undefined && act !== undefined && Math.abs(act.top - who.top) < 1 && act.left >= who.right,
      }
    })

    info.annotations.push({
      type: 'measured',
      description: `${label(at)}: open row ${seen.height.toFixed(1)}px, list box ${String(seen.inside)}/${String(seen.outside)}`,
    })

    expect(probe.sideways).toBe(0)
    expect(seen.sideways).toBe(0)
    expect(seen.out).toBe(0)
    expect(seen.inside).toBeLessThanOrEqual(seen.outside)

    if (at.text === 100) {
      /* Opening a row moves nothing in it: the buttons stay beside the name (measured at 360 with a step of padding
         at the sides of the open row: they went under it). */
      expect(seen.beside, 'the buttons beside the name in the open row').toBe(true)
    }
  })
}

/* THE WHOLE ADDRESS IN THE OPEN ROW (PDL, 30.11.2026, „na telefonu otvoren red moderatora nosi celu adresu iznad kućica
   prava"): over his boxes, every letter of it drawn, not cut with three dots, inside the row, and the row and the page
   not moved by it. An address of one very long word, so a width at which it does not fit on one line is asked too: it
   then breaks where it must (an address is not a name, PDL, 20.10.2026) and is still all there. */
const ADDRESS = 'konstantin.hadziantonovic.hadziantonovic@primer-hadziantonovic.rs'

for (const at of [
  { width: 360, text: 100, height: 740 },
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 100, height: 1024 },
  { width: 768, text: 200, height: 1024 },
  { width: 999, text: 100, height: 800 },
] as const) {
  test(`an open row carries the whole address over the boxes, not cut, at ${label(at)}`, async ({ open }, info) => {
    const { page, probe } = await open(at, PATH, ROWS, {
      ...ME,
      '/api/moderators': [
        ...SAMPLE_OF<Record<string, unknown>[]>('moderators'),
        { id: 90, firstName: 'Konstantin', lastName: 'Hadžiantonović', email: ADDRESS, rights: [] },
      ],
    })

    /* Closed: the address is the line's, cut at its end, and there is no paragraph of it. */
    const closed = await page.evaluate(
      () => ({
        paragraphs: document.querySelectorAll('.moderators__address').length,
        cut: (() => {
          const line = [...document.querySelectorAll<HTMLElement>('.moderators__line')].find((one) =>
            (one.textContent ?? '').includes('hadziantonovic'),
          )

          return line !== undefined && getComputedStyle(line).textOverflow === 'ellipsis' && line.scrollWidth > line.clientWidth
        })(),
      }),
    )

    expect(closed.paragraphs).toBe(0)

    await page.getByRole('button', { name: 'Prikaži: Konstantin Hadžiantonović' }).click()
    await page.getByRole('button', { name: 'Sakrij: Konstantin Hadžiantonović' }).waitFor()

    const seen = await page.evaluate((address) => {
      const row = document.querySelector<HTMLElement>('.moderators__row--open')
      const shown = row?.querySelector<HTMLElement>('.moderators__address') ?? null
      const first = row?.querySelector('input[type="checkbox"]') ?? null

      if (row === null || shown === null || first === null) {
        throw new Error('the open row carries no address and boxes')
      }

      const frame = row.getBoundingClientRect()
      const words = document.createRange()

      words.selectNodeContents(shown)

      const lines = [...words.getClientRects()]
      const page = document.documentElement

      return {
        text: shown.textContent,
        same: shown.textContent === address,
        cutWithDots: getComputedStyle(shown).textOverflow === 'ellipsis',
        hidden: shown.scrollWidth > shown.clientWidth,
        outside: lines.filter((one) => one.left < frame.left - 0.5 || one.right > frame.right + 0.5).length,
        lines: new Set(lines.map((one) => Math.round(one.top))).size,
        over: shown.getBoundingClientRect().bottom <= first.getBoundingClientRect().top + 0.5,
        sideways: Math.max(0, page.scrollWidth - page.clientWidth),
        line: [...row.querySelectorAll('.moderators__line')].map((one) => one.textContent ?? '').join(''),
      }
    }, ADDRESS)

    info.annotations.push({
      type: 'measured',
      description: `${label(at)}: address on ${String(seen.lines)} line(s), over the boxes ${String(seen.over)}`,
    })

    expect(probe.sideways).toBe(0)
    expect(seen.sideways).toBe(0)
    expect(seen.same, seen.text ?? '').toBe(true)
    expect(seen.cutWithDots, 'the address is cut with three dots').toBe(false)
    expect(seen.hidden, 'a part of the address is clipped').toBe(false)
    expect(seen.outside, 'a line of the address outside the row').toBe(0)
    expect(seen.over, 'the address over the first box').toBe(true)
    expect(seen.line, 'the cut address is not said again in the line').not.toContain('@')

    if (at.text === 200) {
      expect(seen.lines, 'at 200% on a telephone one long word cannot stand on one line').toBeGreaterThan(1)
    }

    /* From 1000px nothing changes (PDL, 30.11.2026): the same open row, the page widened to 1000px, draws no address
       of its own and no box of his, since the address column and the matrix carry them. */
    if (at.width === 999) {
      await page.setViewportSize({ width: 1000, height: at.height })
      /* Two frames, so the width has been laid out; a wait on the outcome would end on the clock and read as nothing measured. */
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))

      const wide = await page.evaluate(() => ({
        address: [...document.querySelectorAll('.moderators__address')].filter((one) => one.getClientRects().length > 0).length,
        boxes: [...document.querySelectorAll('.moderators__row--open input[type="checkbox"]')].filter(
          (one) => one.getClientRects().length > 0,
        ).length,
      }))

      expect(wide).toEqual({ address: 0, boxes: 0 })
    }
  })
}

/* A NAME OF ONE LONG WORD, at a width where the buttons fit beside eleven rem of words and not beside the word (the case of the
   queue of results, `resultsQueue.geometry.ts`): the words of a row are never narrower than their longest word, so
   the buttons go under the name rather than the name running under them. */
test('a name of one long word sends the buttons under it rather than running under them, at 380px', async ({ open }) => {
  const WORD = 'Hadživukašinovićkonstantinović'
  const { page, probe } = await open({ width: 380, text: 100, height: 800 }, PATH, ROWS, {
    ...ME,
    '/api/moderators': [{ id: 91, firstName: 'Ana', lastName: WORD, email: 'ana@primer.rs', rights: [] }],
  })

  const seen = await page.evaluate(() => {
    const row = document.querySelector('table.moderators tbody tr')
    const name = row?.querySelector('.moderators__name')
    const act = row?.querySelector('.moderators__act')?.getBoundingClientRect()

    if (name === null || name === undefined || act === undefined) {
      throw new Error('the row is not on the page')
    }

    const words = document.createRange()

    words.selectNodeContents(name)

    const drawn = words.getBoundingClientRect()

    return { wordsRight: drawn.right, wordsBottom: drawn.bottom, actLeft: act.left, actTop: act.top }
  })

  expect(probe.sideways).toBe(0)
  /* Under the words, or beside them and clear of them: never over them. */
  expect(seen.actTop >= seen.wordsBottom - 1 || seen.actLeft >= seen.wordsRight, JSON.stringify(seen)).toBe(true)
})
