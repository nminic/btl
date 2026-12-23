import { baseKeymap } from 'prosemirror-commands'
import { redo, undo } from 'prosemirror-history'
import type { Node } from 'prosemirror-model'
import { AllSelection, NodeSelection, TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { at, must } from '../../test/at'
import serbian from '../../test/mock/pages.json'
import { meaningOfDoc, meaningOfText, oneOf, randomText, seeded } from '../../test/randomText'
import { SLOW } from '../../test/slow'
import { bold, copied, drop, enterBesideDrawing, heading, lineBreak, list, paste, splitItem, stateFor } from './commands'
import { NEITHER, read, type Can } from './convert'
import { drawingsOf, guarded, move, writtenOf } from './keep'
import english from './pagesInEnglish.json'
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
  isCell,
  regular,
  step,
} from './table'

/*
 * ANYTHING DONE OVER ANYTHING SELECTED, and what has to be true after each of them.
 *
 * The cases beside this one name what they do. This one does not know: it takes a text, selects
 * something in it (words, a cell, a row, a table, from a paragraph into a table, over a drawing,
 * everything), does something, and asks the same few questions each time. It is the generator of the
 * review of PR 977, which found by it a table cut in two by an arrow and a row left a cell short, and
 * it runs over every section of every written page in both languages, over texts nobody would write
 * and over short ones where every kind of block stands beside every other. It is only ever widened.
 *
 * The numbers come from a seed, so what fails here fails the same way again, and the failure says
 * the text and everything that was done to it.
 */

const SECTIONS = [...serbian, ...english].flatMap((page) => page.sections.map((section) => section.body))
const ALL: Can = { tables: true, drawing: true }
const open = (text: string, can: Can = ALL) => stateFor(text, () => undefined, can)
const change = (state: EditorState, tr: Transaction) => state.apply(guarded(state, tr))

const TABLE = '| Ime | Cena | |\n|:--|---|---|\n| **p** | 10 | x |\n| d | [v](/x) | |'
const BLOCKS = [
  'Uvod **jak** kraj', TABLE, '- a\n- b', '## Naslov', '1. x\n2. y', '---', 'Red1\nRed2', TABLE.replace('Ime', 'Drugo'),
  'Kraj',
]
const PASTES = [
  'reč', 'a|b', 'x\ty\nz\tq', '[[gallery]]', 'p1\n\np2', '| a | b |\n|---|---|\n| c | d |', '1. a\n2. b', '## n',
  'p\n\n[[gallery]]\n\nq', '', '**b** `c|d` [v](https://a.rs/x|y)', '- - -', '---', '1.\ta\n2.\tb', '\ta\n\tb',
]

/** Some of the blocks one after another, most of the time with the place of a drawing among them, and
 *  now and then with two. */
function blocks(random: () => number): string {
  const chosen = BLOCKS.filter(() => random() < 0.5)
  const many = random()

  for (const drawings of [many < 0.75, many < 0.1]) {
    if (drawings) {
      chosen.splice(Math.floor(random() * (chosen.length + 1)), 0, '[[gallery]]')
    }
  }

  return chosen.join('\n\n')
}

/** What is done, and what it may do: `reads` changes no character of the text, `shapes` changes
 *  how the words stand and not one of them, `writes` changes what is selected and nothing outside
 *  it, `table` is asked of the table itself, and `free` puts words where the selection is not or
 *  brings a text back. */
type Kind = 'reads' | 'shapes' | 'writes' | 'table' | 'free'
type Done = { kind: Kind; act: (state: EditorState, random: () => number) => EditorState; name: string }

/** The state a command leaves, the first of several that does something. */
const ran = (...commands: Command[]) => (state: EditorState) => {
  let next = state

  commands.some((command) =>
    command(state, (tr) => {
      next = change(state, tr)
    }),
  )

  return next
}

const key = (name: 'Backspace' | 'Delete' | 'Enter'): Command => must(baseKeymap[name], name)
const inCell = (made: typeof addRow) => (state: EditorState) => {
  const place = cellOfCursor(state)

  return place === null ? state : change(state, made(state, place))
}

const ACTS: readonly Done[] = [
  { name: 'type', kind: 'writes', act: (state, random) => change(state, state.tr.insertText(oneOf(random, ['Q', '|', 'a']))) },
  { name: 'delete', kind: 'writes', act: (state) => change(state, state.tr.deleteSelection()) },
  {
    name: 'a telephone writes over it from its second letter',
    kind: 'writes',
    act: (state) => {
      const { from, to } = state.selection

      return to - from > 1 ? change(state, state.tr.insertText('w', from + 1, to)) : state
    },
  },
  {
    name: 'a telephone deletes it from its second letter',
    kind: 'writes',
    act: (state) => {
      const { from, to } = state.selection

      return to - from > 1 ? change(state, state.tr.delete(from + 1, to)) : state
    },
  },
  { name: 'paste', kind: 'writes', act: (state, random) => change(state, paste(state, oneOf(random, PASTES), undefined).tr) },
  { name: 'Backspace', kind: 'writes', act: ran(edgeOfCell('start'), key('Backspace')) },
  { name: 'Delete', kind: 'writes', act: ran(edgeOfCell('end'), key('Delete')) },
  { name: 'Enter', kind: 'writes', act: ran(enterCell, enterBesideDrawing, splitItem, key('Enter')) },
  { name: 'Shift+Enter', kind: 'writes', act: (state) => (cellOfCursor(state) === null ? ran(lineBreak)(state) : state) },
  {
    name: 'drag',
    kind: 'free',
    act: (state, random) => {
      const target = Math.floor(random() * (state.doc.content.size + 1))
      const tr = drop(state, target, state.selection.content(), random() < 0.5)

      return tr === null ? state : change(state, tr)
    },
  },
  { name: 'undo', kind: 'free', act: ran(undo) },
  { name: 'redo', kind: 'free', act: ran(redo) },
  { name: 'add a row', kind: 'table', act: inCell(addRow) },
  { name: 'add a column', kind: 'table', act: inCell(addColumn) },
  { name: 'delete a row', kind: 'table', act: inCell(deleteRow) },
  { name: 'delete a column', kind: 'table', act: inCell(deleteColumn) },
  { name: 'new table', kind: 'shapes', act: ran(insertTable) },
  { name: 'list', kind: 'shapes', act: ran(list) },
  { name: 'heading', kind: 'shapes', act: ran(heading) },
  { name: 'bold', kind: 'shapes', act: ran(bold) },
  {
    name: 'move the drawing',
    kind: 'free',
    act: (state, random) => {
      const drawings = drawingsOf(state.doc)
      const moved = drawings.length === 0 ? null : move(state, oneOf(random, drawings), oneOf(random, [1, -1]))

      return moved === null ? state : change(state, moved.tr)
    },
  },
  { name: 'up', kind: 'reads', act: ran(acrossRows(-1, () => true)) },
  { name: 'down', kind: 'reads', act: ran(acrossRows(1, () => true)) },
  { name: 'Tab', kind: 'reads', act: ran(step(1)) },
  { name: 'Shift+Tab', kind: 'reads', act: ran(step(-1)) },
]

/** Something selected: words from anywhere to anywhere, a block of any kind down to a cell, or all. */
function selected(state: EditorState, random: () => number): EditorState {
  const { doc } = state
  const kind = random()
  const anywhere = () => doc.resolve(Math.floor(random() * (doc.content.size + 1)))
  const nodes: number[] = []

  doc.descendants((node, place) => {
    if (!node.isText && NodeSelection.isSelectable(node)) {
      nodes.push(place)
    }
  })

  const begin = anywhere()

  if (kind < 0.06) {
    return state.apply(state.tr.setSelection(new AllSelection(doc)))
  }

  return state.apply(
    state.tr.setSelection(
      kind < 0.25 && nodes.length > 0
        ? NodeSelection.create(doc, oneOf(random, nodes))
        : TextSelection.between(begin, kind < 0.5 ? begin : anywhere()),
    ),
  )
}

const wordsOf = (doc: Node, from = 0, to = doc.content.size) => doc.textBetween(from, to, '', '')

/** The cells of a table: how many there are in a row, and the words of each that what was selected
 *  does not touch. */
function untouchedCells(table: Node, place: number, from: number, to: number): (string | null)[][] {
  return table.children.map((_, row) =>
    table.child(row).children.map((cell, column) => {
      const above = table.children.slice(0, row).reduce((size, one) => size + one.nodeSize, 0)
      const left = table.child(row).children.slice(0, column).reduce((size, one) => size + one.nodeSize, 0)
      const start = place + 3 + above + left

      return start <= to && from <= start + cell.content.size ? null : cell.textContent
    }),
  )
}

/** Whether one of the tables still has every one of those cells where it was. */
function holds(tables: readonly Node[], cells: readonly (readonly (string | null)[])[]): boolean {
  return tables.some(
    (table) =>
      table.child(0).childCount === at(cells, 0).length &&
      cells.every((row, line) =>
        row.every((words, column) => words === null || table.maybeChild(line)?.maybeChild(column)?.textContent === words),
      ),
  )
}

const tablesOf = (doc: Node) => doc.children.filter((block) => block.type.name === 'table')

/** What is not as it has to be after something was done, or nothing. */
function wrong(before: EditorState, after: EditorState, { kind, name }: Done): string | null {
  const { from, to } = before.selection
  const [was, now] = [drawingsOf(before.doc).length, drawingsOf(after.doc).length]
  const said = wordsOf(after.doc)
  const back = name === 'undo' || name === 'redo'

  after.doc.check()

  if (!regular(after.doc)) {
    return 'a row of a table is a cell short'
  }

  if (!back && ((was > 0 && now === 0) || now > Math.max(1, was))) {
    return `${was} drawings became ${now}`
  }

  if (after.doc.lastChild?.type.name === 'table' || after.doc.lastChild?.type.name === 'drawing') {
    return 'there is nowhere to write at the end'
  }

  let bar = false

  after.doc.descendants((node) => {
    bar ||= isCell(node) && node.textContent.includes('|')
  })

  if (bar) {
    return 'a cell holds a bar'
  }

  if (kind === 'reads' && writtenOf(after) !== writtenOf(before)) {
    return 'a key that only moves the cursor changed the text'
  }

  /* A block kept as its lines holds each end of a line as a character, and any other as a line break. */
  if (kind === 'shapes' && said.replace(/\s/g, '') !== wordsOf(before.doc).replace(/\s/g, '')) {
    return 'words changed where only their shape was asked to'
  }

  if (kind === 'writes' && !(said.startsWith(wordsOf(before.doc, 0, from)) && said.endsWith(wordsOf(before.doc, to)))) {
    return 'words outside what was selected changed'
  }

  if (kind === 'free' || kind === 'table') {
    return null
  }

  let lost = false

  before.doc.forEach((block, place) => {
    if (block.type.name === 'table' && !(from <= place && place + block.nodeSize <= to)) {
      lost ||= !holds(tablesOf(after.doc), untouchedCells(block, place, from, to))
    }
  })

  return lost ? 'a cell nobody selected is not where it was' : null
}

/** Eight things done to a text one after another, and what went wrong with it. */
function played(text: string, seed: number, meaning: boolean): string[] {
  const random = seeded(seed)
  const done: string[] = []
  let state = open(text)

  for (let index = 0; index < 8; index += 1) {
    const act = oneOf(random, ACTS)
    const before = selected(state, random)

    done.push(`${act.name} over ${before.selection.constructor.name} ${before.selection.from}-${before.selection.to}`)

    try {
      state = act.act(before, random)

      /* What a copy takes, asked of every kind of selection. */
      copied(state.selection.content())

      const found =
        wrong(before, state, act) ??
        (meaning && meaningOfText(writtenOf(state)).join('\n\n') !== meaningOfDoc(state.doc).join('\n\n')
          ? 'the text that is kept says something else'
          : null)

      if (found !== null) {
        return [`${found}\n${done.join('\n')}\n${JSON.stringify(text)}`]
      }
    } catch (thrown) {
      return [`${String(thrown)}\n${done.join('\n')}\n${JSON.stringify(text)}`]
    }
  }

  return []
}

describe('anything done over anything selected', { timeout: SLOW }, () => {
  const seeds = (many: number) => Array.from({ length: many }, (_, seed) => seed + 1)

  it('keeps every table whole, every word that was not selected and one drawing, in every section of every page', () => {
    expect(SECTIONS).toHaveLength(76)
    expect(SECTIONS.flatMap((text, index) => seeds(8).flatMap((seed) => played(text, index * 1000 + seed, true)))).toEqual([])
  })

  it('and where every kind of block stands beside every other', () => {
    expect(seeds(1200).flatMap((seed) => played(blocks(seeded(seed)), seed + 1e6, true))).toEqual([])
  })

  it('and in texts nobody would write', () => {
    expect(seeds(500).flatMap((seed) => played(randomText(seeded(seed)), seed + 2e6, false))).toEqual([])
  })
})

describe('an arrow down from the last row of a table, or up from its head', () => {
  it('changes no character, wherever above or under it the selection began, in every section', { timeout: SLOW }, () => {
    let tried = 0

    for (const text of SECTIONS) {
      const state = open(text)
      const tables: { from: number; to: number }[] = []
      const words: number[] = []

      state.doc.descendants((node, place, parent) => {
        if (node.type.name === 'table') {
          tables.push({ from: place + 4, to: place + node.nodeSize - 3 })
        } else if (node.isTextblock && parent !== null && !isCell(node)) {
          words.push(place + 1)
        }
      })

      for (const { from, to } of tables) {
        for (const anchor of words) {
          for (const [head, by] of [[from, -1], [to, 1]] as const) {
            const chosen = state.apply(state.tr.setSelection(TextSelection.create(state.doc, anchor, head)))

            tried += 1
            expect(writtenOf(ran(acrossRows(by, () => true))(chosen))).toBe(text)
          }
        }
      }
    }

    expect(tried).toBeGreaterThan(400)
  })
})

describe('a text nobody would write', { timeout: SLOW }, () => {
  const TIMES = 700

  it('is what it was when nobody touched it', () => {
    for (let seed = 1; seed <= TIMES; seed += 1) {
      const text = randomText(seeded(seed))

      expect(writtenOf(open(text))).toBe(text)
      expect(writtenOf(open(text, NEITHER))).toBe(text)
    }
  })

  it('keeps every character of the blocks around the one a letter is typed in, and an undo brings back the rest', () => {
    let typed = 0

    for (let seed = 1; seed <= TIMES; seed += 1) {
      const random = seeded(seed)
      const text = randomText(random)
      const can = random() < 0.6 ? ALL : NEITHER
      const state = open(text, can)
      const places: number[] = []

      state.doc.descendants((node, place) => {
        if (node.isTextblock && node.type.name !== 'kept' && node.content.size > 0) {
          places.push(place + 1 + Math.floor(random() * (node.content.size + 1)))
        }
      })

      if (places.length === 0) {
        continue
      }

      const place = oneOf(random, places)
      const block = state.doc.resolve(place).index(0)
      const after = change(state, state.tr.insertText('Q', place))
      const written = writtenOf(after)
      const { origin } = read(text, can)
      const whole = (some: typeof origin.blocks) => some.map((one) => one.source + one.after).join('')

      typed += 1
      expect(written.startsWith(origin.lead + whole(origin.blocks.slice(0, block))), text).toBe(true)
      expect(written.endsWith(at(origin.blocks, block).after + whole(origin.blocks.slice(block + 1))), text).toBe(true)
      expect(meaningOfText(written), text).toEqual(meaningOfDoc(after.doc))
      expect(writtenOf(ran(undo)(after))).toBe(text)
    }

    expect(typed).toBeGreaterThan(TIMES / 2)
  })

  it('loses no block when one of them is deleted or put elsewhere', () => {
    let changed = 0

    for (let seed = 1; seed <= TIMES; seed += 1) {
      const random = seeded(seed + 1e6)
      const text = randomText(random)
      const can = random() < 0.7 ? ALL : NEITHER
      const state = open(text, can)
      const all = state.doc.children
      const from = Math.floor(random() * all.length)
      const order = [...all.keys()].toSpliced(from, 1)

      if (random() > 0.4) {
        order.splice(Math.floor(random() * (order.length + 1)), 0, from)
      }

      if (all.length < 2 || order.length === 0) {
        continue
      }

      const after = change(
        state,
        state.tr.replaceWith(0, state.doc.content.size, order.map((index) => at(all, index))),
      )
      const written = writtenOf(after)
      const { origin } = read(text, can)
      let place = 0

      changed += 1

      for (const index of order) {
        /* The writings of the blocks that say what this one says: of two of them nobody can tell which
           one it is that moved. */
        const sources = origin.blocks.filter((one) => one.node.eq(at(all, index))).map((one) => one.source)
        const found = sources.map((source) => written.indexOf(source, place)).filter((one) => one !== -1)

        if (sources.length > 0) {
          expect(found.length, text).toBeGreaterThan(0)
          place = Math.min(...found) + 1
        }
      }

      expect(meaningOfText(written), text).toEqual(meaningOfDoc(after.doc))
    }

    expect(changed).toBeGreaterThan(TIMES / 2)
  })
})
