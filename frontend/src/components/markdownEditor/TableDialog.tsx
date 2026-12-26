import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon } from '../../app/icons'
import { useI18n } from '../../i18n/useI18n'
import { EXAMPLE_IN_A_FIELD, inFields, type References } from '../references'
import { Prompt } from '../Prompt'
import {
  addColumn,
  addRow,
  deleteColumn,
  deleteRow,
  gridIn,
  isEmpty,
  oneCell,
  widthOf,
  withWords,
  writeGrid,
  type CellAt,
  type Grid,
} from './tableText'

/** What the window of a table starts with, and what it hands back. */
type TableDialogProps = {
  /** The id of the editor, which the ids of the window are made from. */
  id: string
  /** The lines of the table. */
  source: string
  /** The limit of the whole text, so of a field too: what one field alone may hold is counted with the rest. */
  maxLength: number | undefined
  /** What a field may refer to, `{5}`, where the text refers to anything. */
  references?: References
  /** The cell whose field the cursor goes to, or nothing where the window is read from its heading. */
  cell: CellAt | null
  /** Puts the table in the text, and says whether there was room for it. */
  onKeep: (source: string) => boolean
  /** Takes the table out of the text, and is there only where it is in it. */
  onDelete: (() => void) | undefined
  onClose: () => void
}

/** What is asked over the window before something is lost, and what the way of saying yes does. */
type Question = { title: string; says: string; yes: string; no: string; onYes: () => void }

/**
 * THE WINDOW A TABLE OF THE TEXT IS WRITTEN IN: the portal's own sheet (`Prompt.tsx`) with a field for each
 * cell, so everything a field of a form does, a browser and the keyboard of a telephone do here, and
 * nothing of the text around the table can be reached from it.
 *
 * What stands in a field is what stands in the text: bold is `**bold**` and a link is `[words](/address)`,
 * said over the fields. A field that showed them as they are drawn would be a small editor again, and that
 * is the shape the table left (`table.ts`).
 *
 * A row and a column are added after the one the cursor was last in, and at the end where it was in none.
 * After each of the four the focus goes to what took the place of what was pressed, so it is never lost,
 * and Enter goes one row down, since a cell holds one line.
 *
 * Closed with something changed, it asks first, as the window of a proposed change does (`TeamTable.tsx`).
 * What it hands back goes into the text and not to the server, which is why its button does not say that
 * it saves.
 */
export function TableDialog({ id, source: kept, maxLength, references, cell, onKeep, onDelete, onClose }: TableDialogProps) {
  const { t } = useI18n()
  /* THE NUMBERS AS THEY WERE WHEN THE WINDOW OPENED, and nothing can move a box while it is open. */
  const [fields] = useState(() => (references === undefined ? undefined : inFields(references, t('editor.sectionInAField'), kept)))
  const source = fields === undefined ? kept : fields.shown(kept)
  const [unknown, setUnknown] = useState({ said: '', example: '' })
  const [grid, setGrid] = useState(() => gridIn(source))
  const [asking, setAsking] = useState<Question | null>(null)
  const [fault, setFault] = useState<
    'editor.tableEmpty' | 'editor.tableTooLong' | 'editor.tableUnknown' | 'editor.tableMiswritten' | 'editor.tableMiswrittenSection' | null
  >(null)
  /* Where the cursor was last, and where the focus goes once what was asked for is drawn. */
  const last = useRef(cell)
  const next = useRef(cell === null ? null : fieldOf(id, cell))
  const rows = grid.rows.length
  const columns = widthOf(grid)
  const field = (row: number, column: number) => fieldOf(id, { row, column })
  const rowEnd = (row: number) => `${id}-table-row-${row}`
  const columnEnd = (column: number) => `${id}-table-column-${column}`

  useEffect(() => {
    if (next.current !== null) {
      goTo(next.current)
      next.current = null
    }
  })

  const change = (into: Grid, focus: string | null = null) => {
    next.current = focus
    setGrid(into)
    setFault(null)
  }

  const type = (at: CellAt, box: HTMLTextAreaElement, composing: boolean) => {
    /* What a cell cannot hold is changed in the field at once, with the cursor where it was; not while a
       keyboard is still putting a word together, which it would then put in twice. */
    if (!composing && oneCell(box.value) !== box.value) {
      const cursor = oneCell(box.value.slice(0, box.selectionStart)).length

      box.value = oneCell(box.value)
      box.setSelectionRange(cursor, cursor)
    }

    change(withWords(grid, at, box.value))
  }

  const composing = ({ nativeEvent }: ChangeEvent) => nativeEvent instanceof InputEvent && nativeEvent.isComposing

  const onFieldKey = ({ row, column }: CellAt) => (pressed: KeyboardEvent) => {
    if (pressed.key === 'Enter' && !pressed.nativeEvent.isComposing) {
      pressed.preventDefault()
      goTo(field(row + 1, column))
    }
  }

  const keep = () => {
    const written = writeGrid(grid)
    const said = fields === undefined ? { source: written } : fields.kept(written)

    if (onDelete !== undefined && written === source) {
      onClose()
    } else if (isEmpty(grid)) {
      setFault('editor.tableEmpty')
    } else if ('unknown' in said) {
      setUnknown({ said: said.unknown, example: said.instead ?? '' })
      const miswritten = said.ofSection ? 'editor.tableMiswrittenSection' : 'editor.tableMiswritten'

      setFault(said.instead === undefined ? 'editor.tableUnknown' : miswritten)
    } else if (!onKeep(said.source)) {
      setFault('editor.tableTooLong')
    }
  }

  const decline = () => {
    if (writeGrid(grid) === source) {
      onClose()
    } else {
      setAsking({
        title: 'editor.discardTable',
        says: 'editor.discardTableSays',
        yes: 'teamTable.discardYes',
        no: 'editor.keepEditing',
        onYes: onClose,
      })
    }
  }

  return (
    <>
      <Prompt
        title={t('editor.tableTitle')}
        choices={[{ label: t('editor.putTable'), onChoose: keep }]}
        decline={t('editor.cancel')}
        onDecline={decline}
      >
        <p>
          {t('editor.tableHint')}
          {references !== undefined && ` ${t(references.kind === 'article' ? 'editor.tableHintArticle' : 'editor.tableHintSection', {
              example: EXAMPLE_IN_A_FIELD,
              section: `{${t('editor.sectionInAField')} 5}`,
            })}`}
        </p>

        <div className="md-editor__grid">
          {grid.rows.map((line, row) => (
            <div key={row} className="md-editor__row">
              <div className="md-editor__cells">
                {line.cells.map(({ words }, column) => (
                  <div key={column} className="md-editor__cell">
                    {row === 0 && (
                      <Remove
                        of="column"
                        id={columnEnd(column)}
                        name={t('editor.deleteColumn', { column: column + 1 })}
                        refused={columns === 1}
                        onPress={() => {
                          last.current = null
                          change(deleteColumn(grid, column), columnEnd(Math.min(column, columns - 2)))
                        }}
                      />
                    )}
                    <textarea
                      id={field(row, column)}
                      className="field__control md-editor__field"
                      aria-label={t('editor.tableCell', { row: row + 1, column: column + 1 })}
                      /* As many lines as its words take in a narrow field, where the browser does not
                         size a field by its words itself (`field-sizing`). */
                      rows={1 + Math.floor(words.length / 24)}
                      maxLength={maxLength}
                      value={words}
                      onFocus={() => {
                        last.current = { row, column }
                      }}
                      onChange={(event) => type({ row, column }, event.target, composing(event))}
                      onCompositionEnd={(event) => type({ row, column }, event.currentTarget, false)}
                      onKeyDown={onFieldKey({ row, column })}
                    />
                  </div>
                ))}
              </div>
              <Remove
                of="row"
                id={rowEnd(row)}
                name={t('editor.deleteRow', { row: row + 1 })}
                refused={rows === 1}
                onPress={() => {
                  last.current = null
                  change(deleteRow(grid, row), rowEnd(Math.min(row, rows - 2)))
                }}
              />
            </div>
          ))}
        </div>

        {/* On the sheet from the start and empty until there is something to say, so it is heard when there is. */}
        <p className="field__error" role="alert">
          {fault !== null && t(fault, unknown)}
        </p>

        <div className="md-editor__strip">
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              const under = last.current?.row ?? rows - 1

              change(addRow(grid, under), field(under + 1, 0))
            }}
          >
            {t('editor.addRow')}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              const after = last.current?.column ?? columns - 1

              change(addColumn(grid, after), field(last.current?.row ?? 0, after + 1))
            }}
          >
            {t('editor.addColumn')}
          </button>
          {onDelete !== undefined && (
            <button
              type="button"
              className="button button--secondary"
              onClick={() =>
                setAsking({
                  title: 'editor.deleteTableAsk',
                  says: 'editor.deleteTableSays',
                  yes: 'editor.deleteTable',
                  no: 'editor.cancel',
                  onYes: onDelete,
                })
              }
            >
              {t('editor.deleteTable')}
            </button>
          )}
        </div>
      </Prompt>

      {asking !== null && (
        <Prompt
          title={t(asking.title)}
          choices={[{ label: t(asking.yes), onChoose: asking.onYes }]}
          decline={t(asking.no)}
          onDecline={() => setAsking(null)}
        >
          <p>{t(asking.says)}</p>
        </Prompt>
      )}
    </>
  )
}

function fieldOf(id: string, { row, column }: CellAt): string {
  return `${id}-table-${row}-${column}`
}

/** The focus, and in a field the cursor behind its words, where one that is entered would put it before. */
function goTo(id: string): void {
  const there = document.getElementById(id)

  there?.focus()

  if (there instanceof HTMLTextAreaElement) {
    there.setSelectionRange(there.value.length, there.value.length)
  }
}

/** The cross that deletes a column, over its first field, or a row, at its end. Two crosses alike would stand beside each
 *  other at the end of the head, so each is drawn with what it deletes: a line across over a column, a bracket down
 *  beside a row. Held where it is the only one: a table has one row and one column always, and the whole of
 *  it is deleted by its own button. */
function Remove({ of, id, name, refused, onPress }: { of: 'row' | 'column'; id: string; name: string; refused: boolean; onPress: () => void }) {
  return (
    <div className={`md-editor__span md-editor__span--${of}`}>
      <button
        id={id}
        type="button"
        className="md-editor__tool"
        aria-label={name}
        title={name}
        aria-disabled={refused ? true : undefined}
        onClick={() => {
          if (!refused) {
            onPress()
          }
        }}
      >
        <ActionSymbolIcon of={SYMBOL.cross} className="md-editor__icon" />
      </button>
    </div>
  )
}
