import { baseKeymap } from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { DOMSerializer, Slice, type Node } from 'prosemirror-model'
import { AllSelection, EditorState, NodeSelection, Selection, TextSelection, type Command, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { copied, dropped, enterBesideBlock, insteadOfBrowser, paste, stateFor } from './commands'
import { fromMarkdown, type Can } from './convert'
import { canMove, DRAWING_STAYED, drawingsOf, guarded, move, writtenOf } from './keep'
import { schema } from './schema'
import { putTable, roomToWrite, selectedTable, takeTable, towardsTable, wholeBetween } from './table'

/* What is done to a table and to a drawing as the blocks they are, asked of a state and answered by a
   state. What is done inside a table is asked of its lines (`tableText.test.ts`). */

const ALL: Can = { tables: true, drawing: true }
const TABLE = '| Ime | Cena |\n|:---|---:|\n| prvi | 10 |\n| drugi | 20 |'
const OTHER = '| Klub |\n|---|\n| Treći |'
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

function done(command: Command | null): Command {
  if (command === null) {
    throw new Error('it was left to the browser')
  }

  return command
}

/** Where the blocks of a kind stand. */
const tablesOf = (doc: Node) => {
  const found: number[] = []

  doc.forEach((block, at) => {
    if (block.type === schema.nodes.table) {
      found.push(at)
    }
  })

  return found
}

/** A state with one of its tables selected, the first where no other is asked for. */
function chosen(state: EditorState, which = 0): EditorState {
  return state.apply(state.tr.setSelection(NodeSelection.create(state.doc, Number(tablesOf(state.doc)[which]))))
}

/** A state with its drawing selected. */
function drawingIn(state: EditorState): EditorState {
  return state.apply(state.tr.setSelection(NodeSelection.create(state.doc, Number(drawingsOf(state.doc)[0]))))
}

/** The blocks of a document, by name: an empty paragraph is a dot. */
const shapeOf = (doc: Node) => doc.children.map((block) => (block.type === schema.nodes.paragraph && block.content.size === 0 ? '.' : block.type.name)).join(' ')

describe('a table put in the text', () => {
  it('takes the place of an empty paragraph, stands after a block with words, and is selected', () => {
    const words = change(after(open('Pre\n\nPosle'), 'Pre'), putTable(after(open('Pre\n\nPosle'), 'Pre'), null, OTHER))

    expect(writtenOf(words)).toBe(`Pre\n\n${OTHER}\n\nPosle`)
    expect(selectedTable(words)).toBe(tablesOf(words.doc)[0])

    const empty = change(open(''), putTable(open(''), null, OTHER))

    expect(writtenOf(empty)).toBe(OTHER)
    /* The paragraph is gone, and the ones before the table and behind it are the editor's. */
    expect(shapeOf(empty.doc)).toBe('. table .')
  })

  it('goes after the whole list the cursor is in, and after a table or a drawing that is selected', () => {
    const inList = after(open('- jedan\n- dva\n\nPosle'), 'jedan')

    expect(writtenOf(change(inList, putTable(inList, null, OTHER)))).toBe(`- jedan\n- dva\n\n${OTHER}\n\nPosle`)

    const selected = drawingIn(open('[[gallery]]\n\nPosle'))

    expect(writtenOf(change(selected, putTable(selected, null, OTHER)))).toBe(`[[gallery]]\n\n${OTHER}\n\nPosle`)

    const table = chosen(open(TEXT))

    expect(writtenOf(change(table, putTable(table, null, OTHER)))).toBe(TEXT.replace('20 |', `20 |\n\n${OTHER}`))
  })

  it('takes the place of the one it was, wherever the cursor is, and of no other', () => {
    const state = after(open(`${TEXT}\n\n${TABLE}`), 'Pre')
    const [first, second] = tablesOf(state.doc).map(Number)

    expect(writtenOf(change(state, putTable(state, Number(first), OTHER)))).toBe(`Pre tabele\n\n${OTHER}\n\nPosle tabele\n\n${TABLE}`)
    expect(writtenOf(change(state, putTable(state, Number(second), OTHER)))).toBe(`${TEXT}\n\n${OTHER}`)
  })

  it('is one undo, which takes back the table and not the words typed before it', () => {
    const typed = change(after(open(TEXT), 'Pre'), after(open(TEXT), 'Pre').tr.insertText('X'))
    const made = change(typed, putTable(typed, Number(tablesOf(typed.doc)[0]), OTHER))

    expect(writtenOf(must(run(made, undo)))).toBe(writtenOf(typed))
    expect(writtenOf(must(run(must(run(made, undo)), redo)))).toBe(writtenOf(made))
    expect(writtenOf(must(run(must(run(made, undo)), undo)))).toBe(TEXT)
  })
})

describe('a table taken out', () => {
  it('is that table alone, the last block as well, and an undo brings it back to the letter', () => {
    const state = open(`${TEXT}\n\n${OTHER}`)
    const [first, second] = tablesOf(state.doc).map(Number)
    const one = change(state, takeTable(state, Number(first)))

    expect(writtenOf(one)).toBe(`Pre tabele\n\nPosle tabele\n\n${OTHER}`)
    expect(writtenOf(change(state, takeTable(state, Number(second))))).toBe(TEXT)
    expect(writtenOf(must(run(one, undo)))).toBe(`${TEXT}\n\n${OTHER}`)
  })
})

describe('a table that is selected', () => {
  const key = (name: 'Backspace' | 'Delete'): Command => (state, dispatch) => baseKeymap[name]?.(state, dispatch) ?? false

  it.each(['Backspace', 'Delete'] as const)('goes whole with %s, and nothing beside it', (name) => {
    for (const [text, left] of [
      [TEXT, 'Pre tabele\n\nPosle tabele'],
      [`${TABLE}\n\nPosle`, 'Posle'],
      [`Pre\n\n${TABLE}`, 'Pre'],
      [`${TABLE}\n\n${OTHER}`, OTHER],
      [`[[gallery]]\n\n${TABLE}\n\n[[gallery]]`, '[[gallery]]\n\n[[gallery]]'],
      [TABLE, ''],
    ] as const) {
      expect(writtenOf(must(run(chosen(open(text)), key(name)))), text).toBe(left)
    }
  })

  it('stays when words are typed or put over it, and they stand after it with the cursor behind them', () => {
    for (const [text, brought] of [
      [TEXT, `Pre tabele\n\n${TABLE}\n\nQ\n\nPosle tabele`],
      [TABLE, `${TABLE}\n\nQ`],
      [`${TABLE}\n\n[[gallery]]`, `${TABLE}\n\nQ\n\n[[gallery]]`],
    ] as const) {
      const state = chosen(open(text))
      const typed = change(state, state.tr.insertText('Q'))

      expect(writtenOf(typed)).toBe(brought)
      expect(writtenOf(change(typed, typed.tr.insertText('R')))).toBe(brought.replace('Q', 'QR'))
      expect(writtenOf(change(state, paste(state, 'Q', undefined).tr))).toBe(brought)
    }
  })

  it('stays when what is put over it holds its marks, a list or a drawing, all of it after the table', () => {
    const state = chosen(open(TEXT))

    expect(writtenOf(change(state, paste(state, '**a** b\n\n- c\n\n[[gallery]]', undefined).tr))).toBe(
      `Pre tabele\n\n${TABLE}\n\n**a** b\n\n- c\n\n[[gallery]]\n\nPosle tabele`,
    )
  })

  it('gives its place to a table that is put over it', () => {
    const state = chosen(open(TEXT))

    expect(writtenOf(change(state, paste(state, OTHER, undefined).tr))).toBe(TEXT.replace(TABLE, OTHER))
    expect(writtenOf(change(state, state.tr.replaceSelectionWith(schema.nodes.table.create({ source: OTHER }))))).toBe(
      TEXT.replace(TABLE, OTHER),
    )
  })

  it('goes elsewhere where a change puts it, and is there once', () => {
    const state = chosen(open(TEXT))
    const tr = state.tr.deleteSelection()

    expect(writtenOf(change(state, tr.insert(0, state.selection.content().content)))).toBe(
      `${TABLE}\n\nPre tabele\n\nPosle tabele`,
    )
  })

  it('is let be by a change somewhere else', () => {
    const state = chosen(open(TEXT))

    expect(writtenOf(change(state, state.tr.insertText('X', 1)))).toBe(`X${TEXT}`)
    expect(writtenOf(change(state, state.tr.insertText('X', 1).delete(1, 2)))).toBe(TEXT)
    expect(writtenOf(change(state, state.tr.insertText('X', 1).deleteSelection()))).toBe('XPre tabele\n\nPosle tabele')
    expect(writtenOf(change(state, state.tr.insertText('X', 1).insertText('Q')))).toContain(`XPre tabele\n\n${TABLE}`)
  })
})

describe('Backspace and Delete at the edge of the words beside a table', () => {
  it('select it and change nothing, and the next press takes it out', () => {
    const state = open(TEXT)
    const under = state.apply(state.tr.setSelection(TextSelection.create(state.doc, placeOf(state.doc, 'Posle'))))

    for (const [from, by, name] of [[under, -1, 'Backspace'], [after(state, 'Pre tabele'), 1, 'Delete']] as const) {
      const once = must(run(from, towardsTable(by)))

      expect(writtenOf(once)).toBe(TEXT)
      expect(selectedTable(once)).toBe(tablesOf(state.doc)[0])
      expect(writtenOf(must(run(once, baseKeymap[name] ?? towardsTable(by))))).toBe('Pre tabele\n\nPosle tabele')
      expect(towardsTable(by)(from)).toBe(true)
    }
  })

  it('are the editor\'s own inside the words, over what is selected, in an empty paragraph and beside anything else', () => {
    const state = open(`Pre\n\n${TABLE}\n\nDva\n\nTri\n\n- jedan\n\n${TABLE}`)
    const start = (words: string) =>
      state.apply(state.tr.setSelection(TextSelection.create(state.doc, placeOf(state.doc, words))))

    expect(towardsTable(-1)(after(state, 'Dva'))).toBe(false)
    expect(towardsTable(1)(start('Pre'))).toBe(false)
    expect(towardsTable(-1)(over(state, 'Dva', 'Dva'))).toBe(false)
    expect(towardsTable(-1)(start('Tri'))).toBe(false)
    expect(towardsTable(1)(after(state, 'Dva'))).toBe(false)
    /* A drawing is not on its way out, so the first press is the one that says it stays. */
    expect(towardsTable(1)(after(open('Pre\n\n[[gallery]]\n\nPosle'), 'Pre'))).toBe(false)
    /* The empty paragraph behind the last table goes, and the table is selected, by the editor's own key. */
    expect(towardsTable(-1)(state.apply(state.tr.setSelection(Selection.atEnd(state.doc))))).toBe(false)
  })
})

describe('a table that a change took and nobody asked it to', () => {
  it('is put back where it stood, and what was brought stays', () => {
    const state = after(open(`${TEXT}\n\n${OTHER}\n\nKraj`), 'Pre')
    const [first, second] = tablesOf(state.doc).map(Number)

    expect(writtenOf(change(state, state.tr.delete(Number(first), Number(first) + 1)))).toBe(writtenOf(state))
    expect(writtenOf(change(state, state.tr.delete(Number(second), Number(second) + 1)))).toBe(writtenOf(state))
    expect(writtenOf(change(state, state.tr.replaceWith(Number(first), Number(second) + 1, schema.nodes.paragraph.create(null, schema.text('Q')))))).toContain(
      TABLE,
    )
  })

  it('and not the table beside it, where it is another that is selected', () => {
    const state = chosen(open(`Pre\n\n${TABLE}\n\n${OTHER}\n\nPosle`))
    const [first, second] = tablesOf(state.doc).map(Number)

    /* Chrome, asked to delete the one that is selected, was seen to take both. */
    expect(writtenOf(change(state, state.tr.delete(Number(first), Number(second) + 1)))).toBe(`Pre\n\n${OTHER}\n\nPosle`)
  })

  it('is one of as many as there are: of two with the same lines both stay', () => {
    const state = after(open(`${TABLE}\n\nReč\n\n${TABLE}`), 'Reč')
    const [, second] = tablesOf(state.doc).map(Number)

    expect(writtenOf(change(state, state.tr.delete(Number(second), Number(second) + 1)))).toBe(writtenOf(state))
  })

  it('is not doubled by a change that says again the blocks it read off the screen', () => {
    const state = after(open(TEXT), 'Pre tabele')
    const said = state.doc.children.map((block) => block.type.create(block.attrs, block.content))

    expect(writtenOf(change(state, state.tr.replaceWith(0, state.doc.content.size, said)))).toBe(TEXT)
  })
})

describe('what a telephone does with no key pressed', () => {
  const start = (state: EditorState, words: string) =>
    state.apply(state.tr.setSelection(TextSelection.create(state.doc, placeOf(state.doc, words))))
  const asked = (state: EditorState, inputType: string) => {
    const command = insteadOfBrowser(state, inputType, null)

    return command === null ? null : must(run(state, command))
  }

  it('deletes: beside a table selects it, and over a table that is selected takes it out, either way and however much is deleted', () => {
    const state = open(TEXT)

    for (const [from, way] of [[start(state, 'Posle'), 'Backward'], [after(state, 'Pre tabele'), 'Forward']] as const) {
      for (const much of ['Content', 'Word', 'SoftLine', 'HardLine']) {
        const once = must(asked(from, `delete${much}${way}`))

        expect(writtenOf(once)).toBe(TEXT)
        expect(selectedTable(once)).toBe(tablesOf(state.doc)[0])
        expect(writtenOf(must(asked(once, `delete${much}${way}`)))).toBe('Pre tabele\n\nPosle tabele')
      }
    }
  })

  it('beside a table from the edge of a list does the same, and from inside the list is the editor\'s own', () => {
    const state = open(`- jedan\n- dva\n\n${TABLE}\n\n1. tri\n2. četiri`)

    expect(selectedTable(must(asked(after(state, 'dva'), 'deleteContentForward')))).toBe(tablesOf(state.doc)[0])
    expect(selectedTable(must(asked(start(state, 'tri'), 'deleteContentBackward')))).toBe(tablesOf(state.doc)[0])
    expect(asked(after(state, 'jedan'), 'deleteContentForward')).toBeNull()
    expect(asked(start(state, 'četiri'), 'deleteContentBackward')).toBeNull()
  })

  it('beside a drawing leaves it, and joins nothing over it', () => {
    const state = open('Prvo\n\n[[gallery]]\n\nTreće')

    for (const [from, type] of [[start(state, 'Treće'), 'deleteContentBackward'], [after(state, 'Prvo'), 'deleteContentForward']] as const) {
      const once = must(asked(from, type))

      expect(writtenOf(once)).toBe('Prvo\n\n[[gallery]]\n\nTreće')
      expect(writtenOf(must(asked(once, type)))).toBe('Prvo\n\n[[gallery]]\n\nTreće')
    }
  })

  it('over words on both sides of one takes what is selected and nothing else', () => {
    expect(writtenOf(must(asked(over(open(TEXT), 'tabele', 'Posle'), 'deleteContentBackward')))).toBe('Pre  tabele')
  })

  it('and writes: over a table or a drawing that is selected, and over words on both sides of one', () => {
    const write = (state: EditorState) => writtenOf(must(run(state, done(insteadOfBrowser(state, 'insertText', 'Q')))))

    /* Two tables beside each other: the word stands after the one that is selected and not before both. */
    expect(write(chosen(open(`${OTHER}\n\n${TABLE}\n\nPosle`), 1))).toBe(`${OTHER}\n\n${TABLE}\n\nQ\n\nPosle`)
    expect(write(over(open(TEXT), 'tabele', 'Posle'))).toBe('Pre Q tabele')
    expect(insteadOfBrowser(over(open(TEXT), 'Pre', 'tabele'), 'insertText', 'Q')).toBeNull()
    expect(insteadOfBrowser(start(open(TEXT), 'Posle'), 'insertText', 'Q')).toBeNull()
    expect(insteadOfBrowser(after(open(TEXT), 'Pre tabele'), 'insertText', 'Q')).toBeNull()
    expect(done(insteadOfBrowser(chosen(open(TEXT)), 'insertText', 'Q'))(chosen(open(TEXT)))).toBe(true)
  })

  it('is let to the browser among words, and so is everything that is no deletion that way', () => {
    const state = open(TEXT)

    expect(insteadOfBrowser(after(state, 'Pre'), 'deleteContentBackward', null)).toBeNull()
    expect(insteadOfBrowser(after(state, 'Pre'), 'deleteContentForward', null)).toBeNull()
    expect(insteadOfBrowser(after(state, 'Pre'), 'deleteByCut', null)).toBeNull()
    expect(insteadOfBrowser(after(state, 'Pre'), 'insertParagraph', null)).toBeNull()
    expect(insteadOfBrowser(after(state, 'Pre'), 'formatBold', null)).toBeNull()
    /* What a key does is the editor's on the screen (`blocks.test.tsx`), and nothing without one. */
    expect(done(insteadOfBrowser(chosen(state), 'insertParagraph', null))(chosen(state))).toBe(false)
  })
})

describe('a word put together over a table or a drawing that is selected', () => {
  it('has a paragraph after it to be written in, and the block stays', () => {
    for (const [text, expected] of [[TEXT, `Pre tabele\n\n${TABLE}\n\nQ\n\nPosle tabele`], [TABLE, `${TABLE}\n\nQ`]] as const) {
      const room = must(run(chosen(open(text)), roomToWrite))

      expect(writtenOf(room)).toBe(text)
      expect(writtenOf(change(room, room.tr.insertText('Q')))).toBe(expected)
    }

    const room = must(run(drawingIn(open('[[gallery]]')), roomToWrite))

    expect(writtenOf(change(room, room.tr.insertText('Q')))).toBe('[[gallery]]\n\nQ')
    /* In the empty paragraph that is there, and in no other beside it. */
    expect(shapeOf(room.doc)).toBe('. drawing paragraph')
    expect(roomToWrite(chosen(open(TEXT)))).toBe(true)
  })

  it('is begun once what was selected with one of them has gone, where words stand or a space does', () => {
    const LIST = '- jedan\n- dva'

    for (const [text, first, last, expected] of [
      ['prvi pasus\n\n[[gallery]]\n\ndrugi pasus', 'pasus', 'drugi', 'prvi Q\n\n[[gallery]]\n\npasus'],
      ['prvi pasus\n\n[[gallery]]\n\ndrugi pasus', 'prvi pasus', 'drugi pasus', 'Q\n\n[[gallery]]'],
      [TEXT, 'tabele', 'Posle', 'Pre Q tabele'],
      [`${TABLE}\n\n${LIST}\n\n${OTHER}`, 'jedan', 'dva', `${TABLE}\n\nQ\n\n${OTHER}`],
      [`${TABLE}\n\n${LIST}\n\n${OTHER}\n\nKraj`, 'jedan', 'Kraj', `${TABLE}\n\n- Q`],
    ] as const) {
      const room = must(run(over(open(text), first, last), roomToWrite))

      expect(room.selection).toBeInstanceOf(TextSelection)
      expect(room.selection.$from.parent.textContent).not.toBe('')
      expect(writtenOf(change(room, room.tr.insertText('Q')))).toBe(expected)
      expect(roomToWrite(over(open(text), first, last))).toBe(true)
    }
  })

  it('has none where words are selected, or another block', () => {
    const line = open('---\n\nPosle')

    expect(roomToWrite(after(line, 'Posle'))).toBe(false)
    expect(roomToWrite(over(open(`Prvo drugo\n\nTreće\n\n${TABLE}`), 'drugo', 'Treće'))).toBe(false)
    expect(roomToWrite(line.apply(line.tr.setSelection(NodeSelection.create(line.doc, 0))))).toBe(false)
  })
})

describe('what is selected between two places a browser names', () => {
  it('is the table where both are at its edges, whichever comes first', () => {
    const { doc } = open(TEXT)
    const [table] = tablesOf(doc).map(Number)
    const [$from, $to] = [doc.resolve(Number(table)), doc.resolve(Number(table) + 1)]

    for (const selection of [wholeBetween($from, $to), wholeBetween($to, $from), wholeBetween($to, $to)]) {
      expect(selection?.from).toBe(table)
      expect(selection?.node.type).toBe(schema.nodes.table)
    }
  })

  it('is words, as anywhere, where one is in words, where more stands between them, and where no table is', () => {
    const { doc } = open(`Pre\n\n${TABLE}\n\n${OTHER}\n\n---`)
    const [first, second] = tablesOf(doc).map(Number)
    const place = (to: number) => doc.resolve(to)

    expect(wholeBetween(place(1), place(Number(first) + 1))).toBeNull()
    expect(wholeBetween(place(Number(first)), place(2))).toBeNull()
    expect(wholeBetween(place(Number(first)), place(Number(second) + 1))).toBeNull()
    expect(wholeBetween(place(0), place(0))).toBeNull()
    expect(wholeBetween(place(Number(second) + 1), place(Number(second) + 2))).toBeNull()
  })
})

describe('somewhere for the cursor beside a table or a drawing', () => {
  const EMPTY = schema.nodes.paragraph.create()

  it('is an empty paragraph before the first, after the last and between two, and nowhere else, and is no part of the text', () => {
    for (const [text, shape] of [
      [TABLE, '. table .'],
      [`${TABLE}\n\nPosle`, '. table paragraph'],
      [`Pre\n\n${TABLE}`, 'paragraph table .'],
      [TEXT, 'paragraph table paragraph'],
      [`${TABLE}\n\n[[gallery]]\n\n${OTHER}\n\n- jedan`, '. table . drawing . table bullet_list'],
      ['Pre\n\nPosle', 'paragraph paragraph'],
      ['', '.'],
    ] as const) {
      const state = open(text)

      expect(shapeOf(state.doc)).toBe(shape)
      expect(writtenOf(state)).toBe(text)
    }

    /* None where the screen asked for neither: a table is lines of words there. */
    expect(open(TABLE, { tables: false, drawing: false }).doc.childCount).toBe(1)
  })

  it('takes what is written in it, wherever it is', () => {
    const state = open(`${TABLE}\n\n${OTHER}`)
    const rooms = [1, Number(tablesOf(state.doc)[1]) - 1, state.doc.content.size - 1]

    expect(rooms.map((at) => writtenOf(change(state, state.tr.insertText('X', at))))).toEqual([
      `X\n\n${TABLE}\n\n${OTHER}`,
      `${TABLE}\n\nX\n\n${OTHER}`,
      `${TABLE}\n\n${OTHER}\n\nX`,
    ])
  })

  it('is there again when it is deleted, which changes nothing and leaves nothing to undo', () => {
    const state = open(`${TABLE}\n\n${OTHER}`)
    const second = Number(tablesOf(state.doc)[1])

    for (const [at, key, table] of [
      [1, 'Delete', 0],
      [second - 1, 'Backspace', 0],
      [second - 1, 'Delete', 1],
      [state.doc.content.size - 1, 'Backspace', 1],
    ] as const) {
      const pressed = must(run(state.apply(state.tr.setSelection(TextSelection.create(state.doc, at))), done(baseKeymap[key] ?? null)))

      expect(pressed.doc.eq(state.doc)).toBe(true)
      expect(selectedTable(pressed)).toBe(tablesOf(state.doc)[table])
      expect(undo(pressed)).toBe(false)
    }
  })

  it('is what is left with the drawing where everything is deleted and only the drawing stood there, and that is said', () => {
    const state = open('[[gallery]]')
    const all = state.apply(state.tr.setSelection(new AllSelection(state.doc)))
    const tr = guarded(all, all.tr.deleteSelection())

    expect(tr.docChanged).toBe(false)
    expect(tr.getMeta(DRAWING_STAYED)).toBe(true)
    expect(all.apply(tr).selection.empty).toBe(true)
  })

  it('is made with the change that needs it, by one undo with it, and goes with the table that needed it', () => {
    const state = open(`Pre\n\n${TABLE}\n\nIzmeđu\n\n${OTHER}\n\nPosle`)
    const [first, second] = tablesOf(state.doc).map(Number)
    const beside = change(state, state.tr.delete(Number(first) + 1, Number(second)))

    expect(shapeOf(beside.doc)).toBe('paragraph table . table paragraph')
    expect(must(run(beside, undo)).doc.eq(state.doc)).toBe(true)
    expect(shapeOf(change(beside, takeTable(beside, Number(first))).doc)).toBe('paragraph . table paragraph')

    /* The one the cursor is not in: none is left behind however many times a table is moved. */
    let moving = after(beside, 'Posle')
    const drawn = () => tablesOf(moving.doc).map(Number)

    for (const [which, by] of [[1, -1], [1, -1], [0, 1], [0, 1], [1, 1], [0, -1]] as const) {
      const moved = move(moving, Number(drawn()[which]), by)

      moving = moved === null ? moving : change(moving, moved.tr)
      expect(moved === null ? null : moving.doc.nodeAt(moved.at)?.type.name).toBe('table')
      expect(shapeOf(moving.doc)).not.toMatch(/\. \.|paragraph \.(?! table| drawing)|^\. paragraph|paragraph \. (table|drawing)/)
    }
  })

  it('has the cursor when all the words between two tables are deleted, and the next press takes no table', () => {
    const state = over(open(`${TABLE}\n\n- jedan\n- dva\n\n${OTHER}`), 'jedan', 'dva')
    const bare = must(run(state, done(baseKeymap.Backspace ?? null)))

    expect(shapeOf(bare.doc)).toBe('. table . table .')
    expect(bare.selection.eq(TextSelection.create(bare.doc, Number(tablesOf(bare.doc)[1]) - 1))).toBe(true)
    expect(writtenOf(change(bare, bare.tr.insertText('X')))).toBe(`${TABLE}\n\nX\n\n${OTHER}`)
    expect(writtenOf(change(bare, bare.tr.replaceSelectionWith(EMPTY)))).toBe(`${TABLE}\n\n${OTHER}`)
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

  it.each([
    ['a numbered list', '1.\tPrvi\n2.\tDrugi\n10.\tDeseti', '1. Prvi\n2. Drugi\n10. Deseti'],
    ['a list with signs', '•\tPrvo\n·\tDrugo\no\tTreće', null],
    ['a list with letters', 'a)\tPrvo\nб)\tDrugo\n(c)\tTreće\niv.\tČetvrto', null],
    ['a list of several levels', '1.1.\tPrvo\n2.1)\tDrugo', null],
    ['paragraphs that begin further in', '\tPrvi pasus.\n\tDrugi pasus.', 'Prvi pasus.\nDrugi pasus.'],
  ])('of %s from a word processor is no table', (_, text, written) => {
    const state = open('')
    const plain = open('', { tables: false, drawing: false })
    const next = writtenOf(change(state, paste(state, text, undefined).tr))

    expect(next).toBe(writtenOf(change(plain, paste(plain, text, undefined).tr)))
    expect(next).toBe(written ?? text)
  })

  it.each([
    ['a column of numbers under a head', 'R. br.\tIme\n1.\tPera\n2.\tMika'],
    ['numbers with two columns beside them', '1.\tPera\t10\n2.\tMika\t20'],
    ['numbers with nothing behind them', '10\t20\n30\t40'],
    ['words that only begin like a number of a list', 'da.\tne\nne.\tda'],
    ['one empty cell among the first', 'a\tb\n\tc'],
  ])('of %s is a table', (_, text) => {
    const state = open('')
    const rows = text.split('\n').map((line) => `|${line.split('\t').map((words) => (words === '' ? ' ' : ` ${words} `)).join('|')}|`)

    expect(writtenOf(change(state, paste(state, text, undefined).tr))).toBe(
      rows.toSpliced(1, 0, `|${'---|'.repeat(text.split('\n')[0]?.split('\t').length ?? 0)}`).join('\n'),
    )
  })

  it('of a table as it is kept is a table, inside words too', () => {
    const state = after(open('Pre'), 'Pre')

    expect(writtenOf(change(state, paste(state, TABLE, undefined).tr))).toBe(`Pre\n\n${TABLE}`)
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

describe('what is let go in the text from another editor or a page', () => {
  it('is put where it was let go the way a paste is, wherever the cursor was, within the limit', () => {
    const state = after(open(TEXT), 'Posle')
    const place = placeOf(state.doc, 'tabele')
    const { tr } = dropped(state, place, 'a|b', undefined)

    expect(writtenOf(change(state, tr))).toBe(TEXT.replace('Pre tabele', 'Pre a|btabele'))
    expect(writtenOf(change(state, dropped(state, 0, OTHER, undefined).tr))).toContain(OTHER)

    const cut = dropped(state, place, 'abc', writtenOf(state).length + 1)

    expect(cut.dropped).toBe(2)
    expect(writtenOf(change(state, cut.tr))).toBe(TEXT.replace('Pre tabele', 'Pre atabele'))
  })
})

describe('a copy', () => {
  it('of a table is its lines, and of anything else the text with its shape', () => {
    expect(copied(chosen(open(TEXT)).selection.content())).toBe(TABLE)
    expect(copied(new AllSelection(open(TEXT).doc).content())).toBe(TEXT)
    expect(copied(new Slice(fromMarkdown('## Naslov\n\n- a').content, 0, 0))).toBe('## Naslov\n\n- a')
    expect(copied(Slice.empty)).toBe('')
  })

  it('of a table is a table in a program that takes a page too', () => {
    const page = document.createElement('div')

    page.append(DOMSerializer.fromSchema(schema).serializeFragment(chosen(open(TEXT)).selection.content().content))

    expect([...page.querySelectorAll('table :is(th, td)')].map((cell) => cell.textContent)).toEqual(['Ime', 'Cena', 'prvi', '10', 'drugi', '20'])
  })
})

describe('words selected on both sides of a table', () => {
  it('go with the table between them, and the words that were not selected stay', () => {
    const state = over(open(TEXT), 'tabele', 'Posle')

    expect(writtenOf(change(state, state.tr.deleteSelection()))).toBe('Pre  tabele')
    expect(writtenOf(change(state, state.tr.insertText('Q')))).toBe('Pre Q tabele')
  })
})

describe('a word typed letter by letter over what is selected across a table or a drawing', () => {
  it('is one word where the selection began, and the drawing stands once behind it', () => {
    for (const [text, first, last, expected] of [
      ['prvi pasus\n\n[[gallery]]\n\ndrugi pasus', 'pasus', 'drugi', 'prvi abcd\n\n[[gallery]]\n\npasus'],
      ['prvi pasus\n\n[[gallery]]\n\ndrugi pasus', 'prvi pasus', 'drugi', 'abcd\n\n[[gallery]]\n\npasus'],
      ['prvi pasus\n\n[[gallery]]\n\ndrugi pasus', 'pasus', 'drugi pasus', 'prvi abcd\n\n[[gallery]]'],
      ['- prvi\n- drugi\n\n[[gallery]]\n\ntreći pasus', 'drugi', 'treći', '- prvi\n- abcd pasus\n\n[[gallery]]'],
      [TEXT, 'tabele', 'Posle', 'Pre abcd tabele'],
    ] as const) {
      const typed = [...'abcd'].reduce((state, letter) => change(state, state.tr.insertText(letter)), over(open(text), first, last))

      expect(writtenOf(typed)).toBe(expected)
    }
  })
})

describe('a text that begins with a table or with a drawing', () => {
  it('opens with the cursor before it, and with nothing selected', () => {
    for (const first of [TABLE, '[[gallery]]', `${TABLE}\n\n[[gallery]]`]) {
      for (const rest of ['\n\nPosle', '\n\n- jedan\n- dva', '']) {
        const state = open(`${first}${rest}`)

        expect(state.selection.empty).toBe(true)
        expect(writtenOf(change(state, state.tr.insertText('X')))).toBe(`X\n\n${first}${rest}`)
      }
    }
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
    /* And no empty paragraph is made before it. */
    expect(change(start, start.tr.deleteSelection()).doc.childCount).toBe(3)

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

  it('stays where it was also when a text with another one is put over the block that stands right before it', () => {
    const state = open('Prvo\n\n[[gallery]]\n\nTreće')
    const before = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 0)))

    expect(writtenOf(change(before, paste(before, 'a\n\n[[gallery]]\n\nb', undefined).tr))).toBe(
      'a\n\nb\n\n[[gallery]]\n\nTreće',
    )
  })

  it('leaves a paragraph to write in where Enter is pressed over the whole list beside it', () => {
    const state = over(open('## Naslov\n\n[[gallery]]\n\n- jedan\n- dva'), 'jedan', 'dva')
    const next = must(run(state, enterBesideBlock))

    expect(writtenOf(next)).toBe('## Naslov\n\n[[gallery]]')
    expect(writtenOf(change(next, next.tr.insertText('X')))).toBe('## Naslov\n\n[[gallery]]\n\nX')
    expect(run(over(open(WITH), 'Prvo', 'Drugo'), enterBesideBlock)).toBeNull()

    const chosen = open('[[gallery]]\n\n[[gallery]]')

    expect(run(chosen.apply(chosen.tr.setSelection(NodeSelection.create(chosen.doc, 0))), enterBesideBlock)).toBeNull()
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
