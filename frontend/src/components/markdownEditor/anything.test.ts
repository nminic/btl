import { baseKeymap } from 'prosemirror-commands'
import { redo, undo } from 'prosemirror-history'
import type { Node } from 'prosemirror-model'
import { AllSelection, NodeSelection, Selection, TextSelection, type Command, type EditorState, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import { at, must } from '../../test/at'
import serbian from '../../test/mock/pages.json'
import { meaningOfDoc, meaningOfText, oneOf, randomText, seeded } from '../../test/randomText'
import { SLOW } from '../../test/slow'
import { blocksOf } from '../markdownText'
import { bold, copied, dropped, enterBesideBlock, heading, insteadOfBrowser, lineBreak, list, paste, splitItem, stateFor } from './commands'
import { isBlank, NEITHER, read, type Can } from './convert'
import { drawingsOf, guarded, move, writtenOf } from './keep'
import english from './pagesInEnglish.json'
import { sourceOf } from './schema'
import { emptyParagraph, isWhole, putTable, roomToWrite, selectedTable, takeTable, towardsTable } from './table'
import {
  addColumn,
  addRow,
  deleteColumn,
  deleteRow,
  gridIn,
  isEmpty,
  isTable,
  NEW_TABLE,
  widthOf,
  withWords,
  writeGrid,
  type Grid,
} from './tableText'

/*
 * ANYTHING DONE OVER ANYTHING SELECTED, and what has to be true after each of them.
 *
 * The cases beside this one name what they do. This one does not know: it takes a text, selects
 * something in it (words, a table, from a paragraph to one behind a table, over a drawing,
 * everything), does something, and asks the same few questions each time. It is the generator of the
 * review of PR 977, which found by it a table cut in two by an arrow and a row left a cell short, and
 * it runs over every section of every written page in both languages, over texts nobody would write
 * and over short ones where every kind of block stands beside every other. It is only ever widened: since
 * the third round a table is one block, so what was done in its cells is done in its window, and what
 * a keyboard of a telephone does with no key at all is done to every selection.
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
 *  it, `edges` does so too and with nothing selected joins what stands on both sides of the cursor,
 *  `table` changes one table and no other block, and `free` puts words where the selection is not or
 *  brings a text back. */
type Kind = 'reads' | 'shapes' | 'writes' | 'edges' | 'table' | 'free'
type Done = { kind: Kind; act: (state: EditorState, random: () => number) => EditorState; name: string }

/** Where the tables of a document stand. */
function placesOf(doc: Node): number[] {
  const found: number[] = []

  doc.forEach((block, place) => {
    if (block.type.name === 'table') {
      found.push(place)
    }
  })

  return found
}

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
const pressed = (name: 'Backspace' | 'Delete', by: 1 | -1) => ran(towardsTable(by), key(name))

/** What the window of a table does, to one of the tables of the text. */
const inWindow = (made: (grid: Grid, random: () => number) => Grid) => (state: EditorState, random: () => number) => {
  const tables = placesOf(state.doc)

  if (tables.length === 0) {
    return state
  }

  const place = oneOf(random, tables)
  const written = writeGrid(made(gridIn(sourceOf(must(state.doc.nodeAt(place), 'the table'))), random))

  return isEmpty(gridIn(written)) ? state : change(state, putTable(state, place, written))
}
const some = (random: () => number, many: number) => Math.floor(random() * many)

/** An arrow up or down from what is selected, as the editor's own finds the next place for a cursor. */
const beside = (by: 1 | -1) => (state: EditorState) => {
  const next = Selection.findFrom(by === -1 ? state.selection.$from : state.selection.$to, by)

  return next === null ? state : state.apply(state.tr.setSelection(next))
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
  { name: 'Backspace', kind: 'edges', act: pressed('Backspace', -1) },
  { name: 'Delete', kind: 'edges', act: pressed('Delete', 1) },
  ...(['Backward', 'Forward'] as const).map((way): Done => ({
    name: `a telephone deletes ${way.toLowerCase()}`,
    kind: 'edges',
    act: (state) => ran(insteadOfBrowser(state, `deleteContent${way}`, null) ?? (() => false))(state),
  })),
  {
    name: 'a telephone writes with no key',
    kind: 'writes',
    act: (state) => ran(insteadOfBrowser(state, 'insertText', 'w') ?? (() => false))(state),
  },
  {
    name: 'a telephone puts a word together',
    kind: 'writes',
    act: (state) => {
      const room = ran(roomToWrite)(state)

      return change(room, room.tr.insertText('w'))
    },
  },
  {
    name: 'a browser takes a table nobody selected',
    kind: 'reads',
    act: (state, random) => {
      const { from, to } = state.selection
      const others = placesOf(state.doc).filter((place) => place < from || place >= to)
      const place = others.length === 0 ? null : oneOf(random, others)

      return place === null ? state : change(state, state.tr.delete(place, place + 1))
    },
  },
  { name: 'Enter', kind: 'writes', act: ran(enterBesideBlock, splitItem, key('Enter')) },
  { name: 'Shift+Enter', kind: 'writes', act: ran(lineBreak) },
  {
    name: 'let go from outside',
    kind: 'free',
    act: (state, random) =>
      change(state, dropped(state, some(random, state.doc.content.size + 1), oneOf(random, PASTES), undefined).tr),
  },
  {
    name: 'drag',
    kind: 'free',
    act: (state, random) => {
      const target = some(random, state.doc.content.size + 1)
      const taken = state.selection.content()
      const tr = state.tr.deleteSelection()

      return change(state, tr.replaceRange(tr.mapping.map(target), tr.mapping.map(target), taken))
    },
  },
  { name: 'undo', kind: 'free', act: ran(undo) },
  { name: 'redo', kind: 'free', act: ran(redo) },
  { name: 'add a row', kind: 'table', act: inWindow((grid, random) => addRow(grid, some(random, grid.rows.length))) },
  { name: 'add a column', kind: 'table', act: inWindow((grid, random) => addColumn(grid, some(random, widthOf(grid)))) },
  {
    name: 'delete a row',
    kind: 'table',
    act: inWindow((grid, random) => (grid.rows.length === 1 ? grid : deleteRow(grid, some(random, grid.rows.length)))),
  },
  {
    name: 'delete a column',
    kind: 'table',
    act: inWindow((grid, random) => (widthOf(grid) === 1 ? grid : deleteColumn(grid, some(random, widthOf(grid))))),
  },
  {
    name: 'write a cell',
    kind: 'table',
    act: inWindow((grid, random) =>
      withWords(grid, { row: some(random, grid.rows.length), column: some(random, widthOf(grid)) }, oneOf(random, PASTES)),
    ),
  },
  {
    name: 'delete the table',
    kind: 'table',
    act: (state, random) => {
      const tables = placesOf(state.doc)

      return tables.length === 0 ? state : change(state, takeTable(state, oneOf(random, tables)))
    },
  },
  {
    name: 'new table',
    kind: 'table',
    act: (state, random) => change(state, putTable(state, null, writeGrid(withWords(gridIn(NEW_TABLE), { row: some(random, 3), column: 1 }, 'novo')))),
  },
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
  { name: 'up', kind: 'reads', act: beside(-1) },
  { name: 'down', kind: 'reads', act: beside(1) },
]

/** Something selected: words from anywhere to anywhere, a block of any kind or all. */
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

/** The words of a document, a table as the lines it is. */
const wordsOf = (doc: Node, from = 0, to = doc.content.size) =>
  doc.textBetween(from, to, '', (leaf) => (leaf.type.name === 'table' ? sourceOf(leaf) : ''))

const blocksBeside = (doc: Node) => doc.children.filter((block) => block.type.name !== 'table' && !isBlank(block))
const tablesOf = (doc: Node) => doc.children.filter((block) => block.type.name === 'table').map(sourceOf)

/** The tables that are in the first and not in the second, each counted as many times as it stands. */
function gone(first: readonly string[], second: readonly string[]): string[] {
  const left = [...second]

  return first.filter((one) => {
    const found = left.indexOf(one)

    if (found !== -1) {
      left.splice(found, 1)
    }

    return found === -1
  })
}

/** Whether a table or a drawing begins the text, ends it or stands right beside another. */
function withoutRoom({ children }: Node): boolean {
  const whole = [true, ...children.map(isWhole), true]

  return whole.some((one, index) => one && whole[index + 1] === true && children.length > 0)
}

/** What is not as it has to be after something was done, or nothing. */
function wrong(before: EditorState, after: EditorState, { kind, name }: Done): string | null {
  const { from, to } = before.selection
  const [was, now] = [drawingsOf(before.doc).length, drawingsOf(after.doc).length]
  const said = wordsOf(after.doc)
  const back = name === 'undo' || name === 'redo'

  after.doc.check()

  if (!tablesOf(after.doc).every((source) => isTable(source) && blocksOf(source).length === 1)) {
    return 'a table is no longer one'
  }

  if (!back && ((was > 0 && now === 0) || now > Math.max(1, was))) {
    return `${was} drawings became ${now}`
  }

  if (withoutRoom(after.doc)) {
    return 'there is nowhere to write beside a table or a drawing'
  }

  if (kind === 'reads' && writtenOf(after) !== writtenOf(before)) {
    return 'a key that only moves the cursor changed the text'
  }

  /* A block kept as its lines holds each end of a line as a character, and any other as a line break. */
  if (kind === 'shapes' && said.replace(/\s/g, '') !== wordsOf(before.doc).replace(/\s/g, '')) {
    return 'words changed where only their shape was asked to'
  }

  if ((kind === 'writes' || kind === 'edges') && !(said.startsWith(wordsOf(before.doc, 0, from)) && said.endsWith(wordsOf(before.doc, to)))) {
    return 'words outside what was selected changed'
  }

  const lost = gone(tablesOf(before.doc), tablesOf(after.doc))
  const chosen = selectedTable(before) !== null

  if (kind === 'edges' && before.selection.empty && lost.length > 0) {
    return 'a table nobody selected was deleted'
  }

  if (chosen && name !== 'paste' && (kind === 'writes' && name !== 'delete') && lost.length > 0) {
    return 'a table went because something was typed'
  }

  if (kind === 'table') {
    const others = blocksBeside(before.doc)

    if (lost.length > 1 || others.length !== blocksBeside(after.doc).length || !others.every((one, index) => at(blocksBeside(after.doc), index).eq(one))) {
      return 'what was done to one table changed something else'
    }
  }

  return null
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

describe('one key at the edge of the words beside a table, and what a telephone does there with none', { timeout: SLOW }, () => {
  it('changes no character and no table, at both edges of every block of every section', () => {
    let tried = 0

    for (const text of [...SECTIONS, ...Array.from({ length: 300 }, (_, seed) => blocks(seeded(seed + 7)))]) {
      const state = open(text)

      for (const place of placesOf(state.doc)) {
        for (const [edge, act] of [[place - 1, pressed('Delete', 1)], [place + 2, pressed('Backspace', -1)]] as const) {
          const $edge = state.doc.resolve(Math.max(0, Math.min(edge, state.doc.content.size)))

          if ($edge.depth !== 1) {
            continue
          }

          tried += 1
          expect(writtenOf(act(state.apply(state.tr.setSelection(TextSelection.create(state.doc, $edge.pos)))))).toBe(text)
        }
      }
    }

    expect(tried).toBeGreaterThan(200)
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
      /* The empty paragraphs beside a table are the editor's, and no block of the text. */
      const above = state.doc.children.slice(0, state.doc.resolve(place).index(0))
      const block = above.filter((one) => !emptyParagraph(one)).length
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
