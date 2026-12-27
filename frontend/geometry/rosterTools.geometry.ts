import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, type Page } from '@playwright/test'
import { label, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE ROW OF TOOLS OVER THE TABLE „TAKMIČARI”, ASKED OF CHROME (the owner, 19.12.2026, on production: „Treba li izgled
 * filtera da bude ovako odvratan? Nisi ga tako crtao”; the draft `predlozi/takmicari/feedback.html`: the search,
 * the season and „Import izvoda” in one row, one height, in the style of the fields of the portal; since 25.12.2026 the
 * word of the season stands before its box).
 *
 * 1. **The search, the season, „Filteri”, „Odobri sve” and the import are one height**, 36px, and the ones that share a row stand on one line (one middle).
 * 2. **Each is drawn as a field of the portal**: a border of a control and the surface, never the browser's own grey.
 * 3. **The words in them keep 4.5:1** against the ground they stand on, and the season shows its ring of focus.
 *    **The word „Sezona” stands outside the box of the year.**
 * 4. **The page never scrolls sideways**, at 1280, 768 and 360.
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
  /* The biography that waits on the row of Jovana Radić, so that there is something to review. */
  '/api/verification': [{ ...JSON.parse(readFileSync(join(MOCK, 'verification.json'), 'utf-8')).find((one: { queue: string }) => one.queue === 'profiles'), kind: 'bio', memberNumber: '000019' }],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

const WIDTHS: At[] = [
  { width: 1280, text: 100, height: 800 },
  { width: 768, text: 100, height: 1024 },
  { width: 360, text: 100, height: 800 },
]

const LANGUAGES = [
  { path: '/sr/administracija/takmicari', language: 'sr' },
  { path: '/en/administracija/takmicari', language: 'en' },
] as const

/** The three tools as Chrome draws them: the box, the border, the ground and the contrast of the words. */
async function readTheTools(page: Page) {
  return page.evaluate(() => {
    function rgb(colour: string): number[] {
      return (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
    }

    function luminance(colour: string): number {
      const [r = 0, g = 0, b = 0] = rgb(colour).map((one) => {
        const c = one / 255

        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
      })

      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    function contrast(a: string, b: string): number {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)

      return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05)
    }

    const tools = [
      { name: 'the search', at: document.querySelector('.roster__search input') },
      { name: 'the season', at: document.querySelector('.roster__season select') },
      /* The button „Filteri” of phase 5a, between the season and the import (the draft of phase 5: „Dugme „Filteri” stoji
         gde je i danas, između izbora sezone i „Import izvoda””). */
      { name: 'the filters', at: document.querySelector('.roster-panel__button') },
      /* „Odobri sve” (22.12.2026), beside the filters while something waits that may go into a group. */
      { name: 'the group review', at: document.querySelector('.roster__group-review') },
      /* „Majice” (27.12.2026), before the import. */
      { name: 'the shirts', at: document.querySelector('.roster__shirts') },
      { name: 'the import', at: document.querySelector('.roster__import') },
    ]

    return tools.map(({ name, at }) => {
      if (!(at instanceof HTMLElement)) {
        return { name, found: false, top: 0, middle: 0, height: 0, border: 0, ground: '', words: 0, placeholder: 0 }
      }

      const box = at.getBoundingClientRect()
      const style = getComputedStyle(at)
      const ground = style.backgroundColor
      const placeholder = at instanceof HTMLInputElement ? getComputedStyle(at, '::placeholder').color : style.color

      return {
        name,
        found: true,
        top: box.top,
        middle: box.top + box.height / 2,
        height: box.height,
        border: parseFloat(style.borderTopWidth),
        ground,
        words: contrast(style.color, ground === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.body).backgroundColor : ground),
        placeholder: contrast(placeholder, ground === 'rgba(0, 0, 0, 0)' ? getComputedStyle(document.body).backgroundColor : ground),
      }
    })
  })
}

for (const at of WIDTHS) {
  for (const { path, language } of LANGUAGES) {
    test(`the search, the season and the import are one height on one line, ${language}, at ${label(at)}`, async ({ open }) => {
      const { page, probe } = await open(at, path, 'table.two-lines__table tbody tr', SAMPLE)

      await page.mouse.move(1, 1)

      expect(probe.sideways, 'the page scrolls sideways').toBe(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

      const tools = await readTheTools(page)

      for (const one of tools) {
        expect(one.found, `${one.name} is not drawn`).toBe(true)
        /* `calc(var(--row-control) + var(--space-4))`, 2.25rem at the browser's own text size. */
        expect(Math.abs(one.height - 36), `${one.name} is ${one.height}px tall`).toBeLessThanOrEqual(0.5)
        expect(one.border, `${one.name} has no border of a control`).toBeGreaterThanOrEqual(1)
        expect(one.words, `the words of ${one.name} keep ${one.words.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
        expect(one.placeholder, `the quiet words of ${one.name} keep ${one.placeholder.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
      }

      const [search, season] = tools

      /* The two fields wear the surface of the portal, never the browser's grey (59, 59, 59 in the dark scheme). */
      expect(search?.ground, 'the search is not on the surface of a field').toBe(season?.ground)
      expect(search?.ground).not.toBe('rgb(59, 59, 59)')

      /* The season's own select is opaque: the open list of a see-through select is painted by Chrome on its own light ground
         (review of PR 931, N4), and the options carry the light words of the portal. */
      expect(season?.ground, 'the select of the season is see-through').not.toBe('rgba(0, 0, 0, 0)')

      /* THE WORD OF THE SEASON STANDS BEFORE ITS BOX, NOT IN IT (owner, 25.12.2026: „Sezona u filteru desno treba da izadje
         van dropdown-a”): its right edge is left of the box's left edge, on the same line, and nothing around the two draws a
         border of its own. */
      const word = await page.evaluate(() => {
        const label = document.querySelector('.roster__season')
        const text = label?.querySelector('span')?.getBoundingClientRect()
        const box = label?.querySelector('select')?.getBoundingClientRect()

        if (label === null || text === undefined || box === undefined) {
          return null
        }

        return {
          gap: box.left - text.right,
          middles: Math.abs(box.top + box.height / 2 - (text.top + text.height / 2)),
          border: parseFloat(getComputedStyle(label).borderTopWidth),
        }
      })

      expect(word, 'the word or the box of the season is not drawn').not.toBeNull()
      expect(word?.gap, 'the word of the season stands inside its box').toBeGreaterThanOrEqual(4)
      expect(word?.middles, 'the word of the season is not on the line of its box').toBeLessThanOrEqual(1)
      expect(word?.border, 'a box is drawn around the word of the season').toBe(0)

      /* The tools that share a row stand on one middle. A row is every tool whose box overlaps the box of the row by more
         than half a pixel: keyed on the top, a tool pushed down would start a row of its own and be compared with nothing. */
      const rows: { top: number; bottom: number; middles: number[] }[] = []

      for (const one of [...tools].sort((a, b) => a.top - b.top)) {
        const row = rows.find((each) => Math.min(each.bottom, one.top + one.height) - Math.max(each.top, one.top) > 0.5)

        if (row === undefined) {
          rows.push({ top: one.top, bottom: one.top + one.height, middles: [one.middle] })
        } else {
          row.top = Math.min(row.top, one.top)
          row.bottom = Math.max(row.bottom, one.top + one.height)
          row.middles.push(one.middle)
        }
      }

      for (const row of rows) {
        expect(Math.max(...row.middles) - Math.min(...row.middles), 'two tools of one row stand on two lines').toBeLessThanOrEqual(0.5)
      }

      if (at.width === 1280) {
        expect(rows.length, 'at 1280 the six tools are not one row').toBe(1)

        /* And the operational filters stand on the same middle as the tools beside them. */
        const filters = await page.evaluate(() => {
          const box = document.querySelector('.filter-row__tools > .seg')?.getBoundingClientRect()

          return box === undefined ? -1 : box.top + box.height / 2
        })

        expect(Math.abs(filters - (search?.middle ?? 0)), 'the operational filters stand on another line').toBeLessThanOrEqual(0.5)
      }

      /* THE RING OF FOCUS IS DRAWN AROUND THE BOX OF THE SEASON when the keyboard reaches it. */
      await page.locator('.roster__season select').focus()
      await page.keyboard.press('Shift+Tab')
      await page.keyboard.press('Tab')

      const ring = await page.evaluate(() => {
        const box = document.querySelector('.roster__season select')

        return box === null ? '' : `${getComputedStyle(box).outlineStyle} ${getComputedStyle(box).outlineWidth}`
      })

      expect(ring, 'the season shows no ring of focus').toBe('solid 2px')

      if (PICTURES !== undefined) {
        mkdirSync(PICTURES, { recursive: true })
        await page.screenshot({ path: join(PICTURES, `alati-${language}-${at.width}.png`) })
      }
    })
  }
}
