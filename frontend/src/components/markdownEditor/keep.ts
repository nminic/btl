import { closeHistory, isHistoryTransaction } from 'prosemirror-history'
import { Fragment, type Node } from 'prosemirror-model'
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from 'prosemirror-state'
import { Mapping, ReplaceStep } from 'prosemirror-transform'
import { isBlank, NEITHER, toMarkdown, type Can } from './convert'
import type { Origin } from './origin'
import { schema } from './schema'
import { ownStep } from './step'
import { emptyParagraph, isWhole, selectedTable, TABLE_CHANGED } from './table'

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

/** Where the blocks of a document stand that are of the kind asked for. */
function placesOf(doc: Node, asked: (block: Node, index: number) => boolean): number[] {
  const found: number[] = []

  doc.forEach((block, at, index) => {
    if (asked(block, index)) {
      found.push(at)
    }
  })

  return found
}

/** The places of the drawings of a document. */
export function drawingsOf(doc: Node): number[] {
  return placesOf(doc, (block) => block.type === schema.nodes.drawing)
}

/** Whether a table or a drawing stands at that place of the text, or the text ends there. */
function noWordsAt(doc: Node, index: number): boolean {
  const block = doc.maybeChild(index)

  return block === null || isWhole(block)
}

/** The places where no cursor could stand: before a table or a drawing the text begins with, between two of them, and
 *  after one it ends with. From the last to the first. */
function placesWithoutRoom(doc: Node): number[] {
  const before = placesOf(doc, (block, index) => isWhole(block) && noWordsAt(doc, index - 1))

  return (noWordsAt(doc, doc.childCount - 1) ? [...before, doc.content.size] : before).reverse()
}

/** The empty paragraphs that stand in such places. */
function roomsOf(doc: Node): number[] {
  return placesOf(
    doc,
    (block, index) => emptyParagraph(block) && noWordsAt(doc, index - 1) && noWordsAt(doc, index + 1) && doc.childCount > 1,
  )
}

/**
 * The text with an empty paragraph wherever a cursor could otherwise not stand: a browser that is pressed beside a
 * table with no words on that side of it puts its cursor out of the editor or into words further on, and what is
 * typed then is written nowhere, or loses its letters. It is no part of the text: written as nothing, and drawn low
 * (`MarkdownEditor.css`).
 */
export function withRoom(doc: Node): Node {
  return placesWithoutRoom(doc).reduce(
    (now, at) => now.copy(now.content.cut(0, at).append(Fragment.from(schema.nodes.paragraph.create())).append(now.content.cut(at))),
    doc,
  )
}

/** The same of a change: such a paragraph wherever one is missing, and none left behind where a table or a drawing
 *  was deleted or moved away from it, but the one the cursor is in. */
function keepingRoom(state: EditorState, tr: Transaction): Transaction {
  if (placesOf(state.doc, isWhole).some((at) => tr.mapping.mapResult(at).deletedAfter)) {
    const left = roomsOf(state.doc).map((at) => tr.mapping.mapResult(at)).filter(({ deleted }) => !deleted)

    for (const { pos } of left.reverse()) {
      if (emptyParagraph(tr.doc.nodeAt(pos)) && !roomsOf(tr.doc).includes(pos) && tr.selection.from !== pos + 1) {
        tr.delete(pos, pos + 2)
      }
    }
  }

  const missing = placesWithoutRoom(tr.doc)
  const { from, to, empty } = state.selection
  const place = tr.mapping.map(from, -1)
  const deleted = !empty && state.selection instanceof TextSelection && place === tr.mapping.map(to)

  for (const at of missing) {
    tr.insert(at, schema.nodes.paragraph.create())
  }

  /* Where all the words between two of them were deleted the cursor is where the words were, and not a table selected
     that the next press would take. */
  if (deleted && missing.includes(place) && tr.selection instanceof NodeSelection) {
    tr.setSelection(TextSelection.create(tr.doc, place + 1 + 2 * missing.filter((at) => at < place).length))
  }

  /* An empty paragraph taken away and there again is no change of the text, only of what is selected. */
  return missing.length > 0 && tr.doc.eq(state.doc)
    ? state.tr.setSelection(tr.selection.map(state.doc, new Mapping())).setMeta(DRAWING_STAYED, tr.getMeta(DRAWING_STAYED))
    : tr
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

  return keepingRoom(state, kept)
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
 *
 * One that goes begins a step of the history, and ends it where nothing came in its place: a word typed over it goes on.
 */
function keepingTables(state: EditorState, tr: Transaction): Transaction {
  const { from, to } = state.selection
  const chosen = selectedTable(state)
  const taken = tablesOf(state.doc).filter(({ at }) => tr.mapping.mapResult(at).deletedAfter)
  const stayed = tablesOf(state.doc).filter(({ at }) => !tr.mapping.mapResult(at).deletedAfter)
  const said = tablesOf(tr.doc).map(({ block }) => block)
  const writes = tr.steps.some((step) => step instanceof ReplaceStep && bringsWords(step.slice.content))

  for (const { block, at } of [...stayed, ...taken]) {
    const again = said.findIndex((one) => one.eq(block))
    const goes = from <= at && at < to && (at !== chosen || !brought(tr, at))

    if (again !== -1) {
      said.splice(again, 1)
    } else if (!goes) {
      putBack(tr, at, block)
    } else if (writes) {
      closeHistory(tr)
    } else {
      ownStep(tr)
    }
  }

  return tr
}

/** Whether a piece of a text holds a word or a block, and not only the empty paragraph or item that a deletion which begins
 *  or ends in a list leaves behind. */
function bringsWords(piece: Fragment): boolean {
  let found = false

  piece.descendants((node) => {
    found = found || node.isLeaf
  })

  return found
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
  const tr = ownStep(state.tr.delete(at, at + 1).insert(target, state.doc.slice(at, at + 1).content))
  const moved = tr.steps.length

  return { tr: guarded(state, tr), at: tr.mapping.slice(moved).map(target) }
}
