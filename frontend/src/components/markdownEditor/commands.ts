import {
  baseKeymap,
  chainCommands,
  deleteSelection,
  joinBackward,
  joinForward,
  newlineInCode,
  selectNodeBackward,
  selectNodeForward,
  setBlockType,
  toggleMark,
} from 'prosemirror-commands'
import { history, redo, undo } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { Slice, type Mark, type MarkType, type Node } from 'prosemirror-model'
import { liftListItem, splitListItem, wrapInList } from 'prosemirror-schema-list'
import { EditorState, NodeSelection, Plugin, Selection, type Command, type Transaction } from 'prosemirror-state'
import { mailOf } from '../../pages/league/mailsIn'
import { fromMarkdown, isBlank, NEITHER, read, toMarkdown, type Can } from './convert'
import { canOf, guarded, keeping, withRoom, writtenOf } from './keep'
import { mailsShown } from './mails'
import { linkableAddress, schema, targetIn } from './schema'
import { asOwnStep, endingOwnSteps, ownStep } from './step'
import { holdsWhole, meetsWhole, towardsTable } from './table'
import { asCell } from './tableText'

/*
 * WHAT THE BUTTONS AND THE KEYS OF THE EDITOR DO, without a screen, so each of them can be asked
 * of a state and answered by a state.
 */

/** How long a document is, counted as what the server keeps and counts: the Markdown, written the way
 *  this editor would write it. */
export function sizeOf(state: EditorState, doc: Node = state.doc): number {
  return writtenOf(state, doc).length
}

/**
 * Whether a change may happen under the limit.
 *
 * A change that makes the text longer than the field takes is refused at the door (owner,
 * 01.08.2026), and a change that does not make it longer is always let through: a record can be
 * longer than a limit put on the field after it was written, and a writer shortening it must not be
 * stopped by the length they are taking away.
 */
export function fits(tr: Transaction, state: EditorState, max: number | undefined): boolean {
  return !tr.docChanged || max === undefined || sizeOf(state, tr.doc) <= Math.max(max, sizeOf(state))
}

export const bold = toggleMark(schema.marks.strong)
export const italic = toggleMark(schema.marks.em)

/** A line break inside a paragraph, or inside a block that is kept as written. */
export const lineBreak: Command = chainCommands(newlineInCode, (state, dispatch) => {
  dispatch?.(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()).scrollIntoView())

  return true
})

/** Whether the cursor stands in a heading. */
export function inHeading(state: EditorState): boolean {
  return state.selection.$from.parent.type === schema.nodes.heading
}

/** A heading, or a paragraph again where it already is one. */
export const heading = asOwnStep((state, dispatch) =>
  inHeading(state)
    ? setBlockType(schema.nodes.paragraph)(state, dispatch)
    : setBlockType(schema.nodes.heading, { hashes: 2 })(state, dispatch),
)

/** Whether the cursor stands in an item of a list, of either kind. */
export function inList(state: EditorState): boolean {
  const { $from } = state.selection

  return $from.node(Math.max(0, $from.depth - 1)).type === schema.nodes.list_item
}

/**
 * A list, or out of one where it already is in one.
 *
 * A heading becomes an item too: it is made a paragraph first, because an item of a written list is
 * one line of words and not a heading, and both happen in one change, so one undo takes back both.
 */
export const list = asOwnStep((state, dispatch) => {
  if (inList(state)) {
    return liftListItem(schema.nodes.list_item)(state, dispatch)
  }

  if (!inHeading(state)) {
    return wrapInList(schema.nodes.bullet_list)(state, dispatch)
  }

  const tr = state.tr.setBlockType(state.selection.from, state.selection.to, schema.nodes.paragraph)

  return wrapInList(schema.nodes.bullet_list)(state.apply(tr), (wrapped) => {
    wrapped.steps.forEach((step) => tr.step(step))
    dispatch?.(tr.scrollIntoView())
  })
})

/**
 * Enter in an item of a list: a new item, numbered the way the item before it counts on, and the
 * items below it as they were written.
 *
 * ProseMirror splits an item into two copies of it, and a copy carries the number the item was
 * written with (`list_item` in `schema.ts`), so the new item would be numbered as the one it came
 * from: „4. do" and „4. 10. mesto". The new item is the one that holds the end of the line (a
 * number of its own is taken off it, and it counts on from the item above), or the one above where
 * Enter was pressed at the very start of the line, which leaves the words and their number where
 * they were. An empty item is not split at all: Enter takes it out of the list.
 */
export const splitItem: Command = (state, dispatch) =>
  splitListItem(schema.nodes.list_item)(
    state,
    dispatch &&
      ((tr) => {
        const { $from } = tr.selection
        const second = $from.before(-1)
        const first = $from.node(-2).child($from.index(-2) - 1)
        /* Asked of the thing the text that is written asks (`isBlank`): an item with no word in it is
           written as nothing, so the words that are left are the start of the line however much
           stands before the cursor, a blank or a line break among it. */
        const atStart = isBlank(first.child(0))

        dispatch(tr.setNodeMarkup(atStart ? second - first.nodeSize : second, null, { number: null }))
      }),
  )

/** Whether what is selected, or what is about to be typed, carries the mark. */
export function marked(state: EditorState, type: MarkType): boolean {
  const { from, to, empty, $from } = state.selection

  return empty
    ? type.isInSet(state.storedMarks ?? $from.marks()) !== undefined
    : state.doc.rangeHasMark(from, to, type)
}

/** The link the cursor or the selection stands in, if there is one. */
export function linkIn(state: EditorState): Mark | undefined {
  const { from, to, $from } = state.selection
  let found = schema.marks.link.isInSet($from.marks())

  state.doc.nodesBetween(from, to, (node) => {
    found = found ?? schema.marks.link.isInSet(node.marks)
  })

  return found
}

/** Whether a link can stand where the cursor is: not inside a block kept as written. */
export function linkable(state: EditorState): boolean {
  return toggleMark(schema.marks.link, { href: '' })(state)
}

/** The words of the link the cursor stands in, from where they begin to where they end. */
export function aroundCursor(state: EditorState, link: Mark): { from: number; to: number } {
  const { $from } = state.selection
  const start = $from.start()
  let run: { from: number; to: number } | null = null
  let found = { from: $from.pos, to: $from.pos }

  $from.parent.forEach((child, offset) => {
    const from = start + offset
    const to = from + child.nodeSize

    if (!link.isInSet(child.marks)) {
      run = null
      return
    }

    run = run === null ? { from, to } : { from: run.from, to }

    if (run.from <= $from.pos && $from.pos <= run.to) {
      found = run
    }
  })

  return found
}

/**
 * WHERE A LINK MADE IN THE BOX FOR A LINK LEADS, for what was typed into its field Link (owner,
 * 17.10.2026, PDL „Ispravke sa ekrana 17.10.2026": „Ispis je ono što piše, a link ono gde zapravo
 * vodi. https:// ne treba uopšte da popunjavam nego da se podrazumeva (dakle ti ga dodaj
 * automatski)."), or nothing where it may not lead there.
 *
 * - **A mailbox is a link to write to it** (`mailOf`), chosen by the owner the same day among the
 *   options offered, with my recommendation (PDL, the same section).
 * - **A host with nothing in front of it gets `https://`**: what was typed, up to its first `/`,
 *   `?` or `#`, holds a full stop with something on both sides of it (`runtrace.net`,
 *   `www.runtrace.net/lige`, `runtrace.net:8080`). Derived from his sentence and not his word:
 *   `https` and not `http`, because it is the scheme the portal's addresses of other sites are
 *   given everywhere (`addressesIn`, the `www.` of PDL P15).
 * - **What already says where it goes is asked as it stands**: a scheme of its own (`https://`,
 *   `http://`, `mailto:`, and `javascript:` too, which is then refused), or one slash for a page of
 *   this portal (PR 541, the written pages' `/pravilnik` and the statute).
 *
 * Every one of them is then asked what every link of the editor is asked (`linkableAddress`), the
 * host check of PDL P15 included, so a `https://` put in front can never make a link of what the
 * page would draw as words: `www.runtrace.net@zlo.example` becomes
 * `https://www.runtrace.net@zlo.example`, and that is refused.
 *
 * A scheme here has no full stop in it, so a host with a port is not read as one: by the standard
 * `runtrace.net:8080` is the scheme `runtrace.net`, and nobody typing it means that.
 */
const SCHEME = /^[a-z][a-z0-9+-]*:/i
const A_HOST = /^[^/?#.\s][^/?#\s]*\.[^/?#.\s]/

export function hrefFor(typed: string): string | undefined {
  const address = typed.trim()
  const bare = !SCHEME.test(address) && !address.startsWith('/') && A_HOST.test(address)
  const href = mailOf(address) ?? (bare ? `https://${address}` : address)

  return linkableAddress(href) ? href : undefined
}

/** What a link would be made over: what is selected, the words of the link the cursor stands in, or
 *  nothing where the cursor stands in neither. */
function rangeOf(state: EditorState): { from: number; to: number } | null {
  const { empty, from, to } = state.selection
  const existing = linkIn(state)

  if (!empty) {
    return { from, to }
  }

  return existing === undefined ? null : aroundCursor(state, existing)
}

type Range = { from: number; to: number }

/** The words of a piece of one block as one line, which is what the field Ispis can hold. */
function textOf(state: EditorState, range: Range): string {
  return state.doc.textBetween(range.from, range.to, ' ', ' ')
}

/** Whether the words of a block can lead anywhere: not the ones of a block kept as it was written. */
const canLead = (block: Node) => block.type.allowsMarkType(schema.marks.link)

/** The words of a range a link can stand on, block by block, each without the blanks, the tabs and the line breaks at its two
 *  ends; a block that is all blank is not among them. A browser on Windows selects the blank behind a word with the
 *  word, on a double click and by the keys. */
function wordsIn(state: EditorState, { from, to }: Range): Range[] {
  const found: Range[] = []

  state.doc.nodesBetween(from, to, (block, before) => {
    if (!canLead(block)) {
      return
    }

    const words: Range[] = []

    block.forEach((node, offset) => {
      const at = before + 1 + offset
      const starts = Math.max(from, at)
      const text = node.isText ? node.textContent.slice(starts - at, Math.max(0, to - at)) : ''

      if (text.trim() !== '') {
        words.push({ from: starts + text.length - text.trimStart().length, to: starts + text.trimEnd().length })
      }
    })

    if (words.length > 0) {
      found.push({ from: Math.min(...words.map((piece) => piece.from)), to: Math.max(...words.map((piece) => piece.to)) })
    }
  })

  return found
}

/** Where words typed into an empty Ispis go when what is selected is all blank: behind it, in the last block that can hold
 *  a link, and so never into the lines of a block kept as it was written. */
function placeFor(state: EditorState, { from, to }: Range): Range {
  let place = to

  state.doc.nodesBetween(from, to, (block, before) => {
    place = canLead(block) ? Math.min(to, before + 1 + block.content.size) : place
  })

  return { from: place, to: place }
}

/** The pieces of the text the box for a link is about: the words selected in each block, or the words of the link the
 *  cursor stands in. */
function piecesAt(state: EditorState): Range[] {
  const range = rangeOf(state)

  return range === null ? [] : wordsIn(state, range)
}

/** What the field Ispis of the box for a link starts with: the words that are selected, or the words
 *  of the link the cursor stands in, or nothing. */
export function wordsAt(state: EditorState): string {
  return piecesAt(state)
    .map((piece) => textOf(state, piece))
    .join(' ')
}

/**
 * Whether the field Ispis only shows the words and does not change them: where they stand in more than one block. One line
 * cannot say which of its words belong to which paragraph, item or cell, so a word changed there was written into the
 * edge of a table and took it apart (review of PR 993, S1). The address is put on the words as they are.
 */
export function wordsHeld(state: EditorState): boolean {
  return piecesAt(state).length > 1
}

/** Whether a place in a line of words is inside one of them. */
function insideWord(words: string, at: number): boolean {
  return at > 0 && /^\S\S/.test(words.slice(at - 1, at + 1))
}

/** How many letters two lines have the same from their beginning on, in whole words. */
function sharedBegin(one: string, other: string): number {
  let shared = 0

  for (let at = 1; at <= Math.min(one.length, other.length) && one[at - 1] === other[at - 1]; at += 1) {
    shared = insideWord(one, at) || insideWord(other, at) ? shared : at
  }

  return shared
}

const backwards = (words: string) => words.split('').reverse().join('')

/**
 * The words of a range as they were written in the box: only the ones that were changed are taken out and written, and
 * the ones before and after them keep their look and the line breaks between them. A new word looks as the one it
 * takes the place of, or as the one before it.
 */
function rewrite(state: EditorState, tr: Transaction, range: Range, words: string): void {
  const old = textOf(state, range)
  const before = sharedBegin(old, words)
  const after = sharedBegin(backwards(old.slice(before)), backwards(words.slice(before)))
  let { from, to } = range

  while (textOf(state, { from: range.from, to: from }).length < before) {
    from += 1
  }

  while (textOf(state, { from: to, to: range.to }).length < after) {
    to -= 1
  }

  /* Nothing in the place of nothing, where every word stayed. */
  tr.insertText(words.slice(before, words.length - after), from, to)
}

/** Whether every word of a range leads to where `mark` does, and nothing would be changed by putting it there. */
function leadsThere(state: EditorState, { from, to }: Range, mark: Mark): boolean {
  let all = true

  state.doc.nodesBetween(from, to, (node) => {
    all = all && (!node.isText || mark.isInSet(node.marks))
  })

  return all
}

/**
 * The link the box for a link makes: `words` leading to `href`, over what is selected or over the
 * link the cursor stands in, and at the cursor where there is neither.
 *
 * What the writer did not touch in the box stays in the text as it stood, letter for letter and with its look: the words
 * he left, and the blanks at the ends of what was selected, which are never a part of the link (review of PR 991, V1:
 * the box takes them off, and a word nobody changed lost the blank behind it and its half in bold). Nothing changed at
 * all is no change, so nothing to undo.
 */
export function putLink(state: EditorState, words: string, href: string): Transaction {
  const mark = schema.marks.link.create({ href })
  const range = rangeOf(state)

  if (range === null) {
    return ownStep(state.tr.replaceSelectionWith(schema.text(words, [mark]), false))
  }

  const pieces = wordsIn(state, range)
  const only = pieces.length > 1 ? null : (pieces[0] ?? placeFor(state, range))
  /* Asked by the words and never by how many letters they have: „ovde" and „tamo" have four each. */
  const asTheyWere = only === null || textOf(state, only) === words

  if (asTheyWere && pieces.every((piece) => leadsThere(state, piece, mark))) {
    return state.tr
  }

  const tr = state.tr.removeMark(range.from, range.to, schema.marks.link)

  if (only === null) {
    for (const piece of pieces) {
      tr.addMark(piece.from, piece.to, mark)
    }

    return ownStep(tr)
  }

  rewrite(state, tr, only, words)

  return ownStep(tr.addMark(tr.mapping.map(only.from, -1), tr.mapping.map(only.to), mark))
}

/** The link the cursor stands in, or every link in the selection, taken off its words. */
export function removeLink(state: EditorState, existing: Mark): Transaction {
  const { empty, from, to } = state.selection
  const range = empty ? aroundCursor(state, existing) : { from, to }

  return state.tr.removeMark(range.from, range.to, schema.marks.link)
}

/* ------------------------------------------------ a reference to another box */

/** Whether a reference can stand where the cursor is: not inside a block kept as written, and not in the place of a table. */
export function referable({ selection: { $from } }: EditorState): boolean {
  return $from.parent.inlineContent && $from.parent.type !== schema.nodes.kept
}

/** The box the selected reference is to, or nothing where none is selected. */
export function referredTo({ selection }: EditorState): string | undefined {
  return selection instanceof NodeSelection && selection.node.type === schema.nodes.reference ? targetIn(selection.node) : undefined
}

/** What stands in a paragraph between two places, with a digit for each reference: it is drawn as a number. */
function readBetween(parent: Node, from: number, to: number): string {
  return parent.textBetween(from, to, ' ', (leaf) => (leaf.type === schema.nodes.reference ? '0' : ' '))
}

/** A reference to that box where the cursor is, or in the place of what is selected. After a word it gets a blank of its own,
 *  because the button is pressed with „članom” just typed, and before a number too: two numbers with nothing between them
 *  read as one, and the server puts out no such text. */
export function putReference(state: EditorState, to: string): Transaction {
  const { $from, $to, from } = state.selection
  const behindAWord = /[\p{L}\p{N}]$/u.test(readBetween($from.parent, 0, $from.parentOffset))
  const beforeANumber = /^\p{N}/u.test(readBetween($to.parent, $to.parentOffset, $to.parent.content.size))
  const marks = state.storedMarks ?? $from.marks()
  const node = schema.nodes.reference.create({ to }, null, marks)
  const tr = state.tr.replaceSelectionWith(node, false)

  if (beforeANumber) {
    tr.insert(from + node.nodeSize, schema.text(' ', marks))
  }

  return ownStep(behindAWord ? tr.insert(from, schema.text(' ', marks)) : tr).scrollIntoView()
}

/** What a paste of plain text is read as: Markdown, the way a text is kept, so a text copied out
 *  of this editor or out of a written page comes back with its shape. */
function sliceOf(state: EditorState, text: string): Slice {
  const can = canOf(state)

  return Slice.maxOpen(fromMarkdown(can.tables ? withTables(text) : text, can).content)
}

/**
 * The tables of a pasted text, written the way a table is kept.
 *
 * A table copied out of a word processor, a spreadsheet or a page of the web comes in the plain text
 * of the clipboard as lines whose cells stand a tab apart. Two such lines or more, one under the
 * other and with as many tabs in each, are a table, and the first of them is its head. Read from
 * the plain text and never from the HTML beside it, so nothing of how the table looked comes in.
 *
 * A word processor puts a tab after the number or the sign of an item of a list as well, and before
 * the first word of a paragraph that begins further in. Lines of two pieces that ALL begin so are a
 * list or paragraphs, as they were before there was a table to make of them; one that does not, the
 * head of a column of numbers for one, makes a table of them all.
 */
function withTables(text: string): string {
  const runs: string[][][] = []

  for (const line of text.split('\n')) {
    const pieces = line.split('\t')
    const run = runs.at(-1)

    if (run?.[0]?.length === pieces.length) {
      run.push(pieces)
    } else {
      runs.push([pieces])
    }
  }

  return runs
    .flatMap((run) => {
      const [head = []] = run

      if (run.length === 1 || head.length === 1 || (head.length === 2 && run.every(beginsAnItem))) {
        return run.map((pieces) => pieces.join('\t'))
      }

      const [first, ...rest] = run.map(
        (pieces) => `|${pieces.map(asCell).join('|')}|`,
      )

      return ['', first, `|${'---|'.repeat(head.length)}`, ...rest]
    })
    .join('\n')
}

/** What an item of a list begins with in the plain text of a word processor: a number or a letter with
 *  a full stop or a bracket behind it (`1.`, `2.1.`, `a)`, `(iv)`), one sign that is neither (`•`),
 *  the letter `o` a list inside a list is drawn with, or nothing, before a paragraph. */
const ITEM = /^(?:\(?(?:\d+(?:\.\d+)*|\p{L}|[ivxlcdm]+)[.)]|o|[^\p{L}\p{N}])?$/iu

function beginsAnItem([first = '']: readonly string[]): boolean {
  return ITEM.test(first.trim())
}

/** What goes to the clipboard as text: the text with its shape, written the way it is kept, so a
 *  paste back into this editor or into another one comes back the same. */
export function copied({ content }: Slice): string {
  return toMarkdown(content)
}

/**
 * Words dropped from outside this editor, from a page of the web or from the editor beside it, put where
 * they were dropped the way a paste is put: read from the plain text, so a table arrives as a table and
 * nothing of how it looked arrives with it.
 */
export function dropped(state: EditorState, at: number, text: string, max: number | undefined): ReturnType<typeof paste> {
  return paste(state.apply(state.tr.setSelection(Selection.near(state.doc.resolve(at)))), text, max)
}

/**
 * A paste, cut where the limit is, and how many of its characters did not fit.
 *
 * The limit is refused at the door and the writer is told what a paste lost (`forms/LongBox.tsx`
 * says why), so the paste is cut rather than refused whole: the most of it that fits goes in.
 * Counted in the characters that were pasted, which is what the writer brought.
 */
export function paste(
  state: EditorState,
  text: string,
  max: number | undefined,
): { tr: Transaction; dropped: number } {
  const upTo = (length: number) =>
    guarded(state, state.tr.replaceSelection(sliceOf(state, text.slice(0, length)))).scrollIntoView()
  const whole = upTo(text.length)

  if (max === undefined || sizeOf(state, whole.doc) <= max) {
    return { tr: whole, dropped: 0 }
  }

  let fitting = 0
  let over = text.length

  while (over - fitting > 1) {
    const middle = Math.floor((fitting + over) / 2)

    if (sizeOf(state, upTo(middle).doc) <= max) {
      fitting = middle
    } else {
      over = middle
    }
  }

  return { tr: upTo(fitting), dropped: text.length - fitting }
}

/**
 * Enter over words after which nothing but a table or a drawing is left for the cursor to be in: a
 * whole list that stands beside one. The words go, and the cursor is in the empty paragraph that stands there then
 * (`keep.ts`). Every other Enter over a selection deletes it and splits the block it is in, and here there is no block.
 */
export const enterBesideBlock: Command = (state, dispatch) => {
  const tr = state.tr.deleteSelection()

  if (state.selection instanceof NodeSelection || !(tr.selection instanceof NodeSelection)) {
    return false
  }

  dispatch?.(tr.scrollIntoView())

  return true
}

/** The keys of a table and of a drawing that are selected, or stand beside the cursor. Asked before the keys
 *  below, and none of them does a thing elsewhere. */
const BESIDE_BLOCKS = keymap({
  Enter: enterBesideBlock,
  ...pressedAs(baseKeymap.Backspace, towardsTable(-1)),
  ...pressedAs(baseKeymap.Delete, towardsTable(1)),
})

/** A key that is pressed, for a browser that says what one asks without saying the key. */
function press(key: string, shiftKey: boolean): Command {
  return (_, __, view) =>
    view?.someProp('handleKeyDown', (handle) => handle(view, new KeyboardEvent('keydown', { key, shiftKey }))) === true
}

/** What is done where a table or a drawing is among what is selected, by what the browser says it is about to do. */
const OVER_BLOCKS: Partial<Record<string, Command>> = {
  insertParagraph: press('Enter', false),
  insertLineBreak: press('Enter', true),
  historyUndo: undo,
  historyRedo: redo,
  formatBold: bold,
  formatItalic: italic,
}

/**
 * What the browser is about to do by itself, done here where it meets a table or a drawing.
 *
 * A keyboard of a telephone presses no key: it says what it deletes or writes, and the browser does it. Beside
 * an element that cannot be written in, or over one, no two browsers do the same thing. One took two tables and
 * the end of a list for one letter, put a word before the table that stood above the selected one, and for Enter
 * put the paragraph under a table into the list above it.
 *
 * So where a table or a drawing is among what is selected, the browser does nothing at all: words are written and
 * deletions done as by a key, and what has no meaning here (a colour, a list of the browser's own) is not done.
 * With the cursor beside one, a deletion towards it. Nothing where only words are met.
 */
export function insteadOfBrowser(state: EditorState, inputType: string, data: string | null): Command | null {
  const over = holdsWhole(state)

  if (over && data !== null && /^insert(Text|ReplacementText|FromYank)$/.test(inputType)) {
    return ({ tr }, dispatch) => {
      dispatch?.(tr.insertText(data).scrollIntoView())

      return true
    }
  }

  const [deletes, way] = /^delete.*?(Backward|Forward)?$/.exec(inputType) ?? []
  const by = way === 'Backward' ? -1 : 1

  if (deletes === undefined || !(over || (way !== undefined && meetsWhole(state, by)))) {
    return over ? (OVER_BLOCKS[inputType] ?? (() => true)) : null
  }

  return by === -1
    ? chainCommands(deleteSelection, towardsTable(by), joinBackward, selectNodeBackward)
    : chainCommands(deleteSelection, towardsTable(by), joinForward, selectNodeForward)
}

/** The command, by every key and with every key held beside it by which the editor's own is pressed: with
 *  Ctrl, with Shift, and by the names a Mac has for the two. */
function pressedAs(own: Command | undefined, command: Command): Record<string, Command> {
  return Object.fromEntries(Object.entries(baseKeymap).flatMap(([key, one]) => (one === own ? [[key, command]] : [])))
}

/** The keys, beside the ones every ProseMirror editor has. Tab is not one of them: it leaves the
 *  editor, as it leaves every other field, so nobody is trapped in it (WCAG 2.2 SC 2.1.2). */
const KEYS = keymap({
  'Mod-b': bold,
  'Mod-i': italic,
  'Mod-z': undo,
  'Mod-y': redo,
  'Shift-Mod-z': redo,
  Enter: splitItem,
  'Shift-Enter': lineBreak,
})

/** A state for a text, with the limit asked of `max` each time a change is about to happen, and with
 *  the blocks the screen asked for (`Can`). */
export function stateFor(text: string, max: () => number | undefined, can: Can = NEITHER): EditorState {
  const { doc: written, origin } = read(text, can)

  return EditorState.create({
    doc: withRoom(written),
    plugins: [
      keeping({ origin, can }),
      mailsShown,
      history(),
      endingOwnSteps(),
      BESIDE_BLOCKS,
      KEYS,
      keymap(baseKeymap),
      new Plugin({ filterTransaction: (tr, state) => fits(tr, state, max()) }),
    ],
  })
}
