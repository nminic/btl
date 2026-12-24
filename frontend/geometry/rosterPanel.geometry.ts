import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE PANEL „FILTERI” AND THE SORT OF THE SCREEN „TAKMIČARI”, PHASE 5a, ASKED OF CHROME (owner, 21.12.2026, N1: „panel
 * „Filteri” na računaru je preklop ispod dugmeta preko tabele”; N3: „izabran redosled se vidi strelicom u zaglavlju i
 * čipom „Poređano: …””; the draft `finalno/takmicari-faza5-nacrt-v1.html`, „5a. Telefon (360 px): … panel preko celog
 * ekrana”; the points of 19.12.2026: „Strelica u zaglavlju ne sme da pomeri podredove; nijedan naziv radnje se ne
 * skraćuje i ima bar 8 px rezerve na 1280 px, na srpskom i engleskom”).
 *
 * 1. **On a computer and a tablet the panel hangs under its button over the table**, which does not move, and stays
 *    inside the window; **on a telephone it is the whole window**, and nothing in it runs out sideways.
 * 2. **The row of the choice never makes the page scroll sideways**, at 1280, 768 and 360.
 * 3. **At 1280 the head a table is sorted by keeps its words whole with its arrow and 8px to spare**, every head in turn,
 *    on both languages, and the rows do not move when the arrow comes.
 *
 * A picture of every width is kept beside the report (`BTL_ROSTER_PICTURES`), and only when that folder is named.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

const PICTURES = process.env.BTL_ROSTER_PICTURES

/** Every answer of the sample, under the address it answers (`roster.geometry.ts` is the shape). */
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

const SAMPLE: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

const WIDTHS: At[] = [
  { width: 1280, text: 100, height: 800 },
  { width: 768, text: 100, height: 1024 },
  { width: 360, text: 100, height: 800 },
]

/** Three filters and a sort by a second detail, so the row of the choice is as long as a reader is likely to make it. */
const CHOSEN = '?prikaz=svi&drzava=RS&drzava=HR&viber=da&clanstvo=aktivno&redosled=drzava-obrnuto'

const LANGUAGES = [
  { path: '/sr/administracija/takmicari', language: 'sr' },
  { path: '/en/administracija/takmicari', language: 'en' },
] as const

for (const at of WIDTHS) {
  for (const { path, language } of LANGUAGES) {
    test(`the panel hangs over the table or fills a telephone, and nothing runs out sideways, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, `${path}${CHOSEN}`, 'table.two-lines__table tbody tr', SAMPLE)

      await page.mouse.move(1, 1)
      expect(probe.sideways, 'the page scrolls sideways').toBe(0)

      const tableTop = async () =>
        page.evaluate(() => document.querySelector('table.two-lines__table')?.getBoundingClientRect().top ?? -1)
      const before = await tableTop()

      /* The row of the choice stays inside the content. */
      const chips = await page.evaluate(() => {
        const row = document.querySelector('.roster-choice')

        return row === null ? null : { right: row.getBoundingClientRect().right, wide: row.scrollWidth - row.clientWidth }
      })

      expect(chips, 'the row of the choice is not drawn').not.toBeNull()
      expect(chips?.right ?? Infinity, 'the row of the choice runs past the window').toBeLessThanOrEqual(at.width)
      expect(chips?.wide ?? 1, 'the row of the choice scrolls sideways').toBeLessThanOrEqual(0)

      await page.locator('.roster-panel__button').click()
      await page.locator('.roster-panel__sheet').waitFor()

      const sheet = await page.evaluate(() => {
        const box = document.querySelector('.roster-panel__sheet')

        if (!(box instanceof HTMLElement)) {
          return null
        }

        const rect = box.getBoundingClientRect()

        return {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          wide: box.scrollWidth - box.clientWidth,
          position: getComputedStyle(box).position,
          window: { width: document.documentElement.clientWidth, height: window.innerHeight },
        }
      })

      expect(sheet, 'the panel is not drawn').not.toBeNull()
      expect(sheet?.wide ?? 1, 'something in the panel runs out sideways').toBeLessThanOrEqual(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

      if (at.width === 360) {
        expect(sheet?.position).toBe('fixed')
        expect(Math.abs(sheet?.left ?? 1), 'the panel of a telephone does not start at the edge').toBeLessThanOrEqual(0.5)
        expect(Math.abs(sheet?.top ?? 1)).toBeLessThanOrEqual(0.5)
        expect(Math.abs((sheet?.width ?? 0) - (sheet?.window.width ?? 0)), 'the panel of a telephone is not the width of it').toBeLessThanOrEqual(0.5)
        /* The button at its foot is within the window. */
        const foot = await page.evaluate(() => document.querySelector('.roster-panel__show')?.getBoundingClientRect().bottom ?? Infinity)

        expect(foot).toBeLessThanOrEqual((sheet?.window.height ?? 0) + 0.5)
      } else {
        expect(sheet?.position).toBe('absolute')
        expect(sheet?.left ?? -1, 'the panel runs out of the window at its start').toBeGreaterThanOrEqual(0)
        expect(sheet?.right ?? Infinity, 'the panel runs out of the window at its end').toBeLessThanOrEqual(at.width)
        /* Over the table, which does not move. */
        expect(await tableTop(), 'the panel pushed the table').toBe(before)
      }

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `panel-${language}-${at.width}.png`) })
      }
    })
  }
}

/* THE FOCUS NEVER STANDS ON WHAT THE OPEN PANEL COVERS (V2, WCAG 2.2 2.4.11): Tab from the sheet through the panel and on,
   every control that takes the focus is asked what stands at its centre. On a computer and a tablet the panel shuts when the
   focus leaves it, so what comes after is the page and uncovered; on a telephone the focus does not leave. */
for (const at of WIDTHS) {
  test(`Tab never lands on a control the panel covers, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `${LANGUAGES[0].path}?prikaz=svi`, 'table.two-lines__table tbody tr', SAMPLE)

    await page.locator('.roster-panel__button').click()
    await page.locator('.roster-panel__sheet').waitFor()

    for (let step = 0; step < 90; step += 1) {
      await page.keyboard.press('Tab')

      const where = await page.evaluate(() => {
        const on = document.activeElement
        const sheet = document.querySelector('.roster-panel__sheet')

        if (!(on instanceof HTMLElement) || on === document.body) {
          return { covered: false, inside: false, open: sheet !== null, name: 'body' }
        }

        const rect = on.getBoundingClientRect()
        const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)

        return {
          covered: sheet !== null && !sheet.contains(on) && top !== null && sheet.contains(top),
          inside: sheet !== null && sheet.contains(on),
          open: sheet !== null,
          name: on.textContent?.trim().slice(0, 30) ?? '',
        }
      })

      expect(where.covered, `the focus stands on „${where.name}”, which the panel covers (step ${step})`).toBe(false)

      if (at.width === 360) {
        expect(where.inside, `the focus left the panel of a telephone at „${where.name}” (step ${step})`).toBe(true)
      } else if (!where.open) {
        break
      }
    }

    if (at.width !== 360) {
      expect(await page.locator('.roster-panel__sheet').count(), 'the panel stayed open while the focus went on').toBe(0)
    }
  })
}

/* THE FOCUS DOES NOT FALL ON THE BODY WHEN A CONTROL OF THE PANEL IS SWITCHED OFF OR TAKEN AWAY (VK2-1): „Poništi filtere” is
   switched off by the press that works it and the ✕ of a chosen town goes with the town, and Chrome sends the focus to the
   `body` with a null `relatedTarget`, which left the panel open and Tab walking what it lies over. The focus stays in the panel,
   so Tab goes on in it and nothing it lies over is reached. 12 presses of Tab, by the keyboard and by the mouse. */
for (const at of WIDTHS) {
  for (const how of ['keyboard', 'mouse'] as const) {
    for (const [what, query, control] of [
      ['Poništi filtere', '&drzava=RS', '.roster-panel__foot .roster__action'],
      ['the ✕ of a chosen town', '&mesto=Beograd', '.roster-panel__places button'],
    ] as const) {
      /* On a telephone the filters of a group open on a press and the focus cannot leave the panel at all (`keepTheFocusIn`). */
      if (at.width === 360 && query.startsWith('&mesto')) {
        continue
      }

      test(`Tab after ${what} by the ${how} stays out of what the panel covers, at ${label(at)}`, async ({ open }) => {
        const { page } = await open(at, `${LANGUAGES[0].path}?prikaz=svi${query}`, 'table.two-lines__table tbody tr', SAMPLE)

        await page.locator('.roster-panel__button').click()
        await page.locator('.roster-panel__sheet').waitFor()

        if (how === 'mouse') {
          await page.locator(control).first().click()
        } else {
          await page.locator(control).first().focus()
          await page.keyboard.press('Enter')
        }

        await page.waitForTimeout(100)

        for (let step = 0; step < 12; step += 1) {
          await page.keyboard.press('Tab')

          const where = await page.evaluate(() => {
            const on = document.activeElement
            const sheet = document.querySelector('.roster-panel__sheet')

            if (!(on instanceof HTMLElement) || on === document.body) {
              return { covered: false, name: 'body' }
            }

            const rect = on.getBoundingClientRect()
            const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)

            return {
              covered: sheet !== null && !sheet.contains(on) && top !== null && sheet.contains(top),
              name: on.textContent?.trim().slice(0, 30) ?? '',
            }
          })

          expect(where.covered, `the focus stands on „${where.name}”, which the panel covers (step ${step})`).toBe(false)
        }
      })
    }
  }
}

/* A CARD HAS NO HEADS, SO NOTHING IN THEM IS A STOP OF TAB (review of PR 956, S1; WCAG 2.2, 2.4.7). Asked of the focus
   itself: a button clipped away takes it, and is „visible” to the runner all the same. */
for (const { path, language } of LANGUAGES) {
  for (const at of WIDTHS) {
    test(`the sort button of a head takes the focus where the head is drawn, and nowhere else, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, `${path}?prikaz=svi`, 'table.two-lines__table tbody tr', SAMPLE)
      const taking = await page.locator('th .two-lines__sort').evaluateAll((buttons) =>
        buttons.filter((one) => {
          if (one instanceof HTMLElement) {
            one.focus()
          }

          return document.activeElement === one
        }).length,
      )

      expect(taking).toBe(at.width === 1280 ? 8 : 0)

      /* AND EVERY COLUMN KEEPS A NAME for a reader, off the tree of accessibility and not off the sheet (review of PR
         994, S1): the head of a table is named by its button, and on a card, where there is none, by the word the card
         stands beside each datum. */
      const names = at.width === 1280
        ? await page.locator('th button').evaluateAll((buttons) => buttons.map((one) => one.getAttribute('aria-label') ?? ''))
        : await page.locator('tbody tr').first().locator('.two-lines__label').allTextContents()

      expect(names).toHaveLength(8)

      for (const [column, name] of names.entries()) {
        await expect(page.getByRole('columnheader').nth(column)).toHaveAccessibleName(name)
      }
    })
  }
}

for (const { path, language } of LANGUAGES) {
  const at: At = { width: 1280, text: 100, height: 800 }

  test(`every head sorted keeps its words and its arrow whole with 8px to spare, and the rows stay, ${language}, at ${label(at)}`, async ({ open }) => {
    const { page } = await open(at, `${path}?prikaz=svi`, 'table.two-lines__table tbody tr', SAMPLE)

    await page.mouse.move(1, 1)

    const heads = await page.locator('th .two-lines__sort').count()

    expect(heads, 'not every head sorts').toBe(8)

    /* The height of the head and where every first line of the first row stands inside its row: the row of the choice comes
       over the table once a sort is chosen and moves the whole table down, which is the draft's and not the arrow's. */
    const lines = async () =>
      page.evaluate(() => {
        const head = document.querySelector('table.two-lines__table thead')?.getBoundingClientRect().height ?? -1
        const row = document.querySelector('table.two-lines__table tbody tr:first-child')
        const top = row?.getBoundingClientRect().top ?? 0

        return [
          head,
          ...[...(row?.querySelectorAll('.two-lines__first') ?? [])].map((one) => one.getBoundingClientRect().top - top),
        ]
      })
    const plain = await lines()

    for (let column = 0; column < heads; column += 1) {
      await page.locator('th .two-lines__sort').nth(column).click()
      await expect(page.locator('th').nth(column)).toHaveAttribute('aria-sort', 'ascending')

      const room = await page.evaluate((index) => {
        const th = document.querySelectorAll('th')[index]
        const button = th?.querySelector('.two-lines__sort')

        if (!(th instanceof HTMLElement) || !(button instanceof HTMLElement)) {
          return { words: '', spare: -1, cut: true }
        }

        const inner = th.getBoundingClientRect().right - parseFloat(getComputedStyle(th).paddingRight)

        return {
          words: button.textContent ?? '',
          spare: inner - button.getBoundingClientRect().right,
          cut: th.scrollWidth > th.clientWidth + 0.5,
        }
      }, column)

      expect(room.cut, `„${room.words}” is cut`).toBe(false)
      expect(room.spare, `„${room.words}” leaves ${room.spare.toFixed(1)}px`).toBeGreaterThanOrEqual(8)
      expect(await lines(), 'the head or the first lines moved when the arrow came').toEqual(plain)
    }
  })
}
