import { DOMSerializer } from 'prosemirror-model'
import { createElement } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { at } from '../../test/at'
import serbian from '../../test/mock/pages.json'
import { randomText, seeded } from '../../test/randomText'
import { renderWithI18n } from '../../test/render'
import { SLOW } from '../../test/slow'
import { Markdown } from '../Markdown'
import { blocksOf } from '../markdownText'
import english from './pagesInEnglish.json'
import {
  addColumn,
  addRow,
  deleteColumn,
  deleteRow,
  drawnTable,
  gridIn,
  isEmpty,
  isTable,
  NEW_TABLE,
  oneCell,
  widthOf,
  withWords,
  writeGrid,
} from './tableText'

/* A written table taken apart into the fields of its window and put together again, over every table of
   the written pages in both languages and over tables nobody would write. The words of each case are
   different in every cell, so a change made in the wrong one is seen. */

const tablesIn = (text: string) =>
  blocksOf(text).flatMap((block) => (block.kind === 'table' ? [block.source.join('\n')] : []))
const PAGES = [...serbian, ...english].flatMap((page) => page.sections.flatMap((section) => tablesIn(section.body)))
const RANDOM = Array.from({ length: 900 }, (_, seed) => randomText(seeded(seed + 1))).flatMap(tablesIn).filter(isTable)

const TABLE = '| Ime | Cena |\n|:---|---:|\n| prvi | 10 |\n| drugi | 20 |'
const ODD = '  |Ime |  Cena  |  \r\n|:--- |  ---:|\t\n|prvi|10|\n | drugi |  | '
const grid = gridIn(TABLE)

/** The lines of a table as the reading of the page takes them, and that it is still one table. */
function read(source: string): (readonly string[])[] {
  const blocks = blocksOf(source)
  const [only] = blocks

  expect(blocks, source).toHaveLength(1)

  return only?.kind === 'table' ? [...only.rows] : []
}

describe('a table taken apart and put together', () => {
  it('is what it was, to the character, for every table of every page and those nobody would write', () => {
    expect(PAGES.length).toBeGreaterThan(15)
    expect(RANDOM.length).toBeGreaterThan(300)

    for (const source of [...PAGES, ...RANDOM, ODD, NEW_TABLE, '|a|b|\n|c|d|']) {
      expect(writeGrid(gridIn(source))).toBe(source)
    }

    expect(PAGES.every(isTable)).toBe(true)
  })

  it('changes in the one cell that was written in, and in no other character, for every cell there is', { timeout: SLOW }, () => {
    let cells = 0

    for (const source of [...PAGES, ...RANDOM, ODD]) {
      const { rows } = gridIn(source)

      rows.forEach((line, row) => {
        line.cells.forEach(({ words }, column) => {
          const next = writeGrid(withWords(gridIn(source), { row, column }, `${words}¤`))
          const [before = '', after = ''] = next.split('¤')

          /* The blanks beside the words are the window's own where the words are changed. */
          expect(source.startsWith(before.slice(0, before.length - words.length).trimEnd())).toBe(true)
          expect(source.endsWith(after.trimStart())).toBe(true)
          expect(at(at(read(next), row), column)).toBe(`${words}¤`)
          cells += 1
        })
      })
    }

    expect(cells).toBeGreaterThan(1500)
  })

  it('is what it was when the words of a cell are put back, blanks around them or not', () => {
    const cell = { row: 1, column: 0 }

    for (const words of ['prvi', '  prvi ']) {
      expect(writeGrid(withWords(withWords(gridIn(ODD), cell, 'x'), cell, words))).toBe(ODD)
    }
  })

  it('holds no bar and no second line in a cell, and says so at once with as many letters', () => {
    expect(oneCell('a|b\nc')).toBe('a/b c')
    /* In an address a slash leads elsewhere, so a bar is written there as an address writes it. */
    expect(oneCell('a|b [c|d](/x?q=a|b|c) e|f [g](/h')).toBe('a/b [c/d](/x?q=a%7Cb%7Cc) e/f [g](/h')
    expect(oneCell('[g](/h|')).toBe('[g](/h%7C')
    expect(writeGrid(withWords(grid, { row: 1, column: 1 }, ' 1|0\n0 '))).toBe(TABLE.replace('| 10 |', '| 1/0 0 |'))
  })

  it('writes an emptied cell as one blank', () => {
    expect(writeGrid(withWords(grid, { row: 1, column: 1 }, ' '))).toBe(TABLE.replace('| 10 |', '| |'))
  })

  it('keeps a row of nothing but dashes a row', () => {
    const dashes = writeGrid(withWords(withWords(grid, { row: 2, column: 0 }, '---'), { row: 2, column: 1 }, ':--'))

    expect(dashes).toBe(TABLE.replace('| drugi | 20 |', '| \\--- | :-- |'))
    expect(read(dashes)).toHaveLength(3)

    const head = writeGrid(withWords(withWords(grid, { row: 0, column: 0 }, '-'), { row: 0, column: 1 }, '-'))

    expect(read(head)).toHaveLength(3)
    expect(isTable(head)).toBe(true)
  })
})

describe('whether lines are a table that can be written in fields', () => {
  it.each([
    ['one with its dashes', TABLE, true],
    ['one with none', '|a|b|\n|c|d|', true],
    ['one row', '|a|', true],
    ['a row that is short', '| a | b |\n|---|---|\n| c |', false],
    ['a row that is long', '| a |\n|---|\n| b | c |', false],
    ['dashes of another width', '| a | b |\n|---|\n| c | d |', false],
    ['dashes under the second row', '| a |\n|---|\n| b |\n|---|\n| c |', false],
    ['dashes over the head', '|---|\n| a |\n| b |', false],
  ])('%s', (_, source, expected) => {
    expect(isTable(source)).toBe(expected)
  })
})

describe('a row and a column', () => {
  it('are put after the one named, with the dashes of the new column under its head', () => {
    expect(writeGrid(addRow(grid, 1))).toBe('| Ime | Cena |\n|:---|---:|\n| prvi | 10 |\n| | |\n| drugi | 20 |')
    expect(writeGrid(addColumn(grid, 0))).toBe('| Ime | | Cena |\n|:---|---|---:|\n| prvi | | 10 |\n| drugi | | 20 |')
    expect(writeGrid(addColumn(gridIn('|a|\n|b|'), 0))).toBe('|a| |\n|b| |')
    expect(widthOf(addColumn(grid, 0))).toBe(3)
  })

  it('are taken out alone, and the row under a head that is taken out is the head', () => {
    expect(writeGrid(deleteRow(grid, 1))).toBe('| Ime | Cena |\n|:---|---:|\n| drugi | 20 |')
    expect(writeGrid(deleteRow(grid, 0))).toBe('| prvi | 10 |\n|:---|---:|\n| drugi | 20 |')
    expect(writeGrid(deleteColumn(grid, 0))).toBe('| Cena |\n|---:|\n| 10 |\n| 20 |')
  })
})

describe('a table with no word in it', () => {
  it('is one where every cell is blank', () => {
    expect(isEmpty(gridIn(NEW_TABLE))).toBe(true)
    expect(isEmpty(withWords(gridIn(NEW_TABLE), { row: 2, column: 1 }, ' \n'))).toBe(true)
    expect(isEmpty(withWords(gridIn(NEW_TABLE), { row: 2, column: 1 }, '0'))).toBe(false)
  })
})

describe('a table drawn in the editor', () => {
  it('is the table the page draws, element for element, for every table of every page', () => {
    const seen = new Set<string>()

    for (const source of [
      ...PAGES,
      TABLE,
      '| | |\n|---|---|\n| bez | glave |',
      '| **jako** _koso_ `kod` | [veza](/pravilnik) i **[jaka](https://runtrace.net/a)** |\n|---|---|\n| pera@primer.rs | 1 |',
    ]) {
      const { container, unmount } = renderWithI18n(createElement(MemoryRouter, null, createElement(Markdown, { text: source, addresses: false })))
      const page = must(container.querySelector('table'))
      const drawn = document.createElement('div')

      drawn.append(DOMSerializer.renderSpec(document, drawnTable(source)).dom)

      /* What a link of the page carries beside its address (where it opens, what is said of it) is the
         page's: in the editor it is not pressed. */
      for (const one of [...page.querySelectorAll('*'), ...drawn.querySelectorAll('*')]) {
        seen.add(one.tagName)

        for (const name of one.getAttributeNames().filter((name) => !['class', 'scope'].includes(name) || one.tagName === 'A')) {
          one.removeAttribute(name)
        }
      }

      page.querySelectorAll('a .visually-hidden, a svg').forEach((one) => one.remove())
      expect(drawn.innerHTML).toBe(page.outerHTML)
      unmount()
    }

    expect([...seen]).toEqual(expect.arrayContaining(['THEAD', 'TH', 'TD', 'STRONG', 'EM', 'CODE', 'A']))
  })

  it('shows a link whose address opens another host as the words it is', () => {
    const drawn = JSON.stringify(drawnTable('| [x](https://www.runtrace.net@zlo.example) | [y](/pravilnik) |'))

    expect(drawn).toContain('zlo.example)')
    expect(drawn).toContain('"href":"/pravilnik"')
    expect(drawn).not.toContain('"href":"https://www.runtrace.net@')
  })
})

function must(one: Element | null): Element {
  if (one === null) {
    throw new Error('the page drew no table')
  }

  return one
}
