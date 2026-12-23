import { closeHistory } from 'prosemirror-history'
import type { Node, ResolvedPos } from 'prosemirror-model'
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

/** Said of a change that is asked of a table itself, by its window, so it is not taken for one that lost it
 *  (`keepingTables` in `keep.ts`). */
export const TABLE_CHANGED = 'tableChanged'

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
  const tr = closeHistory(state.tr).replaceWith(from, to, schema.nodes.table.create({ source })).setMeta(TABLE_CHANGED, true)

  return tr.setSelection(NodeSelection.create(tr.doc, from)).scrollIntoView()
}

/** The table taken out. */
export function takeTable(state: EditorState, at: number): Transaction {
  const tr = closeHistory(state.tr).delete(at, at + 1).setMeta(TABLE_CHANGED, true)

  return tr.setSelection(Selection.near(tr.doc.resolve(at))).scrollIntoView()
}

/** The table or the drawing that stands right beside the cursor, which is at the edge of the block above it
 *  or under it (of a list, in its last item or its first), and where it stands. */
function wholeBeside({ selection: { $from, empty }, doc }: EditorState, by: 1 | -1): { block: Node; at: number } | null {
  const edge = by === -1 ? 0 : $from.parent.content.size
  const inside = Array.from({ length: Math.max(0, $from.depth - 1) }, (_, above) => above + 1)
  const block = doc.maybeChild($from.index(0) + by)

  if (
    !empty ||
    $from.depth === 0 ||
    $from.parentOffset !== edge ||
    !inside.every((depth) => $from.index(depth) === (by === -1 ? 0 : $from.node(depth).childCount - 1)) ||
    block === null ||
    !isWhole(block)
  ) {
    return null
  }

  return { block, at: by === -1 ? $from.before(1) - 1 : $from.after(1) }
}

/**
 * Backspace at the start of the words under a table, and Delete at the end of the words above one: the table
 * is selected, and the next press takes it out. The editor's own answer to the first press is the table gone,
 * which nobody selected and whose words nobody saw go. A drawing needs no such step, since it stays, and an
 * empty paragraph is what the key takes first.
 */
export function towardsTable(by: 1 | -1): Command {
  return (state, dispatch) => {
    const beside = wholeBeside(state, by)

    if (beside === null || beside.block.type !== schema.nodes.table || state.selection.$from.parent.content.size === 0) {
      return false
    }

    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, beside.at)).scrollIntoView())

    return true
  }
}

/** Whether the first thing in a text is a table or a drawing, which no cursor stands in. */
export function beginsWithWhole({ doc }: EditorState): boolean {
  return doc.firstChild !== null && isWhole(doc.firstChild)
}

/** Whether a table or a drawing is among what is selected. */
export function holdsWhole({ doc, selection: { from, to } }: EditorState): boolean {
  let holds = false

  doc.nodesBetween(from, to, (block) => {
    holds ||= isWhole(block)

    return false
  })

  return holds
}

/** Whether deleting that way, from where the cursor is or what is selected, meets a table or a drawing. */
export function meetsWhole(state: EditorState, by: 1 | -1): boolean {
  return holdsWhole(state) || wholeBeside(state, by) !== null
}

/**
 * What is selected where both ends of it are in tables or in drawings, or beside them, and in no words: the one
 * block, where it is one. A browser can hold a stretch of the words of a table, though nothing here lets a
 * hand make one (`user-select` in `MarkdownEditor.css`), and read as words it is the cursor in the paragraph
 * beside the table, whose letters the next key would take.
 */
export function wholeBetween($one: ResolvedPos, $other: ResolvedPos): NodeSelection | null {
  const [$from, $to] = $one.pos <= $other.pos ? [$one, $other] : [$other, $one]

  if ($from.depth > 0 || $to.depth > 0 || $to.pos - $from.pos > 1 || $to.nodeBefore === null || !isWhole($to.nodeBefore)) {
    return null
  }

  return NodeSelection.create($to.doc, $to.pos - 1)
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

/**
 * Somewhere to write, made before a keyboard begins to put a word together: what it puts together is written by the
 * browser and not by the editor, and over a block that cannot be written in the browser puts it wherever it likes.
 *
 * After a table or a drawing that is selected, a paragraph. Where a table or a drawing is among what is selected, or
 * nothing but one is left beside it (a whole list between two tables), what is selected goes first, as the word would
 * have it go, and the word is begun in a text that stands still: a drawing put back under a word that is half written
 * leaves its first letter on one side and the rest on the other.
 *
 * A new paragraph has a space in it, and so has one that nothing is left in; the text is written without it. In an
 * empty one Chrome loses the first letter it wrote and writes it again.
 */
export const roomToWrite: Command = (state, dispatch) => {
  const { selection } = state
  const block = selection instanceof NodeSelection && isWhole(selection.node)
  const tr = block ? state.tr : state.tr.deleteSelection()

  if (!(tr.selection instanceof NodeSelection)) {
    if (!holdsWhole(state)) {
      return false
    }

    if (tr.selection.$from.parent.content.size === 0) {
      tr.insertText(' ')
    }

    dispatch?.(tr.scrollIntoView())

    return true
  }

  const at = tr.mapping.map(block ? selection.to : selection.from)

  tr.insert(at, schema.nodes.paragraph.create(null, schema.text(' ')))
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, at + 2)).scrollIntoView())

  return true
}
