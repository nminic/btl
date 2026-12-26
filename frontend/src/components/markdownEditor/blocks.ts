import { DOMSerializer, type Node } from 'prosemirror-model'
import type { EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView, type NodeViewConstructor } from 'prosemirror-view'
import type { Translate } from '../../i18n/context'
import { referencesOf, targetOf, type References } from '../references'
import '../../styles/table.css'
import { canMove, move } from './keep'
import { sourceOf, targetIn } from './schema'
import { holdsWhole, isWhole } from './table'
import { drawnTable, type CellAt } from './tableText'

/*
 * HOW A TABLE AND THE PLACE OF A DRAWING ARE SHOWN IN THE EDITOR, with the buttons that belong to
 * each.
 *
 * Their elements are made here and not by React, because they stand inside the text and the text is
 * ProseMirror's. What the buttons say, and which of them can act, is written onto them after every
 * change (`show`), from the same state the toolbar is drawn from.
 */

/** What the screen says of the blocks when it draws: how their words are said, and the sentence that stands in
 *  the place of its drawing, and what the text may refer to. */
type Shown = { t: Translate; drawing: string; references: References | undefined }

/** Opens the window of the table that stands `at`, with the cursor in the field of a cell where one was
 *  pressed. */
type Write = (at: number, source: string, cell: CellAt | null) => void

/** Opens the window that chooses what the reference at that place of the text is to. */
type Refer = (at: number) => void

/** The blocks of one editor: how ProseMirror makes them, and how what is on them is written. */
type Blocks = { nodeViews: Record<string, NodeViewConstructor>; show: (shown: Shown) => void }

function element(tag: string, className: string): HTMLElement {
  const made = document.createElement(tag)

  made.className = className

  return made
}

/** A button inside the text. */
function button(className: string, press: () => void): HTMLElement {
  const made = element('button', className)

  made.setAttribute('type', 'button')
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
function put(made: HTMLElement, words: string): void {
  if (made.textContent !== words) {
    made.textContent = words
  }
}

/** The cell of a drawn table that was pressed. A head with no word in it is not drawn, as on the page,
 *  and is a row of the table all the same. */
function cellUnder(box: HTMLElement, pressed: Event): CellAt | null {
  const cell = [...box.querySelectorAll<HTMLTableCellElement>('th, td')].find((one) => pressed.composedPath().includes(one))

  return cell === undefined
    ? null
    : {
        row: [...box.querySelectorAll('tr')].findIndex((row) => row.contains(cell)) + (box.querySelector('thead') === null ? 1 : 0),
        column: cell.cellIndex,
      }
}

/** What happens to a button of a block is the button's own, and nothing of the editor. */
function onButton({ target }: Event): boolean {
  return target instanceof Element && target.closest('button') !== null
}

const WHOLE = '.md-editor__table, .md-editor__drawing'

/** Whether something was pressed on a table or on the place of a drawing, and not beside it. */
export function onWhole(pressed: Event): boolean {
  return pressed.composedPath().some((one) => one instanceof Element && one.matches(WHOLE))
}

/** Whether a table or a drawing is among what is selected, in the editor or in the page: a selection that began outside
 *  the text is one the editor knows nothing of, and a browser would drag it all the same. */
export function wholeSelected({ dom, state }: EditorView): boolean {
  return holdsWhole(state) || [...dom.querySelectorAll(WHOLE)].some((one) => selectedInPage().some((range) => range.intersectsNode(one)))
}

/** What the page holds as selected: one range, or none. */
function selectedInPage(): Range[] {
  const selected = document.getSelection()

  return selected === null || selected.rangeCount === 0 ? [] : [selected.getRangeAt(0)]
}

/** The two ways a table or a drawing moves, what shows each, and what each is called: the words of the arrows of
 *  the sponsors, which move a thing the same two ways. */
const WAYS = [
  { way: 'up', word: 'admin.sponsorUp', by: -1, arrow: '↑' },
  { way: 'down', word: 'admin.sponsorDown', by: 1, arrow: '↓' },
] as const

/** The first words of the nearest block with words in it before a table or a drawing, cut where a sentence read
 *  out would tire. */
function wordsBefore(doc: Node, at: number): string {
  const words = doc.textBetween(0, at, '\n', ' ').split('\n').findLast((one) => one.trim() !== '') ?? ''

  return words.length > 60 ? `${words.slice(0, 60).trimEnd()}…` : words
}

/** The blocks of an editor. `t` and `say` are asked when something is said, and not kept. */
export function blocksShown(t: () => Translate, say: (sentence: string) => void, write: Write, refer: Refer): Blocks {
  /* Every block that stands in the text now, by what writes its words. */
  const drawn = new Set<(shown: Shown) => void>()

  /** The two arrows of a block, which stands where `at` says when one is pressed. */
  const arrowsOf = (view: EditorView, at: () => number) => {
    const arrows = WAYS.map(({ way, word, by, arrow }) => {
      const made = button('md-editor__tool', () => {
        const after = view.editable ? move(view.state, at(), by) : null

        if (after === null) {
          return
        }

        /* The cursor goes to the text first: the button it is on is about to be taken away with its
           block, and a browser tells the editor of that as of somebody leaving it for nothing. */
        view.focus()
        view.dispatch(after.tr)

        /* The block is drawn anew where it stands now, and the cursor goes back to the button that
           was pressed, so it can be pressed again. */
        const { doc } = view.state

        view.dom.children[doc.resolve(after.at).index(0)]?.querySelector<HTMLElement>(`[data-way="${way}"]`)?.focus()

        const before = wordsBefore(doc, after.at)

        say(before === '' ? t()('editor.movedToStart') : t()('editor.movedAfter', { words: before }))
      })

      /* The press does not take the cursor out of the text first. */
      made.addEventListener('mousedown', (event) => event.preventDefault())
      made.dataset.way = way
      made.textContent = arrow

      return { made, word, by }
    })

    return {
      buttons: arrows.map((one) => one.made),
      show: (named: Translate) => {
        for (const { made, word, by } of arrows) {
          made.setAttribute('aria-label', named(word))
          made.title = named(word)
          hold(made, !view.editable || !canMove(view.state.doc, at(), by))
        }
      },
    }
  }

  const table: NodeViewConstructor = (first, view, getPos) => {
    /* The table as it stands now: the view of it outlives every change of its lines. */
    let now = first
    /* What each place of it that refers to a box is drawn as, by the box: known once the screen has said it. */
    let numbers: ((key: string) => string) | undefined
    let said = ''
    const dom = element('div', 'md-editor__table')
    const box = element('div', 'table-scroll')
    const open = (cell: CellAt | null) => {
      if (view.editable) {
        write(Number(getPos()), sourceOf(now), cell)
      }
    }
    const edit = button('md-editor__tool md-editor__act', () => open(null))
    const arrows = arrowsOf(view, () => Number(getPos()))
    const under = element('div', 'md-editor__under')
    const draw = () => {
      const drawn = DOMSerializer.renderSpec(document, drawnTable(sourceOf(now), numbers)).dom

      /* A link of the table is drawn and is not one: a press on it opens the window, as anywhere else on
         the table, and Tab does not stop on it. */
      box.replaceChildren(drawn)
      box.querySelectorAll('a').forEach((link) => link.removeAttribute('href'))
    }
    const show = ({ t: named, references }: Shown) => {
      if (references !== undefined) {
        const numberOf = (key: string) => String(targetOf(references, key)?.number ?? '?')
        const saying = referencesOf(sourceOf(now))
          .map(({ to }) => numberOf(to))
          .join(' ')

        numbers = numberOf

        /* Drawn anew only where a number in it is another one, for the reason `update` gives. */
        if (saying !== said) {
          said = saying
          draw()
        }
      }

      put(edit, named('editor.editTable'))
      hold(edit, !view.editable)
      arrows.show(named)
    }

    draw()
    edit.setAttribute('aria-haspopup', 'dialog')
    box.addEventListener('click', (event) => open(cellUnder(box, event)))
    dom.contentEditable = 'false'
    under.append(edit, ...arrows.buttons)
    dom.append(box, under)
    drawn.add(show)

    return {
      dom,
      update: (node) => {
        /* Asked with a table only (a block of another kind is drawn anew), and also when the one that stands here
           is only marked as selected: drawn again then, the cell under a press is gone before the press ends, and
           no browser calls that a click. */
        const another = !node.eq(now)

        now = node

        if (another) {
          draw()
        }

        return true
      },
      stopEvent: onButton,
      destroy: () => drawn.delete(show),
    }
  }

  const drawing: NodeViewConstructor = (_, view, getPos) => {
    const dom = element('div', 'md-editor__drawing')
    const sentence = element('span', 'md-editor__drawing-words')
    const arrows = arrowsOf(view, () => Number(getPos()))
    const show = ({ t: named, drawing: whole }: Shown) => {
      dom.setAttribute('aria-label', whole)
      put(sentence, whole)

      arrows.show(named)
    }

    dom.contentEditable = 'false'
    dom.setAttribute('role', 'group')
    dom.append(sentence, ...arrows.buttons)
    drawn.add(show)

    return {
      dom,
      stopEvent: onButton,
      destroy: () => drawn.delete(show),
    }
  }

  /* THE NUMBER A PLACE OF THE TEXT SAYS, and the title of what it leads to where a pointer rests on it. A box that is no more
     is said in words, and a press on them chooses another. */
  const reference: NodeViewConstructor = (node, _view, placeOf) => {
    const dom = element('span', 'page-reference')
    let gone = false
    const show = ({ t: named, references }: Shown) => {
      const target = references === undefined ? undefined : targetOf(references, targetIn(node))

      gone = target === undefined
      put(dom, target === undefined ? named(references?.kind === 'section' ? 'editor.goneSection' : 'editor.goneArticle') : String(target.number))
      dom.classList.toggle('page-reference--gone', gone)
      dom.title = target === undefined ? named('editor.referAgain') : target.title
    }

    dom.contentEditable = 'false'
    dom.addEventListener('click', () => {
      const at = placeOf()

      if (gone && at !== undefined) {
        refer(at)
      }
    })
    drawn.add(show)

    return { dom, destroy: () => drawn.delete(show) }
  }

  return {
    nodeViews: { table, drawing, reference },
    show: (shown) => {
      for (const one of drawn) {
        one(shown)
      }
    },
  }
}

/** The tables and the drawings among what is selected, marked as the words around them are. The browser
 *  paints no selection over what cannot be selected letter by letter (`MarkdownEditor.css`), and a writer
 *  has to see that a table goes with the words on both sides of it. */
export function chosenBlocks({ doc, selection }: EditorState): DecorationSet {
  const chosen: Decoration[] = []

  doc.nodesBetween(selection.from, selection.to, (block, at) => {
    if (isWhole(block)) {
      chosen.push(Decoration.node(at, at + 1, { class: 'md-editor__chosen' }))
    }

    return false
  })

  return DecorationSet.create(doc, chosen)
}
