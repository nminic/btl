import { closeHistory } from 'prosemirror-history'
import type { Node } from 'prosemirror-model'
import { NodeSelection, Selection, TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import { isBlank } from './convert'
import { schema } from './schema'

/*
 * WHAT IS DONE TO A TABLE IN THE TEXT, without a screen, as every other command of the editor
 * (`commands.ts`): one block, put in, put in the place of another, and taken out.
 *
 * Nothing is typed in it where it stands. Until the third round of the review of PR 977 its cells were
 * part of the text, and twice what was selected across the edge of one (from a cell to the words
 * outside, over a whole table) took words nobody had selected, each time by a road the one before had
 * not named. A block with nothing inside has no such edge. Its words are written in the fields of a
 * window (`TableDialog.tsx`).
 */

/** Whether a block is one the cursor cannot stand in. */
export function isWhole(block: Node): boolean {
  return block.type === schema.nodes.table || block.type === schema.nodes.drawing
}

/** Where the table that is selected stands, or nothing where none is. */
export function selectedTable({ selection }: EditorState): number | null {
  return selection instanceof NodeSelection && selection.node.type === schema.nodes.table ? selection.from : null
}

/**
 * A table with these lines, in the place of the one that stands `at`, and selected.
 *
 * A new one, with no such place, goes where the paragraph the cursor is in was, if there is no word in
 * it, and after the block the cursor is in if there is: a list is not cut in two by it. Its own step of
 * the history, so one undo takes back the table and not the words written before it.
 */
export function putTable(state: EditorState, at: number | null, source: string): Transaction {
  const { $to } = state.selection
  const block = $to.node(Math.min(1, $to.depth))
  const after = $to.depth === 0 ? $to.pos : $to.after(1)
  const empty = block.type === schema.nodes.paragraph && isBlank(block)
  const [from, to] = at === null ? [empty ? $to.before(1) : after, after] : [at, at + 1]
  const tr = closeHistory(state.tr).replaceWith(from, to, schema.nodes.table.create({ source }))

  return tr.setSelection(NodeSelection.create(tr.doc, from)).scrollIntoView()
}

/** The table taken out. */
export function takeTable(state: EditorState, at: number): Transaction {
  const tr = closeHistory(state.tr).delete(at, at + 1)

  return tr.setSelection(Selection.near(tr.doc.resolve(at))).scrollIntoView()
}

/**
 * The arrows up and down from a table or a drawing that is selected: to the words beside it, and to a
 * new paragraph where no words stand there. Without it nothing could be written in front of one that
 * begins a text, or between two of them.
 */
export function besideBlock(by: 1 | -1): Command {
  return (state, dispatch) => {
    const { from, to } = state.selection

    if (!(state.selection instanceof NodeSelection) || !isWhole(state.selection.node)) {
      return false
    }

    const beside = state.doc.maybeChild(state.doc.resolve(from).index(0) + by)
    const at = by === -1 ? from : to

    if (beside !== null && !isWhole(beside)) {
      dispatch?.(state.tr.setSelection(Selection.near(state.doc.resolve(at), by)).scrollIntoView())

      return true
    }

    const tr = state.tr.insert(at, schema.nodes.paragraph.create())

    dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + 1)).scrollIntoView())

    return true
  }
}
