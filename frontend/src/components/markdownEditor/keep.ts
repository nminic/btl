import { closeHistory, isHistoryTransaction } from 'prosemirror-history'
import type { Node } from 'prosemirror-model'
import { Plugin, PluginKey, type EditorState, type Transaction } from 'prosemirror-state'
import { isBlank, NEITHER, toMarkdown, type Can } from './convert'
import type { Origin } from './origin'
import { schema } from './schema'
import { clear, cutsTable, isCell, overCells, regular, takesTable, WHOLE, type Stretch } from './table'

/*
 * WHAT THE EDITOR HOLDS ON TO, whatever is done in it.
 *
 * Two things. The text it was handed, beside what it holds of it, so a block nobody touched is
 * written the way it was (`origin.ts`). And, where a screen asks for tables or for the place of a
 * drawing, what a change must never break: the drawing of a section is moved and not deleted, a
 * table keeps its cells when its words go, and a cell holds no bar.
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
  return doc.lastChild?.type === schema.nodes.table || doc.lastChild?.type === schema.nodes.drawing
}

/** The drawing put back where it stood: between the words before it and the words after it, also
 *  where the change made one block of the two. */
function putBack(tr: Transaction, at: number): void {
  const $at = tr.doc.resolve(tr.mapping.map(at))
  const drawing = schema.nodes.drawing.create()

  if ($at.depth === 0) {
    tr.insert($at.pos, drawing)
  } else if ($at.pos === $at.start(1)) {
    tr.insert($at.before(1), drawing)
  } else if ($at.depth === 1 && $at.pos < $at.end(1)) {
    tr.split($at.pos).insert($at.pos + 1, drawing)
  } else {
    tr.insert($at.after(1), drawing)
  }
}

/** Every bar in the words of a cell made a slash. A bar ends a cell in the text that is kept, and
 *  the page has no way of reading one inside it, so it is not let in, and the writer sees what
 *  stands in its place the moment it is typed. */
function withoutBars(tr: Transaction): void {
  const bars: { at: number; text: Node }[] = []

  tr.doc.descendants((node, at, parent) => {
    if (node.isText && parent !== null && isCell(parent)) {
      for (const bar of node.textContent.matchAll(/\|/g)) {
        bars.push({ at: at + bar.index, text: schema.text('/', node.marks) })
      }
    }

    return !node.isText
  })

  for (const { at, text } of bars) {
    tr.replaceWith(at, at + 1, text)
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

  const kept = keepingTables(state, tr)
  const before = drawingsOf(state.doc)
  const after = drawingsOf(kept.doc)

  withoutBars(kept)

  if (before[0] !== undefined && after.length === 0) {
    putBack(kept, before[0])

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

  return regular(kept.doc) ? kept : state.tr
}

/**
 * A change, with every table it cuts through kept whole.
 *
 * Asked of what each step of the change REPLACES, and never of what is selected or of what was
 * pressed: a step that begins or ends inside a table and is not whole within one cell of it, in the
 * document before it or in the one after, would leave a row with a cell too few or a table in two.
 * The step a selection makes is one of those, and so is a paragraph put in the middle of a cell, a
 * cell dragged out of its row, and a keyboard of a telephone that replaces what is selected from its
 * second letter on. Such a change is not made. Nor is one that takes a table whole where only its
 * cells are selected, which is what a deletion becomes where the selection goes from the first letter
 * of a table to its last.
 *
 * Where what is selected cuts through the table too, the change is what the writer asked of it, so what
 * it deletes of the selection is deleted as words, with the cells left where they are, and the words
 * it brings are put where that began. Of the selection and not of the step: a step that cannot be put
 * together takes out more than it was asked for, as far as the end of the text (measured 23.12.2026).
 * Where nothing that is selected says what was meant, the change is refused, and every word stays.
 */
function keepingTables(state: EditorState, tr: Transaction): Transaction {
  const docs = [...tr.docs, tr.doc]
  const cuts = (doc: Node | undefined, from: number, to: number) =>
    doc !== undefined && cutsTable(doc.resolve(from), doc.resolve(to))
  const steps = tr.steps.flatMap((step, index) => {
    const back = tr.mapping.slice(0, index).invert()
    const on = tr.mapping.slice(index + 1)
    const found: { cuts: boolean; gone: Stretch; put: Stretch }[] = []

    step.getMap().forEach((from, to, start, end) => {
      found.push({
        cuts: cuts(docs[index], from, to) || cuts(docs[index + 1], start, end),
        gone: { from: back.map(from, -1), to: back.map(to, 1) },
        put: { from: on.map(start, 1), to: on.map(end, -1) },
      })
    })

    return found
  })

  const { selection } = state
  const swallows =
    overCells(state) &&
    tr.getMeta(WHOLE) !== true &&
    steps.some(({ gone }) => takesTable(state.doc, gone, selection))

  if (!swallows && !steps.some((step) => step.cuts)) {
    return tr
  }

  const asked = {
    from: Math.max(Math.min(...steps.map(({ gone }) => gone.from)), selection.from),
    to: Math.min(Math.max(...steps.map(({ gone }) => gone.to)), selection.to),
  }

  if (!overCells(state) || asked.from >= asked.to) {
    return state.tr
  }

  const words = steps
    .filter(({ put }) => put.from < put.to)
    .map(({ put }) => tr.doc.textBetween(put.from, put.to, ' ', ' '))
    .join('')
  const instead = clear(state.tr, asked)

  return words === '' ? instead : instead.insertText(words)
}

/** The blocks a drawing would be moved over, going up or down: the nearest one with words in it, and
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

/** Whether a drawing can be moved that way at all. */
export function canMove(doc: Node, at: number, by: 1 | -1): boolean {
  return overBlocks(doc, doc.resolve(at).index(0), by) !== null
}

/** The drawing moved over the block above it or under it, and where it stands now. */
export function move(state: EditorState, at: number, by: 1 | -1): { tr: Transaction; at: number } | null {
  const over = overBlocks(state.doc, state.doc.resolve(at).index(0), by)

  if (over === null) {
    return null
  }

  const start = state.doc.children.slice(0, over).reduce((size, block) => size + block.nodeSize, 0)
  const target = by === -1 ? start : start + state.doc.child(over).nodeSize - 1
  const tr = closeHistory(state.tr).delete(at, at + 1).insert(target, schema.nodes.drawing.create())

  return { tr, at: target }
}
