import type { DOMOutputSpec } from 'prosemirror-model'
import { blocksOf, inlineOf, type Inline } from '../markdownText'
import { heldApart, partsOf } from '../references'
import '../../styles/table.css'

/*
 * A WRITTEN TABLE, AS THE LINES IT IS KEPT IN AND AS THE FIELDS IT IS WRITTEN IN.
 *
 * The editor holds a table as its lines, to the character (`table` in `schema.ts`). The window that
 * writes it (`TableDialog.tsx`) takes the lines apart into cells, and puts them together again: a cell
 * whose words are what they were goes back with the blanks it was written with, and so does the dashed
 * line, so a change in one field is a change in one place of the text.
 *
 * What stands in a field is what stands in the text, `**bold**` and `[link](/address)` included, and
 * what cannot stand in a cell of a written table is not let in: a bar ends a cell and the page has no
 * way of reading one inside it, so it becomes a slash, or `%7C` in an address, and a line break becomes a blank.
 */

/** A cell: its words, and the characters it was written with between its two bars. */
type Cell = { words: string; written: string }

/** A line of a table, with whatever stands before its first bar and after its last. */
type Line = { before: string; cells: readonly Cell[]; after: string }

/** A table: its rows, the head first, and the dashed line under the head where it was written with
 *  one. The page draws no alignment, so what the dashes say is kept and offered nowhere. */
export type Grid = { rows: readonly Line[]; rule: Line | null }

/** Where a cell stands, the head being row nothing. */
export type CellAt = { row: number; column: number }

const EMPTY: Cell = { words: '', written: ' ' }

function lineOf(text: string): Line {
  const core = text.trim()
  const start = text.indexOf(core)

  return {
    before: text.slice(0, start),
    cells: core.slice(1, -1).split('|').map((written) => ({ words: written.trim(), written })),
    after: text.slice(start + core.length),
  }
}

/** Whether a line is the dashed one, which the reading of the page says by finding no row in it. */
function dashed(line: string): boolean {
  return blocksOf(line).some((block) => block.kind === 'table' && block.rows.length === 0)
}

/** Words as one cell can hold them. A bar in the address of a link, also of one still being typed, is written the way an
 *  address writes it, since a slash there would lead elsewhere. Each letter is decided by the ones before it, so what
 *  stands before the cursor of a field comes out the same alone. */
export function oneCell(words: string): string {
  return words
    .replace(/\]\([^\s)]*/g, (address) => address.replaceAll('|', '%7C'))
    .replaceAll('|', '/')
    .replaceAll('\n', ' ')
}

/** Words written between two bars. */
export function asCell(words: string): string {
  const inside = oneCell(words).trim()

  return inside === '' ? ' ' : ` ${inside} `
}

function written({ before, cells, after }: Line): string {
  const inside = cells.map((cell) =>
    oneCell(cell.words).trim() === cell.written.trim() ? cell.written : asCell(cell.words),
  )

  return `${before}|${inside.join('|')}|${after}`
}

/** A row of nothing but dashes would be read as the line under the head and lost, so the first of them
 *  is made a word. */
function writtenRow(line: Line): string {
  const row = written(line)

  return dashed(row) ? row.replace('-', '\\-') : row
}

/** The lines of a table, taken apart. */
export function gridIn(source: string): Grid {
  const lines = source.split('\n')
  const [rule] = lines.slice(1, 2).filter(dashed)

  return {
    rows: (rule === undefined ? lines : lines.toSpliced(1, 1)).map(lineOf),
    rule: rule === undefined ? null : lineOf(rule),
  }
}

/** The lines again. */
export function writeGrid({ rows, rule }: Grid): string {
  const lines = rows.map(writtenRow)

  return (rule === null ? lines : lines.toSpliced(1, 0, written(rule))).join('\n')
}

/**
 * Whether the lines are a table a writer could keep in fields. They are not where a row is shorter or
 * longer than the head, or where a dashed line stands anywhere but under it: such a table stays the
 * lines it is written in (`kept`), which is the one shape in which it can be put right.
 */
export function isTable(source: string): boolean {
  const { rows, rule } = gridIn(source)
  const widths = new Set([...rows, ...(rule === null ? [] : [rule])].map((line) => line.cells.length))

  return widths.size === 1 && !rows.some((row) => dashed(written(row)))
}

/** Whether there is no word in it. */
export function isEmpty({ rows }: Grid): boolean {
  return rows.every((row) => row.cells.every((cell) => cell.words.trim() === ''))
}

/** What the window of a new table opens with: a head and two rows under it, of two columns. */
export const NEW_TABLE = '| | |\n|---|---|\n| | |\n| | |'

export function widthOf(grid: Grid): number {
  return Math.max(...grid.rows.map((row) => row.cells.length))
}

/** Every line of a table, the dashed one with the others, with its cells changed. */
function eachLine(grid: Grid, change: (cells: readonly Cell[], dashes: boolean) => Cell[]): Grid {
  return {
    rows: grid.rows.map((row) => ({ ...row, cells: change(row.cells, false) })),
    rule: grid.rule === null ? null : { ...grid.rule, cells: change(grid.rule.cells, true) },
  }
}

export function withWords(grid: Grid, at: CellAt, words: string): Grid {
  return {
    ...grid,
    rows: grid.rows.map((row, index) =>
      index === at.row
        ? { ...row, cells: row.cells.map((cell, column) => (column === at.column ? { ...cell, words } : cell)) }
        : row,
    ),
  }
}

/** An empty row under the one named. */
export function addRow(grid: Grid, under: number): Grid {
  const cells = Array.from({ length: widthOf(grid) }, () => EMPTY)

  return { ...grid, rows: grid.rows.toSpliced(under + 1, 0, { before: '', cells, after: '' }) }
}

/** An empty column after the one named. */
export function addColumn(grid: Grid, after: number): Grid {
  return eachLine(grid, (cells, dashes) =>
    cells.toSpliced(after + 1, 0, dashes ? { words: '---', written: '---' } : EMPTY),
  )
}

/** The row taken out. The one under the head becomes the head where the head is taken out, because a
 *  table has one always. */
export function deleteRow(grid: Grid, row: number): Grid {
  return { ...grid, rows: grid.rows.toSpliced(row, 1) }
}

export function deleteColumn(grid: Grid, column: number): Grid {
  return eachLine(grid, (cells) => cells.toSpliced(column, 1))
}

/** The words of a cell as the page draws them (`Table` in `Markdown.tsx`): no mailbox in them is a
 *  link, and the host of a link is asked as everywhere in the editor (`line` in `convert.ts`). */
function drawnWords(pieces: readonly Inline[], numberOf: (key: string) => string): (DOMOutputSpec | string)[] {
  const wordsIn = (text: string): (DOMOutputSpec | string)[] =>
    partsOf(text).map((part) => ('to' in part ? ['span', { class: 'page-reference' }, numberOf(part.to)] : part.words))

  return pieces.flatMap((piece): (DOMOutputSpec | string)[] => {
    if (piece.kind === 'strong' || piece.kind === 'em') {
      return [[piece.kind, ...drawnWords(piece.children, numberOf)]]
    }

    if (piece.kind === 'link') {
      return [['a', { href: piece.url }, ...drawnWords(piece.children, numberOf)]]
    }

    return piece.kind === 'code' ? [['code', ...wordsIn(piece.text)]] : wordsIn(piece.text)
  })
}

/** A table as the page draws it, without a head where the first row says nothing, as there. What it refers to is drawn as the
 *  number it has, which the caller knows; where the editor knows no numbers its cells are the words they are. */
export function drawnTable(source: string, numberOf?: (key: string) => string): DOMOutputSpec {
  const read = (words: string) => inlineOf(numberOf === undefined ? words : heldApart(words), false, true)
  const row = (tag: string, attributes: Record<string, string>) => (cells: readonly string[]): DOMOutputSpec => [
    'tr',
    ...cells.map((words): DOMOutputSpec => [tag, attributes, ...drawnWords(read(words), numberOf ?? String)]),
  ]
  const rows = blocksOf(source)
    .filter((block) => block.kind === 'table')
    .flatMap((block) => block.rows)
  const head = rows.slice(0, 1).filter((cells) => cells.some((words) => words !== ''))

  return [
    'table',
    { class: 'table markdown__table' },
    ...head.map((cells): DOMOutputSpec => ['thead', row('th', { scope: 'col' })(cells)]),
    ['tbody', ...rows.slice(1).map(row('td', {}))],
  ]
}
