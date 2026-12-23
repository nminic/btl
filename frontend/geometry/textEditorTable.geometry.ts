import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { build } from 'vite'
import { SLACK, label, notMeasured, settle, test } from './support/harness.ts'
import type { At } from './support/harness.ts'

/**
 * A TABLE AND THE PLACE OF A DRAWING IN THE EDITOR OF THE WRITTEN TEXTS, ASKED OF CHROME (step S2 of the plan for the
 * static pages, 23.12.2026).
 *
 * <p>What is done to a text is held by Vitest (`components/markdownEditor/table.test.ts`, `blocks.test.tsx`). Four things
 * only Chrome answers: that a table wider than a telephone scrolls in its own box and never the page, at the reader's
 * text and at 200%; that every button of the two is whole, in the window and large enough to press; that the keys of a
 * browser, which moves the cursor itself, go where the cases of Vitest say; and that the cursor going from the text to a
 * button inside it is not taken for somebody leaving the editor.
 *
 * <p><b>No screen draws the editor with either yet</b>, so what is measured is a page of its own, `src/test/editorPage.tsx`,
 * built here with the portal's own sheets. The day a screen asks for tables, its form belongs in these cases and the page
 * goes. It is built once for each worker, into the system's folder for passing files, and served inside the browser.
 */

const FRONTEND = fileURLToPath(new URL('..', import.meta.url))
const BUILT = join(tmpdir(), `btl-editor-page-${String(process.pid)}`)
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

/** What the page opened first shows: it only lends its server, and is long enough to draw a desktop's scrollbar. */
const PAGES: unknown = JSON.parse(readFileSync(join(FRONTEND, 'src/test/mock/pages.json'), 'utf-8'))

const TABLE = '| Ime | Cena |\n|---|---|\n| prvi | 10 |\n| drugi | 20 |'
const WIDE = [
  `| ${Array.from({ length: 9 }, (_, at) => `Kolona broj ${String(at + 1)}`).join(' | ')} |`,
  `|${'---|'.repeat(9)}`,
  `| ${Array.from({ length: 9 }, (_, at) => `vrednost${String(at + 1)}`).join(' | ')} |`,
].join('\n')
const TEXT = `Uvod\n\n[[gallery]]\n\n${TABLE}\n\nIzmedju\n\n${WIDE}\n\nKraj`

type Open = Parameters<Parameters<typeof test>[2]>[0]['open']

/** The page of the editor, with `text` in both editors. */
async function openEditor(open: Open, at: At, text = TEXT, drawing = 'prices'): Promise<{ page: Page; first: Locator; box: Locator }> {
  const { page } = await open(at, '/sr/pravilnik', 'main h2', { '/api/pages': PAGES })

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

  await page.goto(new URL(`/the-editor/?drawing=${drawing}&text=${encodeURIComponent(text)}`, page.url()).href)
  await settle(page, '[data-editor="Engleski"] .ProseMirror')

  const first = page.locator('[data-editor="Srpski"]')

  if ((await first.locator('table').count()) === 0) {
    throw notMeasured('the page of the editor drew no table')
  }

  return { page, first, box: first.getByRole('textbox') }
}

/** What the editor holds, as it is kept. */
const kept = (editor: Locator) => editor.locator('output').textContent()
/** Presses a cell and waits until the editor knows the cursor is in its table: a browser says where the cursor went
 *  after the press, and a key sent in the same millisecond, as no hand sends it, finds the cursor where it was. */
async function pressCell(cell: Locator): Promise<void> {
  await cell.click()
  await expect(
    cell.locator('xpath=ancestor::*[contains(@class, "md-editor__table")]').getByRole('button', { name: 'Dodaj red' }),
  ).toHaveAttribute('tabindex', '0')
}
const timesLeft = (editor: Locator) => editor.getAttribute('data-left')
/** Where the focus is: the name of a button, or the class of the text. */
const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '')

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
      const buttons = [...document.querySelectorAll('[data-editor="Srpski"] :is(.md-editor__strip, .md-editor__drawing) button')]

      return {
        sideways: root.scrollWidth - root.clientWidth,
        inner: innerWidth,
        scrolls: boxes.map((box) => box.scrollWidth - box.clientWidth),
        cells: [...document.querySelectorAll('[data-editor="Srpski"] td')].map((cell) => cell.getBoundingClientRect().width),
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
    expect(Math.min(...seen.cells), 'a cell is too narrow to write in').toBeGreaterThanOrEqual(48)
    expect(seen.buttons).toHaveLength(10)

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

    /* The last cell of the wide table, reached with the key: its box scrolls to it and the page does not. */
    await pressCell(first.locator('td', { hasText: 'vrednost8' }))
    await page.keyboard.press('Tab')
    await page.keyboard.type('X')

    const last = await page.evaluate(() => {
      const cell = [...document.querySelectorAll('[data-editor="Srpski"] td')].at(-1)?.getBoundingClientRect()
      const box = [...document.querySelectorAll('[data-editor="Srpski"] .table-scroll')].at(-1)?.getBoundingClientRect()

      return { cell: cell?.right ?? 0, box: box?.right ?? 0, sideways: scrollX }
    })

    expect(await kept(first)).toContain('| vrednost9X |')
    expect(last.sideways).toBe(0)
    /* The end of the words is in sight, though the padding of the cell may not be. */
    expect(last.cell - last.box, 'the cell written in is out of sight').toBeLessThanOrEqual(24)

    const ducats = await openEditor(open, at, TEXT, 'ducats')

    await wholeIn(ducats.first, 'Ovde portal prikazuje dukate. Možeš da pomeriš ovaj deo, ali ne i da ga obrišeš.')
  })

  test(`the keys of a browser write a table, leave it both ways and never leave the editor on the way, ${label(at)}`, async ({ open }) => {
    const { page, first, box } = await openEditor(open, at, `Uvod\n\n${TABLE}\n\nKraj`)

    await pressCell(first.locator('th', { hasText: 'Cena' }))
    await page.keyboard.press('End')
    await page.keyboard.type('1')
    await page.keyboard.press('Tab')
    await page.keyboard.type('2')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.type('3')
    await page.keyboard.press('Enter')
    await page.keyboard.type('4')

    expect(await kept(first)).toBe('Uvod\n\n| Ime | Cena13 |\n|---|---|\n| prvi2 | 104 |\n| drugi | 20 |\n\nKraj')

    /* The arrows of the browser itself, across the rows and out of the table. */
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('End')
    await page.keyboard.type('5')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('End')
    await page.keyboard.type('6')

    expect(await kept(first)).toContain('| prvi2 | 104 |\n| drugi | 205 |\n\nKraj6')

    /* Out of the last cell to the buttons, through them, and out of the editor to the one after. */
    await pressCell(first.locator('td', { hasText: '205' }))
    await page.keyboard.press('Tab')

    expect(await focused(page)).toBe('Dodaj red')
    expect(await timesLeft(first), 'the way to a button inside the text was taken for leaving it').toBe('0')

    for (const name of ['Dodaj kolonu', 'Obriši red', 'Obriši kolonu']) {
      await page.keyboard.press('Tab')
      expect(await focused(page)).toBe(name)
    }

    await page.keyboard.press('Tab')
    expect(await timesLeft(first)).toBe('1')
    expect(await focused(page)).toBe('Podebljano')

    /* And back into the text, with the buttons in the other order. */
    await page.keyboard.press('Shift+Tab')
    expect(await focused(page)).toBe('Obriši kolonu')
    await page.keyboard.press('Enter')

    expect(await kept(first)).toBe('Uvod\n\n| Ime |\n|---|\n| prvi2 |\n| drugi |\n\nKraj6')
    await expect(box).toBeFocused()

    /* Backspace at the start of a cell joins nothing, and taking a row back is one key. */
    await page.keyboard.press('Home')
    await page.keyboard.press('Backspace')
    await page.keyboard.press('Control+z')

    expect(await kept(first)).toContain('| drugi | 205 |')
  })

  test(`the place of a drawing moves with the keyboard and stays through every way of deleting, ${label(at)}`, async ({ open }) => {
    const { page, first, box } = await openEditor(open, at, `Uvod\n\nDrugi\n\n[[gallery]]\n\n${TABLE}\n\nKraj`)
    const up = first.getByRole('button', { name: 'Pomeri gore' })
    const down = first.getByRole('button', { name: 'Pomeri dole' })

    await up.focus()
    await page.keyboard.press('Enter')

    expect(await kept(first)).toMatch(/^Uvod\n\n\[\[gallery\]\]\n\nDrugi/)
    await expect(up).toBeFocused()

    await page.keyboard.press('Space')

    expect(await kept(first)).toMatch(/^\[\[gallery\]\]\n\nUvod\n\nDrugi/)
    await expect(up).toBeFocused()
    await expect(up).toHaveAttribute('aria-disabled', 'true')

    await down.focus()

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

test('what is selected past one cell never cuts a word or a row, whatever key comes after it', async ({ open }) => {
  const LONG = 'Uvodni pasus koji je duži od svega što stoji ispod njega u tabeli.'
  const { page, first, box } = await openEditor(open, { width: 768, text: 100 }, `${LONG}\n\n${TABLE}\n\nKraj`)
  const words = () => page.evaluate(() => getSelection()?.toString() ?? '')
  const cell = (name: string) => box.getByRole('cell', { name, exact: true })

  /* From the paragraph above into the last row, and an arrow down: out of the table, and not a letter of it moved. */
  await box.getByText('Uvodni').click()
  await cell('drugi').click({ modifiers: ['Shift'] })
  await expect.poll(words).toContain('prvi')
  await page.keyboard.press('ArrowDown')
  await expect.poll(words).toBe('')
  expect(await kept(first)).toBe(`${LONG}\n\n${TABLE}\n\nKraj`)

  /* And an arrow up from the head, selected from the words under the table. */
  await box.getByText('Kraj').click()
  await box.getByRole('columnheader', { name: 'Ime' }).click({ modifiers: ['Shift'] })
  await expect.poll(words).toContain('prvi')
  await page.keyboard.press('ArrowUp')
  await expect.poll(words).toBe('')
  expect(await kept(first)).toBe(`${LONG}\n\n${TABLE}\n\nKraj`)

  /* A cell chosen as the block it is, which is what a press with Ctrl held does: its words go and it stays, by every
     key that deletes, and Tab goes on from it. */
  const without = TABLE.replace('| prvi |', '| |')

  for (const press of ['Delete', 'Backspace', 'ControlOrMeta+X']) {
    /* Elsewhere first: a second press with Ctrl on what is chosen already chooses the row around it. */
    await box.getByText('Uvodni').click()
    await cell('prvi').click({ modifiers: ['ControlOrMeta'] })
    await expect(cell('prvi')).toHaveClass(/ProseMirror-selectednode/)
    await page.keyboard.press(press)
    await expect(first.locator('output'), press).toHaveText(`${LONG}\n\n${without}\n\nKraj`)
    await page.keyboard.press('Tab')
    await page.keyboard.type('X')
    await expect(first.locator('output'), press).toContainText('| | 10X |')
    await page.keyboard.press('ControlOrMeta+Z')
    await page.keyboard.press('ControlOrMeta+Z')
    await expect(first.locator('output'), press).toContainText('| prvi | 10 |')
  }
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
