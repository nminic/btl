import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { CDPSession, Locator, Page } from '@playwright/test'
import { build } from 'vite'
import { LATER_THAN_THE_SECOND_PRESS, SLACK, label, notMeasured, settle, test } from './support/harness.ts'
import type { At } from './support/harness.ts'
import { oneOf, seeded } from '../src/test/randomText.ts'
import english from '../src/components/markdownEditor/pagesInEnglish.json' with { type: 'json' }
import pages from '../src/test/mock/pages.json' with { type: 'json' }

/**
 * A TABLE AND THE PLACE OF A DRAWING IN THE EDITOR OF THE WRITTEN TEXTS, ASKED OF CHROME (step S2 of the plan for the
 * static pages, 23.12.2026).
 *
 * <p>What is done to a text is held by Vitest (`components/markdownEditor/table.test.ts`, `blocks.test.tsx`). Six things
 * only Chrome answers: that a table wider than a telephone scrolls in its own box and never the page, at the reader's
 * text and at 200%; that every button of the two is whole, in the window and large enough to press; that the window a
 * table is written in fits a telephone, also with its keyboard open; that the keys of a browser, which moves the cursor
 * itself, go where the cases of Vitest say, and the cursor going from the text to a button inside it is not taken for
 * somebody leaving the editor; that a finger that scrolls opens nothing; and what a browser does by itself beside a block
 * that cannot be written in, asked by a keyboard of a telephone that presses no key. The last is where the review of PR 977
 * found words gone that nobody selected, so it is asked of every arrangement of the two and then of anything (its own
 * generator, which selects through the page and not through the editor).
 *
 * <p><b>No screen draws the editor with either yet</b>, so what is measured is a page of its own, `src/test/editorPage.tsx`,
 * built here with the portal's own sheets. The day a screen asks for tables, its form belongs in these cases and the page
 * goes. It is built once for each worker, into the system's folder for passing files, and served inside the browser.
 */

const FRONTEND = fileURLToPath(new URL('..', import.meta.url))
const BUILT = join(tmpdir(), `btl-editor-page-${String(process.pid)}`)
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const TYPES: Readonly<Record<string, string>> = { js: 'text/javascript', css: 'text/css' }

test.beforeAll(async () => {
  await build({
    configFile: false,
    root: FRONTEND,
    logLevel: 'error',
    publicDir: false,
    build: {
      outDir: BUILT,
      emptyOutDir: true,
      cssCodeSplit: false,
      rolldownOptions: {
        input: join(FRONTEND, 'src/test/editorPage.tsx'),
        output: { entryFileNames: 'page.js', chunkFileNames: '[name]-[hash].js', assetFileNames: 'page[extname]' },
      },
    },
  })
})

test.afterAll(() => {
  rmSync(BUILT, { recursive: true, force: true })
})

/** The telephone at the reader's own text and at 200%, the tablet and the desktop (CLAUDE.md, UI standards). */
const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 768, text: 100 },
  { width: 1280, text: 100 },
]

const TABLE = '| Ime | Cena |\n|---|---|\n| prvi | 10 |\n| drugi | 20 |'
const WIDE = [
  `| ${Array.from({ length: 9 }, (_, at) => `Kolona broj ${String(at + 1)}`).join(' | ')} |`,
  `|${'---|'.repeat(9)}`,
  `| ${Array.from({ length: 9 }, (_, at) => `vrednost${String(at + 1)}`).join(' | ')} |`,
].join('\n')
/** As long as the longest table of the written pages, thirty eight rows of four, with its longest cell. */
const LONG = [
  '| Mesto | Bodovi | Opis | Dodatno |',
  '|---|---|---|---|',
  ...Array.from({ length: 37 }, (_, at) => `| ${String(at + 1)}. mesto | ${String(at)} | ${at === 3 ? 'reč '.repeat(78).trim() : 'opis'} | x |`),
].join('\n')
const TEXT = `Uvod\n\n[[gallery]]\n\n${TABLE}\n\nIzmedju\n\n${WIDE}\n\nKraj`

type Open = Parameters<Parameters<typeof test>[2]>[0]['open']

/** The page of the editor, with `text` in both editors. */
async function openEditor(
  open: Open,
  at: At,
  text = TEXT,
  { drawing = 'prices', phone = false } = {},
): Promise<{ page: Page; first: Locator; box: Locator; chrome: CDPSession; draw: (text: string, second?: string) => Promise<void> }> {
  /* The page opened first only lends its server, and is long enough to draw a desktop's scrollbar. */
  const { page } = await open(at, '/sr/pravilnik', 'main h2', { '/api/pages': pages })
  const chrome = await page.context().newCDPSession(page)

  /* The editor asks the browser whether it is one of a telephone, and goes other ways where it is. */
  if (phone) {
    await chrome.send('Network.setUserAgentOverride', { userAgent: ANDROID })
    await chrome.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  }

  await page.route('**/the-editor/**', (route) => {
    const file = new URL(route.request().url()).pathname.replace(/^\/the-editor\//, '')

    return file === ''
      ? route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<!doctype html><html lang="sr"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Uređivač</title><link rel="stylesheet" href="/the-editor/page.css"></head><body><div id="root"></div><script type="module" src="/the-editor/page.js"></script></body></html>',
        })
      : route.fulfill({
          contentType: `${TYPES[file.split('.').at(-1) ?? ''] ?? 'application/octet-stream'}; charset=utf-8`,
          body: readFileSync(join(BUILT, file)),
        })
  })

  /* The same page with another text, which costs a third of a new one. */
  const draw = async (words: string, second = words) => {
    await page.goto(
      new URL(`/the-editor/?drawing=${drawing}&text=${encodeURIComponent(words)}&english=${encodeURIComponent(second)}`, page.url()).href,
    )
    await settle(page, '[data-editor="Engleski"] .ProseMirror')
  }

  await draw(text)

  const first = page.locator('[data-editor="Srpski"]')

  if ((await first.locator(':is(table, .md-editor__drawing)').count()) === 0) {
    throw notMeasured('the page of the editor drew no table and no drawing')
  }

  return { page, first, box: first.locator('.ProseMirror'), chrome, draw }
}

/** What the editor holds, as it is kept. */
const kept = (editor: Locator) => editor.locator('output').textContent()
const timesLeft = (editor: Locator) => editor.getAttribute('data-left')
/** Where the focus is: the name of a button, or the class of the text. */
const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '')

/** Tab, pressed until it comes to `to`, as a writer with no pointer gets there. No case puts the focus anywhere itself: one
 *  that did, after the window of a table, hid that the focus was left on a button inside the text (review of PR 977). */
async function tabTo(page: Page, to: Locator, key = 'Tab'): Promise<void> {
  for (let pressed = 0; pressed < 60; pressed += 1) {
    await page.keyboard.press(key)

    if (await to.evaluate((element) => element === document.activeElement)) {
      return
    }
  }

  throw notMeasured(`${key} never came to it`)
}

/** The words of the drawing's place, each line of them inside its box and inside the window. */
async function wholeIn(editor: Locator, sentence: string): Promise<void> {
  const words = editor.locator('.md-editor__drawing-words')

  await expect(words).toHaveText(sentence)

  const out = await words.evaluate((element) => {
    const range = document.createRange()
    const box = element.closest('.md-editor__drawing')?.getBoundingClientRect() ?? new DOMRect()

    range.selectNodeContents(element)

    return [...range.getClientRects()].filter(
      (line) => line.left < box.left || line.right > Math.min(box.right, innerWidth) || line.bottom > box.bottom || line.top < box.top,
    ).length
  })

  expect(out, 'a line of the sentence is outside its box').toBe(0)
}

for (const at of SCREENS) {
  test(`a wide table scrolls in its own box, and every button is whole and can be pressed, ${label(at)}`, async ({ open }) => {
    const { page, first } = await openEditor(open, at)

    const seen = await page.evaluate(() => {
      const root = document.documentElement
      const boxes = [...document.querySelectorAll('[data-editor="Srpski"] .table-scroll')]
      const buttons = [...document.querySelectorAll('[data-editor="Srpski"] :is(.md-editor__table, .md-editor__drawing) button')]

      return {
        sideways: root.scrollWidth - root.clientWidth,
        inner: innerWidth,
        arrows: buttons.filter((one) => one.closest('.md-editor__drawing') !== null).map((one) => one.getBoundingClientRect().top),
        scrolls: boxes.map((box) => box.scrollWidth - box.clientWidth),
        buttons: buttons.map((one) => {
          const { left, right, width, height } = one.getBoundingClientRect()

          return { left, right, width, height, cut: one.scrollWidth - one.clientWidth }
        }),
      }
    })

    expect(seen.inner, 'the page is wider than the telephone').toBe(at.width)
    expect(seen.sideways, 'the page scrolls sideways').toBeLessThanOrEqual(0)
    expect(seen.scrolls).toHaveLength(2)
    expect(seen.scrolls[1] ?? 0, 'the wide table does not scroll in its box').toBeGreaterThan(at.width >= 1280 ? -1 : 0)
    /* Three for each table and two for the drawing. */
    expect(seen.buttons).toHaveLength(8)
    expect(new Set(seen.arrows).size, 'the two arrows of a drawing are apart').toBe(1)

    for (const one of seen.buttons) {
      expect(one.left).toBeGreaterThanOrEqual(-SLACK)
      expect(one.right).toBeLessThanOrEqual(at.width + SLACK)
      expect(one.cut, 'the words of a button are cut').toBeLessThanOrEqual(0)
      /* WCAG 2.2 SC 2.5.8, 24 by 24, met with room to spare at every size of text. */
      expect(Math.min(one.width, one.height)).toBeGreaterThanOrEqual(32)
    }

    /* The sentence in the place of the drawing, whole inside its box. The longer of the two is this one, and the other
       is asked at the end, on a page of its own. */
    await wholeIn(first, 'Ovde portal prikazuje cenovnik članarine. Možeš da pomeriš ovaj deo, ali ne i da ga obrišeš.')

    const ducats = await openEditor(open, at, TEXT, { drawing: 'ducats' })

    await wholeIn(ducats.first, 'Ovde portal prikazuje dukate. Možeš da pomeriš ovaj deo, ali ne i da ga obrišeš.')
  })

  test(`the empty line beside a table or a drawing is no hole in the text, and a line like any other once it is written in, ${label(at)}`, async ({
    open,
  }) => {
    const { page, box } = await openEditor(open, at, `${TABLE}\n\n[[gallery]]\n\n${TABLE}\n\nKraj`)
    const lines = () =>
      box.evaluate((root) =>
        [...root.querySelectorAll(':scope > p')].map((line) => {
          const { top, bottom, height } = line.getBoundingClientRect()

          return {
            height: height / parseFloat(getComputedStyle(document.documentElement).fontSize),
            under: (line.nextElementSibling?.getBoundingClientRect().top ?? bottom) - bottom,
            over: top - (line.previousElementSibling ?? root).getBoundingClientRect()[line.previousElementSibling === null ? 'top' : 'bottom'],
          }
        }),
      )
    const [before, between, second, words, ...more] = await lines()

    expect(more).toEqual([])

    /* Three quarters of a letter high, and nothing between it and the block under it. */
    for (const line of [before, between, second]) {
      expect(line?.height).toBeCloseTo(0.75, 1)
      expect(Math.abs(line?.under ?? NaN)).toBeLessThanOrEqual(SLACK)
      expect(line?.over ?? NaN).toBeLessThanOrEqual(at.text === 200 ? 26 : 13)
    }

    await box.locator(':scope > p').nth(1).click()
    await page.keyboard.type('nov')
    expect((await lines())[1]?.height).toBeCloseTo(words?.height ?? NaN, 1)
  })

  test(`every row of buttons of a narrow editor stays inside it, ${label(at)}`, async ({ open }) => {
    const { page } = await openEditor(open, at)

    /* As narrow as the screen of the static pages leaves it on a telephone, among the boxes it stands in there. */
    await page.addStyleTag({ content: '[data-editor] { inline-size: 200px }' })

    const seen = await page.evaluate(() => {
      const editor = document.querySelector('[data-editor="Srpski"]')
      const box = editor?.getBoundingClientRect() ?? new DOMRect()

      return {
        width: box.width,
        buttons: [...(editor?.querySelectorAll('button') ?? [])].map((one) => {
          const { left, right, width, height } = one.getBoundingClientRect()

          return { name: one.textContent || one.title, out: Math.max(box.left - left, right - box.right), cut: one.scrollWidth - one.clientWidth, least: Math.min(width, height) }
        }),
      }
    })

    expect(seen.width).toBe(200)
    /* The bar, three for each of the two tables, and two for the drawing. */
    expect(seen.buttons.length).toBeGreaterThan(8)
    expect(seen.buttons.filter(({ out }) => out > SLACK), 'a button is out of the editor').toEqual([])
    expect(seen.buttons.filter(({ cut }) => cut > 0), 'the words of a button are cut').toEqual([])
    expect(seen.buttons.filter(({ least }) => least < 32), 'a button is too small').toEqual([])
  })

  test(`the window of a table is whole, scrolls only down, and keeps its answers in sight over a keyboard, ${label(at)}`, async ({ open }) => {
    const { page, first } = await openEditor(open, at, `Uvod\n\n${LONG}\n\nKraj`, { phone: at.width === 360 })
    const sheet = page.getByRole('dialog', { name: 'Tabela u tekstu' })

    await first.locator('td').last().click()
    await expect(sheet.getByRole('textbox', { name: 'Red 38, kolona 4' })).toBeFocused()

    /* What is left of a telephone when its keyboard comes up, which it does once a field has the focus. */
    if (at.width === 360) {
      await page.setViewportSize({ width: 360, height: 330 })
    }

    /* Room for a word at the size of the text: beside its crosses a field of a telephone at 200% holds two letters. */
    const room = at.text === 200 ? 180 : 112
    const seen = () =>
      page.evaluate((word) => {
        const box = (element: Element | null | undefined) => element?.getBoundingClientRect() ?? new DOMRect()
        const prompt = document.querySelector('.prompt')
        const all = [...document.querySelectorAll('.prompt__sheet :is(textarea, button)')]

        return {
          sideways: Math.max(...[prompt, document.documentElement].map((one) => (one?.scrollWidth ?? 0) - (one?.clientWidth ?? 0))),
          field: box(document.activeElement),
          answers: box(document.querySelector('.prompt__answers')),
          sticks: getComputedStyle(document.querySelector('.prompt__answers') ?? document.body).position === 'sticky',
          outside: all.filter((one) => box(one).left < 0 || box(one).right > innerWidth).length,
          cut: all.filter((one) => one.scrollWidth > one.clientWidth).map((one) => `${one.id || (one.textContent ?? '')} ${String(one.scrollWidth)}/${String(one.clientWidth)}`),
          narrow: all.filter((one) => box(one).width < (one.matches('textarea') ? word : 32) || box(one).height < 32).length,
          fields: document.querySelectorAll('.prompt__sheet textarea').length,
          inner: innerHeight,
        }
      }, room)

    await page.keyboard.type('Z')

    const now = await seen()

    expect(now.fields).toBe(38 * 4)
    expect(now.sideways, 'the window scrolls sideways').toBeLessThanOrEqual(0)
    expect(now.outside, 'a field or a button is outside the window').toBe(0)
    expect(now.cut, 'the words of a field or a button are cut').toEqual([])
    expect(now.narrow, 'a field is too narrow to write in, or a button to press').toBe(0)

    /* What each cross deletes is seen without its name: the one of a column stands over its field and in the middle of
       it, the one of a row past the end of its fields or under them, and no two of them stand beside each other. */
    const crosses = await sheet.evaluate((one) => {
      const of = (selector: string) => [...one.querySelectorAll(selector)].map((each) => each.getBoundingClientRect())
      const fields = of('.md-editor__row:first-of-type textarea')

      return { fields, columns: of('.md-editor__span--column button'), rows: of('.md-editor__row:first-of-type .md-editor__span--row button') }
    })
    const end = crosses.rows[0] ?? new DOMRect()

    expect(crosses.columns).toHaveLength(4)
    expect(crosses.rows).toHaveLength(1)

    for (const [column, cross] of crosses.columns.entries()) {
      const head = crosses.fields[column] ?? new DOMRect()

      expect(cross.bottom, 'a cross of a column is not over its field').toBeLessThanOrEqual(head.top + SLACK)
      expect(Math.abs((cross.left + cross.right - head.left - head.right) / 2), 'nor in the middle of it').toBeLessThanOrEqual(1)
      expect(end.left >= head.right || end.top >= head.bottom, 'the cross of the row is among its fields').toBe(true)
      expect(Math.max(end.left - cross.right, end.top - cross.bottom), 'two crosses stand beside each other').toBeGreaterThanOrEqual(24)
    }

    /* The field that is written in is in sight and not behind the answers, which stay at the bottom edge unless the
       text is so large that they would take half of what is left. */
    expect(now.sticks).toBe(!(at.width === 360 && at.text === 200))
    expect(now.field.top).toBeGreaterThanOrEqual(-SLACK)
    /* Its middle, where the line that is written stands: a browser brings the cursor into sight, not the edge. */
    expect((now.field.top + now.field.bottom) / 2).toBeLessThanOrEqual((now.sticks ? now.answers.top : now.inner) + SLACK)

    if (now.sticks) {
      expect(now.answers.bottom).toBeLessThanOrEqual(now.inner + SLACK)
    }

    /* From the other end too: the first field, reached by scrolling, with the answers where they were. */
    await tabTo(page, sheet.getByRole('textbox', { name: 'Red 1, kolona 1' }))

    const top = await seen()

    expect(top.field.top).toBeGreaterThanOrEqual(-SLACK)
    expect((top.field.top + top.field.bottom) / 2).toBeLessThanOrEqual((top.sticks ? top.answers.top : top.inner) + SLACK)

    /* The two questions over it, whole as well. */
    for (const [press, title] of [['Obriši tabelu', 'Obriši tabelu?'], ['Otkaži', 'Odbaciti izmene u tabeli?']] as const) {
      await sheet.getByRole('button', { name: press }).click()

      const asked = page.getByRole('dialog', { name: title })
      const wide = await asked.evaluate((one) => ({ cut: one.scrollWidth - one.clientWidth, right: one.getBoundingClientRect().right }))

      expect(wide.cut).toBeLessThanOrEqual(0)
      expect(wide.right).toBeLessThanOrEqual(at.width)
      await page.keyboard.press('Escape')
      await expect(asked).toHaveCount(0)
    }

    await sheet.getByRole('button', { name: 'Upiši u tekst' }).click()

    await expect(sheet).toHaveCount(0)
    expect(await kept(first)).toBe(`Uvod\n\n${LONG.replace(/x \|$/, 'xZ |')}\n\nKraj`)
  })

  test(`the keys of a browser open the window of a table, write in it and go back to the text, ${label(at)}`, async ({ open }) => {
    const { page, first, box } = await openEditor(open, at, `Uvod\n\n${TABLE}\n\nKraj`)
    const sheet = page.getByRole('dialog', { name: 'Tabela u tekstu' })

    /* From the words above, over the table and out to the words under it: nothing is written and nothing is lost. */
    await box.getByText('Uvod').click()
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowDown')
    await expect(first.locator('.md-editor__table')).toHaveClass(/ProseMirror-selectednode/)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.type('1')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('End')
    await page.keyboard.type('2')
    expect(await kept(first)).toBe(`Uvod2\n\n${TABLE}\n\n1Kraj`)

    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(sheet).toBeVisible()
    /* In the order the window is seen: the cross over the first column, then its field. */
    await page.keyboard.press('Tab')
    expect(await focused(page)).toBe('Obriši kolonu 1')
    await page.keyboard.press('Tab')
    expect(await focused(page)).toBe('Red 1, kolona 1')
    await page.keyboard.press('End')
    await page.keyboard.type('3')
    await page.keyboard.press('Enter')
    await page.keyboard.type('4')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Shift+Tab')
    expect(await focused(page)).toBe('Obriši kolonu 1')

    /* Round the window backwards: before the first thing in it stand its two answers. */
    await page.keyboard.press('Shift+Tab')
    expect(await focused(page)).toBe('Otkaži')
    await page.keyboard.press('Shift+Tab')
    expect(await focused(page)).toBe('Upiši u tekst')
    await page.keyboard.press('Enter')

    await expect(sheet).toHaveCount(0)
    expect(await kept(first)).toBe(`Uvod2\n\n${TABLE.replace('Ime', 'Ime3').replace('prvi', 'prvi4')}\n\n1Kraj`)
    await expect(box).toBeFocused()
    expect(await timesLeft(first), 'the way to the window and back was taken for leaving the text').toBe('0')

    /* Out of the text to the button of the table inside it, and out of the editor to the one after. */
    await page.keyboard.press('Tab')
    expect(await focused(page)).toBe('Izmeni tabelu')
    await page.keyboard.press('Tab')
    expect(await focused(page)).toBe('Pomeri gore')
    await page.keyboard.press('Tab')
    expect(await focused(page)).toBe('Pomeri dole')
    expect(await timesLeft(first)).toBe('0')
    await page.keyboard.press('Tab')
    expect(await focused(page)).toBe('Podebljano')
    expect(await timesLeft(first)).toBe('1')
  })

  test(`the place of a drawing moves with the keyboard and stays through every way of deleting, ${label(at)}`, async ({ open }) => {
    const { page, first, box } = await openEditor(open, at, `Uvod\n\nDrugi\n\n[[gallery]]\n\n${TABLE}\n\nKraj`)
    const up = first.locator('.md-editor__drawing').getByRole('button', { name: 'Pomeri gore' })
    const down = first.locator('.md-editor__drawing').getByRole('button', { name: 'Pomeri dole' })

    await tabTo(page, up)
    await page.keyboard.press('Enter')

    expect(await kept(first)).toMatch(/^Uvod\n\n\[\[gallery\]\]\n\nDrugi/)
    await expect(up).toBeFocused()

    await page.keyboard.press('Space')

    expect(await kept(first)).toMatch(/^\[\[gallery\]\]\n\nUvod\n\nDrugi/)
    await expect(up).toBeFocused()
    await expect(up).toHaveAttribute('aria-disabled', 'true')

    await tabTo(page, down)

    for (const _ of [1, 2, 3, 4]) {
      await page.keyboard.press('Enter')
    }

    expect(await kept(first)).toMatch(/Kraj\n\n\[\[gallery\]\]$/)
    expect(await timesLeft(first)).toBe('0')

    await box.getByText('Kraj').click()
    await page.keyboard.press('End')

    for (const key of ['Delete', 'Delete', 'Control+a', 'Backspace', 'Backspace', 'Delete', 'Control+a', 'Delete']) {
      await page.keyboard.press(key)
      expect(await kept(first), key).toContain('[[gallery]]')
    }

    expect(await kept(first)).toBe('[[gallery]]')

    await page.keyboard.press('Control+a')
    await page.keyboard.type('Novo')

    expect(await kept(first)).toContain('Novo')
    expect(await kept(first)).toContain('[[gallery]]')
  })
}

/** Whatever a keyboard of a telephone does with no key pressed, and the same asked by a key. */
type Hand = { page: Page; chrome: CDPSession }
const pressedAs229 = (command: string) => async ({ chrome }: Hand) => {
  await chrome.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 229, key: 'Unidentified', commands: [command] })
  await chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 229, key: 'Unidentified' })
}
const DELETES: Record<string, { back: boolean; act: (hand: Hand) => Promise<void> }> = {
  Backspace: { back: true, act: ({ page }) => page.keyboard.press('Backspace') },
  Delete: { back: false, act: ({ page }) => page.keyboard.press('Delete') },
  'Control+Backspace': { back: true, act: ({ page }) => page.keyboard.press('Control+Backspace') },
  'Control+Delete': { back: false, act: ({ page }) => page.keyboard.press('Control+Delete') },
  'a letter back with no key': { back: true, act: pressedAs229('deleteBackward') },
  'a letter on with no key': { back: false, act: pressedAs229('deleteForward') },
  'a word back with no key': { back: true, act: pressedAs229('deleteWordBackward') },
}
const WRITES: Record<string, (hand: Hand) => Promise<void>> = {
  keys: ({ page }) => page.keyboard.type('nov'),
  'a finished word': async ({ chrome }) => {
    await chrome.send('Input.insertText', { text: 'nov' })
  },
  'a word put together': async ({ page, chrome }) => {
    for (const text of ['n', 'no', 'nov']) {
      await chrome.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length })
      await page.waitForTimeout(20)
    }

    await chrome.send('Input.insertText', { text: 'nov' })
  },
}

/** What a browser holds as selected, from one place of the words of the text to another, told the way a finger or a mouse
 *  leaves it: to the page, and not to the editor. The places are counted among the words that are shown.
 *
 *  The one place of these cases that gives the focus itself: a hand cannot select all that a browser can hold (a table from
 *  its first cell to its last), and what is held has the focus with it. */
async function hold(page: Page, from: readonly [string, number], to: readonly [string, number] = from): Promise<void> {
  await page.evaluate(
    ([one, other]) => {
      const root = document.querySelector<HTMLElement>('[data-editor="Srpski"] .ProseMirror')
      const place = ([words, offset]: readonly [string, number]) => {
        const walker = document.createTreeWalker(root ?? document.body, NodeFilter.SHOW_TEXT)
        let node = walker.nextNode()

        while (node !== null && node.textContent !== words) {
          node = walker.nextNode()
        }

        if (node === null) {
          throw new Error(`no words ${words}`)
        }

        return [node, offset < 0 ? words.length : offset] as const
      }

      root?.focus()
      getSelection()?.setBaseAndExtent(...place(one), ...place(other))
    },
    [from, to] as const,
  )
  /* The editor hears of it from the browser, a moment later. No hand is faster. */
  await page.waitForTimeout(60)
}

test('a table or a drawing beside the cursor or selected: no key and no telephone changes a word nobody selected', async ({ open }) => {
  test.setTimeout(240_000)

  const OTHER = '| Klub |\n|---|\n| Drugi |'
  const { page, first, chrome } = await openEditor(open, { width: 360, text: 100 }, `Uvod\n\n${TABLE}`, { phone: true })
  const base = page.url().split('?')[0] ?? ''
  const start = async (text: string) => {
    await page.goto(`${base}?drawing=prices&text=${encodeURIComponent(text)}`)
    await settle(page, '[data-editor="Engleski"] .ProseMirror')
    await tabTo(page, first.locator('.ProseMirror'))
    /* The editor takes a cursor at the very start, in its first moments, for one the browser put there itself. */
    await page.waitForTimeout(220)
  }
  const hand = { page, chrome }
  const found: string[] = []
  const expects = async (what: string, wanted: string) => {
    await page.waitForTimeout(90)

    const now = await kept(first)

    if (now !== wanted) {
      found.push(`${what}: ${JSON.stringify(now)} and not ${JSON.stringify(wanted)}`)
    }
  }

  for (const around of [
    [`Iznad teksta\n\n`, `\n\nIspod teksta`],
    [``, `\n\nIspod teksta`],
    [`Iznad teksta\n\n`, ``],
    [`Iznad teksta\n\n${OTHER}\n\n`, `\n\nIspod teksta`],
    [`- prva\n- Iznad teksta\n\n`, `\n\n1. Ispod teksta\n2. druga`],
  ] as const) {
    const [before, after] = around
    const text = `${before}${TABLE}${after}`

    for (const [name, { back, act }] of Object.entries(DELETES)) {
      /* The table selected by a browser that holds the whole of its words: it goes, and it alone. */
      await start(text)
      await hold(page, ['Ime', 0], ['20', -1])
      await act(hand)
      await expects(`${name} over the table of ${JSON.stringify(text)}`, `${before}${after}`.replace(/\n{4}/, '\n\n').replace(/^\n\n|\n\n$/g, ''))

      /* The cursor beside it: the first press changes nothing. */
      const beside = back ? after : before

      if (beside !== '' && !(before.includes(OTHER) && !back)) {
        await start(text)
        await hold(page, back ? ['Ispod teksta', 0] : ['Iznad teksta', -1])
        await act(hand)
        await expects(`${name} beside the table of ${JSON.stringify(text)}`, text)
      }
    }

    for (const [name, act] of Object.entries(WRITES)) {
      await start(text)
      await hold(page, ['Ime', 0], ['20', -1])
      await act(hand)
      await expects(`${name} over the table of ${JSON.stringify(text)}`, `${before}${TABLE}\n\nnov${after}`)
    }
  }

  for (const text of ['Iznad teksta\n\n[[gallery]]\n\nIspod teksta', `[[gallery]]\n\nIspod teksta`, `Iznad teksta\n\n[[gallery]]\n\n${TABLE}\n\nIspod teksta`]) {
    for (const [name, { back, act }] of Object.entries(DELETES)) {
      for (const [words, offset] of [['Ispod teksta', 0], ['Iznad teksta', -1]] as const) {
        if (!text.includes(words) || back !== (offset === 0)) {
          continue
        }

        await start(text)
        await hold(page, [words, offset])
        await act(hand)
        await expects(`${name} beside ${words} in ${JSON.stringify(text)}`, text)
      }
    }
  }

  /* From the words above to the words under, with the table between: what is selected goes and the rest stays. */
  for (const [name, { act }] of Object.entries(DELETES)) {
    await start(`Iznad teksta\n\n${TABLE}\n\nIspod teksta`)
    await hold(page, ['Iznad teksta', 6], ['Ispod teksta', 6])
    await act(hand)
    await expects(`${name} from words to words`, 'Iznad teksta')

    /* And from a cell to the words outside it, which a browser can hold though no hand can select it: the words go, and
       the table, of which nothing is shown as selected, stays. */
    await start(`Iznad teksta\n\n${TABLE}\n\nIspod teksta`)
    await hold(page, ['10', 0], ['Ispod teksta', 6])
    await act(hand)
    await expects(`${name} from a cell to words`, `Iznad teksta\n\n${TABLE}\n\nteksta`)
  }

  expect(found).toEqual([])
})

test('anything a hand or a telephone does over anything a browser holds changes no word that was not selected', async ({ open }) => {
  test.setTimeout(240_000)

  const { page, first, chrome } = await openEditor(open, { width: 360, text: 100 }, TEXT, { phone: true })
  const base = page.url().split('?')[0] ?? ''
  const found: string[] = []
  const acts = [...Object.entries(DELETES).map(([name, { act }]) => [name, act] as const), ...Object.entries(WRITES), ['a cut', ({ page: on }: Hand) => on.keyboard.press('Control+x')] as const]
  let done = 0

  for (let seed = 1; seed <= 30 && found.length === 0; seed += 1) {
    const random = seeded(seed * 104729)
    const some = (many: number) => Math.floor(random() * many)
    /* Every letter of the text once, so where each of them is afterwards is a question with one answer. */
    let next = 0x4e00
    const word = () => Array.from({ length: 1 + some(4) }, () => String.fromCharCode((next += 1))).join('')
    const cells = 1 + some(3)
    const row = () => `| ${Array.from({ length: cells }, word).join(' | ')} |`
    const kinds = [
      () => [row(), `|${'---|'.repeat(cells)}`, row(), row()].join('\n'),
      () => `${word()} ${word()}`,
      () => `## ${word()}`,
      () => `- ${word()}\n- ${word()}`,
      () => `1. ${word()}\n2. ${word()}`,
    ]
    const blocks = Array.from({ length: 2 + some(4) }, () => oneOf(random, kinds)()).toSpliced(some(3), 0, oneOf(random, kinds.slice(0, 1))())

    if (random() < 0.5) {
      blocks.splice(some(blocks.length), 0, '[[gallery]]')
    }

    /* Words at the end: over a table with none on either side Chrome puts no word together, and says so nowhere. */
    blocks.push(word())
    await page.goto(`${base}?drawing=prices&text=${encodeURIComponent(blocks.join('\n\n'))}`)
    await settle(page, '[data-editor="Engleski"] .ProseMirror')
    await tabTo(page, first.locator('.ProseMirror'))
    await page.waitForTimeout(220)

    const story = [blocks.join('\n\n')]

    for (let step = 0; step < 5; step += 1) {
      const before = (await kept(first)) ?? ''
      const [kind, one, other, place] = [random(), random(), random(), random()]
      const held = await page.evaluate(
        ([what, a, b, c]) => {
          const letters = /[一-龥]/
          const root = document.querySelector('[data-editor="Srpski"] .ProseMirror') ?? document.body
          const all: Text[] = []
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)

          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            if (node instanceof Text && letters.test(node.data)) {
              all.push(node)
            }
          }

          const tables = [...root.querySelectorAll('table')]
          const words = all.filter((node) => node.parentElement?.closest('table') === null)
          const pick = <T,>(list: T[], where: number) => list[Math.floor(where * list.length)]
          const table = pick(tables, a)
          const inside = all.filter((node) => table?.contains(node) === true)
          const selection = getSelection()
          const [start, end] = what < 0.35 ? [inside[0], inside.at(-1)] : [pick(words, a), what < 0.6 ? pick(words, a) : pick(words, b)]

          if (start === undefined || end === undefined || selection === null) {
            return null
          }

          const edge = c < 0.5 ? 0 : start.data.length

          selection.setBaseAndExtent(start, what < 0.35 ? 0 : edge, end, what < 0.35 ? end.data.length : what < 0.6 ? edge : c < 0.25 ? end.data.length : 0)

          const range = selection.getRangeAt(0)

          return {
            empty: selection.isCollapsed,
            letters: all.flatMap((node) =>
              [...node.data].filter((letter, at) => letters.test(letter) && range.comparePoint(node, at) >= 0 && range.comparePoint(node, at + 1) <= 0 && range.comparePoint(node, at) === 0 && range.comparePoint(node, at + 1) === 0),
            ),
          }
        },
        [kind, one, other, place] as const,
      )

      if (held === null) {
        break
      }

      await page.waitForTimeout(70)

      const [name, act] = oneOf(random, acts)

      await act({ page, chrome })
      await page.waitForTimeout(110)
      done += 1

      const after = (await kept(first)) ?? ''
      const of = (text: string): string[] => text.match(/[一-龥]/g) ?? []
      const lost = of(before).filter((letter) => !after.includes(letter) && !held.letters.includes(letter))
      const deletes = held.empty && name in DELETES
      const inTables = of(before.split('\n').filter((line) => line.startsWith('|')).join(''))
      const wrong = [
        of(after).length !== new Set(of(after)).size && 'a word is there twice',
        before.includes('[[gallery]]') && !after.includes('[[gallery]]') && 'the drawing is gone',
        lost.some((letter) => inTables.includes(letter)) && 'a table nobody selected is gone',
        /* With nothing selected a key that deletes takes the letter or the word beside the cursor, and no more. */
        lost.length > (deletes ? 4 : 0) && 'words nobody selected are gone',
        of(after).join('') !== of(before).filter((letter) => after.includes(letter)).join('') && 'words changed places',
        name in WRITES && !after.includes('nov') && 'what was written is not there',
      ].filter((one) => one !== false)

      story.push(`${name} over ${held.empty ? 'the cursor' : held.letters.join('')}`)

      if (wrong.length > 0) {
        found.push(`${wrong.join(', ')} (seed ${String(seed)})\n${story.join('\n')}\n${after}`)
        break
      }
    }
  }

  expect(found).toEqual([])
  expect(done, 'nothing was done').toBeGreaterThan(80)
})

/**
 * A finger put down, drawn to another place where one is asked, and lifted. **A drawn finger rests before it is lifted**,
 * so the browser flicks nothing: a finger lifted while it still moves leaves the page going on for a second and more, and
 * a tap that comes meanwhile only stops it and is no click. Seen on 26.12.2026 in CI, where the last tap of the case
 * below opened no field.
 */
async function drawFinger(chrome: CDPSession, from: readonly [number, number], to = from): Promise<void> {
  const at = (part: number) => [{ x: from[0] + (to[0] - from[0]) * part, y: from[1] + (to[1] - from[1]) * part }]

  await chrome.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })

  for (const part of to === from ? [] : [0.1, 0.2, 0.4, 0.6, 0.8, 1]) {
    await chrome.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(part) })
  }

  if (to !== from) {
    /* Longer than the 40 ms after which Chrome takes a finger for stopped; a slow machine only makes it longer, and the
       finger has moved, so no press is made of its resting. */
    await new Promise((done) => setTimeout(done, 100))
    await chrome.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(1) })
  }

  await chrome.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

test('a finger that scrolls over a table opens nothing, and one that taps a cell opens its field', async ({ open }) => {
  const { page, first, chrome } = await openEditor(open, { width: 360, text: 100 }, `Uvod\n\n${WIDE}\n\n${LONG}`, { phone: true })
  const cell = first.locator('td', { hasText: '9. mesto' }).first()
  const dialog = page.getByRole('dialog')

  await cell.scrollIntoViewIfNeeded()

  const box = (await cell.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  const [x, y] = [box.x + 20, box.y + box.height / 2]
  const was = await page.evaluate(() => scrollY)

  await drawFinger(chrome, [x, y], [x, y - 200])
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(was + 50)
  await page.waitForTimeout(350)
  await expect(dialog).toHaveCount(0)

  /* Sideways, over the table that scrolls in its own box. */
  const wide = first.locator('.table-scroll').first()

  await wide.scrollIntoViewIfNeeded()

  const across = (await wide.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }

  const [right, middle] = [across.x + across.width - 30, across.y + across.height / 2]

  await drawFinger(chrome, [right, middle], [right - 150, middle])
  await expect.poll(() => wide.evaluate((one) => one.scrollLeft)).toBeGreaterThan(50)
  await page.waitForTimeout(350)
  await expect(dialog).toHaveCount(0)

  await cell.scrollIntoViewIfNeeded()

  const now = (await cell.boundingBox()) ?? box

  await drawFinger(chrome, [now.x + 20, now.y + now.height / 2])
  await expect(page.getByRole('textbox', { name: 'Red 10, kolona 1' })).toBeFocused()
})

for (const at of SCREENS) {
  test(`a second press at once where the window of a table was opened answers no button of it, later it does, ${label(at)}`, async ({ open }) => {
    /* The rule is the window's own (`Prompt`), asked here and not with the other windows of the portal
       (`promptSecondPress.geometry.ts`) as long as no screen draws this one. */
    const lines = Array.from({ length: 40 }, (_, line) => `Pasus ${String(line)}`).join('\n\n')
    const { page, first } = await openEditor(open, at, `${lines}\n\n${TABLE}\n\n${lines}`)
    const sheet = page.getByRole('dialog', { name: 'Tabela u tekstu' })
    const edit = first.getByRole('button', { name: 'Izmeni tabelu' })
    const middle = (one: Locator) =>
      one.evaluate((element) => {
        const box = element.getBoundingClientRect()

        return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, left: box.left, right: box.right }
      })

    await edit.click()
    await expect(sheet).toBeVisible()

    const targets = await Promise.all(
      ['Upiši u tekst', 'Otkaži'].map(async (name) => ({ name, at: await middle(sheet.getByRole('button', { name })) })),
    )
    const reached: string[] = []

    await page.keyboard.press('Escape')

    for (const target of targets) {
      const from = await middle(edit)

      if (from.x <= target.at.left + 2 || from.x >= target.at.right - 2) {
        continue
      }

      await page.evaluate((by) => window.scrollBy(0, by), from.y - target.at.y)
      await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)

      const { x, y } = await middle(edit)

      await page.mouse.click(x, y)
      await expect(sheet).toBeVisible()
      await page.mouse.click(x, y)
      await page.waitForTimeout(100)
      await expect(sheet, `a second press on „${target.name}" put the window away`).toBeVisible()

      /* And the same press later is an answer, so the first did stand on that button. */
      await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
      await page.mouse.click(x, y)
      await expect(sheet).toHaveCount(0)
      reached.push(target.name)
    }

    expect(reached, 'the second press reached no answer of the window').toContain('Upiši u tekst')
  })
}

/** Two texts of the written pages: one that begins with a table, and one with a table further down. Then one that begins
 *  with a drawing, which no page does today. */
const sectionOf = (slug: string, at: number, of: { slug: string; sections: { body: string }[] }[] = pages) =>
  of.find((page) => page.slug === slug)?.sections[at - 1]?.body ?? ''
/** Of the blocks of a text, those with words in them, and not the empty line beside a table or a drawing. */
const WRITTEN_IN = { hasText: /\S/ }
const PRESSED: Record<string, string> = {
  'section 5 of the privacy policy': sectionOf('politika-privatnosti', 5),
  'section 1 of the privacy policy': sectionOf('politika-privatnosti', 1),
  'section 11 of the rulebook': sectionOf('pravilnik', 11),
  'a drawing and then words': `[[gallery]]\n\nPrvi pasus teksta\n\nDrugi pasus teksta\n\n${TABLE}`,
}

for (const [name, text] of Object.entries(PRESSED)) {
  test(`a mouse pressed beside the words selects and never moves the block beside them, ${name}`, async ({ open }) => {
    const { page, first, box } = await openEditor(open, { width: 1280, text: 100 }, text)
    const words = box.locator(':scope > :is(p, h3, h4)').filter(WRITTEN_IN)
    const begins = box.locator(':scope > :is(.md-editor__table, .md-editor__drawing)').first()

    /* All of the text in sight, so every press is on it. */
    await page.setViewportSize({ width: 1280, height: 2400 })

    /* As the text opens, after the window of its table was open, with the first table or drawing selected, and with the
       whole text. */
    for (const before of ['at once', 'after the window', 'with a block selected', 'with everything selected']) {
      if (before === 'after the window') {
        await first.getByRole('button', { name: 'Izmeni tabelu' }).first().click()
        await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
      }

      for (const from of ['the left edge', 'between two', 'the right edge', 'the first letter']) {
        if (before === 'with everything selected') {
          await page.keyboard.press('Control+a')
          await expect(first.locator('.md-editor__chosen').first()).toBeVisible()
        }

        if (before === 'with a block selected') {
          await box.locator(':is(.md-editor__table, .md-editor__drawing) + *').first().click({ position: { x: 1, y: 8 } })
          await page.keyboard.press('Home')
          /* The browser tells the editor where the cursor went a moment after it went there, and no hand is as quick. */
          await page.waitForTimeout(60)
          await page.keyboard.press('ArrowUp')
          await expect(first.locator('.ProseMirror-selectednode')).toHaveCount(1)
        }

        const edge = await box.boundingBox()
        const [one, other] = [await words.first().boundingBox(), await words.last().boundingBox()]

        if (edge === null || one === null || other === null) {
          throw notMeasured('the text has no words to press beside')
        }

        const [x, y] = {
          'the left edge': [edge.x + 4, one.y + 10] as const,
          'between two': [one.x + 60, one.y + one.height + 2] as const,
          'the right edge': [edge.x + edge.width - 4, one.y + 10] as const,
          'the first letter': [one.x + 2, one.y + 10] as const,
        }[from] ?? [0, 0]

        await page.mouse.move(x, y)
        await page.mouse.down()
        await page.mouse.move(x + 5, y + 5)
        await page.mouse.move(other.x + 40, other.y + 10, { steps: 6 })
        await page.mouse.up()
        await page.waitForTimeout(60)

        expect(await kept(first), `${before}, ${from}`).toBe(text)

        /* What was selected before the press is let go of: the block above the words it was drawn over is not in it. */
        if (/^[[|]/.test(text) && from !== 'between two') {
          await expect(begins, `${before}, ${from}: the block above is selected`).not.toHaveClass(/md-editor__chosen|ProseMirror-selectednode/)
        }

        /* From the very middle between two blocks Chrome selects nothing by itself, in any words that are written in. */
        if (from !== 'between two') {
          expect(await page.evaluate(() => getSelection()?.toString().length ?? 0), `${before}, ${from}: nothing is selected`).toBeGreaterThan(5)
        }
      }
    }
  })
}

test('what is selected with a table or a drawing is not dragged, and words alone are, as in every other editor', async ({ open }) => {
  const text = `Uvod prvi\n\n${TABLE}\n\n[[gallery]]\n\nKraj drugi`
  const { page, first, box } = await openEditor(open, { width: 1280, text: 100 }, text)
  const second = page.locator('[data-editor="Engleski"]')
  const target = second.locator('.ProseMirror p', { hasText: 'Kraj' })

  await tabTo(page, box)

  for (const grab of [box.locator('p', { hasText: 'Uvod' }), box.locator('td').first(), box.locator('.md-editor__drawing-words')]) {
    await page.keyboard.press('Control+a')
    await grab.dragTo(target, { sourcePosition: { x: 12, y: 8 }, targetPosition: { x: 2, y: 8 } })
    await page.waitForTimeout(80)

    if ((await page.getByRole('dialog').count()) > 0) {
      await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
      await page.keyboard.press('Escape')
    }

    await expect(box).toBeFocused()
    expect([await kept(first), await kept(second)]).toEqual([text, text])
  }

  await hold(page, ['Uvod prvi', 0], ['Uvod prvi', 4])
  await box.locator('p', { hasText: 'Uvod' }).dragTo(target, { sourcePosition: { x: 12, y: 8 }, targetPosition: { x: 2, y: 8 } })

  await expect.poll(() => kept(second)).toBe(text.replace('Kraj', 'UvodKraj'))
})

/** Every way of writing, on a desktop and on a telephone. */
const HANDS = [false, true].flatMap((phone) => Object.entries(WRITES).map(([how, write]) => ({ phone, how, write })))

for (const { phone, how, write } of HANDS) {
  const hand = `${how}, ${phone ? 'a telephone' : 'a desktop'}`

  test(`a word written over what crosses a drawing or a table is one word, and the drawing stands once, ${hand}`, async ({ open }) => {
    /* What is selected goes before a word is put together, so from the first letter of a text the drawing is first, and
       of a list that was whole nothing is left. */
    const together = how === 'a word put together'
    const OVER = [
      ['Prvi pasus\n\n[[gallery]]\n\nDrugi pasus', ['Prvi pasus', 5], ['Drugi pasus', 5], 'Prvi nov\n\n[[gallery]]\n\npasus'],
      ['Prvi pasus\n\n[[gallery]]\n\nDrugi pasus', ['Prvi pasus', 0], ['Drugi pasus', 3], together ? '[[gallery]]\n\nnovgi pasus' : 'nov\n\n[[gallery]]\n\ngi pasus'],
      ['Prvi pasus\n\n[[gallery]]\n\nDrugi pasus', ['Prvi pasus', 0], ['Drugi pasus', -1], 'nov\n\n[[gallery]]'],
      ['Prvi pasus\n\n[[gallery]]', ['Prvi pasus', 0], ['Prvi pasus', -1], 'nov\n\n[[gallery]]'],
      [`Prvi pasus\n\n${TABLE}\n\nDrugi pasus`, ['Prvi pasus', 5], ['Drugi pasus', 5], 'Prvi nov pasus'],
      [`${TABLE}\n\n- jedan\n- dva\n\n${TABLE}`, ['jedan', 0], ['dva', -1], `${TABLE}\n\n${together ? '' : '- '}nov\n\n${TABLE}`],
    ] as const
    const { page, first, chrome, draw } = await openEditor(open, { width: 768, text: 100 }, TABLE, { phone })

    for (const [text, from, to, expected] of OVER) {
      for (const ends of [[from, to], [to, from]] as const) {
        await draw(`${text}\n\n${TABLE}`)
        await hold(page, ends[0], ends[1])
        await write({ page, chrome })
        await page.waitForTimeout(80)
        expect(await kept(first), JSON.stringify(text)).toBe(`${expected}\n\n${TABLE}`)
      }
    }
  })

  test(`a word written where the editor is entered, in a text that begins with a table or a drawing, is whole and before it, ${hand}`, async ({ open }) => {
    const { page, first, box, chrome, draw } = await openEditor(open, { width: 768, text: 100 }, TABLE, { phone })

    for (const block of [TABLE, '[[gallery]]']) {
      for (const rest of ['pasus', '', '- jedan\n- dva', `${TABLE}\n\npasus`]) {
        const text = `${block}\n\n${rest}`.trim()

        await draw(text)
        await tabTo(page, box)
        await expect(box).toBeFocused()
        await page.waitForTimeout(60)
        await write({ page, chrome })
        await page.waitForTimeout(80)
        expect(await kept(first), JSON.stringify(text)).toBe(`nov\n\n${text}`)
      }
    }
  })
}

/** A press of a hand, by a mouse or by a finger. */
const press = async ({ page, chrome }: Hand, phone: boolean, at: readonly [number, number]) =>
  phone ? drawFinger(chrome, at) : page.mouse.click(...at)

/** The window of a table, closed where a press opened it. */
async function closeWindow(page: Page): Promise<boolean> {
  if ((await page.getByRole('dialog').count()) === 0) {
    return false
  }

  await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  return true
}

/** The white around the block a text begins with, and its first words after it. */
const PLACES = ['left of the block', 'above it', 'right of it', 'under it', 'the words'] as const

async function placesIn(box: Locator): Promise<Record<(typeof PLACES)[number], readonly [number, number]>> {
  const [edge, block, words] = [
    await box.boundingBox(),
    await box.locator(':scope > :is(.md-editor__table, .md-editor__drawing)').first().boundingBox(),
    await box.locator(':scope > :is(p, h3)').filter(WRITTEN_IN).last().boundingBox(),
  ]

  if (edge === null || block === null || words === null) {
    throw notMeasured('the text has no block or no words')
  }

  return {
    'left of the block': [edge.x + 3, block.y + 6],
    'above it': [edge.x + 80, edge.y + 3],
    'right of it': [edge.x + edge.width - 4, block.y + 8],
    'under it': [edge.x + 60, block.y + block.height + 2],
    'the words': [words.x + 20, words.y + 10],
  }
}

const selectionIn = (page: Page) =>
  page.evaluate(() => {
    const { anchorNode } = getSelection() ?? { anchorNode: null }
    const element = anchorNode instanceof Element ? anchorNode : anchorNode?.parentElement

    return element?.closest('.ProseMirror')?.closest('[data-editor]')?.getAttribute('data-editor') ?? 'out of every editor'
  })
const times = (text: string | null, word: string) => (text ?? '').split(word).length - 1
/** Whether a text is what it was with „nov" whole in one place of it, among its words or in a paragraph of its own. Asked where
 *  the cursor comes back into letters of the word before, which a count takes for the word („Serno|ver"). */
const withTheWord = (before: string | null, after: string | null) =>
  ['nov', 'nov\n\n', '\n\nnov'].some((word) =>
    Array.from({ length: (before ?? '').length + 1 }, (_, at) => at).some((at) => `${before?.slice(0, at)}${word}${before?.slice(at)}` === after),
  )

for (const { phone, how, write } of HANDS) {
  const hand = `${how}, ${phone ? 'a telephone' : 'a desktop'}`

  test(`going from one of two editors to the other, a word is written where the reader is, ${hand}`, async ({ open }) => {
    const privacy = [sectionOf('politika-privatnosti', 5), sectionOf('politika-privatnosti', 5, english)] as const
    const { page, chrome, draw } = await openEditor(open, { width: 768, text: 100 }, TABLE, { phone })
    const editors = ['Srpski', 'Engleski'].map((name) => ({ name, editor: page.locator(`[data-editor="${name}"]`) }))

    /* Both in sight, whole: the longer text of the two is two thousand pixels high. */
    await page.setViewportSize({ width: 768, height: 4400 })
    await draw(...privacy)

    const tools = (editor: Locator) => editor.locator('.md-editor__tools button').first()
    const WAYS: Record<string, (editor: Locator, box: Locator) => Promise<void>> = {
      ...Object.fromEntries(
        PLACES.map((place) => [place, async (_: Locator, box: Locator) => press({ page, chrome }, phone, (await placesIn(box))[place])]),
      ),
      Tab: async (_, box) => tabTo(page, box),
      'Shift+Tab': async (_, box) => tabTo(page, box, 'Shift+Tab'),
      'a button of the toolbar': async (editor) => {
        await tools(editor).click()
        await tools(editor).click()
      },
      'the window of a table': async (editor) => {
        await editor.getByRole('button', { name: 'Izmeni tabelu' }).last().click()
        await closeWindow(page)
      },
    }
    let turn = 0

    for (const [way, go] of Object.entries(WAYS)) {
      for (const _ of [1, 2]) {
        const [here, other] = turn++ % 2 === 0 ? [editors[1], editors[0]] : [editors[0], editors[1]]

        if (here === undefined || other === undefined) {
          throw notMeasured('there are not two editors')
        }

        const box = here.editor.locator('.ProseMirror')
        const before = [await kept(here.editor), await kept(other.editor)] as const

        await go(here.editor, box)
        /* A finger beside a table may be taken for one on it, and then its window opens: nothing is written there. */
        await page.waitForTimeout(phone ? 350 : 60)

        await closeWindow(page)
        await expect(box, `${way}: ${here.name}`).toBeFocused()
        expect(await selectionIn(page), `${way}: the cursor`).toBe(here.name)

        await write({ page, chrome })
        await page.waitForTimeout(80)
        expect(withTheWord(before[0], await kept(here.editor)), `${way}: ${here.name}, the word is whole and nothing else changed`).toBe(true)
        expect(await kept(other.editor), `${way}: ${other.name}`).toBe(before[1])

        const written = ((await kept(here.editor)) ?? '').length

        await page.keyboard.press('Backspace')
        /* A browser of a telephone tells the editor of it a moment later. */
        await expect.poll(async () => (await kept(here.editor))?.length, `${way}: a letter is taken back`).toBe(written - 1)
        expect(await kept(other.editor), `${way}: ${other.name}`).toBe(before[1])
      }
    }
  })

  for (const [name, block] of [
    ['a table', TABLE],
    ['a drawing', '[[gallery]]'],
  ] as const) {
    test(`pressed in the white beside ${name}, wherever the cursor was, a word is whole and nothing else changes, ${hand}`, async ({ open }) => {
      const text = `${block}\n\npasus reci\n\ndrugi pasus`
      const { page, first, box, chrome } = await openEditor(open, { width: 768, text: 100 }, text, { phone })
      let done = 0

      for (const from of ['nowhere', 'the words', 'the block', 'drawn from the words']) {
        for (const to of PLACES.slice(0, -1)) {
          const places = await placesIn(box)
          const [start, end] = [places['the words'], places[to]]

          if (from === 'the words') {
            await press({ page, chrome }, phone, start)
          } else if (from === 'the block') {
            await tabTo(page, box.locator('.ProseMirror-selectednode, :is(.md-editor__table, .md-editor__drawing)').first().locator('button').last())
          } else if (from === 'nowhere') {
            await page.getByRole('button', { name: 'Pre', exact: true }).click()
          }

          /* Two presses in one place within half a second are one double press. */
          await page.waitForTimeout(from === 'the words' ? 120 : 20)

          if (from === 'drawn from the words' && !phone) {
            await page.mouse.move(...start)
            await page.mouse.down()
            await page.mouse.move(...end, { steps: 6 })
            await page.mouse.move(end[0] + 1, end[1], { steps: 1 })
            await page.mouse.up()
            /* What is selected would go with the word, so the cursor is put to its beginning. */
            await page.waitForTimeout(60)
            await page.keyboard.press('ArrowLeft')
          } else {
            await press({ page, chrome }, phone, end)
          }

          await page.waitForTimeout(phone ? 350 : 80)

          if (await closeWindow(page)) {
            continue
          }

          await write({ page, chrome })
          await page.waitForTimeout(80)

          const written = (await kept(first)) ?? ''

          expect(times(written, 'nov'), `${from}, ${to}: ${written}`).toBe(1)
          expect(written.replace('nov', '').trim().replace(/\n{3,}/, '\n\n'), `${from}, ${to}`).toBe(text)
          done++

          for (const _ of [1, 2, 3]) {
            await page.keyboard.press('Backspace')
          }

          await expect.poll(() => kept(first), `${from}, ${to}, taken back`).toBe(text)
        }
      }

      expect(done, 'too few presses reached the text').toBeGreaterThan(phone ? 6 : 14)
    })
  }
}

/**
 * Everything of an editor that takes the focus, found by going through it with Tab, against everything that can be asked
 * of a browser there.
 *
 * A browser writes where its selection is and not where the focus is, and a button of a block stands inside the text:
 * with its block selected, a letter pressed on the button put the paragraph under a table into the list above it (review
 * of PR 977). So with the focus on any button nothing but the press of the button may change the text.
 */
for (const { name, words, key, from, many } of [
  { name: 'a table', words: 'prvi pasus', key: 'Tab', from: 0, many: 6 },
  { name: 'a table', words: 'prvi pasus', key: 'Shift+Tab', from: 1, many: 6 },
  { name: 'a drawing', words: 'drugi pasus', key: 'Tab', from: 1, many: 5 },
  { name: 'a drawing', words: 'drugi pasus', key: 'Shift+Tab', from: 1, many: 6 },
]) {
  test(`with ${name} selected, nothing asked of the browser on a button of the editor changes the text, but the press of it, by ${key}`, async ({ open }) => {
    test.setTimeout(90_000)

    const start = `- jedan\n- dva\n\n${TABLE}\n\nprvi pasus\n\n[[gallery]]\n\ndrugi pasus`
    /* One letter more, so there is something to undo. */
    const text = `${start}q`
    const { page, first, box, chrome, draw } = await openEditor(open, { width: 1000, text: 100 }, start)
    const hand = { page, chrome }
    const after = (key: string, act: () => Promise<void>) => async () => {
      await page.keyboard.press(key)
      await act()
    }
    const letter = () => page.keyboard.press('R')
    const ASKED: Record<string, () => Promise<void>> = {
      letter,
      ...Object.fromEntries(Object.entries(WRITES).map(([how, write]) => [how, () => write(hand)])),
      ...Object.fromEntries(Object.entries(DELETES).map(([how, { act }]) => [how, () => act(hand)])),
      'Control+v': () => page.keyboard.press('Control+v'),
      'Control+x': () => page.keyboard.press('Control+x'),
      'everything selected, a letter': after('Control+a', letter),
      'everything selected, Backspace': after('Control+a', () => page.keyboard.press('Backspace')),
      'everything selected, a word put together': after('Control+a', () => WRITES['a word put together']?.(hand) ?? Promise.reject(notMeasured('no way to put a word together'))),
      'a line more selected, a letter': after('Shift+ArrowDown', letter),
      'words let go from outside': async () => {
        const at = await page.evaluate(() => {
          const { x, y, width, height } = document.activeElement?.getBoundingClientRect() ?? new DOMRect()

          return { x: x + width / 2, y: y + height / 2 }
        })
        const data = { items: [{ mimeType: 'text/plain', data: 'spolja' }], dragOperationsMask: 1 }

        for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
          await chrome.send('Input.dispatchDragEvent', { type, ...at, data })
        }
      },
    }
    /* And two that change nothing over a block that is selected, not even asked in the text. */
    const ASKED_OF_A_BUTTON = {
      ...ASKED,
      'bold with no key': () => pressedAs229('bold')(hand),
      'a paragraph with no key': () => pressedAs229('insertParagraph')(hand),
    }
    /* The block above `words` selected, with the arrow, as a writer with no pointer selects it. */
    const select = async () => {
      await draw(start)
      await box.getByText('drugi pasus').click()
      await page.keyboard.press('End')
      await page.keyboard.type('q')
      /* A browser tells of a press a moment after it, later still with other pages open, and an arrow pressed before that
         goes from where the cursor was. */
      await expect(async () => {
        await box.getByText(words).click({ position: { x: 1, y: 8 } })
        await page.keyboard.press('Home')
        await page.waitForTimeout(60)
        await page.keyboard.press('ArrowUp')
        await expect(first.locator(`.ProseMirror-selectednode${name === 'a table' ? '.md-editor__table' : '.md-editor__drawing'}`)).toHaveCount(1, { timeout: 100 })
      }).toPass({ timeout: 5000 })
    }
    const goTo = async (times: number) => {
      await select()

      for (let pressed = 0; pressed < times; pressed += 1) {
        await page.keyboard.press(key)
      }
    }
    /** What has the focus: where it stands in the whole editor, and its name. */
    const here = () =>
      first.evaluate((editor) => {
        const at = document.activeElement

        return at === null || !editor.contains(at)
          ? null
          : { inText: at.matches('.ProseMirror'), inBlock: at.closest('.md-editor__table, .md-editor__drawing') !== null, name: `${at.getAttribute('aria-label') ?? ''}${at.textContent ?? ''}`.slice(0, 20) }
      })

    /* What is pasted, copied from the text by its own key. */
    await box.getByText('prvi pasus').dblclick({ position: { x: 5, y: 8 } })
    await page.keyboard.press('Control+c')

    const found: string[] = []
    const stops: string[] = []
    const all = await first.locator('button, input, textarea, select, a[href], [tabindex], .ProseMirror').count()

    /* From the text through the buttons of the blocks, or back through the toolbar over it, until the focus is out of the
       editor. */
    for (let times = from; ; times += 1) {
      await goTo(times)

      const focus = await here()

      if (focus === null) {
        break
      }

      stops.push(focus.name)

      /* Asked in the text itself each of them changes it, so each does reach the browser. A drawing is not deleted, so this
         is seen on the table alone. A telephone's keyboard says what it deletes a moment later. */
      if (focus.inText) {
        for (const [asked, act] of Object.entries(ASKED)) {
          await act()
          await expect.poll(() => kept(first), `${asked}, in the text`).not.toBe(text)
          await goTo(times)
        }

        continue
      }

      for (const [asked, act] of Object.entries(ASKED_OF_A_BUTTON)) {
        await act()
        await page.waitForTimeout(25)

        const now = await kept(first)

        if (now !== text) {
          found.push(`${asked} on ${focus.name}: ${JSON.stringify(now)}`)
          await goTo(times)
        } else {
          expect(await here(), `${asked} took the focus from ${focus.name}`).toEqual(focus)
        }
      }

      /* Undoing is the editor's own from wherever it is asked. */
      await page.keyboard.press('Control+z')
      await expect.poll(() => kept(first), `undone on ${focus.name}`).toBe(start)

      /* And a key that presses a button does what a mouse does on it. */
      if (focus.inBlock) {
        const outcomes: string[] = []

        for (const how of ['Enter', 'Space', 'a mouse']) {
          await goTo(times)
          await (how === 'a mouse' ? page.locator(':focus').click({ force: true }) : page.keyboard.press(how))
          await page.waitForTimeout(40)
          outcomes.push(`${String(await page.getByRole('dialog').count())} ${String(await kept(first))}`)
        }

        expect(new Set(outcomes).size, `the press of ${focus.name}: ${outcomes.join('\n')}`).toBe(1)
        expect(outcomes[0], `the press of ${focus.name} does nothing`).not.toBe(`0 ${text}`)
      }
    }

    expect(found, 'a browser changed the text by itself').toEqual([])
    /* The text, three buttons of the table and two of the drawing, or the six of the toolbar: all there is to come to. */
    expect(stops, stops.join(', ')).toHaveLength(many)
    expect(all).toBe(12)
  })
}

for (const { phone, how, write } of HANDS) {
  test(`written at once after the window of a table, however it was left, a word is whole and where that table is, ${how}, ${phone ? 'a telephone' : 'a desktop'}`, async ({ open }) => {
    const [above, under] = ['- jedan\n- dva', 'prvi pasus']
    const text = `${above}\n\n${TABLE}\n\n${under}`
    const another = '| X | |\n|---|---|\n| | |\n| | |'
    const { page, first, box, chrome, draw } = await openEditor(open, { width: 768, text: 100 }, text, { phone })
    const edit = first.getByRole('button', { name: 'Izmeni tabelu' })

    for (const [answers, opened, expected] of [
      [['Upiši u tekst'], edit, `${above}\n\n${TABLE.replace('Ime', 'X')}\n\nnov\n\n${under}`],
      [['Otkaži', 'Odbaci'], edit, `${above}\n\n${TABLE}\n\nnov\n\n${under}`],
      [['Obriši tabelu', 'Obriši tabelu'], edit, `${above}\n\nnov${under}`],
      [['Upiši u tekst'], first.getByRole('button', { name: 'Tabela', exact: true }), `${text}\n\n${another}\n\nnov`],
    ] as const) {
      await draw(text)
      await box.getByText(under).click()
      await page.waitForTimeout(60)
      await opened.click()
      await page.getByRole('textbox', { name: 'Red 1, kolona 1' }).fill('X')

      for (const answer of answers) {
        await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
        await page.getByRole('dialog').last().getByRole('button', { name: answer, exact: true }).click()
      }

      await expect(page.getByRole('dialog')).toHaveCount(0)
      await write({ page, chrome })
      await expect.poll(() => kept(first), answers.join(', ')).toBe(expected)
      await expect(box).toBeFocused()
    }
  })
}

/* The change of the window is one step, whatever the hand does next and however fast (review of PR 977, round 6, S1). */
test('taken out at once after its window, a table comes back as the window left it, and once more is what was there before the window', async ({ open }) => {
  const text = `prvi pasus\n\n${TABLE}`
  const { page, first, draw } = await openEditor(open, { width: 768, text: 100 }, text)
  const sheet = page.getByRole('dialog', { name: 'Tabela u tekstu' })

  for (const opened of ['Izmeni tabelu', 'Tabela']) {
    for (const gap of [0, 100, 400, 700]) {
      const at = `${opened}, ${String(gap)} ms`

      await draw(text)
      await first.getByRole('button', { name: opened, exact: true }).click()
      await sheet.getByRole('textbox').first().fill('X')
      await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
      await tabTo(page, sheet.getByRole('button', { name: 'Upiši u tekst' }))
      await page.keyboard.press('Enter')
      await page.waitForTimeout(gap)
      await page.keyboard.press('Backspace')
      await expect(sheet).toHaveCount(0)

      const gone = await kept(first)

      await page.keyboard.press('Control+z')

      const written = (await kept(first)) ?? ''

      expect(written, at).toContain('| X |')
      expect(gone, at).not.toContain('X')

      await page.keyboard.press('Control+z')
      await expect.poll(() => kept(first), at).toBe(text)
      await page.keyboard.press('Control+y')
      await expect.poll(() => kept(first), at).toBe(written)
      await page.keyboard.press('Control+y')
      await expect.poll(() => kept(first), at).toBe(gone)
    }
  }
})

/* Chrome on Windows selects the blank behind a word with it, by a double click and by Ctrl+Shift+arrow (review of PR 991, V1);
   on Linux and on a Mac it does not, so where a case is about that blank the letters are selected one by one. */
test('a link put over what a double click, a triple click or the keys selected changes no letter, no blank and no look', async ({ open }) => {
  const { page, first, box, draw } = await openEditor(open, { width: 768, text: 100 }, `a\n\n${TABLE}`)
  const sheet = page.getByRole('dialog', { name: 'Veza' })
  const twice = (word: string) => () => box.getByText(word).last().dblclick()
  /** By the keys, from behind so many letters of the first paragraph. */
  const byKeys = (before: number, ...pressed: string[]) => async () => {
    await box.locator('p').first().click()
    await page.keyboard.press('Home')

    for (let at = 0; at < before; at += 1) {
      await page.keyboard.press('ArrowRight')
    }

    for (const key of pressed) {
      await page.keyboard.press(key)
    }
  }
  /** So many letters, one by one: the same ones on every system, where a word is not. */
  const letters = (many: number) => Array.from({ length: many }, () => 'Shift+ArrowRight')
  /** A double click over the letter at `letter` of the first paragraph. */
  const twiceAt = (letter: number) => async () => {
    const at = await box.locator('p').first().evaluate((line, place) => {
      const words = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      let left = place

      for (let node = words.nextNode(); node !== null; node = words.nextNode()) {
        const long = node.textContent?.length ?? 0

        if (left < long) {
          const range = document.createRange()

          range.setStart(node, left)
          range.setEnd(node, left + 1)

          const { x, y, width, height } = range.getBoundingClientRect()

          return { x: x + width / 2, y: y + height / 2 }
        }

        left -= long
      }

      return { x: 0, y: 0 }
    }, letter)

    await page.mouse.dblclick(at.x, at.y)
  }
  const cases: readonly { text: string; choose: () => Promise<void>; words?: string; now: string }[] = [
    { text: 'Prijava je ovde do petka', choose: twiceAt(12), now: 'Prijava je [ovde](/b) do petka' },
    { text: 'Prijava je **ov**de do petka', choose: twiceAt(12), now: 'Prijava je [**ov**de](/b) do petka' },
    { text: 'Prijava je ovde do petka', choose: twiceAt(12), words: 'tamo', now: 'Prijava je [tamo](/b) do petka' },
    { text: 'je [ovde](/a) do', choose: twice('ovde'), now: 'je [ovde](/b) do' },
    { text: 'je [ovde ](/a)sve', choose: byKeys(3, ...letters(5)), now: 'je [ovde](/b) sve' },
    { text: 'je ovde\ndo petka', choose: twiceAt(4), now: 'je [ovde](/b)\ndo petka' },
    { text: 'ovde do **petka**', choose: () => box.locator('p').first().click({ clickCount: 3 }), now: '[ovde do **petka**](/b)' },
    { text: 'ovde do\n\npetka', choose: () => box.locator('p').first().click({ clickCount: 3 }), now: '[ovde do](/b)\n\npetka' },
    { text: 'je ovde do', choose: byKeys(3, 'Control+Shift+ArrowRight'), now: 'je [ovde](/b) do' },
    { text: 'je ovde do', choose: byKeys(2, ...letters(5)), now: 'je [ovde](/b) do' },
    { text: 'je ovde do', choose: byKeys(8, 'Control+Shift+ArrowLeft'), now: 'je [ovde](/b) do' },
    { text: 'je ovde do', choose: byKeys(3, 'Shift+End'), words: 'ovde od', now: 'je [ovde od](/b)' },
  ]
  let withBlank = 0

  for (const [turn, { text, choose, words, now }] of cases.entries()) {
    const at = `${String(turn)}: ${text}`

    await draw(text)
    await choose()

    if (/^\s|\s$/.test(await page.evaluate(() => document.getSelection()?.toString() ?? ''))) {
      withBlank += 1
    }

    await first.getByRole('button', { name: 'Veza' }).click()

    const [says, leads] = [sheet.getByRole('textbox').first(), sheet.getByRole('textbox').last()]

    expect(await says.inputValue(), at).toMatch(/^\S(.*\S)?$/)

    if (words !== undefined) {
      await says.fill(words)
    }

    await leads.fill('/b')
    await sheet.getByRole('button', { name: 'Dodaj' }).click()
    await expect(sheet).toHaveCount(0)
    await expect.poll(() => kept(first), at).toBe(now)

    const shown = await box.innerText()

    /* Opened again it is the same, on the screen and as it is kept. */
    await draw(now)
    expect(await kept(first), at).toBe(now)
    expect(await box.innerText(), at).toBe(shown)
  }

  /* What a system selects is its own to say; where none of these brought a blank, nothing was asked. */
  expect(withBlank).toBeGreaterThan(0)
})

/* Review of PR 993, S1: a word changed over a table took the table apart. */
test('a link over more than one block shows the words and holds them, at every width, and leaves the table whole', async ({ open }) => {
  const text = `Pre **jako**\n\n${TABLE}\n\n- Posle\n- dva`
  const now = `[Pre **jako**](/b)\n\n${TABLE}\n\n- [Posle](/b)\n- [dva](/b)`

  for (const at of [
    { width: 360, text: 100 },
    { width: 360, text: 200 },
    { width: 768, text: 100 },
    { width: 1280, text: 100 },
  ] as const) {
    const said = `${String(at.width)} px, ${String(at.text)} %`
    const { page, first, box, draw } = await openEditor(open, at, text)
    const sheet = page.getByRole('dialog', { name: 'Veza' })
    const [says, leads] = [sheet.getByRole('textbox').first(), sheet.getByRole('textbox').last()]
    const reason = sheet.getByText('Izabran je tekst iz više pasusa')

    await box.click({ position: { x: 5, y: 5 } })
    await page.keyboard.press('Control+a')
    await first.getByRole('button', { name: 'Veza' }).click()

    expect(await says.inputValue(), said).toBe('Pre jako Posle dva')
    await expect(leads, said).toBeFocused()
    /* With letters twice as large on a telephone the sheet scrolls, and the cursor is in the field under the reason. */
    await reason.scrollIntoViewIfNeeded()
    await expect(reason, said).toBeInViewport({ ratio: 1 })
    expect(await sheet.evaluate((one) => one.scrollWidth - one.clientWidth), said).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), said).toBe(0)
    /* It looks as a held box of a form does, and not as the one under it. */
    expect(await says.evaluate((one) => getComputedStyle(one).backgroundColor), said).not.toBe(
      await leads.evaluate((one) => getComputedStyle(one).backgroundColor),
    )

    /* The keys reach it, and write nothing. */
    await page.keyboard.press('Shift+Tab')
    await expect(says, said).toBeFocused()
    await page.keyboard.type('NOVO')
    expect(await says.inputValue(), said).toBe('Pre jako Posle dva')

    await leads.fill('/b')
    await sheet.getByRole('button', { name: 'Dodaj' }).click()
    await expect(sheet).toHaveCount(0)
    await expect.poll(() => kept(first), said).toBe(now)

    await page.keyboard.press('Control+z')
    await expect.poll(() => kept(first), said).toBe(text)
    await draw(now)
    expect(await kept(first), said).toBe(now)
  }
})

/* The one case in 973 the review of PR 993 could not explain: the keys and the press reach the browser in one turn, and it says
   that the selection changed only behind both. */
test('a button acts on what is selected as it is pressed, however soon after the key', async ({ open }) => {
  const { page, first, box, draw, chrome } = await openEditor(open, { width: 768, text: 100 }, `a\n\n${TABLE}`)
  const right = { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39, modifiers: 8 }
  /** Nine letters from the beginning selected by the keys, and the button pressed at once. */
  const nineAnd = async (name: string) => {
    await draw('Vidi sajt ovde')
    await box.locator('p').first().click()
    await page.keyboard.press('Home')

    const place = await first.getByRole('button', { name }).boundingBox()
    const mouse = { x: (place?.x ?? 0) + 8, y: (place?.y ?? 0) + 8, button: 'left', clickCount: 1 } as const

    await page.mouse.move(mouse.x, mouse.y)
    await Promise.all([
      ...Array.from({ length: 9 }, () => [
        chrome.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...right }),
        chrome.send('Input.dispatchKeyEvent', { type: 'keyUp', ...right }),
      ]).flat(),
      chrome.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...mouse }),
      chrome.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...mouse }),
    ])
  }

  await nineAnd('Veza')
  await expect(page.getByRole('dialog', { name: 'Veza' }).getByRole('textbox').first()).toHaveValue('Vidi sajt')

  await nineAnd('Podebljano')
  await expect.poll(() => kept(first)).toBe('**Vidi sajt** ovde')
})

/* The race behind an empty box of a link, made to happen: the keys select right after the click that brought the focus, the
   browser has not said so yet, and what waits for a moment after a focus has its turn (CI of PR 985, 24.12.2026). A letter is
   selected before every one of the turns, so none of them may put an older selection back. */
test('what the keys selected stands through everything that waits after a focus, however late the browser says it', async ({ open }) => {
  const { page, first, box } = await openEditor(open, { width: 768, text: 100 }, `Vidi sajt ovde\n\n${TABLE}`)
  const selected = () => page.evaluate(() => document.getSelection()?.toString())
  const words = 'Vidi sajt'

  await page.evaluate(() => {
    const waiting: (() => void)[] = []
    const later = window.setTimeout

    window.addEventListener('selectionchange', (event) => event.isTrusted && event.stopImmediatePropagation(), true)
    /* Held: whatever is put off for no longer than a moment. */
    Reflect.set(window, 'setTimeout', (run: () => void, wait = 0) => (wait > 0 && wait <= 50 ? waiting.push(run) : later(run, wait)))
    Reflect.set(window, 'nextTurn', () => {
      const one = waiting.shift()

      one?.()

      return one !== undefined
    })
  })
  await box.locator('p').first().click()
  await page.keyboard.press('Home')

  const oneTurn = () => page.evaluate(() => Number(Reflect.apply(Reflect.get(window, 'nextTurn'), window, [])))
  let turns = 0

  for (let letter = 1; letter <= words.length; letter += 1) {
    await page.keyboard.press('Shift+ArrowRight')
    turns += await oneTurn()
    expect(await selected(), `after ${String(letter)}`).toBe(words.slice(0, letter))
  }

  expect(turns, 'nothing waited after the focus').toBeGreaterThan(0)
  expect(turns, 'more waited than there are letters').toBeLessThan(words.length)
  await first.getByRole('button', { name: 'Veza' }).click()
  await expect(page.getByRole('dialog', { name: 'Veza' }).getByRole('textbox').first()).toHaveValue(words)
})

/* Shift+Tab out of a table or a drawing: Chrome puts a cursor of its own at the start of the text and says so later, and until
   24.12.2026 the first letter went there wherever it came before the word (7 of 16 on a slow machine). Here the word never
   comes, so nothing but the focus itself can put the cursor back. */
test('the first letter goes where the writer was, once the focus is back from a button of a table or a drawing', async ({ open }) => {
  const lines = Array.from({ length: 60 }, (_, line) => `Red ${String(line)}`).join('\n\n')
  const { page, first, box, draw } = await openEditor(open, { width: 768, text: 100 }, `a\n\n${TABLE}`)
  const saysNothing = () => page.evaluate(() => window.addEventListener('selectionchange', (event) => event.isTrusted && event.stopImmediatePropagation(), true))
  const words = box.locator('p', { hasText: 'Drugi pasus reci' })
  /** The place in the words before letter `n`, in the window. */
  const before = (n: number) =>
    words.evaluate((paragraph, letter) => {
      const range = document.createRange()

      range.setStart(paragraph.firstChild ?? paragraph, letter)
      range.setEnd(paragraph.firstChild ?? paragraph, letter)

      const { x, y, height } = range.getBoundingClientRect()

      return [x, y + height / 2] as const
    }, n)

  for (const block of [TABLE, '[[gallery]]']) {
    for (const [top, selected, written] of [
      ['Prvi pasus', 0, 'Drugi Xpasus reci'],
      ['Prvi pasus', 5, 'Drugi X reci'],
      [block, 0, 'Drugi Xpasus reci'],
      [lines, 5, 'Drugi X reci'],
    ] as const) {
      const text = `${top}\n\nDrugi pasus reci\n\n${block}`

      await draw(text)
      await words.scrollIntoViewIfNeeded()
      await page.mouse.click(...(await before(6)))

      for (let letter = 0; letter < selected; letter += 1) {
        await page.keyboard.press('Shift+ArrowRight')
      }

      await saysNothing()
      await page.keyboard.press('Tab')
      expect(await box.evaluate((area) => area !== document.activeElement && area.contains(document.activeElement)), 'the focus is on a button in the text').toBe(true)
      await page.keyboard.press('Shift+Tab')
      await expect(box).toBeFocused()
      await expect(words, 'the words the cursor is in are in sight').toBeInViewport()
      await page.keyboard.type('X')
      await expect.poll(() => kept(first)).toBe(text.replace('Drugi pasus reci', written))
    }
  }

  /* A table that is selected stays selected, whether a button of its own or one of the toolbar had the focus. */
  for (const [away, back] of [['Tab', 'Shift+Tab'], ['Shift+Tab', 'Tab']] as const) {
    await draw(`Prvi pasus\n\nDrugi pasus reci\n\n${TABLE}\n\nKraj`)
    await page.mouse.click(...(await before(6)))
    await page.keyboard.press('End')
    await page.waitForTimeout(60)
    await page.keyboard.press('ArrowRight')
    await expect(box.locator('.ProseMirror-selectednode')).toHaveCount(1)
    await saysNothing()
    await page.keyboard.press(away)
    await expect(box).not.toBeFocused()
    await page.keyboard.press(back)
    await expect(box).toBeFocused()
    /* Past the wait after the focus, where the editor reads what the page holds: a letter before it goes by the editor alone. */
    await page.waitForTimeout(60)
    await page.keyboard.type('X')
    await expect.poll(() => kept(first), away).toBe(`Prvi pasus\n\nDrugi pasus reci\n\n${TABLE}\n\nX\n\nKraj`)
  }

  /* And a mouse says itself where the cursor goes: over words that were selected it selects others, and drags none. */
  await draw(`Drugi pasus reci\n\n${TABLE}`)
  await page.mouse.click(...(await before(6)))

  for (let letter = 0; letter < 5; letter += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }

  await page.keyboard.press('Tab')
  await page.mouse.move(...(await before(8)))
  await page.mouse.down()
  await page.mouse.move(...(await before(14)), { steps: 5 })
  await page.mouse.up()
  await page.keyboard.type('X')
  await expect.poll(() => kept(first)).toBe(`Drugi paXci\n\n${TABLE}`)
})

/** Enough lines that nothing a case asks of the middle of them is near an end of the page. */
const LINES = Array.from({ length: 40 }, (_, line) => `Red ${String(line)}`)

/* The page went to the top of a tall table under whoever pressed a button at its end (review of PR 1001, 25.12.2026: 651px on
   a telephone for „Izmeni tabelu", and an arrow away from under the mouse), because the editor takes the focus to the text on
   the way to its window and back to its arrow, and showed the cursor each time as to a writer who came back with a key. */
for (const width of [360, 1280]) {
  for (const by of ['a mouse', 'a finger', 'a key'] as const) {
    test(`the page stands under whoever presses a button of a table or of a drawing, by ${by}, ${String(width)}px`, async ({ open }) => {
      const { page, first, box, chrome, draw } = await openEditor(open, { width, text: 100 }, TABLE, { phone: by === 'a finger' })
      const scrolled = () => page.evaluate(() => Math.round(scrollY))
      const top = async (of: Locator) => Math.round((await of.boundingBox())?.y ?? Number.NaN)
      const press = async (button: Locator) => {
        if (by === 'a key') {
          return page.keyboard.press('Enter')
        }

        const at = (await button.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
        const middle = [at.x + at.width / 2, at.y + at.height / 2] as const

        return by === 'a finger' ? drawFinger(chrome, middle) : page.mouse.click(...middle)
      }
      const place = async () => ((await kept(first)) ?? '').split('\n\n').findIndex((one) => /^(\||\[\[)/.test(one))

      for (const [name, block] of [['a table', LONG], ['a drawing', '[[gallery]]']] as const) {
        for (const what of name === 'a table' ? ['edit', 'delete', 'up', 'down'] : ['up', 'down']) {
          /* Where the writer was: far from the block, or nowhere, as on a page just opened. Tab starts from the text. */
          for (const writes of by === 'a key' ? [true] : [true, false]) {
            const said = `${what} of ${name}, ${writes ? 'the cursor in a line above' : 'no cursor'}`

            await draw([...LINES, block, ...LINES].join('\n\n'))

            const at = box.locator(':scope > :is(.md-editor__table, .md-editor__drawing)')
            const button = at.locator(what === 'up' || what === 'down' ? `[data-way="${what}"]` : '.md-editor__act')

            if (writes) {
              await box.locator('p').first().click()
            }

            if (by === 'a key') {
              await tabTo(page, button)
            }

            /* Near the top of the window, so that all of a tall table is above it and out of sight. */
            await button.evaluate((element) => {
              scrollBy(0, element.getBoundingClientRect().top - 180)
            })

            const [was, stood, from] = [await scrolled(), await top(button), await place()]

            if (from !== LINES.length || Math.abs(stood - 180) > 2) {
              throw notMeasured(`${said}: the block is in place ${String(from)} and its button at ${String(stood)}`)
            }

            if (what === 'up' || what === 'down') {
              const way = what === 'up' ? -1 : 1

              for (let pressed = 1; pressed <= 4; pressed += 1) {
                const before = await top(button)

                await press(button)
                await expect.poll(place, said).toBe(from + pressed * way)
                await page.waitForTimeout(60)

                /* The browser itself holds the line a tall table goes under, and then shows the arrow in the middle: it is
                   only asked to be in sight. */
                if (what === 'down' && name === 'a table') {
                  await expect(button, said).toBeInViewport({ ratio: 1 })
                } else {
                  /* No more than the line it went over: 37px. */
                  expect(Math.abs((await top(button)) - before), `${said}, pressed ${String(pressed)} times`).toBeLessThan(40)
                }
              }

              continue
            }

            await press(button)
            await expect(page.getByRole('dialog')).toHaveCount(1)
            await page.waitForTimeout(60)
            expect([await scrolled(), await top(button)], `${said}, with the window open`).toEqual([was, stood])

            if (what === 'edit') {
              await closeWindow(page)
              await page.waitForTimeout(60)
              expect([await scrolled(), await top(button)], `${said}, with the window closed`).toEqual([was, stood])
              continue
            }

            /* Past the time a second press answers nothing in. */
            await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
            await page.getByRole('button', { name: 'Obriši tabelu' }).click()
            await page.getByRole('dialog').last().getByRole('button', { name: 'Obriši tabelu' }).last().click()
            await expect(at).toHaveCount(0)
            await expect(page.getByRole('dialog')).toHaveCount(0)
            await expect(box.locator('p').nth(LINES.length), `${said}: the line that came to its place`).toBeInViewport()
          }
        }
      }
    })
  }

  /* Each editor shows its own cursor or not: asked of the second of the two as well, where a guard that read the first
     editor of the page would let the page jump under the writer of the English text (review of PR 1001, round 2). */
  test(`the page stands under whoever presses „Izmeni tabelu” in the second editor of a page, ${String(width)}px`, async ({ open }) => {
    const { page, draw } = await openEditor(open, { width, text: 100 }, TABLE)
    const second = page.locator('[data-editor="Engleski"]')
    const button = second.locator('.ProseMirror > .md-editor__table .md-editor__act')
    const stands = async () => [await page.evaluate(() => Math.round(scrollY)), Math.round((await button.boundingBox())?.y ?? Number.NaN)]

    await draw([...LINES, LONG, ...LINES].join('\n\n'))
    await second.locator('.ProseMirror p').first().click()
    await button.evaluate((element) => {
      scrollBy(0, element.getBoundingClientRect().top - 180)
    })

    const was = await stands()

    if (Math.abs((was[1] ?? 0) - 180) > 2) {
      throw notMeasured(`the button of the second editor is at ${String(was[1])}`)
    }

    await button.click()
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await page.waitForTimeout(60)
    expect(await stands(), 'with the window open').toEqual(was)
    await closeWindow(page)
    await page.waitForTimeout(60)
    expect(await stands(), 'with the window closed').toEqual(was)
  })

  test(`the cursor is in sight as soon as a key brings the focus back to the text, however far it is, ${String(width)}px`, async ({ open }) => {
    const { page, first, box, draw } = await openEditor(open, { width, text: 100 }, TABLE)
    const cursor = () =>
      page.evaluate(() => {
        const { top, bottom } = document.getSelection()?.getRangeAt(0).getBoundingClientRect() ?? { top: 0, bottom: 0 }

        return { stands: bottom > top, inSight: top >= 0 && bottom <= innerHeight }
      })

    for (const [name, block] of [['a table', LONG], ['a drawing', '[[gallery]]']] as const) {
      for (const [where, written] of [['above', 0], ['below', 2 * LINES.length - 1]] as const) {
        const said = `the cursor far ${where} ${name}`
        const text = [...LINES, block, ...LINES]

        await draw(text.join('\n\n'))

        const line = box.locator(':scope > p').nth(written)

        await line.click({ position: { x: 1, y: 10 } })
        await page.keyboard.press('Tab')
        await expect(line, `${said}: the button Tab went to is far from it`).not.toBeInViewport()
        await page.keyboard.press('Shift+Tab')
        await expect(box).toBeFocused()
        /* The cursor itself and not its line, whose blank above and under the letters may end past the window. */
        await expect.poll(cursor, said).toEqual({ stands: true, inSight: true })
        await page.keyboard.type('X')
        text[written === 0 ? 0 : written + 1] = `X${LINES[written % LINES.length] ?? ''}`
        await expect.poll(() => kept(first), said).toBe(text.join('\n\n'))
      }
    }
  })
}

test('what the keys selected is still selected on a button Tab went to, however late the browser says it', async ({ open }) => {
  const { page, box } = await openEditor(open, { width: 768, text: 100 }, `Vidi sajt ovde\n\n${TABLE}`)

  await box.locator('p').first().click()
  await page.keyboard.press('Home')
  await page.evaluate(() => window.addEventListener('selectionchange', (event) => event.isTrusted && event.stopImmediatePropagation(), true))

  for (let letter = 0; letter < 'Vidi sajt'.length; letter += 1) {
    await page.keyboard.press('Shift+ArrowRight')
  }

  await tabTo(page, page.locator('[data-editor="Srpski"]').getByRole('button', { name: 'Veza' }), 'Shift+Tab')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog', { name: 'Veza' }).getByRole('textbox').first()).toHaveValue('Vidi sajt')
})

/** Every section of the written pages with a table in it, in both languages. */
const WITH_TABLE = [pages, english].flatMap((of, language) =>
  of.flatMap(({ slug, sections }) =>
    sections.flatMap(({ body }, at) => (/^\|/m.test(body) ? [{ name: `${language === 0 ? 'sr' : 'en'} ${slug} ${String(at + 1)}`, body }] : [])),
  ),
)
/** The lines of the first table of a text, and where they end. */
const tableOf = (text: string) => {
  const lines = text.split('\n')
  const from = lines.findIndex((line) => line.startsWith('|'))
  const length = lines.slice(from).findIndex((line) => !line.startsWith('|'))

  return { from, to: length === -1 ? lines.length : from + length }
}
const writtenAfter = (text: string, word: string) => text.split('\n').toSpliced(tableOf(text).to, 0, '', word).join('\n')

for (const keeps of [true, false]) {
  for (const language of ['sr', 'en']) {
    test(`written at once after the window of a table is ${keeps ? 'kept' : 'put away'}, a word goes after that table and moves nothing, ${language}`, async ({ open }) => {
      test.setTimeout(90_000)

      const { page, first, box, draw } = await openEditor(open, { width: 1000, text: 100 }, TABLE)
      const asked = WITH_TABLE.filter(({ name }) => name.startsWith(language))
      const sheet = page.getByRole('dialog', { name: 'Tabela u tekstu' })
      const edit = first.getByRole('button', { name: 'Izmeni tabelu' }).first()

      expect(asked.length).toBeGreaterThan(7)

      for (const [turn, { name, body }] of asked.entries()) {
        await draw(body)

        /* By a mouse and by the keys, in turn. */
        if (turn % 2 === 0) {
          await edit.click()
        } else {
          await tabTo(page, edit)
          await page.keyboard.press('Enter')
        }

        await sheet.getByRole('textbox').first().click()
        await page.keyboard.press('End')
        await page.keyboard.type(keeps ? 'N' : '')
        await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)

        if (turn % 2 === 0) {
          await sheet.getByRole('button', { name: keeps ? 'Upiši u tekst' : 'Otkaži' }).click()
        } else {
          await tabTo(page, sheet.getByRole('button', { name: keeps ? 'Upiši u tekst' : 'Otkaži' }), 'Shift+Tab')
          await page.keyboard.press('Enter')
        }

        await expect(sheet).toHaveCount(0)

        const now = (await kept(first)) ?? ''

        expect(now === body, name).toBe(!keeps)
        await page.keyboard.type('nov')
        await expect.poll(() => kept(first), name).toBe(writtenAfter(now, 'nov'))
        await expect(box).toBeFocused()

        for (const _ of [1, 2, 3]) {
          await page.keyboard.press('Backspace')
        }

        await expect.poll(() => kept(first), name).toBe(now)
      }
    })
  }
}

test('a new paragraph and a new line asked with no key over a table or a drawing that is selected change no paragraph', async ({ open }) => {
  const { page, first, box, chrome, draw } = await openEditor(open, { width: 360, text: 100 }, TABLE, { phone: true })

  for (const command of ['insertParagraph', 'insertLineBreak']) {
    for (const [block, words, expected] of [
      [TABLE, 'prvi', ''],
      ['[[gallery]]', 'Ovde', '\n\nnov'],
    ] as const) {
      const text = `1. jedan\n2. dva\n\n${block}\n\nprvi pasus\ndrugi red`

      await draw(text)

      if (block === TABLE) {
        await box.locator('td', { hasText: words }).first().click()
        await closeWindow(page)
      } else {
        await box.locator('.md-editor__drawing-words').click()
      }

      await expect(first.locator('.ProseMirror-selectednode')).toHaveCount(1)
      await pressedAs229(command)({ page, chrome })
      await page.waitForTimeout(150)
      expect(await kept(first), `${command} over ${block}`).toBe(text)

      if (block === '[[gallery]]' && command === 'insertParagraph') {
        await chrome.send('Input.insertText', { text: 'nov' })
        expect(await kept(first)).toBe(text.replace(block, `${block}${expected}`))
      }
    }
  }
})

test('a mouse drawn from words to words takes the table between them, and one drawn from a cell or to it takes nothing of it', async ({ open }) => {
  const text = `Iznad teksta\n\n${TABLE}\n\nIspod teksta`
  const { page, first } = await openEditor(open, { width: 1280, text: 100 }, text)
  const draw = async (from: Locator, to: Locator) => {
    const [one, other] = [await from.boundingBox(), await to.boundingBox()]

    await page.mouse.move((one?.x ?? 0) + 2, (one?.y ?? 0) + 10)
    await page.mouse.down()
    await page.mouse.move((other?.x ?? 0) + 2, (other?.y ?? 0) + 10, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(80)
  }
  const [above, under, cell] = [first.locator('.ProseMirror p').first(), first.locator('.ProseMirror p').last(), first.locator('td').last()]

  /* The cursor stands behind the last word, where there is nothing for the key to take. */
  await under.click()
  await page.keyboard.press('End')
  await draw(cell, under)
  await page.keyboard.press('Delete')
  expect(await kept(first)).toBe(text)

  await draw(above, cell)
  expect(await page.evaluate(() => getSelection()?.toString()), 'words of a cell are selected').not.toMatch(/Ime|prvi/)

  /* Pressed on what is selected, a mouse would move it. */
  await under.click()
  await draw(above, under)
  await expect(first.locator('.md-editor__chosen')).toHaveCount(1)
  await page.keyboard.press('Delete')
  expect(await kept(first)).toBe('Ispod teksta')
})

test('a table copied from a page is a table of words, and nothing of its HTML', async ({ open }) => {
  const { page, first, box } = await openEditor(open, { width: 768, text: 100 }, `Uvod\n\n${TABLE}`)

  /* What a browser puts on the clipboard for a table: its HTML, and the words of it, which are read off the
     selection the way Chrome writes them. Made before the cursor goes into the text, so it moves nothing there. */
  const copied = await page.evaluate(() => {
    const source = document.createElement('div')

    source.innerHTML =
      '<table style="color:red" onclick="x()"><tr><th>Klub</th><th>Broj</th></tr><tr><td><b>Prvi</b><img alt="slika"></td><td>1|2</td></tr></table>'
    document.body.append(source)

    const selection = getSelection()

    selection?.selectAllChildren(source)

    const words = selection?.toString() ?? ''
    const html = source.innerHTML

    selection?.removeAllRanges()
    source.remove()

    return { html, words }
  })

  /* A letter first, and the paste only once the editor holds it: a paste made here has no key before it, and it is
     the key that tells the editor where the cursor is. Without it the table once went in at the start (CI, 23.12.2026). */
  await box.getByText('Uvod').click()
  await page.keyboard.press('End')
  await page.keyboard.type('X')
  await expect(first.locator('output')).toContainText('UvodX')

  await page.evaluate(({ html, words }) => {
    const data = new DataTransfer()

    data.setData('text/html', html)
    data.setData('text/plain', words)
    document
      .querySelector('[data-editor="Srpski"] .ProseMirror')
      ?.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, copied)

  expect(await kept(first)).toBe(`UvodX\n\n| Klub | Broj |\n|---|---|\n| Prvi | 1/2 |\n\n${TABLE}`)
})
