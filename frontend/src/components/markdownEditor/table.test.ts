import { history, redo, undo } from 'prosemirror-history'
import { Slice, type Node } from 'prosemirror-model'
import { AllSelection, EditorState, NodeSelection, TextSelection, type Command, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { bold, copied, drop, heading, linkable, linkIn, list, paste, stateFor } from './commands'
import { fromMarkdown, type Can } from './convert'
import { canMove, DRAWING_STAYED, drawingsOf, guarded, move, writtenOf } from './keep'
import { schema } from './schema'
import {
  acrossRows,
  addColumn,
  addRow,
  cellOfCursor,
  deleteColumn,
  deleteRow,
  edgeOfCell,
  enterCell,
  insertTable,
  nothingInCell,
  step,
  type CellAt,
} from './table'

/* What is done to a table and to a drawing, asked of a state and answered by a state. The words of
   every case are different in every cell, so a change that takes the wrong one is seen. */

const ALL: Can = { tables: true, drawing: true }
const TABLE = '| Ime | Cena |\n|:---|---:|\n| prvi | 10 |\n| drugi | 20 |'
const TEXT = `Pre tabele\n\n${TABLE}\n\nPosle tabele`

const open = (text: string, can: Can = ALL, max?: number) => stateFor(text, () => max, can)

/** Where words begin in a document. */
function placeOf(doc: Node, words: string): number {
  let found = -1

  doc.descendants((node, at) => {
    if (found === -1 && node.isText && node.textContent.includes(words)) {
      found = at + node.textContent.indexOf(words)
    }
  })

  expect(found, words).not.toBe(-1)

  return found
}

/** A state with everything from the start of one run of words to the end of another selected. */
function over(state: EditorState, first: string, last: string): EditorState {
  const from = placeOf(state.doc, first)
  const to = placeOf(state.doc, last) + last.length

  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)))
}

/** A state with the cursor after the last of `words`. */
function after(state: EditorState, words: string): EditorState {
  const at = placeOf(state.doc, words) + words.length

  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)))
}

const change = (state: EditorState, tr: Transaction) => state.apply(guarded(state, tr))

/** The state a command leaves, or nothing where it refuses. */
function run(state: EditorState, command: Command): EditorState | null {
  let next = state
  const done = command(state, (tr) => {
    next = change(state, tr)
  })

  return done ? next : null
}

function must(state: EditorState | null): EditorState {
  if (state === null) {
    throw new Error('the command refused')
  }

  return state
}

/** The cell the cursor is in, which every case below puts it in. */
function here(state: EditorState): CellAt {
  const place = cellOfCursor(state)

  if (place === null) {
    throw new Error('the cursor is in no cell')
  }

  return place
}

const at = (state: EditorState) => [here(state).row, here(state).column]
const act = (state: EditorState, change_: (state: EditorState, place: CellAt) => Transaction) =>
  change(state, change_(state, here(state)))

/** The text around the table left out, so a case shows the table alone. */
function table(state: EditorState): string {
  const text = writtenOf(state)

  expect(text.startsWith('Pre tabele\n\n')).toBe(true)
  expect(text.endsWith('\n\nPosle tabele')).toBe(true)

  return text.slice('Pre tabele\n\n'.length, -'\n\nPosle tabele'.length)
}

describe('a row and a column', () => {
  it('are added after the one the cursor is in, with the cursor in the new one, and what was written stays as it was', () => {
    const row = act(after(open(TEXT), 'prvi'), addRow)

    expect(table(row)).toBe('| Ime | Cena |\n|:---|---:|\n| prvi | 10 |\n| | |\n| drugi | 20 |')
    expect(at(row)).toEqual([2, 0])

    const column = act(after(open(TEXT), 'drugi'), addColumn)

    expect(table(column)).toBe(
      '| Ime | | Cena |\n|:---|---|---:|\n| prvi | | 10 |\n| drugi | | 20 |',
    )
    expect(at(column)).toEqual([2, 1])
  })

  it('are taken out, the one the cursor is in and no other', () => {
    const row = act(after(open(TEXT), 'prvi'), deleteRow)

    expect(table(row)).toBe('| Ime | Cena |\n|:---|---:|\n| drugi | 20 |')
    expect(at(row)).toEqual([1, 0])

    const last = act(after(open(TEXT), '20'), deleteRow)

    expect(table(last)).toBe('| Ime | Cena |\n|:---|---:|\n| prvi | 10 |')
    expect(at(last)).toEqual([1, 1])

    const first = act(after(open(TEXT), 'prvi'), deleteColumn)

    expect(table(first)).toBe('| Cena |\n|---:|\n| 10 |\n| 20 |')
    expect(at(first)).toEqual([1, 0])

    const second = act(after(open(TEXT), '20'), deleteColumn)

    expect(table(second)).toBe('| Ime |\n|:---|\n| prvi |\n| drugi |')
    expect(at(second)).toEqual([2, 0])
  })

  it('make the row under the head the head where the head is taken out', () => {
    expect(table(act(after(open(TEXT), 'Cena'), deleteRow))).toBe('| prvi | 10 |\n|:---|---:|\n| drugi | 20 |')
  })

  it('take the table with them where they were the only one, and leave a place to write in', () => {
    const row = act(after(open('Pre tabele\n\n| glava | b |\n|---|---|\n\nPosle tabele'), 'glava'), deleteRow)
    const column = act(after(open('Pre tabele\n\n| a |\n|---|\n| red |\n\nPosle tabele'), 'red'), deleteColumn)

    for (const state of [row, column]) {
      expect(writtenOf(state)).toBe('Pre tabele\n\nPosle tabele')
      expect(writtenOf(change(state, state.tr.insertText('X')))).toBe('Pre tabele\n\nX\n\nPosle tabele')
    }
  })

  it('are added to a table with no line under its head, and none is made for it', () => {
    const state = after(open('Pre tabele\n\n|a|b|\n|c|d|\n\nPosle tabele'), 'c')

    expect(table(act(state, addColumn))).toBe('|a| |b|\n|c| |d|')
    expect(table(act(state, deleteColumn))).toBe('|b|\n|d|')
  })

  it('are one undo each, which brings back the text to the letter, and one redo', () => {
    for (const change_ of [addRow, addColumn, deleteRow, deleteColumn]) {
      const typed = after(open(TEXT), 'prvi')
      const before = change(typed, typed.tr.insertText('X'))
      const done = act(before, change_)

      expect(writtenOf(done)).not.toBe(writtenOf(before))
      expect(writtenOf(must(run(done, undo)))).toBe(writtenOf(before))
      expect(writtenOf(must(run(must(run(done, undo)), undo)))).toBe(TEXT)
      expect(writtenOf(must(run(must(run(done, undo)), redo)))).toBe(writtenOf(done))
    }
  })
})

describe('the button that makes a table', () => {
  it('puts one where an empty paragraph is, and after the block where there are words', () => {
    const words = must(run(after(open('Pre\n\nPosle'), 'Pre'), insertTable))

    expect(at(words)).toEqual([0, 0])
    expect(writtenOf(change(words, words.tr.insertText('Glava')))).toBe(
      'Pre\n\n| Glava | |\n|---|---|\n| | |\n| | |\n\nPosle',
    )

    const empty = must(run(open(''), insertTable))

    expect(empty.doc.childCount).toBe(2)
    expect(empty.doc.child(0).childCount).toBe(3)
    expect(at(empty)).toEqual([0, 0])
    /* With no word in it a table is written as nothing, as an empty paragraph is. */
    expect(writtenOf(empty)).toBe('')
  })

  it('goes after the whole list it is pressed in, and after a drawing that is selected', () => {
    const inList = must(run(after(open('- jedan\n- dva\n\nPosle'), 'jedan'), insertTable))

    expect(writtenOf(change(inList, inList.tr.insertText('Glava')))).toMatch(/^- jedan\n- dva\n\n\| Glava \|/)

    const drawing = open('[[gallery]]\n\nPosle')
    const selected = drawing.apply(drawing.tr.setSelection(NodeSelection.create(drawing.doc, 0)))
    const made = must(run(selected, insertTable))

    expect(writtenOf(change(made, made.tr.insertText('Glava')))).toMatch(/^\[\[gallery\]\]\n\n\| Glava \|/)
  })

  it('refuses in a table, wherever the selection begins, and with nothing to press it for', () => {
    expect(run(after(open(TEXT), 'prvi'), insertTable)).toBeNull()
    expect(run(over(open(TEXT), 'Pre', 'prvi'), insertTable)).toBeNull()
    expect(run(over(open(TEXT), 'drugi', 'Posle'), insertTable)).toBeNull()
    /* And asked without being pressed, which is how the button knows whether it can act. */
    expect(insertTable(open(''))).toBe(true)
  })
})

describe('the keys in a table', () => {
  const next = step(1)
  const back = step(-1)

  it('go from cell to cell and across the rows, with the cursor after the words', () => {
    const second = must(run(after(open(TEXT), 'Ime'), next))

    expect(at(second)).toEqual([0, 1])
    expect(table(change(second, second.tr.insertText('X')))).toContain('| Ime | CenaX |')

    const down = must(run(second, next))

    expect(at(down)).toEqual([1, 0])
    expect(at(must(run(down, back)))).toEqual([0, 1])
  })

  it('leave the table where there is no other cell: the last one for its buttons, the first one for what is before', () => {
    let asked = 0
    const leaving = step(1, () => {
      asked += 1

      return true
    })

    expect(run(after(open(TEXT), '20'), leaving)).not.toBeNull()
    expect(asked).toBe(1)
    expect(run(after(open(TEXT), '20'), next)).toBeNull()
    expect(run(after(open(TEXT), 'Ime'), back)).toBeNull()
    expect(run(after(open(TEXT), 'Pre'), next)).toBeNull()
    /* Asked without being done. */
    expect(next(after(open(TEXT), 'Ime'))).toBe(true)
  })

  it('go to the cell under with Enter, and make a row under the last', () => {
    expect(at(must(run(after(open(TEXT), 'Cena'), enterCell)))).toEqual([1, 1])

    const made = must(run(after(open(TEXT), '20'), enterCell))

    expect(made.doc.child(1).childCount).toBe(4)
    expect(at(made)).toEqual([3, 0])
    expect(run(after(open(TEXT), 'Pre'), enterCell)).toBeNull()
    expect(enterCell(after(open(TEXT), 'Cena'))).toBe(true)
  })

  it('do not join two cells, nor put a second line in one', () => {
    const start = open(TEXT)
    const before = start.apply(start.tr.setSelection(TextSelection.create(start.doc, placeOf(start.doc, 'prvi'))))

    expect(edgeOfCell('start')(before)).toBe(true)
    expect(edgeOfCell('end')(before)).toBe(false)
    expect(edgeOfCell('end')(after(start, 'prvi'))).toBe(true)
    expect(edgeOfCell('start')(after(start, 'prvi'))).toBe(false)
    expect(edgeOfCell('end')(over(start, 'prvi', 'prvi'))).toBe(false)
    expect(edgeOfCell('end')(after(start, 'Pre tabele'))).toBe(false)
    expect(nothingInCell(before)).toBe(true)
    expect(nothingInCell(after(start, 'Pre'))).toBe(false)
  })

  it('make a paragraph before a table that begins a text, behind one that is followed by another, and nowhere else', () => {
    const yes = () => true
    const two = open(`${TABLE}\n\n| treci |\n|---|\n\nPosle`)
    const above = must(run(after(two, 'Cena'), acrossRows(-1, yes)))

    expect(writtenOf(change(above, above.tr.insertText('X')))).toBe(`X\n\n${writtenOf(two)}`)

    const between = must(run(after(two, '20'), acrossRows(1, yes)))

    expect(writtenOf(change(between, between.tr.insertText('X')))).toBe(
      `${TABLE}\n\nX\n\n| treci |\n|---|\n\nPosle`,
    )

    expect(run(after(two, 'Cena'), acrossRows(-1, () => false))).toBeNull()
    expect(run(after(two, 'Posle'), acrossRows(-1, yes))).toBeNull()
    expect(acrossRows(-1, yes)(after(two, 'Cena'))).toBe(true)
  })

  it('go up and down in the column they are in, and out to the words above and under', () => {
    const yes = () => true
    const state = open(TEXT)
    const typed = (from: string, by: 1 | -1) => {
      const next = must(run(after(state, from), acrossRows(by, yes)))

      return writtenOf(change(next, next.tr.insertText('X')))
    }

    expect(typed('10', -1)).toBe(TEXT.replace('Cena', 'CenaX'))
    expect(typed('10', 1)).toBe(TEXT.replace('20', '20X'))
    expect(typed('drugi', 1)).toBe(TEXT.replace('Posle', 'XPosle'))
    expect(typed('Cena', -1)).toBe(TEXT.replace('Pre tabele', 'Pre tabeleX'))

    for (const from of ['10', 'drugi']) {
      expect(acrossRows(1, yes)(after(state, from)), from).toBe(true)
    }
  })

  it('make one beside a drawing that is selected the same way', () => {
    const state = open(`[[gallery]]\n\n${TABLE}`)
    const selected = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 0)))
    const above = must(run(selected, acrossRows(-1, () => true)))
    const under = must(run(selected, acrossRows(1, () => true)))

    expect(writtenOf(change(above, above.tr.insertText('X')))).toBe(`X\n\n[[gallery]]\n\n${TABLE}`)
    expect(writtenOf(change(under, under.tr.insertText('X')))).toBe(`[[gallery]]\n\nX\n\n${TABLE}`)
  })
})

describe('what is selected over several cells', () => {
  it('loses its words and leaves every cell, whatever took them out', () => {
    const state = over(open(TEXT), 'ena', 'dru')

    expect(table(change(state, state.tr.deleteSelection()))).toBe(
      '| Ime | C |\n|:---|---:|\n| | |\n| gi | 20 |',
    )
    expect(table(change(state, state.tr.insertText('X')))).toBe('| Ime | CX |\n|:---|---:|\n| | |\n| gi | 20 |')
    expect(table(change(state, paste(state, 'nov\nred', undefined).tr))).toBe(
      '| Ime | Cnov red |\n|:---|---:|\n| | |\n| gi | 20 |',
    )
  })

  it('goes whole where it is a whole block, and in part where it is words outside the table', () => {
    const text = `Pre tabele\n\nIzmedju\n\n- jedan\n- dva\n\n${TABLE}\n\nPosle tabele`
    const state = over(open(text), 'tabele', 'prvi')

    expect(writtenOf(change(state, state.tr.deleteSelection()))).toBe(
      'Pre\n\n| | |\n|:---|---:|\n| | 10 |\n| drugi | 20 |\n\nPosle tabele',
    )

    const behind = over(open(TEXT), '20', 'Posle')

    expect(writtenOf(change(behind, behind.tr.deleteSelection()))).toBe(
      'Pre tabele\n\n| Ime | Cena |\n|:---|---:|\n| prvi | 10 |\n| drugi | |\n\ntabele',
    )

    const middle = over(open(`- jedan\n- dva\n\n${TABLE}`), 'dva', 'Ime')

    expect(writtenOf(change(middle, middle.tr.deleteSelection()))).toMatch(/^- jedan\n\n\| \| Cena \|/)
  })

  it('keeps a drawing that stands between', () => {
    const state = over(open(`Pre\n\n[[gallery]]\n\n${TABLE}`), 'Pre', 'Ime')
    const done = change(state, state.tr.deleteSelection())

    expect(writtenOf(done)).toMatch(/^\[\[gallery\]\]\n\n\| \| Cena \|/)
    expect(drawingsOf(done.doc)).toHaveLength(1)
  })

  it('is made bold in every cell, and is not one link', () => {
    const state = over(open(TEXT), 'Cena', 'prvi')

    expect(table(must(run(state, bold)))).toContain('| Ime | **Cena** |\n|:---|---:|\n| **prvi** | 10 |')
    expect(linkable(state)).toBe(false)
    expect(linkable(after(open(TEXT), 'prvi'))).toBe(true)
  })

  it('goes with the whole table where the table is selected whole', () => {
    const state = over(open(TEXT), 'tabele', 'Posle')

    expect(writtenOf(change(state, state.tr.deleteSelection()))).toBe('Pre  tabele')
  })

  it('is one row or one column more where that is what was pressed, and no word is lost', () => {
    const state = over(open(TEXT), 'Ime', 'prvi')

    expect(table(act(state, addRow))).toBe('| Ime | Cena |\n|:---|---:|\n| prvi | 10 |\n| | |\n| drugi | 20 |')
  })

  it('leaves a change elsewhere alone', () => {
    const state = over(open(TEXT), 'Ime', 'prvi')

    expect(writtenOf(change(state, state.tr.insertText('X', 1)))).toBe(`X${TEXT}`)
  })
})

describe('the words of a cell', () => {
  it('hold no bar: it becomes a slash the moment it is typed or pasted, with the marks it had', () => {
    const typed = after(open(TEXT), 'prvi')

    expect(table(change(typed, typed.tr.insertText('|x|')))).toContain('| prvi/x/ | 10 |')
    expect(table(change(typed, paste(typed, '**a|b**', undefined).tr))).toContain('| prvi**a/b** | 10 |')

    const outside = after(open(TEXT), 'Pre')

    expect(writtenOf(change(outside, outside.tr.insertText('|')))).toMatch(/^Pre\| tabele/)
  })

  it('carry a link whose address holds a bar without ending the cell', () => {
    const state = after(open(TEXT), 'prvi')
    const next = change(state, paste(state, '[veza](https://primer.rs/a|b)', undefined).tr)

    expect(table(next)).toContain('| prvi[veza](https://primer.rs/a%7Cb) | 10 |')
    expect(linkIn(after(open(writtenOf(next)), 'vez'))?.attrs.href).toBe('https://primer.rs/a%7Cb')
  })

  it('are bold, a link and a value between backticks where they were written so', () => {
    const text = '| **jako** | [veza](/pravilnik) | `000001` | |\n|---|---|---|---|\n| a | b | c | d |'
    const state = after(open(text), 'd')

    expect(writtenOf(change(state, state.tr.insertText('X')))).toBe(`${text.slice(0, -2)}X |`)
    expect(linkIn(after(state, 'vez'))?.attrs.href).toBe('/pravilnik')
  })

  it('may be nothing but dashes without being read as the line under the head', () => {
    const state = after(open('| a |\n|---|\n| b |'), 'b')
    const from = placeOf(state.doc, 'b')
    const next = change(state, state.tr.insertText('---', from, from + 1))

    expect(writtenOf(next)).toBe(String.raw`| a |
|---|
| \--- |`)
    expect(writtenOf(after(open(writtenOf(next)), '---'))).toBe(writtenOf(next))
    expect(open(writtenOf(next)).doc.textContent).toBe('a---')
  })

  it('cannot be a heading or an item of a list', () => {
    const state = after(open(TEXT), 'prvi')

    expect(run(state, heading)).toBeNull()
    expect(run(state, list)).toBeNull()
  })
})

describe('a paste', () => {
  it('of a table from a word processor, a spreadsheet or a page is a table, its first line the head', () => {
    const state = after(open('Pre\n\nPosle'), 'Pre')
    const { tr } = paste(state, 'Uvod\nIme\tCena\nprvi\t1|0\n\t<b>20</b>\nkraj', undefined)

    expect(writtenOf(change(state, tr))).toBe(
      'PreUvod\n\n| Ime | Cena |\n|---|---|\n| prvi | 1/0 |\n| | <b>20</b> |\n\nkraj\n\nPosle',
    )
  })

  it('of one line with a tab, of lines with other numbers of them, or where no table was asked for, is words', () => {
    for (const [text, can] of [
      ['a\tb', ALL],
      ['a\tb\nc\td\te', ALL],
      ['a\tb\nc\td', { tables: false, drawing: false }],
    ] as const) {
      const state = open('', can)

      expect(writtenOf(change(state, paste(state, text, undefined).tr)), text).toBe(text)
    }
  })

  it('of a table as it is kept is a table, inside words too', () => {
    const state = after(open('Pre'), 'Pre')

    expect(writtenOf(change(state, paste(state, TABLE, undefined).tr))).toBe(`Pre\n\n${TABLE}`)
  })

  it('into a cell is one line of words in it', () => {
    const state = after(open(TEXT), 'prvi')

    expect(table(change(state, paste(state, ' a\tb\n\nc ', undefined).tr))).toContain('| prvia b c | 10 |')
  })

  it('is cut at the limit, and the drawing it is put over is counted in it and stays', () => {
    const text = 'Reči\n\n[[gallery]]'
    const state = open(text, ALL, 20)
    const all = state.apply(state.tr.setSelection(new AllSelection(state.doc)))
    const { tr, dropped } = paste(all, 'x'.repeat(30), 20)

    expect(drawingsOf(tr.doc)).toHaveLength(1)
    expect(writtenOf(all, tr.doc)).toHaveLength(20)
    expect(dropped).toBe(30 - (20 - '\n\n[[gallery]]'.length))
    expect(writtenOf(all.apply(tr))).toHaveLength(20)
  })

  it('is one undo, back to the letter', () => {
    const state = after(open(TEXT), 'Pre')
    const done = change(state, paste(state, 'a\tb\nc\td', undefined).tr)

    expect(writtenOf(must(run(done, undo)))).toBe(TEXT)
    expect(writtenOf(must(run(must(run(done, undo)), redo)))).toBe(writtenOf(done))
  })
})

describe('a copy', () => {
  it('out of one cell is its words, and over several a table', () => {
    const one = over(open(TEXT), 'rv', 'rv').selection.content()
    const several = over(open(TEXT), 'prvi', '20').selection.content()

    expect(copied(one)).toBe('rv')
    expect(copied(several)).toBe('| prvi | 10 |\n|:---|---:|\n| drugi | 20 |')
  })

  it('of anything else is the text with its shape', () => {
    expect(copied(new Slice(fromMarkdown('## Naslov\n\n- a').content, 0, 0))).toBe('## Naslov\n\n- a')
    expect(copied(Slice.empty)).toBe('')
  })
})

describe('words dragged', () => {
  const words = (text: string) => new Slice(fromMarkdown(text).content, 1, 1)

  it('into a cell are words in it, taken from where they were', () => {
    const state = over(open(TEXT), 'Pre', 'Pre')
    const tr = drop(state, placeOf(state.doc, 'prvi'), words('Pre'), true)

    expect(tr).not.toBeNull()
    expect(writtenOf(change(state, tr ?? state.tr))).toBe(
      ` tabele\n\n${TABLE}\n\nPosle tabele`.trim().replace('| prvi', '| Preprvi'),
    )
  })

  it('from elsewhere are only put in', () => {
    const state = over(open(TEXT), 'Pre', 'Pre')
    const tr = drop(state, placeOf(state.doc, 'prvi'), words('novo\ndrugo'), false)

    expect(writtenOf(change(state, tr ?? state.tr))).toBe(TEXT.replace('| prvi', '| novo drugoprvi'))
  })

  it('out of several cells are put down and stay where they were too', () => {
    const state = over(open(TEXT), 'prvi', '10')
    const tr = drop(state, 1, state.selection.content(), true)

    expect(writtenOf(change(state, tr ?? state.tr))).toBe(`prvi 10${TEXT}`)
  })

  it('anywhere else are the editor\'s own to move', () => {
    const state = over(open(TEXT), 'Pre', 'Pre')

    expect(drop(state, placeOf(state.doc, 'Posle'), words('Pre'), true)).toBeNull()
  })
})

describe('the place of a drawing', () => {
  const WITH = 'Prvo\n\nDrugo\n\n[[gallery]]\n\nTreće'

  it('is one block where the screen names a drawing, and the line it is where it does not', () => {
    expect(drawingsOf(open(WITH).doc)).toHaveLength(1)
    expect(drawingsOf(open(WITH, { tables: true, drawing: false }).doc)).toHaveLength(0)
    expect(open(WITH, { tables: true, drawing: false }).doc.child(2).type).toBe(schema.nodes.kept)
  })

  it('stays when everything is taken out, and the change says so', () => {
    const state = open(WITH)
    const all = state.apply(state.tr.setSelection(new AllSelection(state.doc)))
    const tr = guarded(all, all.tr.deleteSelection())

    expect(tr.getMeta(DRAWING_STAYED)).toBe(true)
    expect(writtenOf(all.apply(tr))).toBe('[[gallery]]')
    expect(writtenOf(change(all, all.tr.insertText('X')))).toMatch(/^(X\n\n\[\[gallery\]\]|\[\[gallery\]\]\n\nX)$/)
  })

  it('stays when it is what is selected, and then nothing changed', () => {
    const state = open(WITH)
    const selected = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, Number(drawingsOf(state.doc)[0]))))
    const tr = guarded(selected, selected.tr.deleteSelection())

    expect(tr.docChanged).toBe(false)
    expect(tr.getMeta(DRAWING_STAYED)).toBe(true)
  })

  it('stays between the words before it and the words after it, where the change joins the two', () => {
    const state = over(open(WITH), 'ugo', 'Tre')

    expect(writtenOf(change(state, state.tr.deleteSelection()))).toBe('Prvo\n\nDr\n\n[[gallery]]\n\nće')

    const start = over(open(WITH), 'Drugo', 'Tre')

    expect(writtenOf(change(start, start.tr.deleteSelection()))).toBe('Prvo\n\n[[gallery]]\n\nće')

    const end = over(open(WITH), 'ugo', 'Treće')

    expect(writtenOf(change(end, end.tr.deleteSelection()))).toBe('Prvo\n\nDr\n\n[[gallery]]')
  })

  it('stays behind the list whose item the change left it in', () => {
    const state = over(open('- jedan\n- dva\n\n[[gallery]]\n\nTreće'), 'va', 'Tre')

    expect(writtenOf(change(state, state.tr.deleteSelection()))).toBe('- jedan\n- dće\n\n[[gallery]]')
  })

  it('is never doubled by a paste, and the one that stood there stays where it was', () => {
    const state = after(open(WITH), 'Prvo')

    expect(writtenOf(change(state, paste(state, 'a\n\n[[gallery]]\n\nb', undefined).tr))).toBe(
      'Prvoa\n\nb\n\nDrugo\n\n[[gallery]]\n\nTreće',
    )
  })

  it('is there once when a text that has two of them is put over everything', () => {
    const state = open(WITH)
    const all = state.apply(state.tr.setSelection(new AllSelection(state.doc)))

    expect(writtenOf(change(all, paste(all, 'a\n\n[[gallery]]\n\nb\n\n[[gallery]]', undefined).tr))).toBe(
      'a\n\n[[gallery]]\n\nb',
    )
  })

  it('is taken in once by a text that has none, and an undo takes it out again', () => {
    const state = after(open('Prvo'), 'Prvo')
    const done = change(state, paste(state, '\n\n[[gallery]]\n\nb\n\n[[gallery]]', undefined).tr)

    expect(drawingsOf(done.doc)).toHaveLength(1)
    expect(writtenOf(must(run(done, undo)))).toBe('Prvo')
  })

  it('may be taken out where a text has two of them, down to one', () => {
    const state = open('[[gallery]]\n\nPrvo\n\n[[gallery]]')
    const [first, second] = drawingsOf(state.doc)
    const one = change(state, state.tr.delete(Number(first), Number(first) + 1))

    expect(second).toBeDefined()
    expect(writtenOf(one)).toBe('Prvo\n\n[[gallery]]')
    expect(writtenOf(change(one, one.tr.delete(Number(drawingsOf(one.doc)[0]), Number(drawingsOf(one.doc)[0]) + 1)))).toBe(
      'Prvo\n\n[[gallery]]',
    )
  })

  it('moves over the block above it and under it, and past the empty ones between', () => {
    const state = open(WITH)
    const [from] = drawingsOf(state.doc).map(Number)
    const up = move(state, Number(from), -1)
    const raised = change(state, up?.tr ?? state.tr)

    expect(writtenOf(raised)).toBe('Prvo\n\n[[gallery]]\n\nDrugo\n\nTreće')
    expect(drawingsOf(raised.doc)).toEqual([up?.at])

    const down = move(state, Number(from), 1)
    const lowered = change(state, down?.tr ?? state.tr)

    expect(writtenOf(lowered)).toBe('Prvo\n\nDrugo\n\nTreće\n\n[[gallery]]')
    expect(drawingsOf(lowered.doc)).toEqual([down?.at])

    /* Behind it is only the empty paragraph the editor puts there, which is no block to pass. */
    expect(canMove(lowered.doc, Number(down?.at), 1)).toBe(false)
    expect(move(lowered, Number(down?.at), 1)).toBeNull()
    expect(canMove(lowered.doc, Number(down?.at), -1)).toBe(true)

    const gap = state.tr.insert(Number(from), schema.nodes.paragraph.create())
    const wide = change(state, gap)
    const over_ = move(wide, Number(drawingsOf(wide.doc)[0]), -1)

    expect(writtenOf(change(wide, over_?.tr ?? wide.tr))).toBe('Prvo\n\n[[gallery]]\n\nDrugo\n\nTreće')
  })

  it('moves back with an undo, to the letter and one move at a time, and again with a redo', () => {
    /* Twice in one breath, the second from where the first put it: the history would take the two for one. */
    const up = (from: EditorState) => change(from, move(from, Number(drawingsOf(from.doc)[0]), -1)?.tr ?? from.tr)
    const once = up(open('Prvo\n\nDrugo\n\n[[gallery]]'))

    expect(writtenOf(once)).toBe('Prvo\n\n[[gallery]]\n\nDrugo')
    expect(writtenOf(up(once))).toBe('[[gallery]]\n\nPrvo\n\nDrugo')
    expect(writtenOf(must(run(up(once), undo)))).toBe(writtenOf(once))

    const state = open(WITH)
    const done = change(state, move(state, Number(drawingsOf(state.doc)[0]), -1)?.tr ?? state.tr)

    expect(writtenOf(done)).not.toBe(WITH)
    expect(writtenOf(must(run(done, undo)))).toBe(WITH)
    expect(writtenOf(must(run(must(run(done, undo)), redo)))).toBe(writtenOf(done))
  })
})

describe('a state that was not made for a text', () => {
  it('is written as what it holds and guarded by nothing', () => {
    const state = EditorState.create({ doc: fromMarkdown('*  a', { tables: false, drawing: false }), plugins: [history()] })
    const tr = state.tr.insertText('X', 1)

    expect(guarded(state, tr)).toBe(tr)
    expect(writtenOf(state)).toBe('- a')
  })
})
