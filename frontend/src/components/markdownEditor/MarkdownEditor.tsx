import { useCallback, useEffect, useReducer, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import type { Mark, MarkType } from 'prosemirror-model'
import { NodeSelection, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { LinkIcon, ListIcon } from '../../app/icons'
import { Room } from '../../forms/LongBox'
import { heldControl } from '../../forms/held'
import { useI18n } from '../../i18n/useI18n'
import { blocksShown, chosenBlocks, onWhole, wholeSelected } from './blocks'
import {
  bold,
  copied,
  insteadOfBrowser,
  dropped,
  fits,
  heading,
  inHeading,
  inList,
  italic,
  linkable,
  linkIn,
  list,
  marked,
  paste,
  putLink,
  putReference,
  referable,
  referredTo,
  removeLink,
  sizeOf,
  stateFor,
  wordsAt,
  wordsHeld,
} from './commands'
import { hrefOf, schema, sourceOf } from './schema'
import { DRAWING_STAYED, guarded, writtenOf } from './keep'
import type { Can } from './convert'
import { targetOf } from '../references'
import { LinkDialog } from './LinkDialog'
import { ReferenceDialog } from './ReferenceDialog'
import type { EditorProps } from './props'
import { putTable, roomToWrite, selectedTable, takeTable, wholeBetween } from './table'
import { TableDialog } from './TableDialog'
import { TableIcon } from './TableIcon'
import { NEW_TABLE, type CellAt } from './tableText'
import 'prosemirror-view/style/prosemirror.css'
import './MarkdownEditor.css'

/** One button of the toolbar: what it is called, what it shows, what it does, and whether it is on. */
type Tool = { key: string; symbol: ReactNode; command: Command; on: (state: EditorState) => boolean }

const markOn = (type: MarkType) => (state: EditorState) => marked(state, type)

/* The four that switch something on and off, in the owner's order (PDL, 16.10.2026: „podebljano,
   kurziv, naslov, spisak i vezu"). The fifth, the link, opens the box for a link and is drawn apart.

   Each shows a symbol, as the palette of Word does (owner, 17.10.2026, PDL „Ispravke sa ekrana
   17.10.2026": „voleo bih da svi ti dugmići za formatiranje budu simboli nalik Word paleti (B, I, U i
   sl)... ovako deluje nezgrapno"): the letters B and I, set the way they set the text, an H for a
   heading, and a drawing for the list and for the link. There is no U, because the owner chose that
   there is no underlining (the same section). */
const TOOLS: readonly Tool[] = [
  {
    key: 'editor.bold',
    symbol: <span className="md-editor__symbol md-editor__symbol--bold">B</span>,
    command: bold,
    on: markOn(schema.marks.strong),
  },
  {
    key: 'editor.italic',
    symbol: <span className="md-editor__symbol md-editor__symbol--italic">I</span>,
    command: italic,
    on: markOn(schema.marks.em),
  },
  {
    key: 'editor.heading',
    symbol: <span className="md-editor__symbol md-editor__symbol--bold">H</span>,
    command: heading,
    on: inHeading,
  },
  { key: 'editor.list', symbol: <ListIcon className="md-editor__icon" />, command: list, on: inList },
]

/** The attributes of the box that is typed into: what it is, what names it, and how it stands. */
function attributesOf(props: EditorProps): Record<string, string> {
  const attributes: Record<string, string> = {
    id: props.id,
    role: 'textbox',
    'aria-multiline': 'true',
    'aria-invalid': String(props.invalid === true),
    class: `md-editor__area markdown ${heldControl(props.locked === true)}`,
  }

  if (props.labelledBy !== undefined) {
    attributes['aria-labelledby'] = props.labelledBy
  }

  if (props.label !== undefined) {
    attributes['aria-label'] = props.label
  }

  if (props.describedBy !== undefined) {
    attributes['aria-describedby'] = props.describedBy
  }

  if (props.required === true) {
    attributes['aria-required'] = 'true'
  }

  /* Held the way every other control of a form is held: reachable, read out, and not to be
     changed. `aria-readonly` is what a textbox says for the last of the three. */
  if (props.locked === true) {
    attributes['aria-disabled'] = 'true'
    attributes['aria-readonly'] = 'true'
  }

  return attributes
}

/** The blocks a screen asked for. */
function canOf(props: EditorProps): Can {
  return { tables: props.tables === true, drawing: props.drawing !== undefined, references: props.references !== undefined }
}

/** What stands in the place of each drawing. */
const DRAWN = { prices: 'editor.pricesHere', ducats: 'editor.ducatsHere' } as const

/** What the window of a table is opened with: where the table stands, or nothing where it is a new one,
 *  its lines, and the cell that was pressed. */
type Writing = { at: number | null; source: string; cell: CellAt | null }

/** What the box for a link is opened with: its two fields, whether the first is held, and the link the cursor stood in. */
type Linking = { words: string; held: boolean; address: string; existing: Mark | undefined }

/** The texts the page's selection was taken out of, until each is given it back (`focusHeard`). */
const TAKEN_FROM = new WeakSet<Element>()

/**
 * While a button of a block has the focus, or one of the toolbar with a block selected, the page has nothing selected.
 *
 * A browser writes where its selection is and not where the focus is. A button of a block stands inside the text, so
 * with its block selected a letter, a Backspace or a paste was done to the text by the browser alone, past everything
 * written here, and the paragraph under a table went into the list above it. With nothing selected it has nowhere to
 * write, whatever is asked and however. The editor keeps what is selected in it, still marked, and gives it back to
 * the page with the focus.
 */
function nothingSelected(): false {
  const selected = document.getSelection()
  const at = selected?.anchorNode
  const text = (at instanceof Element ? at : at?.parentElement)?.closest('.md-editor__area')

  if (text) {
    TAKEN_FROM.add(text)
  }

  selected?.removeAllRanges()

  return false
}

/**
 * The editor told to read what the page has selected, before a button of the row acts on it.
 *
 * A browser says that the selection changed after the event that changed it, and a press right behind a key comes in between:
 * measured in Chrome, nine letters selected by the keys and „Veza" at once, and the box was empty (review of PR 993, one
 * case in 973). The editor reads the selection where it hears the word the browser is late with, so it is said here. It is
 * said before Tab as well: once the focus is out of the text the editor reads nothing more, and what the keys had selected by
 * then was gone.
 */
function selectionRead(): void {
  document.dispatchEvent(new Event('selectionchange'))
}

/** How long after a focus the page is asked what it has selected, as long as the library waits. */
const AFTER_A_FOCUS = 20

/**
 * What is done as the text gets the focus: the page gets back what was taken from it, at once, and is asked a moment later.
 *
 * A text the focus came to with nothing selected is given a cursor by the browser, at its start. The library knows that
 * cursor from a chosen one by the clock (`DOMObserver.flush` of `prosemirror-view`): it has to hear of it within 200 ms of the
 * focus and 300 ms after the last press, and a letter that comes before it has heard goes to the start whatever the clock
 * says. What was taken by `nothingSelected` is known without a clock, and here it is put back before anybody can type, and
 * brought into sight, since the browser has just shown the start.
 *
 * THE WAIT IS OURS AND NOT THE LIBRARY'S (`handlers.focus`). A moment after the text got the focus the library puts its own
 * selection over the page's wherever the two differ. They differ as well while the browser is late with its word
 * (`selectionRead`), and then what the keys had selected by that moment was gone and „Veza" opened empty (CI of PR 985,
 * 24.12.2026; measured as often without that change). Here the page is read first, in the same turn, and what is put on it is
 * what was just read, or what the editor holds where the page has nothing. The library waits only where it is not yet
 * `focused`, so that is said before it asks.
 */
function focusHeard(into: EditorView): ReturnType<typeof setTimeout> {
  Reflect.set(into, 'focused', true)

  if (TAKEN_FROM.has(into.dom)) {
    into.focus()
    into.dispatch(into.state.tr.scrollIntoView())
  }

  return setTimeout(() => {
    selectionRead()

    if (into.hasFocus()) {
      into.focus()
    }
  }, AFTER_A_FOCUS)
}

/**
 * The editor, whose own `focus` leaves the page where it stands.
 *
 * It is what every button and window of the editor calls on its way to the text and back, and the library puts the selection
 * on the page in it. So what was taken from the page is not left for `focusHeard`, which brings the cursor into sight as well:
 * that is for a writer who came with Tab, and under the one who pressed „Izmeni tabelu" the page went to the top of the table,
 * 651px on a telephone (review of PR 1001, 25.12.2026).
 */
class TextView extends EditorView {
  override focus(): void {
    TAKEN_FROM.delete(this.dom)
    super.focus()
  }
}

/** The toolbar and the box for a link, over a drawn editor. */
function Controls({
  view,
  id,
  locked,
  onTable,
  refer,
}: {
  view: EditorView
  id: string
  locked: boolean
  /** Opens the window of a new table, where the screen asked for tables. */
  onTable: (() => void) | undefined
  /** What the button that chooses what the text refers to says, and what opens its window, where the screen asked for it. */
  refer: { words: string; open: () => void } | undefined
}) {
  const { t } = useI18n()
  const [linking, setLinking] = useState<Linking | null>(null)
  const { state } = view

  /* A button that cannot act stays where it is and says so (`aria-disabled`), rather than leaving the
     order of focus: held, not switched off, which is how every control of a form on the portal is
     held (`forms/FormRenderer.tsx`). So the press is refused here. */
  const run = (command: Command) => {
    if (!locked && command(view.state, view.dispatch)) {
      view.focus()
    }
  }

  /* Closed by any road, the cursor goes back into the text, where the link is or was to be. */
  const closeLink = () => {
    setLinking(null)
    view.focus()
  }

  const linkRefused = locked || !linkable(state)

  /* Taking a link off is offered only where there is one to take off. */
  const removing = (existing: Mark | undefined) =>
    existing === undefined
      ? undefined
      : () => {
          view.dispatch(removeLink(view.state, existing))
          closeLink()
        }

  return (
    <>
      <div
        className="md-editor__tools"
        role="group"
        aria-label={t('editor.tools')}
        onClickCapture={selectionRead}
        onFocus={() => state.selection instanceof NodeSelection && nothingSelected()}
      >
        {TOOLS.map((tool) => {
          const refused = locked || !tool.command(state)

          return (
            <button
              key={tool.key}
              type="button"
              className="md-editor__tool"
              /* A symbol is no name (WCAG 2.2 SC 1.1.1, and what SC 2.5.3 says of symbols), so the
                 button is named by the word it showed before it showed a symbol, and that word is
                 what a pointer resting on it shows too. */
              aria-label={t(tool.key)}
              title={t(tool.key)}
              aria-pressed={tool.on(state)}
              aria-disabled={refused ? true : undefined}
              /* The press must not take the cursor out of the text first: what is selected is what
                 the button acts on. */
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(tool.command)}
            >
              {tool.symbol}
            </button>
          )
        })}

        <button
          type="button"
          className="md-editor__tool"
          aria-label={t('editor.link')}
          title={t('editor.link')}
          aria-haspopup="dialog"
          aria-disabled={linkRefused ? true : undefined}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            /* What is selected now, and not when this row was last drawn (`selectionRead`). */
            const now = view.state

            if (locked || !linkable(now)) {
              return
            }

            const existing = linkIn(now)

            setLinking({
              words: wordsAt(now),
              held: wordsHeld(now),
              address: existing === undefined ? '' : hrefOf(existing),
              existing,
            })
          }}
        >
          <LinkIcon className="md-editor__icon" />
        </button>

        {onTable !== undefined && (
          <button
            type="button"
            className="md-editor__tool"
            aria-label={t('editor.newTable')}
            title={t('editor.newTable')}
            aria-haspopup="dialog"
            aria-disabled={locked ? true : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (!locked) {
                onTable()
              }
            }}
          >
            <TableIcon className="md-editor__icon" />
          </button>
        )}

        {refer !== undefined && (
          <button
            type="button"
            className="md-editor__tool md-editor__act md-editor__refer"
            aria-haspopup="dialog"
            aria-disabled={locked || !referable(state) ? true : undefined}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (!locked && referable(view.state)) {
                refer.open()
              }
            }}
          >
            {refer.words}
          </button>
        )}
      </div>

      {linking !== null && (
        <LinkDialog
          id={id}
          words={linking.words}
          held={linking.held}
          address={linking.address}
          onKeep={(words, href) => {
            view.dispatch(putLink(view.state, words, href))
            closeLink()
          }}
          onRemove={removing(linking.existing)}
          onClose={closeLink}
        />
      )}
    </>
  )
}

/**
 * THE EDITOR OF THE TEXTS OF THE ADMINISTRATION, „vidiš šta dobijaš" (owner, 16.10.2026: „Uređivač
 * je „vidiš šta dobijaš", sa dugmadima za podebljano, kurziv, naslov, spisak i vezu; tekst se čuva
 * kao Markdown, isto kao pisane strane").
 *
 * Three places write through it: the description of an event, the terms and the prizes of a
 * competition, and the written pages. What it holds is read from the text by the same reading the
 * page draws from (`markdownText.ts`), and what it gives back is the text that reading understands,
 * so what is shown while somebody writes is what the page shows once it is kept.
 *
 * Built on ProseMirror and loaded only where it is drawn (`components/TextEditor.tsx`), so the
 * public screens carry none of it. Why ProseMirror and not another editor is in the description of
 * the change that brought it: the smallest of the three measured, a schema that can be closed to
 * exactly what a written text says, and a toolbar that is ours, so every button is a `<button>`.
 *
 * The buttons show symbols, as the palette of Word does (owner, 17.10.2026, PDL „Ispravke sa ekrana
 * 17.10.2026"), and each is named by its word for whoever cannot see the symbol (`aria-label`), with
 * the same word shown where a pointer rests on it (`title`). Until that day they showed their words,
 * which the owner found clumsy. Each of the four that switch says whether it is on (`aria-pressed`),
 * and a press never takes the cursor out of the text.
 *
 * Two blocks are there only for a screen that asks (`props.ts`), since 23.12.2026, when the owner
 * asked to write the pages of the portal on the portal: a table, drawn as the page draws it and written
 * in the fields of a window of its own (`TableDialog.tsx`), and the
 * place of a drawing the portal puts in the text, which is never deleted. Both are moved by their arrows.
 */
export default function MarkdownEditor(props: EditorProps) {
  const latest = useRef(props)
  /* The text this editor last said it holds, or was last handed. A value handed in that is not this
     one is somebody else's change (a form put back, a record read again) and replaces what is in the
     box; one that is this one is the box's own change coming back, and changes nothing. */
  const written = useRef(props.value)
  const [view, setView] = useState<EditorView | null>(null)
  const [, redraw] = useReducer((count: number) => count + 1, 0)
  const [lost, setLost] = useState(0)
  const [writing, setWriting] = useState<Writing | null>(null)
  /* Whether the window that chooses what the text refers to is open. */
  const [referring, setReferring] = useState(false)
  /* Whether what was chosen there did not fit under the limit of the text. */
  const [noRoom, setNoRoom] = useState(false)
  /* What happened to a drawing or to a table that was moved, said to whoever cannot see it. Numbered, so the same sentence said
     twice is said twice. */
  const [said, setSaid] = useState({ words: '', times: 0 })
  const { t } = useI18n()
  const latestT = useRef(t)
  const blocks = useRef<ReturnType<typeof blocksShown> | null>(null)

  useEffect(() => {
    latest.current = props
    latestT.current = t
  })

  const mount = useCallback((place: HTMLDivElement | null) => {
    const say = (sentence: string) => setSaid(({ times }) => ({ words: sentence, times: times + 1 }))
    /* The table whose window opens is the one that is selected, whatever was before, and the text has the focus: the
       window gives it back to where it was, so what is typed once it is closed goes after that table. */
    const shown = blocksShown(() => latestT.current, say, (at, source, cell) => {
      made.dispatch(made.state.tr.setSelection(NodeSelection.create(made.state.doc, at)))
      made.focus()
      setWriting({ at, source, cell })
    }, (at) => {
      /* The one that was pressed is what the chosen one takes the place of, whatever the press itself selected. */
      if (latest.current.locked !== true) {
        made.dispatch(made.state.tr.setSelection(NodeSelection.create(made.state.doc, at)))
        setReferring(true)
      }
    })
    /* One wait after a focus at a time, and none for an editor that is gone. */
    let waiting: ReturnType<typeof setTimeout> | undefined
    const made: EditorView = new TextView(place, {
      state: stateFor(latest.current.value, () => latest.current.maxLength, canOf(latest.current)),
      nodeViews: shown.nodeViews,
      attributes: attributesOf(latest.current),
      editable: () => latest.current.locked !== true,
      dispatchTransaction: (asked) => {
        const tr = guarded(made.state, asked)

        made.updateState(made.state.apply(tr))
        redraw()

        if (tr.getMeta(DRAWING_STAYED) === true) {
          say(latestT.current('editor.drawingStays'))
        }

        if (tr.docChanged) {
          setLost(0)
          written.current = writtenOf(made.state)
          latest.current.onChange(written.current)
        }
      },
      handlePaste: (into, event) => {
        const text = event.clipboardData?.getData('text/plain')

        if (text === undefined) {
          return false
        }

        const cut = paste(into.state, text.replace(/\r\n?/g, '\n'), latest.current.maxLength)

        into.dispatch(cut.tr)
        setLost(cut.dropped)

        return true
      },
      decorations: chosenBlocks,
      createSelectionBetween: (_, $anchor, $head) => wholeBetween($anchor, $head),
      handleDOMEvents: {
        beforeinput: (into, event) => {
          const command = event.cancelable ? insteadOfBrowser(into.state, event.inputType, event.data) : null

          if (command === null) {
            return false
          }

          event.preventDefault()
          command(into.state, into.dispatch, into)

          return true
        },
        focusin: (into, { target }) => target !== into.dom && nothingSelected(),
        focus: (into) => {
          clearTimeout(waiting)
          waiting = focusHeard(into)

          return false
        },
        compositionstart: (into) => {
          roomToWrite(into.state, into.dispatch)

          return false
        },
        /* A table and a drawing are moved by their arrows and never dragged, alone or with the words around them. A
           mouse pressed on words that are selected would drag them, and with a block selected the editor would take
           any press beside it for the start of dragging the block; so where a block is among what is selected, a press
           anywhere but on a block lets the selection go first, and what the mouse then does is select. */
        mousedown: (into, event) => {
          /* The mouse says where the cursor goes. Words given back under it would be dragged and not selected anew. */
          TAKEN_FROM.delete(into.dom)

          if (event.button === 0 && !event.shiftKey && wholeSelected(into) && !onWhole(event)) {
            const { $from } = into.state.selection

            into.dispatch(into.state.tr.setSelection(TextSelection.between($from, $from)))
            document.getSelection()?.removeAllRanges()
          }

          return false
        },
        dragstart: (into, event) => {
          if (wholeSelected(into)) {
            event.preventDefault()
          }

          return event.defaultPrevented
        },
      },
      /* Enter on a table that is selected is the press on it. */
      handleKeyDown: (into, event) => {
        if (event.key === 'Tab') {
          selectionRead()
        }

        if (event.key === 'Enter' && referredTo(into.state) !== undefined && latest.current.locked !== true) {
          setReferring(true)

          return true
        }

        const at = event.key === 'Enter' ? selectedTable(into.state) : null
        const table = at === null ? null : into.state.doc.nodeAt(at)

        if (table === null) {
          return false
        }

        setWriting({ at, source: sourceOf(table), cell: null })

        return true
      },
      handleDrop: (into, event) => {
        /* Words dragged within the editor are moved by it. What comes from outside is put
           in as a paste is, where a screen asked for tables. */
        if (into.dragging !== null || latest.current.tables !== true) {
          return false
        }

        const place = into.posAtCoords({ left: event.clientX, top: event.clientY })
        const text = String(event.dataTransfer?.getData('text/plain')).replace(/\r\n?/g, '\n')
        /* There is a place: a drop where the text has none is not handed to this. */
        const cut = dropped(into.state, Number(place?.pos), text, latest.current.maxLength)

        into.dispatch(cut.tr)
        setLost(cut.dropped)

        return true
      },
      clipboardTextSerializer: copied,
    })

    setView(made)
    blocks.current = shown

    if (latest.current.autoFocus === true) {
      made.focus()
    }

    return () => {
      clearTimeout(waiting)
      made.destroy()
    }
  }, [])

  /* What a screen hands in after the box is drawn: the attributes, every time it draws. */
  useEffect(() => {
    if (view !== null) {
      view.setProps({ attributes: attributesOf(props) })
      blocks.current?.show({
        t,
        drawing: props.drawing === undefined ? '' : `${t(DRAWN[props.drawing])} ${t('editor.drawingStays')}`,
        references: props.references,
      })
    }
  })

  /* And a text handed in that is not the one the box last said it holds: somebody else's change,
     which replaces what is in the box. Asked only when what is handed in changes, so a screen that
     hands in the text it opened with and keeps it there is not asking for it back. */
  const { value } = props

  useEffect(() => {
    if (view !== null && value !== written.current) {
      written.current = value
      view.updateState(stateFor(value, () => latest.current.maxLength, canOf(latest.current)))
      /* The table whose window is open is not in this text. */
      setWriting(null)
      setReferring(false)
      redraw()
    }
  }, [view, value])

  /* The cursor has left everything that belongs to the editor: the text, the toolbar and the box for
     a link. Leaving the text for one of its own buttons is not leaving it. */
  const left = (event: FocusEvent<HTMLDivElement>) => {
    const to = event.relatedTarget

    if (!(to instanceof Node && event.currentTarget.contains(to))) {
      latest.current.onLeave(written.current)
    }
  }

  /* Closed by any road, the cursor goes to the text, and from there to what opened the window, if that can
     have it (`Prompt.tsx`). */
  const closeTable = () => {
    setWriting(null)
    view?.focus()
  }

  /* The focus goes to the text first, as it does after every button of the row, so the window gives it back there. */
  const newTable = () => {
    view?.focus()
    setWriting({ at: null, source: NEW_TABLE, cell: { row: 0, column: 0 } })
  }

  /* Closed by any road, the cursor goes back to the text. */
  const closeReference = () => {
    setReferring(false)
    setNoRoom(false)
    view?.focus()
  }

  const { references } = props
  const leads = view === null || references === undefined ? undefined : referredTo(view.state)
  const target = leads === undefined || references === undefined ? undefined : targetOf(references, leads)

  /* Deleting is offered for a table that is in the text. */
  const removing = (at: number | null) =>
    at === null
      ? undefined
      : () => {
          view?.dispatch(takeTable(view.state, at))
          closeTable()
        }

  return (
    <div className="md-editor" onBlur={left}>
      {view !== null && (
        <Controls
          view={view}
          id={props.id}
          locked={props.locked === true}
          onTable={props.tables === true ? newTable : undefined}
          refer={
            references === undefined
              ? undefined
              : {
                  words: t(references.kind === 'article' ? 'editor.refer' : 'editor.referToSection'),
                  open: () => setReferring(true),
                }
          }
        />
      )}

      {view !== null && references !== undefined && referring && (
        <ReferenceDialog
          references={references}
          chosen={leads}
          onChoose={(key) => {
            const tr = putReference(view.state, key)

            /* The window stays where the text has no room for the reference, and says so. */
            if (!fits(tr, view.state, props.maxLength)) {
              setNoRoom(true)

              return
            }

            view.dispatch(tr)
            closeReference()
          }}
          full={noRoom ? t('registration.bioFull', { count: Number(props.maxLength) }) : null}
          onClose={closeReference}
        />
      )}

      {view !== null && writing !== null && (
        <TableDialog
          id={props.id}
          source={writing.source}
          maxLength={props.maxLength}
          references={references}
          cell={writing.cell}
          onKeep={(source) => {
            const tr = putTable(view.state, writing.at, source)

            if (!fits(tr, view.state, props.maxLength)) {
              return false
            }

            view.dispatch(tr)
            closeTable()

            return true
          }}
          onDelete={removing(writing.at)}
          onClose={closeTable}
        />
      )}

      <div ref={mount} />

      {(props.drawing !== undefined || props.tables === true) && (
        <p className="visually-hidden" role="status">
          <span key={said.times}>{said.words}</span>
        </p>
      )}

      {/* Where the selected number leads, said under the text so that nothing in it moves when one is selected. */}
      {references !== undefined && (
        <p className="md-editor__leads" role="status">
          {target !== undefined &&
            t(target.kind === 'article' ? 'editor.leadsToArticle' : 'editor.leadsToSection', { number: target.number, title: target.title })}
        </p>
      )}

      <Room
        length={view === null ? props.value.length : sizeOf(view.state)}
        maxLength={props.maxLength}
        leftId={props.leftId}
        dropped={lost}
      />
    </div>
  )
}
