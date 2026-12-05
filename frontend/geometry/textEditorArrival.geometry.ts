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
 *
 * <p><b>And the place is not reached while it stands</b> (`components/TextEditor.tsx`: „a link in the text drawn there is
 * neither seen nor reached"). `aria-hidden` takes the place out of what a screen reader reads but not out of the order of
 * Tab; only `visibility: hidden` (`.md-editor--waiting`, `markdownEditor/MarkdownEditor.css`) does that, and jsdom reads no
 * CSS file, so no case of Vitest can see it go (measured in the review of PR 875: the line deleted, 403 Vitest cases and 150
 * of this file still passed). The case „Tab never stands in the place" of each form below writes a link into the text the editors are handed, holds
 * the editor back, and presses Tab through the page: the focus must go past the place to „Sačuvaj" without ever standing in it.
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

/** A text with a link in it, written into the fields the editors are handed in `WITH_A_LINK`. */
const LINKED_TEXT = 'Prijava ide preko [obrasca](https://example.org/prijava).'

/** The rows of an answer, the one with this `id` carrying `text` (by default `LINKED_TEXT`) in these fields. */
function withTheLinkIn(rows: unknown, id: number, fields: string[], text = LINKED_TEXT): unknown {
  if (!Array.isArray(rows)) {
    throw notMeasured('the sample answer to put a link into is not a list')
  }

  return rows.map((row: unknown) =>
    typeof row === 'object' && row !== null && 'id' in row && row.id === id
      ? { ...row, ...Object.fromEntries(fields.map((field) => [field, text])) }
      : row,
  )
}

/** The same answers, but the event and the competition the forms open carry a link in every text an editor draws. */
const WITH_A_LINK: Answers = {
  ...ANSWERS,
  '/api/events': withTheLinkIn(ANSWERS['/api/events'], 309, ['description']),
  '/api/leagues': withTheLinkIn(ANSWERS['/api/leagues'], 1, ['rules', 'prizes']),
}

/**
 * A text of several blocks (headings, paragraphs, a list and a numbered list), written into the fields the editors are
 * handed in `WITH_A_RICH_TEXT`. The samples above are empty or ONE paragraph, and a place that drew the text as a bare
 * paragraph, not through `Markdown.tsx`, passes on them and jumps 43 to 87px on this one (30 paragraphs: 371px, and
 * 742px at 360px with 200% text; measured in the review of PR 875).
 */
const RICH_TEXT = [
  '## Prijava i startnina',
  '',
  'Prijava se šalje preko obrasca, a startnina se uplaćuje najkasnije sedam dana pre trke. Ko se ne prijavi na vreme, ne može da bude upisan u spisak.',
  '',
  '- prva stavka spiska, dovoljno duga da pređe u drugi red na telefonu',
  '- druga stavka spiska',
  '- treća stavka spiska',
  '',
  '### Raspored',
  '',
  '1. Preuzimanje startnih brojeva',
  '2. Zagrevanje i postrojavanje',
  '3. Start trke',
  '',
  'Poslednji pasus teksta, posle liste, sa **podebljanom** rečju.',
].join('\n')

/** The same answers, but the event and the competition the forms open carry `RICH_TEXT` in every text an editor draws. */
const WITH_A_RICH_TEXT: Answers = {
  ...ANSWERS,
  '/api/events': withTheLinkIn(ANSWERS['/api/events'], 309, ['description'], RICH_TEXT),
  '/api/leagues': withTheLinkIn(ANSWERS['/api/leagues'], 1, ['rules', 'prizes'], RICH_TEXT),
}

/** The texts the arrival is measured with: the samples as they are, and the text of several blocks. */
const TEXTS: { name: string; answers: Answers }[] = [
  { name: 'the sample texts', answers: ANSWERS },
  { name: 'a text of headings, paragraphs and lists', answers: WITH_A_RICH_TEXT },
]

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

/**
 * Opens the form with the editor's code held back, and returns once the places stand in it; `release` lets the code
 * arrive. A chunk that was never asked for leaves no place to read, and that is said as not measured.
 */
async function openWhileHeld(page: Page, form: Form): Promise<{ places: Locator; release: () => void }> {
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

  return { places, release }
}

for (const form of FORMS) {
  for (const at of SCREENS) {
    test(`Tab never stands in the place while it waits, a link in the text: ${form.name}, ${label(at)}`, async ({ open }) => {
      const { page } = await open(at, form.before, 'main', WITH_A_LINK)
      const { places, release } = await openWhileHeld(page, form)

      /* Without a link in each place there is nothing a key could reach, and the walk below would pass on any page. */
      const links = places.getByRole('link', { includeHidden: true })
      const linked = await links.count()

      if (linked !== form.editors) {
        throw notMeasured(`the places hold ${String(linked)} links, not one in each of the ${String(form.editors)} editors`)
      }

      /* Tab from the top of the page to „Sačuvaj", under every editor, noting every stop that is inside a place. */
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }
      })

      const insidePlace: string[] = []
      let reachedSave = false

      for (let press = 0; press < 150 && !reachedSave; press += 1) {
        await page.keyboard.press('Tab')

        const stop = await page.evaluate(() => {
          const on = document.activeElement

          return {
            inPlace: on?.closest('.md-editor--waiting') != null,
            name: on?.textContent?.trim() ?? '',
            save: on instanceof HTMLButtonElement && on.textContent?.trim() === 'Sačuvaj',
          }
        })

        if (stop.inPlace) {
          insidePlace.push(stop.name)
        }

        reachedSave = stop.save
      }

      release()

      if (!reachedSave) {
        throw notMeasured('Tab did not reach „Sačuvaj" in 150 presses, so the walk did not pass the places')
      }

      expect(insidePlace, 'Tab stopped inside a place that is hidden from the reader').toEqual([])
    })

    for (const text of TEXTS) {
      test(`${form.name}, ${text.name}: nothing under the editor moves when it arrives, ${label(at)}`, async ({ open }) => {
        const { page } = await open(at, form.before, 'main', text.answers)
        const { places, release } = await openWhileHeld(page, form)

        const save = page.getByRole('button', { name: 'Sačuvaj', exact: true })
        const waiting = await topInThePage(save)

        release()

        /* THE EDITOR ITSELF, NOT THE PLACE: the place wears the class of the area too (`components/TextEditor.tsx`), so a
           count of `.md-editor__area` is met by the places before anything has arrived (review of PR 875). The editor is
           the `.md-editor` that does not wait, and its area stands in it. */
        await expect(page.locator('.md-editor:not(.md-editor--waiting) .md-editor__area')).toHaveCount(form.editors, {
          timeout: 15_000,
        })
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
}
