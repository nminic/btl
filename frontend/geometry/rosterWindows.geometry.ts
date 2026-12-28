import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Locator, type Page } from '@playwright/test'
import { LATER_THAN_THE_SECOND_PRESS, label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { TWO_LINES } from '../src/components/twoLinesMeasures.ts'

/**
 * THE WINDOWS OF PHASE 2 OF THE SCREEN „TAKMIČARI”, ASKED OF CHROME (owner, 19.12.2026): the deactivation with its four
 * reasons, „Sve sezone” with the history, the reactivation on the payment that stands, and the window of moderation.
 * Each window stands inside the screen at 1280 and at 375, on both languages, and the page never scrolls sideways.
 *
 * The clock is the day of the sample (19.12.2026), so the days a picture shows are the days the sample means (review
 * of PR 930, N1). A picture of every window is kept beside the report (`BTL_ROSTER_PICTURES`).
 */

test.use({ theDay: '2026-12-19' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_ROSTER_PICTURES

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

const SERVED: { seasonOnSale: number; competitors: Record<string, unknown>[]; shirtFiles: Record<string, unknown>[] } = JSON.parse(
  readFileSync(join(MOCK, 'roster.json'), 'utf-8'),
)

/* Jovana Radić is given the number whose bio waits in the sample queue of the profiles, so the window of moderation has
   a card of hers to draw. */
const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/roster': {
    seasonOnSale: SERVED.seasonOnSale,
    competitors: SERVED.competitors.map((one) => (one.competitorId === 104 ? { ...one, memberNumber: '000010' } : one)),
    /* Taken before three of the numbers changed, so the question of the shirts is as long as it is with three of them. */
    shirtFiles: SERVED.shirtFiles.map((one) => ({ ...one, men: [0, 0, 2, 0, 0, 0, 0], women: [0, 1, 0, 0, 0, 0, 0] })),
  },
}

/** The window most readers at a desk have, beside the four below. */
const WIDEST: { at: At; name: string } = { at: { width: 1440, text: 100, height: 900 }, name: '1440' }

const NARROWEST: { at: At; name: string } = { at: { width: 1260, text: 100, height: 800 }, name: '1260' }

const WIDTHS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 800 }, name: '1280' },
  { at: { width: 768, text: 100, height: 1024 }, name: '768' },
  { at: { width: 360, text: 100, height: 780 }, name: '360' },
  { at: { width: 375, text: 100, height: 812 }, name: '375' },
]

/** The list of the sample, as far as a case changes it. */
function readRoster(): { competitors: { gender: string; memberships: unknown[] }[] } {
  return JSON.parse(readFileSync(join(MOCK, 'roster.json'), 'utf-8'))
}

const LANGUAGES = [
  { path: '/sr/administracija/takmicari', all: /^Svi takmičari/, language: 'sr' },
  { path: '/en/administracija/takmicari', all: /^All competitors/, language: 'en' },
] as const

/** The row of a competitor, by the link of his name. */
function rowOf(page: Page, name: string) {
  return page.locator('tr', { has: page.getByRole('link', { name, exact: true }) })
}

/** The open window stands inside the screen and the page does not scroll sideways. */
async function standsInside(page: Page, what: string) {
  const sheet = page.getByRole('dialog')

  await expect(sheet, `${what} is not open`).toBeVisible()

  const box = await sheet.boundingBox()
  const width = await page.evaluate(() => document.documentElement.clientWidth)

  expect(box, `${what} has no box`).not.toBeNull()
  expect((box?.x ?? -1) >= 0 && (box?.x ?? 0) + (box?.width ?? 0) <= width + 0.5, `${what} stands outside the screen`).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)
}

async function picture(page: Page, name: string) {
  if (PICTURES !== undefined) {
    mkdirSync(PICTURES, { recursive: true })
    await page.screenshot({ path: join(PICTURES, name), fullPage: true })
  }
}

for (const { at, name } of WIDTHS) {
  for (const { path, all, language } of LANGUAGES) {
    test(`the windows of phase 2 stand inside the screen, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', SAMPLE)

      await page.getByRole('button', { name: all }).click()
      await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')
      await page.mouse.move(1, 1)
      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      await picture(page, `tabela-${language}-${name}.png`)

      /* The deactivation, with its four reasons. */
      await rowOf(page, 'Petar Lazić').getByRole('checkbox', { name: /2027, Petar Lazić$/ }).click()
      await expect(page.getByRole('dialog').getByRole('radio')).toHaveCount(4)
      await standsInside(page, 'the deactivation')
      await picture(page, `deaktiviranje-${language}-${name}.png`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      /* „Sve sezone”, with the payment reversed and the act that reversed it. */
      await rowOf(page, 'Petar Lazić').getByRole('button', { name: /^(Sve sezone|All seasons)$/ }).click()
      await expect(page.getByRole('dialog').locator('.roster__history li')).toHaveCount(3)
      await standsInside(page, '„Sve sezone”')
      await picture(page, `sve-sezone-${language}-${name}.png`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      /* „Sve sezone” of an exempt member, where his exemption is paid over. */
      await rowOf(page, 'Stevan Ilić').getByRole('button', { name: /^(Sve sezone|All seasons)$/ }).click()
      await standsInside(page, '„Sve sezone” of an exempt member')
      await picture(page, `oslobodjen-sve-sezone-${language}-${name}.png`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      /* The reactivation on the payment of a season left. */
      await rowOf(page, 'Dragan Pavlović').getByRole('checkbox', { name: /2027, Dragan Pavlović$/ }).click()
      await expect(page.getByRole('dialog')).toContainText('43 EUR')
      await standsInside(page, 'the reactivation')
      await picture(page, `ponovno-aktiviranje-${language}-${name}.png`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      /* The window of moderation, with the cards of this member alone. */
      await rowOf(page, 'Jovana Radić').getByRole('button', { name: /^(Odobri biografiju|Approve bio)$/ }).click()
      await expect(page.getByRole('dialog')).toContainText('Miloje Stanojlović')
      await standsInside(page, 'the window of moderation')
      await picture(page, `moderacija-${language}-${name}.png`)
    })
  }
}

/* THE SENTENCE UNDER THE SEASONS WHERE THE FROZEN SEASONS COULD NOT BE READ (owner, 24.11.2026, PDL: „Kad ekran ne uspe da
   pročita koje su sezone zamrznute, ispod spiska sezona piše rečenica."), asked of the screen „Članovi” until that screen
   went (phase 5d). The harness answers what is not listed with 404, which is a failed read. */
const { '/api/frozen-seasons': _read, ...WITHOUT_THE_FROZEN } = SAMPLE

for (const at of [
  { width: 360, text: 100 },
  { width: 768, text: 100 },
  { width: 1280, text: 100, height: 600 },
] as const) {
  test(`the sentence of the frozen seasons that could not be read stands whole under the seasons, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, '/sr/administracija/takmicari?prikaz=svi', '.roster table tbody tr', WITHOUT_THE_FROZEN)

    expect(probe.sideways).toBe(0)
    await rowOf(page, 'Petar Lazić').getByRole('button', { name: 'Sve sezone' }).click()

    const window = page.getByRole('dialog')
    const said = window.getByText('Prošle sezone se trenutno ne mogu menjati. Pokušaj ponovo za koji minut.')

    await said.scrollIntoViewIfNeeded()
    await expect(said).toBeInViewport({ ratio: 1 })
    await standsInside(page, '„Sve sezone” with its sentence')
    expect(await said.evaluate((one) => one.scrollWidth - one.clientWidth), 'the sentence is cut').toBe(0)
  })
}

/* THE WINDOWS OF PHASE 3 (owner, 19.12.2026 and 20.12.2026): the window of a statement with a line of each group, a
   payer as long as a post office prints one, and the window of a deletion a paired payment holds. At 1280, 768 and
   360, on both languages. */
const LINE = {
  id: 7,
  dated: '2026-12-17',
  statement: 3,
  position: 1,
  payer: 'MILICA TASIC, SUBOTICA',
  payerAccount: null,
  amount: 4800,
  currency: 'RSD',
  paymentCode: '289',
  purpose: 'Clanarina 2027',
  reference: null,
  season: 2027,
  state: 'waiting',
  member: null,
  candidates: [{ competitorId: 108, memberNumber: null, firstName: 'Milica', lastName: 'Tasić', city: 'Subotica' }],
  waitsBecause: 'reliable',
}

const PHASE_3: Answers = {
  ...SAMPLE,
  '/api/statements/lines': [
    LINE,
    { ...LINE, id: 8, payer: 'POSTA ZA MILEVIC BRANKO STEVANA OPACICA 30 BEOGRAD 11000', waitsBecause: 'twoLines' },
    { ...LINE, id: 9, payer: 'KOMUNALNO PREDUZECE', amount: 1250, candidates: [], waitsBecause: 'nobodyNamed' },
    /* Two of one name, told apart by the town, and a line with everything a statement can print. */
    {
      ...LINE,
      id: 10,
      payer: 'MILICA TASIC',
      waitsBecause: 'noNumber',
      candidates: [
        { competitorId: 108, memberNumber: null, firstName: 'Milica', lastName: 'Tasić', city: 'Subotica' },
        { competitorId: 110, memberNumber: null, firstName: 'Milica', lastName: 'Tasić', city: 'Sremska Mitrovica' },
      ],
    },
    {
      ...LINE,
      id: 11,
      payer: 'RODITELJ PETROVIC',
      purpose: 'CLANARINA ZA SINA JOVANA PETROVICA ZA SEZONU DVE HILJADE DVADESET SEDMA',
      reference: '2027000027',
      payerAccount: '105-0000000001234-56',
      waitsBecause: 'notTheExpectedAmount',
      candidates: [{ competitorId: 105, memberNumber: '000027', firstName: 'Petar', lastName: 'Lazić', city: 'Beograd' }],
    },
  ],
  '/api/roster': {
    seasonOnSale: SERVED.seasonOnSale,
    competitors: SERVED.competitors.map((one) =>
      one.competitorId === 109
        ? {
            ...one,
            mayBeDeleted: false,
            aPaymentHoldsTheDeletion: true,
            tasks: [{ kind: 'payment', since: '2026-12-17', line: 12, amount: 4800, season: 2027 }],
          }
        : one,
    ),
  },
}

const PHASE_3_WIDTHS: { at: At; name: string }[] = [
  { at: { width: 1280, text: 100, height: 800 }, name: '1280' },
  { at: { width: 768, text: 100, height: 1024 }, name: '768' },
  { at: { width: 360, text: 100, height: 780 }, name: '360' },
]

for (const { at, name } of PHASE_3_WIDTHS) {
  for (const { path, all, language } of LANGUAGES) {
    test(`the windows of phase 3 stand inside the screen, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, path, 'table.two-lines__table tbody tr, .two-lines__card', PHASE_3)

      await page.getByRole('button', { name: /^(Import izvoda|Import statement)$/ }).click()
      await expect(page.getByRole('dialog').locator('.roster__line')).toHaveCount(5)
      await standsInside(page, 'the window of a statement')
      await picture(page, `import-izvoda-${language}-${name}.png`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      await page.getByRole('button', { name: all }).click()
      await page
        .getByRole('button', { name: /^(Obriši prijavu: Nikola Jovanović|Delete registration: Nikola Jovanović)/ })
        .click()
      await standsInside(page, 'the window of a deletion a payment holds')
      await picture(page, `brisanje-nije-dostupno-${language}-${name}.png`)
    })
  }
}

/* THE TWO THINGS OF A STATEMENT THAT CAN BE LONGER THAN A TELEPHONE (the review of PR 966, K2-S1 and K2-N2): a name with
   its number and town among the results of „Ispravi”, and a purpose typed as one unbroken word. */
const LONG: Answers = {
  ...PHASE_3,
  '/api/statements/lines': [
    { ...LINE, purpose: 'CLANARINAZASEZONUDVEHILJADEDVADESETSEDMUZAALEKSANDRUIMARKA', candidates: [], waitsBecause: 'nobodyNamed' },
  ],
  '/api/roster': {
    seasonOnSale: SERVED.seasonOnSale,
    competitors: SERVED.competitors.map((one) =>
      one.competitorId === 105
        ? { ...one, firstName: 'Aleksandra', lastName: 'Jovanović Petrović', city: 'Sremska Mitrovica' }
        : one,
    ),
  },
}

for (const text of [100, 200] as const) {
  for (const { path, language } of LANGUAGES) {
    test(`the results of „Ispravi” and a long purpose stand inside a telephone, ${language}, text ${String(text)}%`, async ({ open }) => {
      const { page } = await open({ width: 360, text, height: 780 }, path, 'table.two-lines__table tbody tr, .two-lines__card', LONG)

      await page.getByRole('button', { name: /^(Import izvoda|Import statement)$/ }).click()

      const window = page.getByRole('dialog')

      await expect(window.locator('.roster__line')).toHaveCount(1)
      /* A sheet takes no press in its first half second (`components/Prompt.tsx`). */
      await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
      await window.getByRole('button', { name: /^(Ispravi|Correct)$/ }).click()
      await window.getByRole('searchbox').fill('Aleksandra')

      const pick = window.locator('.roster__correct li button')

      await expect(pick).toHaveCount(1)
      await expect(pick).toContainText('Sremska Mitrovica')
      await standsInside(page, 'the window of a statement')
      /* Asked of the lines: the button of the file above them is another matter, whose longest English word is 12px
         wider than the window at twice the text. */
      expect(
        await window.locator('.roster__lines').evaluate((one) =>
          [one, ...one.querySelectorAll('*')]
            .filter((part) => part.clientWidth > 1 && part.scrollWidth - part.clientWidth > 1)
            .map((part) => `${part.tagName} ${part.className} ${String(part.scrollWidth - part.clientWidth)}px`),
        ),
        'something in the lines scrolls or is cut sideways',
      ).toEqual([])
      expect(
        await pick.evaluate((one) => one.getBoundingClientRect().right - (one.closest('[role=dialog]')?.getBoundingClientRect().right ?? 0)),
        'the town runs out of the window',
      ).toBeLessThanOrEqual(0)
    })
  }
}

/* PHASE 4 (owner, 19.12.2026 to 21.12.2026): the window before a letter, with its last sending, and the deletion of a
   profile, at the three widths the column Akcije is drawn in, a table at 1280 and cards below. */
for (const { at, name } of PHASE_3_WIDTHS) {
  for (const { path, all, language } of LANGUAGES) {
    test(`the windows of phase 4 stand inside the screen, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, path, 'table.two-lines__table tbody tr, .two-lines__card', SAMPLE)

      await page.getByRole('button', { name: all }).click()
      await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')

      for (const [action, what] of [
        [/^(Podsetnik za uplatu|Payment reminder), Sara Nikolić$/, 'podsetnik'],
        [/^(Nova potvrda maila|New email confirmation), Nikola Jovanović$/, 'nova-potvrda'],
        [/^(Reset lozinke|Password reset), Petar Lazić$/, 'reset'],
        [/^(Pošalji pozivnicu|Send invitation), Ivana Đorđević-Vukmirović$/, 'pozivnica'],
        [/^(Obriši profil|Delete profile), Stevan Ilić$/, 'brisanje-profila'],
      ] as const) {
        await page.getByRole('button', { name: action }).click()
        await standsInside(page, `the window ${what}`)
        await picture(page, `${what}-${language}-${name}.png`)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
      }
    })
  }
}

/*
 * THE SHIRTS OF THE SEASON (owner, 27.12.2026: „Evidencija majica moze”, and 28.12.2026: „dva checkboxa”): the two boxes
 * of a row stand inside its cell, in the table no taller than the first line of the column and each exactly under its own
 * word in the head, and on a card as tall as a finger needs beside their words; a size that has changed since is drawn
 * whole; the window of the order needs no scroll of its own; and the line stands on the page of a competitor.
 */
for (const { at, name } of [...WIDTHS, WIDEST]) {
  for (const { path, all, language } of LANGUAGES) {
    test(`the shirts of the season stand inside the screen, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr, .two-lines__card', SAMPLE)

      await page.getByRole('button', { name: all }).click()
      await expect(page.getByRole('button', { name: all })).toHaveAttribute('aria-pressed', 'true')
      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const boxes = page.getByRole('checkbox', { name: /^(Naručena|Predata|Ordered|Given): / })

      await expect(boxes).toHaveCount(10)

      const words = page.locator('.roster-shirt__heads > span').filter({ visible: true })
      const inATable = (await words.count()) > 0

      expect(inATable, 'a list this wide is a table').toBe(at.width >= 1280)

      for (const box of await boxes.all()) {
        const measured = await box.evaluate((one) => {
          const label = one.closest('label')
          const around = label?.parentElement?.closest('td, th, li, article, .two-lines__card')

          if (label === null || around === null || around === undefined) {
            return null
          }

          const [mine, his] = [label.getBoundingClientRect(), around.getBoundingClientRect()]

          return { height: mine.height, out: Math.max(his.left - mine.left, mine.right - his.right) }
        })

        expect(measured, 'the box has no cell around it').not.toBeNull()
        expect(measured?.height ?? 0, 'the box makes its line taller').toBeLessThanOrEqual(inATable ? TWO_LINES.first + 0.5 : 24.5)
        expect(measured?.out, 'the box stands out of its cell').toBeLessThanOrEqual(0.5)
      }

      const starts = (some: Locator) => some.evaluateAll((all) => all.map((one) => one.getBoundingClientRect().left))

      if (inATable) {
        const [first, second] = await starts(words)

        for (const [i, left] of (await starts(boxes)).entries()) {
          expect(Math.abs(left - ((i % 2 === 0 ? first : second) ?? 0)), 'the box does not stand under its word').toBeLessThanOrEqual(1)
        }
      }

      for (const line of await page.locator('.roster-shirt__size').all()) {
        expect(await line.evaluate((one) => (one.parentElement?.scrollWidth ?? 0) - (one.parentElement?.clientWidth ?? 0)), 'the size is cut').toBeLessThanOrEqual(0)
      }

      await boxes.first().scrollIntoViewIfNeeded()
      await page.mouse.move(1, 1)
      await picture(page, `majice-tabela-${language}-${name}.png`)

      await page.getByRole('button', { name: /^(Majice|Shirts)$/ }).click()
      await standsInside(page, 'the window of the shirts')

      const table = page.getByRole('dialog').locator('.table-scroll')

      expect(await table.evaluate((one) => one.scrollWidth - one.clientWidth), 'the sizes scroll sideways').toBe(0)
      await picture(page, `majice-prozor-${language}-${name}.png`)
      await page.getByRole('button', { name: /^(Označi kao naručene|Mark as ordered) \(4\)$/ }).click()
      await standsInside(page, 'the question of the window of the shirts')
      await expect(page.getByRole('button', { name: /^(Odustani|Cancel)$/ })).toBeInViewport({ ratio: 1 })
      expect(await table.evaluate((one) => one.scrollWidth - one.clientWidth), 'the sizes scroll sideways').toBe(0)
      await picture(page, `majice-potvrda-${language}-${name}.png`)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      await page.getByRole('button', { name: /^(Filteri|Filters)$/ }).click()

      const filter = page.getByRole('group', { name: /^(Majica|Shirt) 2027$/ })

      await filter.scrollIntoViewIfNeeded()
      await expect(filter).toBeInViewport({ ratio: 1 })
      await picture(page, `majice-filter-${language}-${name}.png`)
    })
  }

  test(`the line of the shirt stands on the page of a competitor, at ${label(at)}`, async ({ open }) => {
    const { page, probe } = await open(at, '/sr/takmicar/000003/podaci', '.roster-page dl, dl', SAMPLE)
    const line = page.getByText('L · naručena 04.01.2027. · Nikola Minić · predata 10.01.2027. · Milena Savić · sada M')

    await line.scrollIntoViewIfNeeded()
    await expect(line).toBeInViewport({ ratio: 1 })
    expect(probe.sideways, 'the page scrolls sideways').toBe(0)
    await picture(page, `majice-strana-takmicara-sr-${name}.png`)
  })
}

/** The hardest line there is: a long name, and the widest size ordered with another one worn today. At 1260 the list is the
 *  narrowest table there is (`Roster.css`). */
for (const { at, name } of [...WIDTHS, WIDEST, NARROWEST]) {
  test(`the widest size that was ordered stands whole beside his size of today, at ${label(at)}`, async ({ open }) => {
    const served = readRoster()
    const hardest = served.competitors.map((one) =>
      one.memberships.length === 0
        ? one
        : {
            ...one,
            firstName: 'Aleksandrina',
            lastName: 'Hadžistefanović-Vukmirović',
            shirtSize: 'XXL',
            shirts: [{ season: 2027, size: 'XXXL', gender: one.gender, orderedOn: '2027-01-04', orderedBy: 'Nikola Minić' }],
          },
    )

    for (const { path, all, language } of LANGUAGES) {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr, .two-lines__card', {
        ...SAMPLE,
        '/api/roster': { ...served, competitors: hardest },
      })

      await page.getByRole('button', { name: all }).click()

      const sizes = page.locator('.roster-shirt__size')

      await expect(sizes).toHaveCount(5)

      for (const size of await sizes.all()) {
        expect(await size.evaluate((one) => (one.parentElement?.scrollWidth ?? 0) - (one.parentElement?.clientWidth ?? 0)), 'the size is cut').toBeLessThanOrEqual(0)
      }

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)
      await picture(page, `majice-najteze-${language}-${name}.png`)
    }
  })
}

/*
 * THE EXCEL FILE A BROWSER REALLY KEEPS (owner, 28.12.2026: „dugme eksport koje skine excel”): under its own name, a zip whose
 * parts are the six a workbook is made of. What stands in its cells is held without a browser (`shirtsWorkbook.test.ts`).
 */
for (const { path, all, language, file } of [
  { ...LANGUAGES[0], file: 'BTL-majice-2027.xlsx' },
  { ...LANGUAGES[1], file: 'BTL-shirts-2027.xlsx' },
]) {
  test(`the order of shirts is kept as an Excel file, ${language}`, async ({ open }) => {
    const { page } = await open({ width: 1280, text: 100 }, path, 'table.two-lines__table tbody tr', SAMPLE)

    await page.getByRole('button', { name: all }).click()
    await page.getByRole('button', { name: /^(Majice|Shirts)$/ }).click()

    /* The server writes the numbers of the file down before the browser is handed it. */
    await page.route('**/api/roster/shirts/file', (route) => route.fulfill({ status: 204 }))

    const kept = page.waitForEvent('download')

    await page.getByRole('button', { name: /^(Preuzmi|Download) Excel$/ }).click()

    const download = await kept

    expect(download.suggestedFilename()).toBe(file)

    const bytes = readFileSync(await download.path())

    expect(bytes.subarray(0, 4).toString('latin1')).toBe('PK\u0003\u0004')
    expect(bytes.toString('latin1').split('PK\u0001\u0002')).toHaveLength(7)

    if (PICTURES !== undefined) {
      await download.saveAs(join(PICTURES, file))
    }
  })
}
