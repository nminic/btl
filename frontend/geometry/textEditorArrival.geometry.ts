import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { SLACK, label, notMeasured, settle, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'

/**
 * THE FORM DOES NOT JUMP WHEN THE EDITOR OF A WRITTEN TEXT ARRIVES, ASKED OF CHROME (`components/TextEditor.tsx`: „While
 * it loads, the place it will stand in is held at its height, so the form does not jump when it arrives").
 *
 * <p>Measured before this guard (review of PR 872, `btl-produkt/PENDING.md`): the place held 7rem, the height of the box
 * alone, while the editor is a row of buttons, the box and the line of the count under it, so everything under the editor
 * moved down 67px at 360px and at 1280px and 218px at 360px with 200% text, where the row of buttons wraps. The
 * administrator sees it on every form that opens with an editor in it.
 *
 * <p><b>The editor is held back on purpose, not left to arrive when it happens to.</b> Its code is a chunk of its own
 * (`MarkdownEditor-*.js`, loaded the first time it is drawn), so the case answers that one request only when it has read
 * the form with the place in it, and reads the form again once the editor stands there. A chunk that was never asked for
 * (renamed, or folded into another) leaves no place to read, and the case says it measured nothing rather than passing.
 *
 * <p><b>Two forms, the two that draw the editor</b> (the fields marked `formatted` in `forms/definitions/`): an event,
 * whose description is empty, and a competition, whose terms and prizes are written, so the height that follows the text
 * is asked as well as the height of an empty box. What is read is the top of „Sačuvaj", under every editor of the form,
 * in the page and not in the window, so a focus that scrolls the page on arrival does not count as a jump.
 */

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

/** Every sample answer the portal reads, by the path it is asked at (the shape `adminCircle.geometry.ts` uses). */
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

const ANSWERS: Answers = {
  ...everyAnswer(),
  '/api/frozen-seasons': [],
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
}

type Form = {
  name: string
  /** A screen of the same part of the portal without the editor, opened first so the editor's chunk is still unasked. */
  before: string
  path: string
  ready: string
  /** How many editors the form draws. */
  editors: number
}

const FORMS: Form[] = [
  {
    name: 'the form of an event, its description empty',
    before: '/sr/administracija/dogadjaji',
    path: '/sr/administracija/dogadjaji?izmena=309',
    ready: '.entity-editor',
    editors: 1,
  },
  {
    name: 'the form of a competition, its terms and prizes written',
    before: '/sr/administracija/lige',
    path: '/sr/administracija/lige?izmena=1',
    ready: '.entity-editor',
    editors: 2,
  },
]

/** The telephone at the reader's own text and at 200%, the tablet and the desktop (CLAUDE.md, UI standards). */
const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
]

/** The top of an element in the page, not in the window. */
const topInThePage = (one: Locator): Promise<number> => one.evaluate((element) => element.getBoundingClientRect().top + scrollY)

/** Waits for the page to stop moving: no animation, the fonts in, and two frames after that. */
async function still(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getAnimations().length === 0, undefined, { timeout: 15_000 })
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
}

for (const form of FORMS) {
  for (const at of SCREENS) {
    test(`${form.name}: nothing under the editor moves when it arrives, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, form.before, 'main', ANSWERS)

      let release: () => void = () => undefined
      const held = new Promise<void>((done) => {
        release = done
      })
      let asked = 0

      await page.route('**/assets/MarkdownEditor-*.js', async (route) => {
        asked += 1
        await held
        await route.fallback()
      })

      await page.goto(new URL(form.path, page.url()).href)
      await settle(page, form.ready)

      const places = page.locator('.md-editor--waiting')

      try {
        await places.first().waitFor({ state: 'attached', timeout: 15_000 })
      } catch {
        throw notMeasured(`the form drew no place for the editor while its code was held (${String(asked)} requests held)`)
      }

      await expect(places).toHaveCount(form.editors)
      await still(page)

      const save = page.getByRole('button', { name: 'Sačuvaj', exact: true })
      const waiting = await topInThePage(save)

      release()

      await expect(page.locator('.md-editor__area')).toHaveCount(form.editors, { timeout: 15_000 })
      await expect(places).toHaveCount(0)
      await still(page)

      const arrived = await topInThePage(save)

      test.info().annotations.push({ type: 'jump', description: String(arrived - waiting) })

      expect(Math.abs(arrived - waiting), `„Sačuvaj" moved ${String(arrived - waiting)}px when the editor arrived`).toBeLessThanOrEqual(
        SLACK,
      )
    })
  }
}
