import { undo } from 'prosemirror-history'
import { Selection, type EditorState, type Transaction } from 'prosemirror-state'
import { describe, expect, it } from 'vitest'
import events from '../../test/mock/events.json'
import leagues from '../../test/mock/leagues.json'
import serbian from '../../test/mock/pages.json'
import { stateFor } from './commands'
import { NEITHER, type Can } from './convert'
import { guarded, writtenOf } from './keep'
import english from './pagesInEnglish.json'
import { putTable } from './table'
import { gridIn, withWords, writeGrid } from './tableText'

/*
 * A TEXT THAT SOMEBODY DID NOT TOUCH COMES OUT OF THE EDITOR CHARACTER FOR CHARACTER.
 *
 * Asked of every section of every written page, in both languages: the four pages are legal texts,
 * and a section that comes back with a blank moved is a section the history of the page shows as
 * changed. The Serbian texts are the file the server's answer is compared against character for
 * character, and the English ones are a copy the server compares the same way
 * (`PagesInEnglishFixtureTest`), so both are what the migrations write.
 */

const SECTIONS = [...serbian, ...english].flatMap((page) => page.sections.map((section) => section.body))
const ADMINISTRATION = [
  ...events.map((event) => event.description),
  ...leagues.flatMap((league) => [league.rules, league.prizes]),
]
const ALL: Can = { tables: true, drawing: true }

const open = (text: string, can: Can = ALL) => stateFor(text, () => undefined, can)
const change = (state: EditorState, tr: Transaction) => state.apply(guarded(state, tr))

/** The mark a case leaves in a text, which no text carries. */
const MARK = '¤'

describe('a text nobody touched', () => {
  it('is what it was, for all 38 sections in both languages, with a table and a drawing and without', () => {
    expect(SECTIONS).toHaveLength(76)
    expect(SECTIONS.join('')).not.toContain(MARK)

    for (const text of SECTIONS) {
      expect(writtenOf(open(text))).toBe(text)
      expect(writtenOf(open(text, NEITHER))).toBe(text)
    }
  })

  it('is what it was, for the description of every event and the texts of every competition', () => {
    expect(ADMINISTRATION.length).toBeGreaterThan(10)

    for (const text of ADMINISTRATION) {
      expect(writtenOf(open(text, NEITHER))).toBe(text)
    }
  })

  it.each([
    ['blank lines before, between and after', '\n\n  Prvo  \n\n\n\nDrugo\n\n'],
    ['nothing but blanks', ' \n \n'],
    ['nothing at all', ''],
    ['another star, another way of writing every mark', '* stavka\n* **jako** __dva__\n\n1.   mesto\n---\n***'],
    ['blocks with no blank line between them', '## Naslov\nReči\n- stavka\n| a |\n|---|\n| b |\nposle'],
    ['a table set in columns, aligned', '| Ime   |  Cena |\n| :---- | :---: |\n| a     |   1   |'],
    ['a table with no line under its head', '|a|b|\n|c|d|'],
    ['a table of rows of unequal length', '| a | b |\n|---|---|\n| c |'],
  ])('is what it was with %s', (_, text) => {
    expect(writtenOf(open(text))).toBe(text)
    expect(writtenOf(open(text, NEITHER))).toBe(text)
  })
})

describe('a text changed in one place', () => {
  it('keeps every character before the block that changed and after it, whichever block it is', () => {
    let blocks = 0

    for (const text of SECTIONS) {
      const state = open(text)

      state.doc.forEach((block, at) => {
        /* The empty one behind a table that ends a text is the editor's and not the text's. */
        if (!block.isTextblock || block.content.size === 0) {
          return
        }

        const written = writtenOf(change(state, state.tr.insertText(MARK, at + 1)))
        const mark = written.indexOf(MARK)
        const [before, after] = [written.slice(0, mark), written.slice(mark)]
        const next = after.indexOf('\n\n')

        /* What stands before the letter stood there, a mark that opens a bold word aside, and the
           text ends as it ended from the end of the changed block on. */
        expect(text.startsWith(before.replace(/[*_[]+$/, ''))).toBe(true)
        expect(text.endsWith(next === -1 ? '' : after.slice(next))).toBe(true)
        blocks += 1
      })
    }

    expect(blocks).toBeGreaterThan(300)
  })

  it('changes one cell of a table and no other character of the section, for every cell there is', () => {
    let cells = 0

    for (const text of SECTIONS) {
      const state = open(text)

      state.doc.forEach((node, at) => {
        if (node.type.name !== 'table') {
          return
        }

        const grid = gridIn(String(node.attrs.source))

        grid.rows.forEach((line, row) => {
          line.cells.forEach(({ words }, column) => {
            const source = writeGrid(withWords(grid, { row, column }, words + MARK))
            const written = writtenOf(change(state, putTable(state, at, source)))

            expect(written.split(MARK)).toHaveLength(2)
            /* An empty cell is written as one blank, so a letter in it brings one more. */
            expect(words === '' ? written.replace(` ${MARK}`, '') : written.replace(MARK, '')).toBe(text)
            cells += 1
          })
        })
      })
    }

    expect(cells).toBeGreaterThan(200)
  })

  it('keeps the other rows and the dashes of a table as they were set, blanks around the lines too', () => {
    const above = '|Ime | Cena  |  \n |:--- |  ---:| \n'
    const under = '  | drugi |  20 |\n|treći||  '
    const state = open(`${above}|prvi  |10|\n${under}`)
    const source = writeGrid(withWords(gridIn(String(state.doc.child(0).attrs.source)), { row: 1, column: 1 }, 'X10'))

    expect(writtenOf(change(state, putTable(state, 0, source)))).toBe(`${above}|prvi  | X10 |\n${under}`)
  })

  it('is what it was when the change is taken back, by an undo and by hand', () => {
    for (const text of SECTIONS) {
      const state = open(text)
      const at = Selection.atStart(state.doc).from
      const changed = change(state, state.tr.insertText(MARK, at))
      let back = changed

      expect(writtenOf(changed)).not.toBe(text)

      undo(changed, (tr) => {
        back = change(changed, tr)
      })

      expect(writtenOf(back)).toBe(text)
      /* In front of a table that begins a text the letter brought a paragraph with it. */
      const added = changed.doc.content.size - state.doc.content.size

      expect(writtenOf(change(changed, changed.tr.delete(at, at + added)))).toBe(text)
    }
  })
})

/** The text after every block of it is asked for what to do with it. */
function moved(text: string, to: (sources: number[]) => number[], can: Can = ALL): string {
  const state = open(text, can)
  const blocks = state.doc.children
  const order = to(blocks.map((_, index) => index))

  return writtenOf(
    change(
      state,
      state.tr.replaceWith(
        0,
        state.doc.content.size,
        order.flatMap((index) => blocks.slice(index, index + 1)),
      ),
    ),
  )
}

describe('what stands between two blocks', () => {
  it('is kept where they are still neighbours, and is a blank line where they are not', () => {
    const text = 'Prvo\n- stavka\n\n\n\nTreće\n\nČetvrto\n'

    expect(moved(text, ([a = 0, b = 0, , d = 0]) => [a, b, d])).toBe('Prvo\n- stavka\n\nČetvrto\n')
    expect(moved(text, ([, b = 0, c = 0]) => [b, c])).toBe('- stavka\n\n\n\nTreće')
    expect(moved(text, ([a = 0, b = 0, c = 0, d = 0]) => [b, a, c, d])).toBe(
      '- stavka\n\nPrvo\n\nTreće\n\nČetvrto\n',
    )
  })

  it('is what stood before the first block only while that block is first', () => {
    expect(moved('\n\nPrvo\n\nDrugo', ([a = 0, b = 0]) => [a, b])).toBe('\n\nPrvo\n\nDrugo')
    expect(moved('\n\nPrvo\n\nDrugo', ([, b = 0]) => [b])).toBe('Drugo')
  })

  it('is nothing at all where every word is taken out, whatever the text was', () => {
    const state = open('\n\nPrvo\n\nDrugo\n')

    expect(writtenOf(change(state, state.tr.delete(0, state.doc.content.size)))).toBe('')
  })

  it('stays a single break under a block that changed and cannot be read together with what follows', () => {
    const state = open('Prvo\n- stavka\nposle')

    expect(writtenOf(change(state, state.tr.insertText('X', 1)))).toBe('XPrvo\n- stavka\nposle')
  })

  it('becomes a blank line before a numbered list that changed, which words above it would swallow', () => {
    const state = open('Prvo\n1. stavka\n2. druga')
    const list = state.doc.child(0).nodeSize
    const changed = change(state, state.tr.setNodeMarkup(list, null, { start: 3 }))

    /* Under words, a three does not begin a list (`opensAList` in `markdownText.ts`). */
    expect(writtenOf(changed)).toBe('Prvo\n\n3. stavka\n4. druga')
  })
})
