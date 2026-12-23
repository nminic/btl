import { closeHistory, isHistoryTransaction } from 'prosemirror-history'
import type { Node } from 'prosemirror-model'
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from 'prosemirror-state'
import { isBlank, NEITHER, toMarkdown, type Can } from './convert'
import type { Origin } from './origin'
import { schema } from './schema'
import { isWhole, selectedTable, TABLE_CHANGED } from './table'

/*
 * WHAT THE EDITOR HOLDS ON TO, whatever is done in it.
 *
 * Two things. The text it was handed, beside what it holds of it, so a block nobody touched is
 * written the way it was (`origin.ts`). And, where a screen asks for tables or for the place of a
 * drawing, what a change must never break: the drawing of a section is moved and not deleted, and a
 * table goes only where it was selected or its window says so.
 *
 * The second is asked of every change on its way in (`guarded`) and not of the keys, because there
 * is no list of the roads by which a text is deleted: a key, a cut, words typed or pasted over what
 * is selected, words dragged elsewhere, a keyboard of a telephone that hands over a finished change.
 */

type Kept = { origin: Origin; can: Can }

const KEY = new PluginKey<Kept>('kept')
const NOTHING: Kept = { origin: { lead: '', blocks: [] }, can: NEITHER }

/** The plugin that carries them: handed in with the text, and never changed after. */
export function keeping(kept: Kept): Plugin<Kept> {
  return new Plugin<Kept>({ key: KEY, state: { init: () => kept, apply: (_, before) => before } })
}

const keptIn = (state: EditorState): Kept => KEY.getState(state) ?? NOTHING

export function canOf(state: EditorState): Can {
  return keptIn(state).can
}

/** The text of a document of this editor, as it would be kept. */
export function writtenOf(state: EditorState, doc: Node = state.doc): string {
  return toMarkdown(doc.content, keptIn(state).origin)
}

/** Said of a change that would have taken the drawing out, so the screen can say why it stayed. */
export const DRAWING_STAYED = 'drawingStayed'

/** The places of the drawings of a document. */
export function drawingsOf(doc: Node): number[] {
  const found: number[] = []

  doc.forEach((block, at) => {
    if (block.type === schema.nodes.drawing) {
      found.push(at)
    }
  })

  return found
}

/** Words behind the last block where it holds none of its own, so there is somewhere to write after
 *  a table and after a drawing. Written as nothing while they are empty. */
export function withRoomBehind(doc: Node): Node {
  return needsRoom(doc) ? doc.copy(doc.content.addToEnd(schema.nodes.paragraph.create())) : doc
}

function needsRoom(doc: Node): boolean {
  return doc.lastChild !== null && isWhole(doc.lastChild)
}

/** A block put back where it stood: between the words before it and the words after it, also where the
 *  change made one block of the two, with the cursor behind the words the change brought: the next letter of a word
 *  typed over what was selected belongs to its first. What was brought in the place of it alone stands after it. */
function putBack(tr: Transaction, at: number, block: Node): void {
  const $at = tr.doc.resolve(tr.mapping.map(at))

  if ($at.depth === 0) {
    tr.insert($at.pos, block)
  } else if ($at.pos === $at.start(1)) {
    tr.insert($at.before(1), block)
  } else if ($at.depth === 1 && $at.pos < $at.end(1)) {
    tr.split($at.pos).insert($at.pos + 1, block)
    tr.setSelection(TextSelection.create(tr.doc, $at.pos))
  } else {
    tr.insert($at.after(1), block)
  }
}

/**
 * A change, as it may happen in this editor. Every change goes through here before it is applied
 * (`MarkdownEditor.tsx`), but the ones that take back or repeat a change that already did.
 */
export function guarded(state: EditorState, tr: Transaction): Transaction {
  if (!tr.docChanged || isHistoryTransaction(tr)) {
    return tr
  }

  const kept = tr.getMeta(TABLE_CHANGED) === true ? tr : keepingTables(state, tr)
  const before = drawingsOf(state.doc)
  const after = drawingsOf(kept.doc)

  if (before[0] !== undefined && after.length === 0) {
    putBack(kept, before[0], schema.nodes.drawing.create())

    if (kept.doc.eq(state.doc)) {
      return state.tr.setMeta(DRAWING_STAYED, true)
    }

    kept.setMeta(DRAWING_STAYED, true)
  } else if (after.length > Math.max(1, before.length)) {
    const own = new Set(
      before.map((at) => kept.mapping.mapResult(at, 1)).flatMap((one) => (one.deleted ? [] : [one.pos])),
    )
    const [first] = own.size === 0 ? after : own

    for (const at of after.filter((one) => one !== first && !own.has(one)).reverse()) {
      kept.delete(at, at + 1)
    }
  }

  if (needsRoom(kept.doc)) {
    kept.insert(kept.doc.content.size, schema.nodes.paragraph.create())
  }

  return kept
}

/**
 * The change, with every table put back that it took and nobody asked it to.
 *
 * A table goes with what is selected around it, and alone where it is selected and nothing is brought in its
 * place (Backspace, Delete, a cut) or a table is. Not when a letter is typed: a table is selected when its
 * window closes and when an arrow reaches it, and the words, whatever brings them, stand after it. And not when
 * it was selected by nobody: a browser that deletes by itself, for a keyboard of a telephone, was seen to take
 * the block beside the one it was asked to.
 *
 * A change read off the screen says a block again that is still there, so a table is gone where there is no
 * other with its lines in the place of it.
 */
function keepingTables(state: EditorState, tr: Transaction): Transaction {
  const { from, to } = state.selection
  const chosen = selectedTable(state)
  const taken = tablesOf(state.doc).filter(({ at }) => tr.mapping.mapResult(at).deletedAfter)
  const stayed = tablesOf(state.doc).filter(({ at }) => !tr.mapping.mapResult(at).deletedAfter)
  const said = tablesOf(tr.doc).map(({ block }) => block)

  for (const { block, at } of [...stayed, ...taken]) {
    const again = said.findIndex((one) => one.eq(block))
    const goes = from <= at && at < to && (at !== chosen || !brought(tr, at))

    if (again !== -1) {
      said.splice(again, 1)
    } else if (!goes) {
      putBack(tr, at, block)
    }
  }

  return tr
}

function tablesOf(doc: Node): { block: Node; at: number }[] {
  const found: { block: Node; at: number }[] = []

  doc.forEach((block, at) => {
    if (block.type === schema.nodes.table) {
      found.push({ block, at })
    }
  })

  return found
}

/** Whether something that is no table stands where the block at that place was. */
function brought(tr: Transaction, at: number): boolean {
  const [from, to] = [tr.mapping.map(at, -1), tr.mapping.map(at + 1)]

  return from !== to && !tablesOf(tr.doc).some((table) => from <= table.at && table.at < to)
}

/** The blocks a table or a drawing would be moved over, going up or down: the nearest one with words in it, and
 *  every empty one on the way. Nothing where there is none. */
function overBlocks(doc: Node, index: number, by: 1 | -1): number | null {
  for (let next = index + by; doc.maybeChild(next) !== null; next += by) {
    const block = doc.child(next)

    if (!block.isTextblock || !isBlank(block)) {
      return next
    }
  }

  return null
}

/** Whether a table or a drawing can be moved that way at all. */
export function canMove(doc: Node, at: number, by: 1 | -1): boolean {
  return overBlocks(doc, doc.resolve(at).index(0), by) !== null
}

/** The table or the drawing that stands `at`, moved over the block above it or under it, and where it stands now. */
export function move(state: EditorState, at: number, by: 1 | -1): { tr: Transaction; at: number } | null {
  const over = overBlocks(state.doc, state.doc.resolve(at).index(0), by)

  if (over === null) {
    return null
  }

  const start = state.doc.children.slice(0, over).reduce((size, block) => size + block.nodeSize, 0)
  const target = by === -1 ? start : start + state.doc.child(over).nodeSize - 1
  const tr = closeHistory(state.tr).delete(at, at + 1).insert(target, state.doc.slice(at, at + 1).content)

  return { tr, at: target }
}
