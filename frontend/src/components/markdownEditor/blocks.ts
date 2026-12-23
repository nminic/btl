import type { Node } from 'prosemirror-model'
import type { EditorState, Transaction } from 'prosemirror-state'
import type { NodeViewConstructor } from 'prosemirror-view'
import '../../styles/table.css'
import { canMove, drawingsOf, move } from './keep'
import { addColumn, addRow, cellOfCursor, deleteColumn, deleteRow, type CellAt } from './table'
import type { BlockWords } from './blockWords'

/*
 * HOW A TABLE AND THE PLACE OF A DRAWING ARE SHOWN IN THE EDITOR, with the buttons that belong to
 * each.
 *
 * Their elements are made here and not by React, because they stand inside the text and the text is
 * ProseMirror's. What the buttons say, and which of them can act, is written onto them after every
 * change (`show`), from the same state the toolbar is drawn from.
 */

/** What the screen says of the blocks when it draws: their words, and the sentence that stands in
 *  the place of its drawing. */
type Shown = { words: BlockWords; drawing: string }

/** The blocks of one editor: how ProseMirror makes them, and how what is on them is written. */
type Blocks = { nodeViews: Record<string, NodeViewConstructor>; show: (shown: Shown) => void }

function element(tag: string, className: string): HTMLElement {
  const made = document.createElement(tag)

  made.className = className

  return made
}

/** A button inside the text. The press does not take the cursor out of the text first. */
function button(className: string, press: () => void): HTMLElement {
  const made = element('button', className)

  made.setAttribute('type', 'button')
  made.addEventListener('mousedown', (event) => event.preventDefault())
  made.addEventListener('click', press)

  return made
}

/** A button that cannot act stays in the order of focus and says so, as the buttons of the toolbar
 *  do. */
function hold(made: HTMLElement, refused: boolean): void {
  if (refused) {
    made.setAttribute('aria-disabled', 'true')
  } else {
    made.removeAttribute('aria-disabled')
  }
}

/** Words put on an element, only where they are not on it already: this is asked after every letter
 *  somebody types, and a reader of the screen is told of a change that is not one. */
function write(made: HTMLElement, words: string): void {
  if (made.textContent !== words) {
    made.textContent = words
  }
}

/** What the buttons under a table do, in the order they stand in: Tab from the last cell goes to the
 *  first of them, so adding a row is the next thing a writer comes to. */
const STRIP: readonly {
  act: 'addRow' | 'addColumn' | 'deleteRow' | 'deleteColumn'
  deletes: boolean
  change: (state: EditorState, place: CellAt) => Transaction
}[] = [
  { act: 'addRow', deletes: false, change: addRow },
  { act: 'addColumn', deletes: false, change: addColumn },
  { act: 'deleteRow', deletes: true, change: deleteRow },
  { act: 'deleteColumn', deletes: true, change: deleteColumn },
]

/** The two ways a drawing moves, and what shows each. */
const WAYS = [
  { way: 'up', by: -1, arrow: '↑' },
  { way: 'down', by: 1, arrow: '↓' },
] as const

/** The first words of the nearest block with words in it before a drawing, cut where a sentence read
 *  out would tire. */
function wordsBefore(doc: Node, at: number): string {
  const words = doc.textBetween(0, at, '\n', ' ').split('\n').findLast((one) => one.trim() !== '') ?? ''

  return words.length > 60 ? `${words.slice(0, 60).trimEnd()}…` : words
}

/** The blocks of an editor. `words` and `say` are asked when something is said, and not kept. */
export function blocksShown(words: () => BlockWords, say: (sentence: string) => void): Blocks {
  /* Every block that stands in the text now, by what writes its words. */
  const drawn = new Set<(shown: Shown) => void>()

  const table: NodeViewConstructor = (first, view, getPos) => {
    /* The table as it stands now: the view of it outlives every change of its cells. */
    let now = first
    const dom = element('div', 'md-editor__table')
    const box = element('div', 'table-scroll')
    const cells = element('table', 'table markdown__table')
    const strip = element('div', 'md-editor__strip')

    /** The cell the cursor is in, where it is in this table. */
    const own = () => {
      const place = cellOfCursor(view.state)

      return place !== null && place.at === getPos() ? place : null
    }
    const refused = (deletes: boolean) => !view.editable || (deletes && own() === null)
    const buttons = STRIP.map(({ act, deletes, change }) => {
      const made = button('md-editor__tool md-editor__act', () => {
        const at = Number(getPos())

        if (refused(deletes)) {
          return
        }

        /* Without the cursor in this table a row and a column are added at its end. */
        const end = { table: now, at, row: now.childCount - 1, column: now.child(0).childCount - 1 }

        view.dispatch(change(view.state, own() ?? end))
        view.focus()
      })

      return { made, act, deletes }
    })
    const show = ({ words: said }: Shown) => {
      strip.setAttribute('aria-label', said.strip)

      for (const { made, act, deletes } of buttons) {
        write(made, said[act])
        /* Only the buttons of the table the cursor is in are in the order of focus: a text of four
           tables would otherwise put sixteen stops between two fields of a form. */
        made.tabIndex = own() === null ? -1 : 0
        hold(made, refused(deletes))
      }
    }

    strip.contentEditable = 'false'
    strip.setAttribute('role', 'group')
    strip.append(...buttons.map((one) => one.made))
    box.append(cells)
    dom.append(box, strip)
    drawn.add(show)

    return {
      dom,
      contentDOM: cells,
      update: (node) => {
        /* Asked only with another table: a block of another kind is drawn anew. */
        now = node

        return true
      },
      stopEvent: (event) => event.target instanceof window.Node && strip.contains(event.target),
      ignoreMutation: (record) => record.type !== 'selection' && !cells.contains(record.target),
      destroy: () => drawn.delete(show),
    }
  }

  const drawing: NodeViewConstructor = (_, view, getPos) => {
    const dom = element('div', 'md-editor__drawing')
    const sentence = element('span', 'md-editor__drawing-words')
    const buttons = WAYS.map(({ way, by, arrow }) => {
      const made = button('md-editor__tool', () => {
        const after = view.editable ? move(view.state, Number(getPos()), by) : null

        if (after === null) {
          return
        }

        /* The cursor goes to the text first: the button it is on is about to be taken away with its
           block, and a browser tells the editor of that as of somebody leaving it for nothing. */
        view.focus()
        view.dispatch(after.tr)

        /* The block is drawn anew where it stands now, and the cursor goes back to the button that
           was pressed, so it can be pressed again. */
        const index = drawingsOf(view.state.doc).indexOf(after.at)

        view.dom.querySelectorAll<HTMLElement>(`.md-editor__drawing [data-way="${way}"]`)[index]?.focus()

        const before = wordsBefore(view.state.doc, after.at)

        say(before === '' ? words().first : words().after.replace('{words}', () => before))
      })

      made.dataset.way = way
      made.textContent = arrow

      return { made, way, by }
    })
    const show = ({ words: said, drawing: whole }: Shown) => {
      dom.setAttribute('aria-label', whole)
      write(sentence, whole)

      for (const { made, way, by } of buttons) {
        made.setAttribute('aria-label', said[way])
        made.title = said[way]
        hold(made, !view.editable || !canMove(view.state.doc, Number(getPos()), by))
      }
    }

    dom.contentEditable = 'false'
    dom.setAttribute('role', 'group')
    dom.append(sentence, ...buttons.map((one) => one.made))
    drawn.add(show)

    return {
      dom,
      stopEvent: (event) => event.target instanceof Element && event.target.closest('button') !== null,
      destroy: () => drawn.delete(show),
    }
  }

  return {
    nodeViews: { table, drawing },
    show: (shown) => {
      for (const one of drawn) {
        one(shown)
      }
    },
  }
}
