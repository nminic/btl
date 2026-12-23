import { closeHistory } from 'prosemirror-history'
import { Fragment, type Node, type ResolvedPos } from 'prosemirror-model'
import { NodeSelection, Selection, TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import { isBlank } from './convert'
import { ruleOf, schema } from './schema'

/*
 * WHAT IS DONE TO A TABLE IN THE EDITOR, without a screen, as every other command of it
 * (`commands.ts`).
 *
 * Ours and not a library's. What a written table can say is a head, rows and one line of words in
 * each cell; the library for tables of ProseMirror brings cells that span others, widths somebody
 * drags and a selection of its own, none of which the page draws. So a table is read here as a grid
 * of cells, changed as one and put back, and every row has as many cells as the head by the way it
 * is built.
 */

/** Where a cell is: the table, the place it begins at in the document, and its row and its column,
 *  the head being row nothing. */
export type CellAt = { table: Node; at: number; row: number; column: number }

/** Whether a block is one line of words of a table. */
export function isCell(node: Node): boolean {
  return node.type === schema.nodes.head_cell || node.type === schema.nodes.table_cell
}

/** The cell a place of the document is in, or nothing where it is in none. A table stands straight
 *  in the document, so its cell is always at the third depth. */
export function cellAt($pos: ResolvedPos): CellAt | null {
  return isCell($pos.parent)
    ? { table: $pos.node(1), at: $pos.before(1), row: $pos.index(1), column: $pos.index(2) }
    : null
}

/** The cell the cursor is in. Of a selection over several, the one it was drawn to. */
export function cellOfCursor(state: EditorState): CellAt | null {
  return cellAt(state.selection.$head)
}

/** A stretch of a document. */
export type Stretch = { from: number; to: number }

/** Whether a place of the document is anywhere inside a table: in a cell, or between two of them. */
export function inTable($pos: ResolvedPos): boolean {
  return $pos.depth > 0 && $pos.node(1).type === schema.nodes.table
}

/**
 * Whether a stretch of the document cuts through a table: it begins or ends inside one, and is not
 * whole within the words of one cell. A table that lies inside the stretch whole is not cut.
 *
 * The one question asked of what is selected (`overCells`) and of what a change replaces (`keep.ts`)
 * alike, so there is no kind of selection, and no road to a change, that only one of them knows.
 */
export function cutsTable($from: ResolvedPos, $to: ResolvedPos): boolean {
  return (inTable($from) || inTable($to)) && !($from.sameParent($to) && isCell($from.parent))
}

/** Whether what is selected cuts through a table: it runs over several cells, from a cell to the
 *  words outside, or it is a cell or a row selected as the block it is. */
export function overCells(state: EditorState): boolean {
  return cutsTable(state.selection.$from, state.selection.$to)
}

/** Whether a table lies in one stretch of a document whole and in another one not. */
export function takesTable(doc: Node, taken: Stretch, asked: Stretch): boolean {
  const within = ({ from, to }: Stretch, start: number, block: Node) => from <= start && start + block.nodeSize <= to
  let takes = false

  doc.forEach((block, start) => {
    takes ||= block.type === schema.nodes.table && within(taken, start, block) && !within(asked, start, block)
  })

  return takes
}

/** Whether every row of every table has as many cells as its head. */
export function regular(doc: Node): boolean {
  return doc.children.every(
    (block) => block.type !== schema.nodes.table || new Set(block.children.map((row) => row.childCount)).size === 1,
  )
}

/** The words of every cell, row by row. */
type Grid = readonly (readonly Fragment[])[]

function gridOf(table: Node): Grid {
  return table.children.map((row) => row.children.map((one) => one.content))
}

function tableOf(grid: Grid, rule: readonly string[] | null): Node {
  return schema.nodes.table.create(
    { rule },
    grid.map((row, index) =>
      (index === 0 ? schema.nodes.table_head : schema.nodes.table_row).create(
        null,
        row.map((words) => (index === 0 ? schema.nodes.head_cell : schema.nodes.table_cell).create(null, words)),
      ),
    ),
  )
}

/** The place where the words of a cell end. */
function endOf(table: Node, at: number, row: number, column: number): number {
  const line = table.child(row)
  const above = table.children.slice(0, row).reduce((size, one) => size + one.nodeSize, 0)
  const before = line.children.slice(0, column).reduce((size, one) => size + one.nodeSize, 0)

  /* One in for the table, one for the row and one for the cell. */
  return at + 3 + above + before + line.child(column).content.size
}

/** Said of a change that means the whole table the cursor is in (its buttons, Enter in its last row), so
 *  the guard over the tables (`keep.ts`) does not take it for the cells that are selected deleted. */
export const WHOLE = 'wholeTable'

/** The cursor put at the end of a cell. */
function goTo(tr: Transaction, table: Node, at: number, row: number, column: number): Transaction {
  return tr.setSelection(TextSelection.create(tr.doc, endOf(table, at, row, column))).scrollIntoView()
}

/** A table put in the place of the one that was, and the cursor in one of its cells. Its own step of
 *  the history, so one undo takes back a row and not the words written before it. */
function put(state: EditorState, place: CellAt, table: Node, row: number, column: number): Transaction {
  const tr = closeHistory(state.tr)
    .setMeta(WHOLE, true)
    .replaceWith(place.at, place.at + place.table.nodeSize, table)

  return goTo(tr, table, place.at, row, column)
}

/** The table taken out, with an empty paragraph where it stood for the cursor to be in. */
function removed(state: EditorState, place: CellAt): Transaction {
  const tr = closeHistory(state.tr)
    .setMeta(WHOLE, true)
    .replaceWith(place.at, place.at + place.table.nodeSize, schema.nodes.paragraph.create())

  return tr.setSelection(TextSelection.create(tr.doc, place.at + 1)).scrollIntoView()
}

/** A new row under the one the place is in, with the cursor in the first of its cells. */
export function addRow(state: EditorState, place: CellAt): Transaction {
  const grid = gridOf(place.table)
  const row = place.row + 1
  const empty = place.table.child(0).children.map(() => Fragment.empty)

  return put(state, place, tableOf(grid.toSpliced(row, 0, empty), ruleOf(place.table)), row, 0)
}

/** A new column after the one the place is in, with the cursor in it, in the row it was in. */
export function addColumn(state: EditorState, place: CellAt): Transaction {
  const column = place.column + 1
  const grid = gridOf(place.table).map((row) => row.toSpliced(column, 0, Fragment.empty))
  const rule = ruleOf(place.table)?.toSpliced(column, 0, '---') ?? null

  return put(state, place, tableOf(grid, rule), place.row, column)
}

/**
 * The row the place is in, taken out. The row under the head becomes the head where the head is
 * taken out, because a table has one always; the only row takes the table with it.
 */
export function deleteRow(state: EditorState, place: CellAt): Transaction {
  const grid = gridOf(place.table).toSpliced(place.row, 1)

  return grid.length === 0
    ? removed(state, place)
    : put(state, place, tableOf(grid, ruleOf(place.table)), Math.min(place.row, grid.length - 1), place.column)
}

/** The column the place is in, taken out, and the table with it where it was the only one. */
export function deleteColumn(state: EditorState, place: CellAt): Transaction {
  const grid = gridOf(place.table).map((row) => row.toSpliced(place.column, 1))
  const width = place.table.child(0).childCount - 1
  const rule = ruleOf(place.table)?.toSpliced(place.column, 1) ?? null

  return width === 0
    ? removed(state, place)
    : put(state, place, tableOf(grid, rule), place.row, Math.min(place.column, width - 1))
}

/** What the button makes: a head and two rows under it, of two columns, empty. */
const NEW: Grid = [0, 1, 2].map(() => [Fragment.empty, Fragment.empty])

/** A new table: in the place of the paragraph the cursor is in where there is no word in it, and
 *  after the block it is in where there is. Not inside a table, which holds no other. */
export const insertTable: Command = (state, dispatch) => {
  const { $from, $to } = state.selection

  if (inTable($from) || inTable($to)) {
    return false
  }

  const block = $to.node(Math.min(1, $to.depth))
  const empty = block.type === schema.nodes.paragraph && isBlank(block)
  const after = $to.depth === 0 ? $to.pos : $to.after(1)
  const from = empty ? $to.before(1) : after

  const table = tableOf(NEW, ['---', '---'])

  dispatch?.(goTo(closeHistory(state.tr).replaceWith(from, after, table), table, from, 0, 0))

  return true
}

/**
 * Tab and Shift+Tab: the next cell and the one before it, and out of the table where there is none.
 *
 * From the last cell the cursor goes to the buttons under the table (`leave`), the first of which
 * adds a row, and from the first one back out of the editor, so the table is not a trap for whoever
 * has no pointer (WCAG 2.2 SC 2.1.2).
 */
export function step(by: 1 | -1, leave?: (place: CellAt) => boolean): Command {
  return (state, dispatch) => {
    const place = cellOfCursor(state)

    if (place === null) {
      return false
    }

    const width = place.table.child(0).childCount
    const next = place.row * width + place.column + by

    if (next < 0) {
      return false
    }

    if (next >= width * place.table.childCount) {
      return leave?.(place) === true
    }

    dispatch?.(goTo(state.tr, place.table, place.at, Math.floor(next / width), next % width))

    return true
  }
}

/** Enter in a cell: the cell under it, and a new row where there is none. Never a second line, which
 *  a cell of a written table cannot hold. */
export const enterCell: Command = (state, dispatch) => {
  const place = cellOfCursor(state)

  if (place === null) {
    return false
  }

  const under = place.row + 1

  dispatch?.(
    under === place.table.childCount
      ? addRow(state, place)
      : goTo(state.tr, place.table, place.at, under, place.column),
  )

  return true
}

/** A key that does nothing in a cell, so the browser does nothing of its own with it either. */
export const nothingInCell: Command = (state) => cellOfCursor(state) !== null

/** Backspace at the start of a cell and Delete at the end of one: the cell beside it is not joined. */
export function edgeOfCell(edge: 'start' | 'end'): Command {
  return (state) => {
    const { empty, $from } = state.selection
    const at = edge === 'start' ? 0 : $from.parent.content.size

    return empty && isCell($from.parent) && $from.parentOffset === at
  }
}

/**
 * The arrows up and down, from the edge of the words of a cell (`atEdge`): the cell over it or under
 * it, and out of the table from the first row and the last. Left to itself Chrome goes along the row
 * first and reaches the next one by its first cell (measured 23.12.2026).
 *
 * Where no words stand outside to go to, a paragraph is put there. Without it nothing could be written
 * in front of a table that begins a text, or between two of them. The same for a drawing that is
 * selected.
 */
export function acrossRows(by: 1 | -1, atEdge: () => boolean): Command {
  return (state, dispatch) => {
    const place = cellOfCursor(state)
    const { from } = state.selection
    const drawing = state.selection instanceof NodeSelection && state.selection.node.type === schema.nodes.drawing

    if ((place === null && !drawing) || !atEdge()) {
      return false
    }

    if (place !== null && place.table.maybeChild(place.row + by) !== null) {
      dispatch?.(goTo(state.tr, place.table, place.at, place.row + by, place.column))

      return true
    }

    /* Of the block the cursor is in, and not of the one where the selection began, which may be the
       words above the table. */
    const start = place === null ? from : place.at
    const index = state.doc.resolve(start).index(0)
    const beside = state.doc.maybeChild(index + by)
    const at = by === -1 ? start : start + state.doc.child(index).nodeSize

    if (beside !== null && beside.type !== schema.nodes.table && beside.type !== schema.nodes.drawing) {
      dispatch?.(state.tr.setSelection(Selection.near(state.doc.resolve(at), by)).scrollIntoView())

      return true
    }

    const tr = state.tr.insert(at, schema.nodes.paragraph.create())

    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView())

    return true
  }
}

/**
 * A stretch of the text taken out where it cuts through a table: the words go and the cells stay, as
 * they do in every editor of tables, and a block that lies in it whole goes whole, unless it is the
 * place of a drawing. The cursor is put where the stretch began.
 */
export function clear(tr: Transaction, { from, to }: Stretch): Transaction {
  const parts: Stretch[] = []

  tr.doc.forEach((block, start) => {
    const end = start + block.nodeSize

    if (from <= start && end <= to) {
      if (block.type !== schema.nodes.drawing) {
        parts.push({ from: start, to: end })
      }

      return
    }

    block.descendants((node, inside) => {
      const first = start + 1 + inside + 1
      const words = { from: Math.max(from, first), to: Math.min(to, first + node.content.size) }

      if (node.isTextblock && words.from < words.to) {
        parts.push(words)
      }

      return !node.isTextblock
    })

    const words = { from: Math.max(from, start + 1), to: Math.min(to, end - 1) }

    if (block.isTextblock && words.from < words.to) {
      parts.push(words)
    }
  })

  for (const part of parts.reverse()) {
    tr.delete(part.from, part.to)
  }

  return tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.map(from, -1)), 1))
}
