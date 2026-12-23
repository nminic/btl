import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Locator, type Page } from '@playwright/test'
import { ROW_HEIGHT, TWO_LINES } from '../src/components/twoLinesMeasures.ts'
import { answer, label, SLACK, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { REFERRAL_OPEN, THE_PRICES, THE_WIDEST } from './support/priceList.ts'

/**
 * THE SCREEN „CENOVNIK” AND ITS WINDOWS, MEASURED WHERE THEY ARE DRAWN (the plan of 23.12.2026, and the coordinator's task:
 * „360, 768, 1280 i 1366, i 360 uz tekst 200 odsto; bez vodoravnog klizanja; … kontrast”), in the shape of
 * `writtenPages.geometry.ts`.
 */

/* The day the counts of the sample were taken on. */
test.use({ theDay: '2026-12-23' })

const PICTURES = process.env.BTL_PRICES_PICTURES

async function picture(page: Page, name: string): Promise<void> {
  if (PICTURES !== undefined) {
    mkdirSync(PICTURES, { recursive: true })
    await page.screenshot({ path: join(PICTURES, `${name}.png`) })
  }
}

const READY = 'table.two-lines__table tbody tr .price-table__link'
const LANGUAGES = [
  { path: '/sr/administracija/cenovnik', language: 'sr' },
  { path: '/en/administracija/cenovnik', language: 'en' },
] as const
const SAMPLES = [
  ['the sample', THE_PRICES],
  ['the widest', THE_WIDEST],
] as const

/**
 * EVERY WORD DRAWN IN A PLACE, AGAINST WHAT IT STANDS ON (WCAG 2.2, 1.4.3): 4,5:1, or 3:1 for large text. The colours are read
 * by painting them, so a colour written as `color-mix` or `oklch` is read as the pixel it becomes.
 */
const pale = (where: Locator): Promise<string[]> =>
  where.evaluate((root) => {
    const canvas = document.createElement('canvas')

    canvas.width = 1
    canvas.height = 1

    const pen = canvas.getContext('2d', { willReadFrequently: true })

    if (pen === null) {
      return ['NOT MEASURED: no canvas']
    }

    const over = (colours: string[]): number[] => {
      pen.clearRect(0, 0, 1, 1)

      for (const one of colours) {
        pen.fillStyle = one
        pen.fillRect(0, 0, 1, 1)
      }

      return [...pen.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const light = (rgb: number[]) =>
      rgb
        .map((one) => one / 255)
        .map((one) => (one <= 0.04045 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4))
        .reduce((sum, one, at) => sum + one * ([0.2126, 0.7152, 0.0722][at] ?? 0), 0)
    const behind = (one: Element | null): string[] => (one === null ? ['#fff'] : [...behind(one.parentElement), getComputedStyle(one).backgroundColor])
    const out: string[] = []
    let read = 0
    const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)

    while (words.nextNode() !== null) {
      const node = words.currentNode
      const holder = node.parentElement
      const said = (node.textContent ?? '').trim()

      if (holder === null || said === '' || !holder.checkVisibility({ visibilityProperty: true }) || holder.getBoundingClientRect().width <= 1) {
        continue
      }

      const style = getComputedStyle(holder)
      const ground = behind(holder)
      const [a, b] = [light(over([...ground, style.color])), light(over(ground))]
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      const size = parseFloat(style.fontSize)
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)

      read += 1

      if (ratio < (large ? 3 : 4.5)) {
        out.push(`${said.slice(0, 40)} ${ratio.toFixed(2)}`)
      }
    }

    return read > 2 ? out : ['NOT MEASURED: no words']
  })

for (const width of [1280, 1366]) {
  const at: At = { width, text: 100, height: 560 }

  for (const { path, language } of LANGUAGES) {
    for (const [what, answers] of SAMPLES) {
      test(`the two tables of the prices stand in two lines with room for every action, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
        const { page, probe } = await open(at, path, READY, answers)

        expect(probe.sideways, 'the page scrolls sideways').toBe(0)

        const rows = await page.evaluate(() =>
          [...document.querySelectorAll('table.two-lines__table tbody tr')].map((row) => {
            const boxes = (what: string) => [...row.querySelectorAll(what)].map((one) => one.getBoundingClientRect())

            return {
              key: row.querySelector('.price-table__link')?.id.split('-')[1] ?? '',
              height: row.getBoundingClientRect().height,
              firsts: boxes('.two-lines__first').map((one) => [one.top, one.height]),
              seconds: boxes('.two-lines__second').map((one) => [one.top, one.height]),
              /* How far each line's words are from the inner edge of their cell; a name may be cut and carries its whole self
                 in `title`, so it is not asked. */
              spare: [...row.querySelectorAll('td')].flatMap((cell) => {
                const inner = cell.getBoundingClientRect().right - parseFloat(getComputedStyle(cell).paddingRight)

                return [...cell.querySelectorAll('.two-lines__first, .two-lines__second')].flatMap((line) => {
                  if (line.querySelector('.price-table__link') !== null || (line.textContent ?? '').trim() === '') {
                    return []
                  }

                  const words = document.createRange()

                  words.selectNodeContents(line)

                  return [{ room: inner - words.getBoundingClientRect().right, words: (line.textContent ?? '').trim() }]
                })
              }),
            }
          }),
        )

        expect(rows).toHaveLength(7)
        expect(rows.map((one) => one.key), 'the rows of a table go through the season').toEqual([
          'early', 'regular', 'late', 'season', 'junior', 'referral', 'processing',
        ])

        const spread = (tops: number[]) => Math.max(...tops) - Math.min(...tops)

        for (const row of rows) {
          expect(Math.abs(row.height - (ROW_HEIGHT + 1)), `a row ${String(row.height)}px tall`).toBeLessThanOrEqual(0.5)
          expect(spread(row.firsts.map(([top]) => Number(top))), 'the first lines stand on one line').toBeLessThanOrEqual(1)
          expect(spread(row.seconds.map(([top]) => Number(top))), 'the second lines stand on one line').toBeLessThanOrEqual(1)
          expect(row.firsts.every(([, tall]) => Math.abs(Number(tall) - TWO_LINES.first) <= 0.5)).toBe(true)
          expect(row.spare.length, 'a row with nothing in it was measured').toBeGreaterThan(3)

          for (const one of row.spare) {
            expect(one.room, `„${one.words}” leaves ${one.room.toFixed(1)}px in its cell`).toBeGreaterThanOrEqual(0)
          }
        }

        /* The columns of the two tables stand under each other. */
        const edges = await page.evaluate(() =>
          [...document.querySelectorAll('table.two-lines__table')].map((table) => [...table.querySelectorAll('thead th')].map((one) => one.getBoundingClientRect().left)),
        )

        expect(edges[0]).toHaveLength(6)

        for (const [n, left] of (edges[0] ?? []).entries()) {
          expect(Math.abs(left - Number(edges[1]?.[n])), `column ${String(n)} of the second table`).toBeLessThanOrEqual(SLACK)
        }

        expect(await pale(page.locator('main'))).toEqual([])
        await picture(page, `tabela-${language}-${String(width)}${what === 'the sample' ? '' : '-najduze'}`)
      })
    }
  }
}

const EVERY: At[] = [
  { width: 360, text: 100, height: 740 },
  { width: 360, text: 200, height: 740 },
  { width: 768, text: 100, height: 900 },
  { width: 1280, text: 100, height: 600 },
  { width: 1366, text: 100, height: 600 },
]

/** What of a window runs past a side, named: the page itself, and everything in the sheet past the sheet's edge. */
const past = (sheet: Locator): Promise<string[]> =>
  sheet.evaluate((dialog, slack) => {
    const root = document.documentElement
    const edge = dialog.getBoundingClientRect()
    const out = root.scrollWidth > root.clientWidth ? ['the page'] : []

    for (const one of dialog.querySelectorAll<HTMLElement>('*')) {
      const box = one.getBoundingClientRect()

      if (box.width > 1 && box.height > 1 && getComputedStyle(one).visibility === 'visible' && (box.right > edge.right + slack || box.left < edge.left - slack)) {
        out.push(`${one.tagName}.${one.className} ${(one.textContent ?? '').slice(0, 40)}`)
      }
    }

    for (const one of [dialog, ...dialog.querySelectorAll<HTMLElement>('.price-window, .prompt__body, .table-scroll')]) {
      if (one.scrollWidth > one.clientWidth + 1) {
        out.push(`${one.className} scrolls sideways by ${String(one.scrollWidth - one.clientWidth)}`)
      }
    }

    return out
  }, SLACK)

/** Two controls that lie over each other, named. */
const met = (sheet: Locator): Promise<string[]> =>
  sheet.evaluate((dialog) => {
    const boxes = [...dialog.querySelectorAll<HTMLElement>('button, input, a')]
      .filter((one) => one.checkVisibility({ visibilityProperty: true }))
      .map((one) => ({ box: one.getBoundingClientRect(), words: `${one.id}${one.textContent ?? ''}`.trim() }))

    return boxes.flatMap((one, at) =>
      boxes.slice(at + 1).flatMap((other) => {
        const across = Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left)
        const down = Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top)

        return across > 1 && down > 1 ? [`${one.words} / ${other.words}`] : []
      }),
    )
  })

async function stands(sheet: Locator, what: string): Promise<void> {
  await sheet.waitFor({ state: 'visible' })
  await sheet.page().waitForFunction(() => document.getAnimations().length === 0)
  expect(await past(sheet), `${what} runs past the side`).toEqual([])
  expect(await met(sheet), `${what} has controls over each other`).toEqual([])
  expect(await pale(sheet), `${what} has words too pale to read`).toEqual([])
}

const sheetOf = (page: Page, name: RegExp) => page.getByRole('dialog', { name })
const openThe = (page: Page, id: string) => page.locator(`#price-${id}`).click()
const counted = (sheet: Locator) => sheet.locator('.price-window__account p, .price-window__notice p').nth(1).waitFor()

for (const at of EVERY) {
  const named = `${String(at.width)}${at.text === 200 ? '-200' : ''}`

  if (at.width < 1000) {
    for (const { path, language } of LANGUAGES) {
      for (const [what, answers] of SAMPLES) {
        test(`the prices are cards, the one in force first and told apart, ${language}, ${what}, at ${label(at)}`, async ({ open }) => {
          const { page, probe } = await open(at, path, READY, answers)

          expect(probe.sideways, 'the page scrolls sideways').toBe(0)

          const cards = await page.evaluate(() =>
            [...document.querySelectorAll('table.two-lines__table tbody tr')].map((row) => ({
              display: getComputedStyle(row).display,
              top: row.getBoundingClientRect().top,
              key: row.querySelector('.price-table__link')?.id.split('-')[1] ?? '',
              line: getComputedStyle(row).boxShadow !== 'none',
              onSale: row.querySelector('.price-table__on-sale') !== null,
              word: row.querySelector('.price-table__icon-word')?.getBoundingClientRect().width ?? 0,
              cut: [...row.querySelectorAll('.price-table__icon, .price-table__action, .price-table__in-force')].flatMap((one) =>
                one.getBoundingClientRect().right > row.getBoundingClientRect().right + 0.5 ? [one.textContent ?? ''] : [],
              ),
            })),
          )

          expect(cards).toHaveLength(7)
          expect(cards.map((one) => one.top), 'the cards stand in the order they are read in').toEqual(cards.map((one) => one.top).sort((a, b) => a - b))
          /* In the widest answer every period is in force, so the first of the season is the first of the cards. */
          expect(cards.map((one) => one.key), 'the period in force is the first card, and the year goes on from it').toEqual(
            what === 'the sample'
              ? ['regular', 'late', 'season', 'early', 'junior', 'referral', 'processing']
              : ['early', 'regular', 'late', 'season', 'junior', 'referral', 'processing'],
          )
          expect(cards.filter((one) => one.onSale).length).toBeGreaterThan(0)

          for (const card of cards) {
            expect(card.display, 'a row is a card').not.toBe('table-row')
            expect(card.word, 'the action of a card carries its words').toBeGreaterThan(1)
            expect(card.cut, 'an action is cut at the edge of its card').toEqual([])
            expect(card.line, 'the line at the start is the card in force and no other').toBe(card.onSale)
          }

          expect(await pale(page.locator('main'))).toEqual([])
          await picture(page, `kartice-${language}-${named}${what === 'the sample' ? '' : '-najduze'}`)
        })
      }
    }
  }

  const begin = async (open: (at: At, path: string, ready: string, answers: Answers) => Promise<{ page: Page }>, answers: Answers, id: string, name: RegExp) => {
    const { page } = await open(at, '/sr/administracija/cenovnik', READY, answers)

    await openThe(page, id)

    const sheet = sheetOf(page, name)

    await sheet.waitFor()

    return { page, sheet }
  }

  test(`the window of the price in force, with every mistake in it and with another price under it, at ${label(at)}`, async ({ open }) => {
    const { page, sheet } = await begin(open, THE_PRICES, 'regular-name', /^Izmena cene/)

    await counted(sheet)
    await stands(sheet, 'the window')
    await picture(page, `izmena-${named}`)

    /* The boxes are of the shared height and the tick is square (`forms/controlHeight.test.tsx`). */
    const tall = await sheet.evaluate((dialog) => ({
      boxes: [...dialog.querySelectorAll('input[type=text]')].map((one) => one.getBoundingClientRect().height),
      tick: [...dialog.querySelectorAll('input[type=checkbox]')].map((one) => [one.getBoundingClientRect().width, one.getBoundingClientRect().height]),
      token: parseFloat(getComputedStyle(document.documentElement).fontSize) * 3,
    }))

    expect(tall.boxes).toHaveLength(3)
    expect(tall.tick).toHaveLength(1)

    for (const one of tall.boxes) {
      expect(one, 'a box of the window is not the shared height').toBeCloseTo(tall.token, 0)
    }

    for (const [width, height] of tall.tick) {
      expect(Math.abs(Number(width) - Number(height)), 'the tick is not square').toBeLessThanOrEqual(SLACK)
      expect(Number(height), 'the tick is as tall as a box').toBeLessThan(at.text * 0.3)
      expect(Number(height), 'the tick is smaller than it is given').toBeGreaterThanOrEqual(at.text * 0.18 - SLACK)
    }

    await sheet.getByLabel('Naziv').fill('21. do 30. novembra')
    await sheet.getByLabel('Iznos u dinarima').fill('4.800')
    await sheet.getByLabel('Iznos u evrima').fill('1001')
    await answer(sheet.getByRole('button', { name: 'Sačuvaj' }))
    await expect(sheet.getByText('Najveća dozvoljena vrednost je 1.000.')).toBeVisible()
    await expect(sheet.getByText('Označi da razumeš, pa sačuvaj ponovo.')).toBeVisible()
    await stands(sheet, 'the window with its mistakes')
    await picture(page, `izmena-greske-${named}`)

    /* Another price was saved in the meantime. */
    await page.route('**/api/pricing/regular', (route) => route.fulfill({ status: 409, json: { reason: 'thePriceListHasMoved' } }))
    await sheet.getByLabel('Naziv').fill('1. do 31. decembra')
    await sheet.getByLabel('Iznos u dinarima').fill('5000')
    await sheet.getByLabel('Iznos u evrima').fill('40')
    await sheet.getByRole('checkbox').check()
    await answer(sheet.getByRole('button', { name: 'Sačuvaj' }))
    await expect(sheet.getByText(/^Ovaj red je u međuvremenu promenjen/)).toBeInViewport()
    await expect(sheet.getByText(/^Potvrda više ne važi/)).toBeVisible()
    await stands(sheet, 'the window over a price that moved')
    await picture(page, `izmena-promenjena-${named}`)
  })

  test(`the window of a price over the widest of everything, at ${label(at)}`, async ({ open }) => {
    const { sheet } = await begin(open, THE_WIDEST, 'junior-name', /^Izmena cene/)

    await counted(sheet)
    await stands(sheet, 'the widest window')
  })

  test(`the windows of the row not in force, the charge and the referral, at ${label(at)}`, async ({ open }) => {
    for (const [answers, row, title, name] of [
      [THE_PRICES, 'late', /^Izmena cene/, 'izmena-ne-vazi'],
      [THE_PRICES, 'processing', /^Izmena iznosa/, 'izmena-taksa'],
      [THE_PRICES, 'referral', /^Izmena iznosa/, 'izmena-preporuka-zakljucana'],
      [REFERRAL_OPEN, 'referral', /^Izmena iznosa/, 'izmena-preporuka'],
    ] as const) {
      const { page, sheet } = await begin(open, answers, `${row}-name`, title)

      if (name !== 'izmena-preporuka-zakljucana') {
        await counted(sheet)
      }

      await stands(sheet, name)
      await picture(page, `${name}-${named}`)
    }
  })

  test(`the prices alone, where whom they touch could not be counted, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, '/sr/administracija/cenovnik', READY, THE_PRICES)

    await page.route('**/api/pricing/standing', (route) => route.fulfill({ status: 500, body: '' }))
    await page.reload()
    await expect(page.getByText(/^Cene su ispod/)).toBeVisible()
    await picture(page, `bez-brojeva-${named}`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'the page scrolls sideways').toBe(0)
    await expect(page.locator('table.two-lines__table tbody tr')).toHaveCount(7)
    expect(await pale(page.locator('main')), 'words too pale to read').toEqual([])
  })

  test(`the history of a row, and of one nobody changed, at ${label(at)}`, async ({ open }) => {
    const { page, sheet } = await begin(open, THE_PRICES, 'regular-history', /^Istorija izmena/)

    await expect(sheet.locator('.price-history__row')).toHaveCount(4)
    await stands(sheet, 'the history')
    await picture(page, `istorija-${named}`)

    const empty = await begin(open, THE_PRICES, 'early-history', /^Istorija izmena/)

    await expect(empty.sheet.locator('.price-window p').first()).toBeVisible()
    await stands(empty.sheet, 'the empty history')
    await picture(empty.page, `istorija-prazna-${named}`)
  })
}

test('the symbol of the history stands in the middle of its button and in the middle of its line, with its word on focus', async ({ open }) => {
  const { page } = await open({ width: 1280, text: 100, height: 560 }, '/sr/administracija/cenovnik', READY, THE_PRICES)

  const off = await page.evaluate(() =>
    [...document.querySelectorAll('.price-table__icon')].map((one) => {
      const button = one.getBoundingClientRect()
      const drawing = one.querySelector('svg')?.getBoundingClientRect()
      const line = one.closest('.two-lines__first')?.getBoundingClientRect()

      return drawing === undefined || line === undefined
        ? [99, 99, 0]
        : [
            Math.abs(drawing.left + drawing.width / 2 - button.left - button.width / 2),
            Math.abs(drawing.top + drawing.height / 2 - line.top - line.height / 2),
            Math.min(button.width, button.height),
          ]
    }),
  )

  expect(off).toHaveLength(7)

  for (const [across, down, size] of off) {
    expect(across).toBeLessThanOrEqual(1)
    expect(down).toBeLessThanOrEqual(1)
    expect(size).toBeGreaterThanOrEqual(20)
  }

  await page.locator('#price-regular-last').focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('#price-regular-history')).toBeFocused()
  await expect(page.locator('.action-tip__words')).toHaveAttribute('data-word', 'Istorija izmena')

  /* The focus is drawn: an outline of the button's own. */
  expect(await page.locator('#price-regular-history').evaluate((one) => getComputedStyle(one).outlineStyle)).not.toBe('none')
})
