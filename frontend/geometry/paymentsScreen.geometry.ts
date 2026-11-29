import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE PAYMENTS SCREEN AS THE OWNER APPROVED IT ON 28.11.2026, ASKED OF CHROME (PDL, „Ekrani su odobreni i gradnja
 * kreće", the drafts in `predlozi/admin/nacrti/03-uplate.html` and the review of them in `plan.html`, section 13).
 *
 * <p>Over the sample the drafts were measured on: five lines of a statement (two suggestions by name, an amount that
 * is not the expected one, a reference that names nobody, two namesakes) and twenty six who are not members yet,
 * with the longest names of the drafts.
 *
 * <ul>
 *   <li>On a desktop a line of a statement is at most 64px tall („Najviši red izvoda najviše 64 px"), the payer is
 *       never cut and the suggested member stands whole in his box („ime mu se ne skraćuje").</li>
 *   <li>On a telephone every control of a line and of a row is in the row (O3: „radnje ostaju vidljive u redu"),
 *       „Aktiviraj" with an empty field as well (28.11.2026), on the line of the row's other controls.</li>
 *   <li>The arrow of a line opens its details and the two links lead to the two headings; neither is drawn on a
 *       desktop.</li>
 *   <li>The page never scrolls sideways, at 360, 768 and 1280, and at 360 and 1280 with the text at 200%.</li>
 * </ul>
 */

const ADDRESS = '/sr/administracija/verifikacija/uplate'

const READY = '.statement__lines tbody tr'

const JOVANA = { competitorId: 31, memberNumber: '000031', firstName: 'Jovana', lastName: 'Ilić', city: 'Beograd' }
const BRANKO = { competitorId: 36, memberNumber: '000036', firstName: 'Branko', lastName: 'Milević', city: 'Beograd' }
const KONSTANTIN = { competitorId: 50, memberNumber: '', firstName: 'Konstantin', lastName: 'Karađorđević-Obrenović', city: 'Sremski Karlovci' }
const KONSTANTIN_TOO = { competitorId: 17, memberNumber: '000017', firstName: 'Konstantin', lastName: 'Karađorđević-Obrenović', city: 'Novi Sad' }

const line = (id: number, payer: string, more: Record<string, unknown>) => ({
  id, dated: '2026-11-20', statement: 10, position: id, payer, payerAccount: '160-0000000123456-78',
  amount: 4800, currency: 'RSD', paymentCode: '289', purpose: 'CLANARINA ZA 2027. GODINU',
  reference: null, season: 2027, state: 'waiting', member: null, candidates: [], waitsBecause: 'noReference',
  ...more,
})

const NAMES = [
  'Relja Momčilović', 'Anđelija Vukotić', 'Časlav Radenković', 'Aleksandra Konstantinović', 'Ivona Stamenkovska',
  'Strahinja Vukićević', 'Ognjen Perišić', 'Konstantin Hadžiantonović', 'Miloje Stanojlović', 'Vukašin Todorović',
  'Jovana Tomašević', 'Ana Hadživukašinović', 'Radoslav Milovanović', 'Katarina Novaković', 'Nemanja Cvetković',
  'Teodora Mitrović', 'Borivoje Jovanović', 'Slobodan Ristić', 'Ksenija Vasiljević', 'Dušan Marković',
]

const ACCOUNTS = [
  { competitorId: 41, memberNumber: '', firstName: 'Ana', lastName: 'Ilić', city: 'Novi Sad',
    currency: 'RSD', expected: 4800, price: 4800, balance: 0, mayBeDeleted: true },
  { ...JOVANA, currency: 'RSD', expected: 4800, price: 4800, balance: 6000, mayBeDeleted: false },
  { competitorId: 58, memberNumber: '', firstName: 'Petar', lastName: 'Marko', city: 'Ljubljana',
    currency: 'EUR', expected: 43, price: 40, balance: 12.75, mayBeDeleted: false },
  { ...BRANKO, currency: 'RSD', expected: 4800, price: 4800, balance: 1500, mayBeDeleted: false },
  { ...KONSTANTIN, currency: 'RSD', expected: 4800, price: 4800, balance: 1200, mayBeDeleted: true },
  { ...KONSTANTIN_TOO, currency: 'RSD', expected: 4800, price: 4800, balance: 0, mayBeDeleted: false },
  ...NAMES.map((name, index) => {
    const [firstName = '', lastName = ''] = name.split(' ')

    return { competitorId: 100 + index, memberNumber: index % 3 === 0 ? '' : `0001${String(index).padStart(2, '0')}`,
      firstName, lastName, city: 'Beograd', currency: index % 4 === 0 ? 'EUR' : 'RSD',
      expected: index % 4 === 0 ? 41 : 4800, price: 4800, balance: 0, mayBeDeleted: index % 3 === 0 }
  }),
]

const ANSWERS: Answers = {
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/payments': { season: 2027, accounts: ACCOUNTS },
  '/api/verification': [],
  '/api/statements/lines': [
    line(1, 'KARAĐORĐEVIĆ-OBRENOVIĆ KONSTANTIN', { candidates: [JOVANA] }),
    line(2, 'POSTA ZA MILEVIC BRANKO STEVANA OPACICA 30 BEOGRAD', { candidates: [BRANKO] }),
    line(3, 'ILIĆ ANA', { amount: 4000, waitsBecause: 'notTheExpectedAmount' }),
    line(4, 'STANKOVIĆ MIODRAG', { reference: '2027999999', waitsBecause: 'unknownReference' }),
    line(5, 'KARAĐORĐEVIĆ-OBRENOVIĆ KONSTANTIN', { candidates: [KONSTANTIN, KONSTANTIN_TOO] }),
  ],
}

type Box = { top: number; bottom: number; left: number; right: number; height: number }

/** Every row of both lists, as boxes, and every element of the screen whose own text runs out of its box. */
async function rowsOf(page: Page) {
  return page.evaluate(() => {
    const box = (one: Element) => {
      const { top, bottom, left, right, height } = one.getBoundingClientRect()

      return { top, bottom, left, right, height }
    }

    return {
      lines: [...document.querySelectorAll('.statement__lines tbody tr')].map(box),
      due: [...document.querySelectorAll('table.activate tbody tr')].map(box),
      window: document.documentElement.clientHeight,
    }
  })
}

/** How many rows of the two lists end inside the first screen. */
const firstScreen = (rows: { lines: Box[]; due: Box[]; window: number }) =>
  [...rows.lines, ...rows.due].filter((one) => one.bottom <= rows.window + 0.5).length

const SCREENS: At[] = [
  { width: 360, text: 100, height: 740 },
  { width: 768, text: 100, height: 1024 },
  { width: 1280, text: 100, height: 800 },
  { width: 360, text: 200, height: 740 },
  { width: 1280, text: 200, height: 800 },
]

for (const at of SCREENS) {
  test(`the payments screen keeps to the page at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, ADDRESS, READY, ANSWERS)

    expect(probe.sideways).toBe(0)
    expect(probe.widened).toBe(0)

    const rows = await rowsOf(page)

    /* Measured, not asserted: what the report of the branch compares with the screen before it. */
    console.log(`FIRST SCREEN ${label(at)}: ${String(firstScreen(rows))} rows, line ${String(Math.round(rows.lines[0]?.top ?? -1))}px`)

    /* Every word of the payer is on the screen, on as many lines as it takes, and nowhere cut. */
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll('.statement__payer, .activate__who')]
        .filter((one) => one.scrollWidth > one.clientWidth + 0.5)
        .map((one) => one.textContent),
    )

    expect(cut).toEqual([])
  })
}

test('on a desktop a line is at most 64px, the suggested member stands whole in his box, and a row is compact', async ({ open }) => {
  const { page } = await open({ width: 1280, text: 100, height: 800 }, ADDRESS, READY, ANSWERS)
  const rows = await rowsOf(page)

  expect(rows.lines).toHaveLength(5)
  expect(Math.max(...rows.lines.map((one) => one.height))).toBeLessThanOrEqual(64)
  expect(Math.max(...rows.due.map((one) => one.height))).toBeLessThanOrEqual(52)

  await expect(page.locator('.statement__lines input[role="combobox"]')).toHaveCount(5)

  for (const name of ['Jovana Ilić (000031), Beograd', 'Branko Milević (000036), Beograd']) {
    const whole = await page.evaluate(
      (wanted) =>
        [...document.querySelectorAll<HTMLInputElement>('.statement__lines input[role="combobox"]')]
          .filter((one) => one.value === wanted)
          .map((one) => one.scrollWidth <= one.clientWidth + 0.5),
      name,
    )

    expect(whole).toEqual([true])
  }

  /* Neither the arrow of a line nor the two links are drawn where every column is. */
  await expect(page.locator('.statement__more')).toHaveCount(5)
  await expect(page.locator('.statement__more').first()).toBeHidden()
  await expect(page.locator('.payments__jump')).toBeHidden()
})

/*
 * A MEMBER WRITTEN INTO A BOX IS READ WHOLE WHERE THE ROW HAS ROOM, AND THE TABLE NEVER WIDENS PAST ITS FRAME (owner,
 * PDL „Ekran Uplate, raspored na desktopu”: „Polje raste do mesta koje ostane”, and the review of PR 856, high 1,
 * where a box with no ceiling pushed „Nije članarina” behind the frame's scrollbar). Over a long member („Konstantin
 * Karađorđević-Obrenović (000077), Sremski Karlovci”), a member of a usual length („Aleksandra Konstantinović
 * (000123), Beograd”) and the long payers of the review: the frame does not scroll and every control of a line stands
 * inside it at every width, and both members are whole wherever the row has room for them, which on this sample is
 * every width (the owner asked it of 1440: „na 1440 staje i najduže”).
 */
const LONG = { competitorId: 77, memberNumber: '000077', firstName: 'Konstantin', lastName: 'Karađorđević-Obrenović', city: 'Sremski Karlovci' }
const USUAL = { competitorId: 123, memberNumber: '000123', firstName: 'Aleksandra', lastName: 'Konstantinović', city: 'Beograd' }
const ANA_77 = { competitorId: 78, memberNumber: '000078', firstName: 'Ana', lastName: 'Ilić', city: 'Niš' }
const LONG_SAID = 'Konstantin Karađorđević-Obrenović (000077), Sremski Karlovci'
const USUAL_SAID = 'Aleksandra Konstantinović (000123), Beograd'

const FRAMED: Answers = {
  ...ANSWERS,
  '/api/payments': {
    season: 2027,
    accounts: [
      ...ACCOUNTS,
      ...[LONG, USUAL, ANA_77].map((one) => ({ ...one, currency: 'RSD', expected: 4800, price: 4800, balance: 0, mayBeDeleted: false })),
    ],
  },
  '/api/statements/lines': [
    line(1, 'KARAĐORĐEVIĆ-OBRENOVIĆ KONSTANTIN', { candidates: [LONG] }),
    line(2, 'KONSTANTINOVIĆ ALEKSANDRA', { candidates: [USUAL] }),
    line(3, 'HADŽIVUKAŠINOVIĆ-KARAĐORĐEVIĆ ALEKSANDRA-ANASTASIJA', { candidates: [ANA_77] }),
    line(4, 'POSTA ZA MILEVIC BRANKO STEVANA OPACICA 30 BEOGRAD', { candidates: [BRANKO] }),
    line(5, 'ILIĆ ANA', { amount: 4000, waitsBecause: 'notTheExpectedAmount' }),
    line(6, 'KARAĐORĐEVIĆ-OBRENOVIĆ KONSTANTIN', { candidates: [KONSTANTIN, KONSTANTIN_TOO] }),
  ],
}

for (const width of [1000, 1100, 1280, 1440, 1920]) {
  test(`a member in a box is whole where there is room, inside the frame, at ${String(width)}px`, async ({ open }) => {
    const { page, probe } = await open({ width, text: 100, height: 800 }, ADDRESS, READY, FRAMED)

    expect(probe.sideways).toBe(0)

    const seen = await page.evaluate(() => {
      const frame = document.querySelector('.statement .table-scroll')

      if (frame === null) {
        throw new Error('the frame of the lines is not on the page')
      }

      const edge = frame.getBoundingClientRect()

      return {
        scroll: frame.scrollWidth,
        client: frame.clientWidth,
        outside: [...frame.querySelectorAll('tbody button')]
          .filter((one) => getComputedStyle(one).display !== 'none')
          .filter((one) => {
            const box = one.getBoundingClientRect()

            return box.left < edge.left - 0.5 || box.right > edge.right + 0.5
          })
          .map((one) => one.getAttribute('aria-label') ?? one.textContent),
        whole: Object.fromEntries(
          [...frame.querySelectorAll<HTMLInputElement>('input[role="combobox"]')]
            .filter((one) => one.value !== '')
            .map((one) => [one.value, one.scrollWidth <= one.clientWidth + 0.5]),
        ),
        tallest: Math.max(...[...frame.querySelectorAll('tbody tr')].map((one) => one.getBoundingClientRect().height)),
      }
    })

    console.log(`FRAMED ${String(width)}: ${JSON.stringify(seen)}`)

    /* A table from 1280 and a block below it (owner: „Blokovi od 1000 do 1279” stay), asked of what the screen draws. */
    const table = await page.evaluate(() => getComputedStyle(document.querySelector('.statement__lines') ?? document.body).display)

    expect(table).toBe(width >= 1280 ? 'table' : 'block')
    expect(seen.scroll).toBe(seen.client)
    expect(seen.outside).toEqual([])
    /* Measured on this sample, both whole at every width, 1280 included: the row has room for the long one there too,
       at the price of the payer's lines (a line of 89px at 1280 for the longest payer, 70 at 1440, 64 at 1920). */
    expect(seen.whole[USUAL_SAID]).toBe(true)
    expect(seen.whole[LONG_SAID]).toBe(true)
  })
}

test('on a telephone every control of a line and of a row is in the row, and the arrow opens the details', async ({ open }) => {
  const { page } = await open({ width: 360, text: 100, height: 740 }, ADDRESS, READY, ANSWERS)
  const window = await page.evaluate(() => document.documentElement.clientWidth)

  /* A LINE: the tick, the cross and the arrow beside the payer, inside the window, on one line. */
  const first = page.locator('.statement__lines tbody tr').first()
  const controls = [
    first.getByRole('button', { name: /^Potvrdi/ }),
    first.getByRole('button', { name: 'Nije članarina' }),
    first.getByRole('button', { name: 'Prikaži podatke uplate' }),
  ]
  const boxes = await Promise.all(controls.map((one) => one.boundingBox()))
  const payer = await first.locator('.statement__payer').boundingBox()

  for (const box of boxes) {
    if (box === null || payer === null) {
      throw new Error('a control of the first line or its payer has no box')
    }

    expect(box.x + box.width).toBeLessThanOrEqual(window + 0.5)
    expect(Math.abs(box.y - (boxes[0]?.y ?? 0))).toBeLessThanOrEqual(1)
    expect(box.y).toBeLessThan(payer.y + payer.height)
  }

  /* SHUT, the purpose is not drawn; OPEN, it is, under the box of a member, and only on this line. */
  await expect(first.getByText('CLANARINA ZA 2027. GODINU')).toBeHidden()
  await controls[2]?.click()
  await expect(first.getByText('CLANARINA ZA 2027. GODINU')).toBeVisible()
  await expect(first.getByText('Izvod broj 10 od 20.11.2026.')).toBeVisible()
  await expect(page.locator('.statement__lines tbody tr').nth(1).getByText('CLANARINA ZA 2027. GODINU')).toBeHidden()

  /* A ROW: the field, the pencil, „Aktiviraj" with the field empty, and „Obriši", on one line, in the window. */
  const ana = page.getByRole('row').filter({ has: page.getByRole('button', { name: 'Obriši: Ana Ilić' }) })
  const parts = await Promise.all(
    [
      ana.getByLabel('Uplaćeno (RSD)'),
      ana.getByRole('link', { name: 'Izmeni podatke: Ana Ilić' }),
      ana.getByRole('button', { name: 'Aktiviraj' }),
      ana.getByRole('button', { name: 'Obriši: Ana Ilić' }),
    ].map(async (one) => {
      await one.scrollIntoViewIfNeeded()
      await expect(one).toBeVisible()

      return one.boundingBox()
    }),
  )

  await expect(ana.getByLabel('Uplaćeno (RSD)')).toHaveValue('')

  for (const part of parts) {
    if (part === null) {
      throw new Error('a control of the row of Ana Ilić has no box')
    }

    const middle = (parts[2]?.y ?? 0) + (parts[2]?.height ?? 0) / 2

    expect(part.x + part.width).toBeLessThanOrEqual(window + 0.5)
    expect(part.y).toBeLessThan(middle)
    expect(part.y + part.height).toBeGreaterThan(middle)
  }
})

test('on a telephone the link „Nisu članovi" brings the search into the window', async ({ open }) => {
  const { page } = await open({ width: 360, text: 100, height: 740 }, ADDRESS, READY, ANSWERS)

  await page.getByRole('link', { name: 'Nisu članovi' }).click()
  await expect(page.getByRole('heading', { level: 2, name: /Nisu članovi za sezonu 2027/ })).toBeInViewport()
  await expect(page.getByLabel('Pretraga po članskom broju, imenu ili prezimenu')).toBeInViewport()
})
