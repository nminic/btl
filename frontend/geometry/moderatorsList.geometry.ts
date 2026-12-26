import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE SCREEN OF THE MODERATORS AS THE OWNER APPROVED IT (26.12.2026, „Kolone jednake širine. Kreni", the draft
 * `predlozi/moderatori/ekran.html`), ASKED OF CHROME, because jsdom lays nothing out:
 *
 * - **where the table fits, seven columns of one width to the pixel**, each heading whole on one line and inside its
 *   own column, each box in the middle of its column; the table is what a tablet and a computer show, in both
 *   languages;
 * - **where it does not, every row folds**, with its buttons in the row (owner, 28.11.2026, O3: „radnje ostaju vidljive
 *   u redu") and no box on the page until an arrow is pressed;
 * - **no name of a moderator is broken inside a word** (PDL, 20.10.2026: „Imena i nazivi trka se nikad ne lome usred
 *   reči"), at any width and any size of the text;
 * - **the page never slides**, and the table never in its box, but for the one allowance the owner gave (PDL,
 *   28.11.2026, „Uz kvarove administracije (PR 850)": a very long surname of a moderator on a telephone, „do 12 px van
 *   kutije, ime se nikad ne lomi"), kept to enlarged text;
 * - **an open row** draws its moderator's seven boxes and nobody else's, his whole address over them (PDL, 30.11.2026),
 *   and the key Tab walks it in the order it is drawn.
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
const PATH_EN = '/en/administracija/moderatori'
const ROWS = 'table.moderators tbody tr'

/** What the table, its box, its rows and its columns take up, and every word of a name or a heading broken inside itself. */
const measured = (page: Page) =>
  page.evaluate(() => {
    const table = document.querySelector('table.moderators')
    const box = table?.closest('.table-scroll')
    const rows = [...document.querySelectorAll<HTMLElement>('table.moderators tbody tr')]

    if (table === null || box === null || box === undefined || rows.length === 0) {
      throw new Error('the table of the moderators is not on the page in a box of its own')
    }

    const drawn = (one: Element) => one.getClientRects().length > 0
    const said: string[] = []
    const broken: string[] = []

    for (const name of document.querySelectorAll('table.moderators .moderators__name, table.moderators thead th')) {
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

    /* The two parts of an address, before its „@” and after it, that are broken though each would fit on a line of its own. */
    const brokenAddresses = [...document.querySelectorAll('table.moderators .moderators__address')]
      .flatMap((one) => [...one.childNodes])
      .filter((one) => one.nodeType === Node.TEXT_NODE)
      .filter((one) => {
        const part = document.createRange()

        part.selectNodeContents(one)

        const lines = [...part.getClientRects()]
        const length = lines.reduce((sum, line) => sum + line.width, 0)

        return new Set(lines.map((line) => Math.round(line.top))).size > 1 && length <= (one.parentElement?.clientWidth ?? 0)
      })
      .map((one) => one.textContent)

    const wordsOf = (one: Element) => {
      const words = document.createRange()

      words.selectNodeContents(one)

      return words.getBoundingClientRect()
    }
    const heads = [...document.querySelectorAll('table.moderators thead th')].filter(drawn)
    const rights = heads.filter((one) => one.classList.contains('moderators__right'))
    const note = document.querySelector('.moderators-bar__note')?.getBoundingClientRect()
    const add = document.querySelector('.entity-bar__new')?.getBoundingClientRect()

    return {
      inside: box.scrollWidth,
      outside: box.clientWidth,
      heights: rows.map((one) => one.getBoundingClientRect().height),
      said,
      broken,
      brokenAddresses,
      columns: rights.map((one) => one.getBoundingClientRect().width),
      /* How far the words of a heading stand from the nearer edge of its own column: under nought, they reach the next. */
      room: heads.map((one) => {
        const cell = one.getBoundingClientRect()
        const words = wordsOf(one)

        return Math.min(words.left - cell.left, cell.right - words.right)
      }),
      headLines: heads.map((one) => new Set([...(() => { const all = document.createRange(); all.selectNodeContents(one); return all.getClientRects() })()].map((line) => Math.round(line.top))).size),
      /* Each box against the middle of the heading over it. */
      off: [...(rows[0]?.querySelectorAll('.moderators__input') ?? [])].filter(drawn).map((one, at) => {
        const mark = one.getBoundingClientRect()
        const cell = rights[at]?.getBoundingClientRect()

        return cell === undefined ? null : Math.abs(mark.left + mark.width / 2 - cell.left - cell.width / 2)
      }),
      arrows: [...document.querySelectorAll('table.moderators .moderators__toggle')].filter(drawn).length,
      boxes: [...document.querySelectorAll('table.moderators .moderators__input')].filter(drawn).length,
      barOneLine: note !== undefined && add !== undefined && add.top < note.bottom && note.top < add.bottom,
      buttons: [...document.querySelectorAll<HTMLElement>('table.moderators .moderators__buttons .action')]
        .filter(drawn)
        .map((one) => Math.round(one.getBoundingClientRect().width)),
    }
  })

/* The desktops low, so the page is taller than the window and draws the scrollbar a reader has (`support/harness.ts`). */
const WIDTHS: At[] = [360, 768, 1000, 1280].flatMap((width) =>
  ([100, 150, 200] as const).map((text) => ({ width, text, height: width === 768 ? 1024 : width === 360 ? 740 : 420 })),
)

/* WHERE THE TABLE STANDS AS A TABLE, written out: a tablet and a computer at the ordinary text, a computer at half as
   much again, and never where the seven columns would leave a name too little (1000 at 150 is the width of 667). */
const AS_A_TABLE = new Set(['768/100', '1000/100', '1280/100', '1280/150'])

const CASES = [
  ['the sample', SAMPLE, 'Aleksandra', () => 0],
  ['a surname of fourteen letters', LONG, 'Hadžiantonović', (at: At) => (at.width < 700 && at.text > 100 ? 12 : 0)],
] as const

for (const language of ['sr', 'en'] as const) {
  for (const at of WIDTHS) {
    for (const [what, answers, longest, allowed] of CASES) {
      test(`the table of moderators fits and holds every name whole, ${language}, ${what}, at ${label(at)}`, async ({ open }, info) => {
        const { page, probe } = await open(at, language === 'sr' ? PATH : PATH_EN, ROWS, answers)
        const seen = await measured(page)
        const all = JSON.stringify(seen)

        info.annotations.push({
          type: 'measured',
          description: `${language}, ${label(at)}, ${what}: columns ${seen.columns.map((one) => one.toFixed(2)).join(' ')}, least room ${seen.room.length === 0 ? 'none' : Math.min(...seen.room).toFixed(1)}, rows ${seen.heights.map((one) => one.toFixed(0)).join(' ')}, box ${String(seen.inside)}/${String(seen.outside)}`,
        })

        expect(probe.sideways).toBe(0)
        expect(probe.widened).toBe(0)
        expect(seen.said).toContain(longest)
        expect(seen.broken).toEqual([])
        expect(seen.inside - seen.outside, all).toBeLessThanOrEqual(allowed(at))

        if (AS_A_TABLE.has(`${String(at.width)}/${String(at.text)}`)) {
          expect(seen.columns, all).toHaveLength(7)
          expect(new Set(seen.columns).size, all).toBe(1)
          expect(seen.headLines, all).toEqual(Array(9).fill(1))
          expect(Math.min(...seen.room), all).toBeGreaterThanOrEqual(0)
          expect(seen.off, all).toHaveLength(7)
          expect(Math.max(...seen.off.map((one) => one ?? 99)), all).toBeLessThanOrEqual(1)
          expect(seen.brokenAddresses).toEqual([])
          expect(seen.arrows).toBe(0)
          expect(seen.boxes).toBe(7 * seen.heights.length)
          /* Two rem, so they grow with the text. */
          expect(seen.buttons.every((one) => one === (32 * at.text) / 100), all).toBe(true)
        } else {
          expect(seen.columns).toEqual([])
          expect(seen.boxes, 'a box of a closed row').toBe(0)
          expect(seen.arrows).toBe(seen.heights.length)
          /* 40px on a telephone (plan of administration: „Na telefonu 40 px"). */
          expect(seen.buttons.every((one) => one === (40 * at.text) / 100), all).toBe(true)
        }

        if (at.text === 100) {
          /* The bar is one line at the ordinary text, a telephone included (the approved draft). */
          expect(seen.barOneLine, 'the sentence and „Nov moderator" on one line').toBe(true)
        }
      })
    }
  }
}

/* THE SAME TABLE IN THE LETTERS OF A COMPUTER WITHOUT OURS: Arial and Liberation Sans are of one width, the second is what the
   runner draws in, and „Competitions" in them is wider than in Segoe UI. Asked by name, so it is measured on every machine and
   not first on the runner; at the two places where the table has the least room. */
for (const at of [
  { width: 768, text: 100, height: 1024 },
  { width: 1280, text: 150, height: 420 },
] as const) {
  test(`the headings and the names stand in their columns in the letters of Arial, en, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, PATH_EN, ROWS, LONG)

    await page.addStyleTag({ content: ':root { --sans: Arial, "Liberation Sans"; }' })

    const seen = await measured(page)
    const all = JSON.stringify(seen)

    expect(seen.columns, all).toHaveLength(7)
    expect(Math.min(...seen.room), all).toBeGreaterThanOrEqual(0)
    expect(seen.headLines, all).toEqual(Array(9).fill(1))
    expect(seen.said).toContain('Hadžiantonović')
    expect(seen.broken).toEqual([])
    expect(seen.inside, all).toBe(seen.outside)
  })
}

/* AN OPEN ROW, where a telephone sets a moderator's rights. An address of one very long word, so a width at which it does
   not fit on one line is asked too: it then breaks where it must (an address is not a name) and is still all there. */
const ADDRESS = 'konstantin.hadziantonovic.hadziantonovic@primer-hadziantonovic.rs'

for (const at of [
  { width: 360, text: 100, height: 740 },
  { width: 360, text: 200, height: 740 },
  { width: 480, text: 100, height: 800 },
  { width: 768, text: 200, height: 1024 },
] as const) {
  test(`an open row draws its moderator's seven boxes under his whole address, and Tab walks it as it is drawn, at ${label(at)}`, async ({ open }, info) => {
    const { page, probe } = await open(at, PATH, ROWS, {
      ...ME,
      '/api/moderators': [
        ...SAMPLE_OF<Record<string, unknown>[]>('moderators'),
        { id: 90, firstName: 'Ana', lastName: 'Petrović', email: ADDRESS, rights: ['entity:teams'] },
      ],
    })
    const cut = () =>
      page.evaluate((address) => {
        const one = [...document.querySelectorAll<HTMLElement>('.moderators__address')].find((line) => line.textContent === address)

        return one === undefined ? null : one.scrollWidth > one.clientWidth
      }, ADDRESS)

    expect(await cut(), 'the address of a closed row is cut at its end').toBe(true)

    await page.getByRole('button', { name: 'Prikaži: Ana Petrović' }).click()

    const arrow = page.getByRole('button', { name: 'Sakrij: Ana Petrović' })

    await arrow.waitFor()

    const names = await page.getByRole('checkbox').evaluateAll((all) => all.map((one) => one.getAttribute('aria-label') ?? ''))

    expect(names).toEqual(['Takmičari', 'Događaji', 'Timovi', 'Lige', 'Sponzori', 'Strane', 'Cenovnik'].map((one) => `Ana Petrović, ${one}`))

    const seen = await page.evaluate(() => {
      const row = document.querySelector<HTMLElement>('.moderators__row--open')
      const address = row?.querySelector<HTMLElement>('.moderators__address')

      if (row === null || address === null || address === undefined) {
        throw new Error('the open row is not on the page')
      }

      const frame = row.getBoundingClientRect()
      const labels = [...row.querySelectorAll('.moderators__box')]
      const page = document.documentElement

      return {
        out: labels.filter((one) => {
          const at = one.getBoundingClientRect()

          return at.left < frame.left - 0.5 || at.right > frame.right + 0.5 || one.scrollWidth > one.clientWidth
        }).length,
        low: labels.filter((one) => one.getBoundingClientRect().height < 40).length,
        words: labels.filter((one) => (one.querySelector('.moderators__word')?.getClientRects().length ?? 0) === 1).length,
        columns: new Set(labels.map((one) => Math.round(one.getBoundingClientRect().left))).size,
        over: address.getBoundingClientRect().bottom <= Math.min(...labels.map((one) => one.getBoundingClientRect().top)) + 0.5,
        sideways: Math.max(0, page.scrollWidth - page.clientWidth),
      }
    })

    info.annotations.push({ type: 'measured', description: `${label(at)}: ${JSON.stringify(seen)}` })

    expect(probe.sideways).toBe(0)
    expect(await cut(), 'a part of the address of an open row is clipped').toBe(false)
    expect(seen).toMatchObject({ out: 0, low: 0, words: 7, over: true, sideways: 0 })
    expect(seen.columns).toBe(at.width === 360 && at.text === 200 ? 1 : 2)

    /* From the arrow, which is the last thing over the boxes, the next stop is the first box and not another row. */
    await arrow.focus()

    const walked: (string | null)[] = []

    for (let step = 0; step < 7; step += 1) {
      await page.keyboard.press('Tab')
      walked.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null))
    }

    expect(walked).toEqual(names)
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
