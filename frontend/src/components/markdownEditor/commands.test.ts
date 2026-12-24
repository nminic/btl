import { describe, expect, it } from 'vitest'
import { joinBackward, joinForward } from 'prosemirror-commands'
import { undo } from 'prosemirror-history'
import { AllSelection, EditorState, TextSelection, type Command } from 'prosemirror-state'
import {
  aroundCursor,
  bold,
  fits,
  heading,
  hrefFor,
  inHeading,
  inList,
  linkable,
  linkIn,
  lineBreak,
  list,
  marked,
  paste,
  putLink,
  removeLink,
  sizeOf,
  splitItem,
  stateFor,
  wordsAt,
  wordsHeld,
} from './commands'
import { hrefOf, MISLEADING, STAYS_A_LINK } from '../../test/misleadingAddresses'
import { at as itemAt } from '../../test/at'
import { fromMarkdown, toMarkdown } from './convert'
import { randomText, seeded } from '../../test/randomText'
import { SLOW } from '../../test/slow'
import { linkableAddress, schema } from './schema'

/* What the buttons and the keys of the editor do, asked of a state and answered by a state, with
   no screen in between: `MarkdownEditor.test.tsx` holds that the screen asks these. */

/** A state for a text, with the cursor at `from` and the selection running to `to`. */
function at(text: string, from: number, to = from, max: number | undefined = undefined): EditorState {
  const state = stateFor(text, () => max)

  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)))
}

const TABLE = '| a | b |\n|---|---|\n| 1 | 2 |'

/** The whole of a text selected, with the blocks a screen asked for. */
function everything(text: string, can = { tables: false, drawing: false }): EditorState {
  const state = stateFor(text, () => undefined, can)

  return state.apply(state.tr.setSelection(new AllSelection(state.doc)))
}

/** What a command leaves the text as, or nothing where it refuses. */
function after(state: EditorState, command: Command): string | null {
  const next: EditorState[] = []
  const done = command(state, (tr) => {
    next.push(state.apply(tr))
  })
  const last = next.at(-1)

  return done && last !== undefined ? toMarkdown(last.doc.content) : null
}

describe('the four buttons that switch something', () => {
  it('make the selection bold, and say so', () => {
    const state = at('Jedna reč', 1, 6)

    expect(marked(state, schema.marks.strong)).toBe(false)
    expect(after(state, bold)).toBe('**Jedna** reč')
    expect(marked(at('**Jedna** reč', 2, 4), schema.marks.strong)).toBe(true)
  })

  it('say a mark is on for what is about to be typed, after it is pressed with nothing selected', () => {
    const state = at('Jedna reč', 3)
    let next = state

    bold(state, (tr) => {
      next = state.apply(tr)
    })

    expect(marked(state, schema.marks.strong)).toBe(false)
    expect(marked(next, schema.marks.strong)).toBe(true)
  })

  it('make a heading of a paragraph, and a paragraph of a heading again', () => {
    expect(inHeading(at('Reči', 1))).toBe(false)
    expect(after(at('Reči', 1), heading)).toBe('## Reči')
    expect(inHeading(at('## Reči', 1))).toBe(true)
    expect(after(at('## Reči', 1), heading)).toBe('Reči')
  })

  it('make a list of a paragraph, and take an item out of a list of either kind', () => {
    expect(inList(at('Reči', 1))).toBe(false)
    expect(after(at('Reči', 1), list)).toBe('- Reči')
    expect(inList(at('- Reči', 3))).toBe(true)
    expect(after(at('- Reči', 3), list)).toBe('Reči')
    expect(inList(at('1. Reči', 3))).toBe(true)
    expect(after(at('1. Reči', 3), list)).toBe('Reči')
  })

  it('make an item of a heading, as a line of words, in one change', () => {
    const state = at('## Naslov', 2)
    const next: EditorState[] = []

    expect(list(state)).toBe(true)
    list(state, (tr) => next.push(state.apply(tr)))

    const made = next.at(-1)

    expect(made === undefined ? null : toMarkdown(made.doc.content)).toBe('- Naslov')
  })

  it('refuse a heading inside a list, which a written list cannot hold', () => {
    expect(heading(at('- Reči', 3))).toBe(false)
  })

  it('refuse a mark inside a block kept as it was written', () => {
    const table = at('| a | b |', 2, 4)

    expect(bold(table)).toBe(false)
    expect(linkable(table)).toBe(false)
    expect(linkable(at('Reči', 1))).toBe(true)
  })
})

/** What a text is after Enter at `from` and then `typed`, which is how a writer meets a number:
 *  an empty item is written as nothing, so a number shows only once something is typed in it. */
function pressed(text: string, from: number, typed: string, into?: number): string | null {
  return pressedIn(at(text, from), typed, into)
}

/** The same, from a state that already holds something typed before the key. */
function pressedIn(state: EditorState, typed: string, into?: number): string | null {
  const next: EditorState[] = []

  if (!splitItem(state, (tr) => next.push(state.apply(tr)))) {
    return null
  }

  const split = next.at(-1) ?? state
  const where = into === undefined ? split : split.apply(split.tr.setSelection(TextSelection.create(split.doc, into)))

  return toMarkdown(where.apply(where.tr.insertText(typed)).doc.content)
}

describe('Enter in an item of a list', () => {
  /* Positions in this text: the third item opens at 19, its words begin at 21 and run to 33. */
  const PLACES = '1. mesto\n2. mesto\n4. do 10. mesto'

  it('makes an item numbered one more than the item above, and not the number that item was written with', () => {
    expect(pressed(PLACES, 33, 'novo')).toBe('1. mesto\n2. mesto\n4. do 10. mesto\n5. novo')
    expect(pressed('1. a\n2. b', 9, 'c')).toBe('1. a\n2. b\n3. c')
    expect(pressed('- a\n- b', 9, 'c')).toBe('- a\n- b\n- c')
  })

  it('numbers the second half of a split item one more than the first, and leaves the items below as they were written', () => {
    expect(pressed(PLACES, 23, '')).toBe('1. mesto\n2. mesto\n4. do\n5. 10. mesto')
    expect(pressed('1. a\n2. bc\n7. d', 9, '')).toBe('1. a\n2. b\n3. c\n7. d')
  })

  it('keeps the number with the words where Enter is pressed at the start of the line, and gives the new item above it the next one', () => {
    /* The cursor stays with the words, so the new item above is entered by going up into it. */
    expect(pressed(PLACES, 21, 'novo', 21)).toBe('1. mesto\n2. mesto\n3. novo\n4. do 10. mesto')
  })

  it('treats an item that is only a blank, or only a line break, before the cursor as the start of the line, as the text that is written does', () => {
    /* The item above is written as nothing when it holds no word (`blockOf`), so the words that are
       left keep the number they were written with: asked of the same thing, not of its size. The
       second item opens at 6 and its words begin at 8. */
    const LIST = '1. a\n4. b\n9. c'
    const blank = (state: EditorState) => state.apply(state.tr.insertText(' '))
    const broken = (state: EditorState) => state.apply(state.tr.replaceSelectionWith(schema.nodes.hard_break.create()))
    const word = (state: EditorState) => state.apply(state.tr.insertText('b '))

    expect(pressedIn(blank(at(LIST, 8)), 'X')).toBe('1. a\n4. Xb\n9. c')
    expect(pressedIn(broken(at(LIST, 8)), 'X')).toBe('1. a\n4. Xb\n9. c')
    /* Where a word does stand before the cursor, the new item counts on from the one above. */
    expect(pressedIn(word(at(LIST, 8)), 'X')).toBe('1. a\n4. b\n5. Xb\n9. c')
  })

  it('splits an item with words selected as one that begins where they were', () => {
    const state = at(PLACES, 21, 24)
    const next: EditorState[] = []

    splitItem(state, (tr) => next.push(state.apply(tr)))

    expect(toMarkdown((next.at(-1) ?? state).doc.content)).toBe('1. mesto\n2. mesto\n4. 10. mesto')
  })

  it('does not split an empty item, which Enter takes out of the list, nor a paragraph', () => {
    const state = at('1. a\n2. b', 9)
    const next: EditorState[] = []

    splitItem(state, (tr) => next.push(state.apply(tr)))

    expect(splitItem(next.at(-1) ?? state)).toBe(false)
    expect(pressed('Reči', 2, '')).toBeNull()
  })

  it('answers whether it can be done without doing it', () => {
    expect(splitItem(at('1. a', 4))).toBe(true)
  })

  it('is the one way an item is made that copies a number: the other ways to join, take out or make one do not', () => {
    const LIST = '1. a\n4. b\n5. c'

    /* Backspace at the start of an item joins it to the item above, which keeps the number it had. */
    expect(after(at(LIST, 8), joinBackward)).toBe('1. ab\n2. c')
    expect(after(at(LIST, 4), joinForward)).toBe('1. ab\n2. c')
    /* The button takes the item out as a paragraph, and makes a bulleted item of a paragraph. */
    expect(after(at('1. a\n4. b', 8), list)).toBe('1. a\n\nb')
    expect(after(at('Reči', 2), list)).toBe('- Reči')
  })
})

describe('a line break', () => {
  it('is a break inside a paragraph', () => {
    expect(after(at('Prvo drugo', 5), lineBreak)).toBe('Prvo\ndrugo')
  })

  it('is a new line inside a block kept as it was written', () => {
    expect(after(at('| a |', 6), lineBreak)).toBe('| a |')
    const state = at('| a |', 6)
    let next = state

    lineBreak(state, (tr) => {
      next = state.apply(tr)
    })

    expect(next.doc.child(0).textContent).toBe('| a |\n')
  })

  it('answers whether it can be made without making it', () => {
    expect(lineBreak(at('Prvo', 2))).toBe(true)
  })
})

describe('a link', () => {
  it('does not lead to an address that reads as one host and opens another (PDL P15, 03.10.2026)', () => {
    /* A floor under the table, since a table that lost its rows would pass every line below it. */
    expect(MISLEADING.length).toBeGreaterThan(20)

    for (const one of MISLEADING) {
      const address = one.typed.startsWith('www.') ? `https://${one.typed}` : one.typed

      expect(linkableAddress(address), `${address} (${one.how})`).toBe(false)
    }

    for (const one of STAYS_A_LINK) {
      const address = one.typed.startsWith('www.') ? `https://${one.typed}` : one.typed

      expect(linkableAddress(address), `${address} (${one.why})`).toBe(true)
    }
  })

  it('leads only where a written page may lead', () => {
    for (const address of ['https://primer.rs', 'http://primer.rs/a', 'mailto:liga@primer.rs', '/pravilnik']) {
      expect(linkableAddress(address), address).toBe(true)
    }

    for (const address of [
      'javascript:alert(1)',
      '//zlo.example',
      '/\\zlo.example',
      'https://',
      'https://primer.rs/a b',
      'https://primer.rs/(a)',
      'primer.rs',
      '',
    ]) {
      expect(linkableAddress(address), address).toBe(false)
    }
  })

  it('is written as its words at the cursor where nothing is selected and no link stands', () => {
    const state = at('Vidi', 5)

    expect(linkIn(state)).toBeUndefined()
    expect(wordsAt(state)).toBe('')
    expect(toMarkdown(state.apply(putLink(state, 'sajt', 'https://primer.rs')).doc.content)).toBe(
      'Vidi[sajt](https://primer.rs)',
    )
  })

  it('is put on the selection, which the field Ispis starts with', () => {
    const state = at('Vidi sajt lige', 6, 10)

    expect(wordsAt(state)).toBe('sajt')
    expect(toMarkdown(state.apply(putLink(state, 'sajt', 'https://primer.rs')).doc.content)).toBe(
      'Vidi [sajt](https://primer.rs) lige',
    )
  })

  it('keeps the marks of words left as they were, each where it stood', () => {
    /* Half of the words bold, so that words put back in their place and words left alone are two
       different texts: put back, the bold would cover all of them or none. */
    const state = at('Vidi **sa**jt lige', 6, 10)

    expect(toMarkdown(state.apply(putLink(state, 'sajt', 'https://primer.rs')).doc.content)).toBe(
      'Vidi [**sa**jt](https://primer.rs) lige',
    )
  })

  it('puts changed words in the place of the selected ones, with the marks they began with', () => {
    const plain = at('Vidi sajt lige', 6, 10)
    const strong = at('Vidi **sajt** lige', 6, 10)

    expect(toMarkdown(plain.apply(putLink(plain, 'portal BTL', 'https://primer.rs')).doc.content)).toBe(
      'Vidi [portal BTL](https://primer.rs) lige',
    )
    expect(toMarkdown(strong.apply(putLink(strong, 'portal', 'https://primer.rs')).doc.content)).toBe(
      'Vidi [**portal**](https://primer.rs) lige',
    )
  })

  it('keeps two paragraphs two where the selection runs over both and its words are left as they were', () => {
    /* The words of the two read as one line („a b"), which is one character shorter than the
       selection they stand over, so words put back would join the paragraphs into one. */
    const state = at('a\n\nb', 1, 5)

    expect(wordsAt(state)).toBe('a b')
    expect(toMarkdown(state.apply(putLink(state, 'a b', 'https://primer.rs')).doc.content)).toBe(
      '[a](https://primer.rs)\n\n[b](https://primer.rs)',
    )
  })

  it('reads a selection over a line break as one line, which is what the field holds', () => {
    expect(wordsAt(at('a\nb', 1, 4))).toBe('a b')
  })

  it('is changed whole where the cursor stands in it with nothing selected, its words and where it leads', () => {
    const state = at('A [prva](https://a.example) b [druga](https://b.example) c', 4)
    const existing = linkIn(state)

    expect(existing?.attrs.href).toBe('https://a.example')
    expect(wordsAt(state)).toBe('prva')
    expect(toMarkdown(state.apply(putLink(state, 'prva', 'https://c.example')).doc.content)).toBe(
      'A [prva](https://c.example) b [druga](https://b.example) c',
    )
    expect(toMarkdown(state.apply(putLink(state, 'prvi sajt', 'https://c.example')).doc.content)).toBe(
      'A [prvi sajt](https://c.example) b [druga](https://b.example) c',
    )
  })

  /* Every place a link stands in, changed by the cursor in it and by its words selected. Of the words written in the box one
     has as many letters as the old one, one more and one fewer: until 24.12.2026 the first left the old words standing. */
  describe.each([
    { where: 'alone in its paragraph', text: '[ovde](/a)', from: 1, now: (words: string) => `[${words}](/b)` },
    { where: 'at the start of a paragraph', text: '[ovde](/a) piše', from: 1, now: (words: string) => `[${words}](/b) piše` },
    { where: 'at the end of a paragraph', text: 'Vidi [ovde](/a)', from: 6, now: (words: string) => `Vidi [${words}](/b)` },
    { where: 'between two words', text: 'Vidi [ovde](/a) sve', from: 6, now: (words: string) => `Vidi [${words}](/b) sve` },
    { where: 'in an item of a list', text: '- [ovde](/a)\n- dva', from: 3, now: (words: string) => `- [${words}](/b)\n- dva` },
    { where: 'bold as a whole', text: 'Vidi [**ovde**](/a) sve', from: 6, now: (words: string) => `Vidi [**${words}**](/b) sve` },
    { where: 'bold at its end', text: 'Vidi [ov**de**](/a) sve', from: 6, now: (words: string) => `Vidi [${words}](/b) sve` },
    { where: 'bold at its start', text: 'Vidi [**ov**de](/a) sve', from: 6, now: (words: string) => `Vidi [**${words}**](/b) sve` },
  ])('$where', ({ text, from, now }) => {
    it.each(['tamo', 'na strani', 'tu'])('takes the words written in the box, „%s"', (words) => {
      for (const state of [at(text, from, from + 4), at(text, from + 2)]) {
        expect(wordsAt(state)).toBe('ovde')
        expect(toMarkdown(state.apply(putLink(state, words, '/b')).doc.content)).toBe(now(words))
      }
    })

    it('leads elsewhere with its words and their marks as they were, where the words stay', () => {
      for (const state of [at(text, from, from + 4), at(text, from + 2)]) {
        expect(toMarkdown(state.apply(putLink(state, 'ovde', '/b')).doc.content)).toBe(text.replace('/a', '/b'))
      }
    })
  })

  it('takes other words over a line break too, as many letters as the break and the words had', () => {
    const state = at('a\nb', 1, 4)

    expect(toMarkdown(state.apply(putLink(state, 'c d', '/b')).doc.content)).toBe('[c d](/b)')
  })

  /* What the box hands back is `wordsAt` where the writer changed no word: it takes the blanks off the ends, so the words it
     is asked for have none (review of PR 991, V1). */
  it.each([
    { what: 'the blank behind, as a double click selects it on Windows', text: 'Prijava je ovde do petka', from: 12, to: 17, now: 'Prijava je [ovde](/b) do petka' },
    { what: 'the blank before', text: 'Prijava je ovde do petka', from: 11, to: 16, now: 'Prijava je [ovde](/b) do petka' },
    { what: 'a blank and a tab on both sides', text: 'je \tovde\u00a0 do', from: 3, to: 11, now: 'je \t[ovde](/b)\u00a0 do' },
    { what: 'the line break behind', text: 'ovde\ndo', from: 1, to: 6, now: '[ovde](/b)\ndo' },
    { what: 'the line break before', text: 'je\novde', from: 3, to: 8, now: 'je\n[ovde](/b)' },
    { what: 'the end of the paragraph and the one under it', text: 'ovde\n\ndo', from: 1, to: 7, now: '[ovde](/b)\n\ndo' },
    { what: 'a blank inside, between two words', text: 'je baš  ovde do', from: 4, to: 14, now: 'je [baš  ovde](/b) do' },
    { what: 'half of the word bold', text: 'je **ov**de do', from: 4, to: 9, now: 'je [**ov**de](/b) do' },
    { what: 'a link and the blank behind it', text: '[ovde](/a) do', from: 1, to: 6, now: '[ovde](/b) do' },
    { what: 'a link written with a blank at its end', text: '[ovde ](/a)sve', from: 1, to: 6, now: '[ovde](/b) sve' },
    { what: 'the cursor in that one', text: '[ovde ](/a)sve', from: 3, to: 3, now: '[ovde](/b) sve' },
  ])('leaves the words and the blanks nobody changed as they stood: $what', ({ text, from, to, now }) => {
    const state = at(text, from, to)
    const next = state.apply(putLink(state, wordsAt(state), '/b'))

    expect(wordsAt(state)).toBe(wordsAt(state).trim())
    expect(next.doc.textContent).toBe(state.doc.textContent)
    expect(toMarkdown(next.doc.content)).toBe(now)
    expect(fromMarkdown(now).eq(next.doc)).toBe(true)
  })

  it.each([
    { what: 'one word of two', words: 'baš tu', now: 'je [**baš** tu](/b) do' },
    { what: 'the first one, bold', words: 'eto ovde', now: 'je [**eto** ovde](/b) do' },
    { what: 'one more behind', words: 'baš ovde sada', now: 'je [**baš** ovde sada](/b) do' },
    { what: 'one more before', words: 'da baš ovde', now: 'je [da **baš** ovde](/b) do' },
    { what: 'one more between', words: 'baš i ovde', now: 'je [**baš** i ovde](/b) do' },
    { what: 'the second one gone', words: 'baš', now: 'je [**baš**](/b) do' },
    { what: 'the first one gone', words: 'ovde', now: 'je [ovde](/b) do' },
    { what: 'a word that begins as the one that was', words: 'bašta ovde', now: 'je [**bašta** ovde](/b) do' },
    { what: 'a word that ends as the first one', words: 'dobaš ovde', now: 'je [**dobaš** ovde](/b) do' },
    { what: 'a word that ends as the one that was', words: 'baš negde', now: 'je [**baš** negde](/b) do' },
    { what: 'every one', words: 'na strani', now: 'je [**na strani**](/b) do' },
  ])('changes only the words that were changed in the box: $what', ({ words, now }) => {
    const state = at('je **baš** ovde do', 4, 13)

    expect(wordsAt(state)).toBe('baš ovde')
    expect(toMarkdown(state.apply(putLink(state, words, '/b')).doc.content)).toBe(now)
  })

  it('writes a word whole, in one look, where a part of the old one is left', () => {
    const state = at('je do**baš** ovde', 4, 14)

    expect(wordsAt(state)).toBe('dobaš ovde')
    expect(toMarkdown(state.apply(putLink(state, 'baš ovde', '/b')).doc.content)).toBe('je [baš ovde](/b)')
  })

  it('keeps the line breaks between the words that stayed', () => {
    const all = everything('prva\ndruga\ntreća')

    expect(wordsAt(all)).toBe('prva druga treća')
    expect(wordsHeld(all)).toBe(false)
    expect(toMarkdown(all.apply(putLink(all, 'prva nova treća', '/b')).doc.content)).toBe('[prva](/b)\n[nova](/b)\n[treća](/b)')
  })

  /* One undo takes the link and leaves the letter typed before it (review of PR 995, N2). The history parts the two by
     itself here; the case below is the one where only `ownStep` does. */
  it('is taken back alone where the words stand in more than one block, and not with the letter typed before it', () => {
    const start = at('prva\n\ndruga', 5)
    const typed = start.apply(start.tr.insertText('X'))
    const chosen = typed.apply(typed.tr.setSelection(new AllSelection(typed.doc)))
    const linked = chosen.apply(putLink(chosen, wordsAt(chosen), '/b'))
    let back = linked

    undo(linked, (tr) => {
      back = linked.apply(tr)
    })
    expect(toMarkdown(linked.doc.content)).toBe('[prvaX](/b)\n\n[druga](/b)')
    expect(toMarkdown(back.doc.content)).toBe('prvaX\n\ndruga')
  })

  /* A keyboard of a telephone composes its words, and the history joins changes of one composition without asking what
     touches what or when: the link carries no number of its own, so the word composed after it, under the number of the
     word before it, took the link back with it (review of PR 999, S1). */
  it('is left standing when the word composed after it is taken back, under the number of the word composed before it', () => {
    const composed = (state: EditorState, words: string) => state.apply(state.tr.insertText(words).setMeta('composition', 1))
    const typed = composed(at('prva\n\ndruga', 5), 'X')
    const chosen = typed.apply(typed.tr.setSelection(new AllSelection(typed.doc)))
    const linked = chosen.apply(putLink(chosen, wordsAt(chosen), '/b'))
    const more = composed(linked.apply(linked.tr.setSelection(TextSelection.atEnd(linked.doc))), 'Y')
    let back = more

    undo(more, (tr) => {
      back = more.apply(tr)
    })
    expect(toMarkdown(more.doc.content)).not.toBe(toMarkdown(linked.doc.content))
    expect(toMarkdown(back.doc.content)).toBe('[prvaX](/b)\n\n[druga](/b)')
  })

  /* A word added, with every old one left: the ends that stayed the same are counted once and not twice (review of PR 993,
     N3). Undone, it is what it was. */
  it('takes back a word that was added, and nothing of the ones beside it', () => {
    for (const [text, words] of [
      ['ovde ovde', 'ovde ovde ovde'],
      ['Pre **Posle**', 'Pre novo Posle'],
      ['do do do', 'do do do do'],
      ['a b', 'a b a b'],
    ] as const) {
      const all = everything(text)
      const next = all.apply(putLink(all, words, '/b'))
      let back = next

      expect(next.doc.textContent).toBe(words)
      undo(next, (tr) => {
        back = next.apply(tr)
      })
      expect(back.doc.eq(all.doc), text).toBe(true)
    }
  })

  /* Review of PR 993, S1 and N2: the words of more than one block are one line in the box, which cannot say which of them
     belong where. */
  it.each([
    { what: 'two paragraphs', text: 'prva\n\ndruga', words: 'prva druga', held: true, now: '[prva](/b)\n\n[druga](/b)' },
    { what: 'a heading and items', text: '## Naslov\n\n- a\n- b', words: 'Naslov a b', held: true, now: '## [Naslov](/b)\n\n- [a](/b)\n- [b](/b)' },
    { what: 'words around a table', text: `Pre\n\n${TABLE}\n\nPosle`, words: 'Pre Posle', held: true, now: `[Pre](/b)\n\n${TABLE}\n\n[Posle](/b)` },
    { what: 'words before a table', text: `Pre\n\n${TABLE}`, words: 'Pre', held: false, now: `[Pre](/b)\n\n${TABLE}` },
    { what: 'words behind a table', text: `${TABLE}\n\nPosle`, words: 'Posle', held: false, now: `${TABLE}\n\n[Posle](/b)` },
    { what: 'words before the place of a drawing', text: 'Pre\n\n[[gallery]]', words: 'Pre', held: false, now: '[Pre](/b)\n\n[[gallery]]' },
    { what: 'words and a line across', text: 'Pre\n\n---\n\nPosle', words: 'Pre Posle', held: true, now: '[Pre](/b)\n\n---\n\n[Posle](/b)' },
    { what: 'links and blanks that lead elsewhere', text: '[a ](/a)\n\n[ ](/a)b[ c ](/c)d', words: 'a b c d', held: true, now: '[a](/b) \n\n [b c d](/b)' },
  ])('is put on the words of every block as they are, and only one block can be written over: $what', ({ text, words, held, now }) => {
    for (const can of [{ tables: false, drawing: false }, { tables: true, drawing: true }]) {
      const all = everything(text, can)
      const next = all.apply(putLink(all, words, '/b'))

      expect(wordsAt(all)).toBe(words)
      expect(wordsHeld(all)).toBe(held)
      expect(toMarkdown(next.doc.content)).toBe(toMarkdown(fromMarkdown(now, can).content))
      expect(next.doc.textContent).toBe(all.doc.textContent)
      /* Asked for again it is no change, with a block that can hold no link among them too (N1). */
      expect(putLink(next, words, '/b').steps).toEqual([])
      expect(putLink(next, words, '/c').steps).not.toEqual([])
    }
  })

  it('is a change where one block leads there and another does not, whichever comes first', () => {
    for (const text of ['[a](/b)\n\nc', 'a\n\n[c](/b)']) {
      const all = everything(text)

      expect(toMarkdown(all.apply(putLink(all, 'a c', '/b')).doc.content)).toBe('[a](/b)\n\n[c](/b)')
    }
  })

  it('changes a word beside a table or a drawing, and never the block', () => {
    for (const block of [TABLE, '[[gallery]]', '---']) {
      for (const can of [{ tables: false, drawing: false }, { tables: true, drawing: true }]) {
        const before = everything(`Pre\n\n${block}`, can)
        const behind = everything(`${block}\n\nPosle`, can)

        expect(toMarkdown(before.apply(putLink(before, 'Pre NOVO', '/b')).doc.content)).toBe(`[Pre NOVO](/b)\n\n${block}`)
        expect(toMarkdown(behind.apply(putLink(behind, 'NOVO Posle', '/b')).doc.content)).toBe(`${block}\n\n[NOVO Posle](/b)`)
      }
    }
  })

  it('goes into an empty paragraph and never into the table under it, where all that is selected is blank', () => {
    const doc = schema.nodes.doc.create(null, [schema.nodes.paragraph.create(), schema.nodes.kept.create(null, schema.text(TABLE))])
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, 1, 3) })

    expect(linkable(state)).toBe(true)
    expect(wordsAt(state)).toBe('')
    expect(wordsHeld(state)).toBe(false)
    expect(toMarkdown(state.apply(putLink(state, 'x', '/b')).doc.content)).toBe(`[x](/b)\n\n${TABLE}`)
  })

  it('takes every link of the selection with it, down to the blank one of them ends with', () => {
    const state = at('[ovde](/a) i [tamo ](/b)do', 1, 13)

    expect(wordsAt(state)).toBe('ovde i tamo')
    expect(toMarkdown(state.apply(putLink(state, 'ovde i tamo', '/c')).doc.content)).toBe('[ovde i tamo](/c) do')
  })

  it('is written behind a blank where only that is selected, and in the place of a link of nothing else', () => {
    const blank = at('a b', 2, 3)
    const link = at('a[  ](/a)b', 3)

    expect(wordsAt(blank)).toBe('')
    expect(toMarkdown(blank.apply(putLink(blank, 'x', '/b')).doc.content)).toBe('a [x](/b)b')
    expect(wordsAt(link)).toBe('')
    expect(toMarkdown(link.apply(putLink(link, 'x', '/b')).doc.content)).toBe('a  [x](/b)b')
  })

  it('is no change where neither the words nor the address was changed, and there is nothing to undo', () => {
    for (const state of [at('Vidi [**ov**de](/a) sve', 8), at('Vidi [ovde](/a) sve', 6, 11), at('Vidi [ovde ](/a)sve', 6, 11)]) {
      expect(putLink(state, wordsAt(state), '/a').steps).toEqual([])
      expect(putLink(state, wordsAt(state), '/b').steps).not.toEqual([])
      expect(state.apply(putLink(state, 'tamo', '/a')).doc.textContent).toBe(state.doc.textContent.replace('ovde', 'tamo'))
    }

    /* Half of what is selected leads there: that is a change. */
    for (const half of [at('[ov](/a)de', 1, 5), at('ov[de](/a)', 1, 5)]) {
      expect(toMarkdown(half.apply(putLink(half, 'ovde', '/a')).doc.content)).toBe('[ovde](/a)')
    }
  })

  it('is, of two that stand one against the other, the one the cursor is in', () => {
    const text = '[ovde](/a)[tamo](/b)'

    for (const [cursor, words, now] of [
      [3, 'ovde', '[ovde](/c)[tamo](/b)'],
      [7, 'tamo', '[ovde](/a)[tamo](/c)'],
    ] as const) {
      const state = at(text, cursor)

      expect(wordsAt(state)).toBe(words)
      expect(toMarkdown(state.apply(putLink(state, words, '/c')).doc.content)).toBe(now)
    }
  })

  /* Over texts nobody would write and anything selected in them: whatever is outside the words that were changed is, letter
     for letter, what it was, with its look; and so are the blocks and the line breaks. */
  it('never changes a letter, a blank or the look of a word outside the words that were changed', () => {
    const letters = (state: EditorState, blanks: boolean) => {
      const said: string[] = []

      state.doc.descendants((node) => {
        const look = node.marks.filter((mark) => mark.type !== schema.marks.link).map((mark) => mark.type.name).join()

        if (!node.isText) {
          said.push(...(blanks ? [node.type.name] : []))
          return
        }

        said.push(...node.textContent.split('').filter((one) => blanks || one.trim() !== '').map((one) => `${one}${look}`))
      })

      return said
    }
    /** The words that lead to the new address, block by block, and never a blank at an end of them or a word nothing can lead from. */
    const linked = (state: EditorState) => {
      const said: string[] = []

      state.doc.descendants((block) => {
        let words = ''

        block.forEach((node) => {
          words += node.marks.some((mark) => mark.attrs.href === '/nova') ? node.textContent || ' ' : ''
        })
        said.push(...(words === '' ? [] : [words]))
      })

      return said.join(' ')
    }
    const undone = (state: EditorState) => {
      let back = state

      undo(state, (tr) => {
        back = state.apply(tr)
      })

      return back
    }
    const random = seeded(991)
    let asked = 0
    let held = 0
    let beside = 0
    let changed = 0

    for (let turn = 0; turn < 4000; turn += 1) {
      const start = stateFor(randomText(random), () => undefined, { tables: turn % 2 === 0, drawing: turn % 4 < 2 })
      const place = () => start.doc.resolve(Math.floor(random() * (start.doc.content.size + 1)))
      const state = start.apply(start.tr.setSelection(TextSelection.between(place(), place())))
      const words = wordsAt(state)

      if (!linkable(state) || words === '') {
        continue
      }

      asked += 1

      const same = state.apply(putLink(state, words, '/nova'))

      expect(letters(same, true), `${toMarkdown(state.doc.content)} | ${words}`).toEqual(letters(state, true))
      expect(putLink(same, words, '/nova').steps, `${toMarkdown(state.doc.content)} | ${words}`).toEqual([])

      expect(linked(same), `${toMarkdown(state.doc.content)} | ${words}`).toBe(words)
      expect(undone(same).doc.eq(state.doc), `${toMarkdown(state.doc.content)} | ${words}`).toBe(true)

      /* In more than one block the box does not let a word be changed. */
      if (wordsHeld(state)) {
        held += 1
        continue
      }

      state.doc.nodesBetween(state.selection.from, state.selection.to, (block) => {
        beside += [schema.nodes.kept, schema.nodes.table, schema.nodes.drawing].includes(block.type) ? 1 : 0
      })

      const each = words.split(/(\s+)/)
      const one = 2 * Math.floor(random() * ((each.length + 1) / 2))
      const other = state.apply(putLink(state, each.with(one, 'NOVA').join(''), '/nova'))
      const was = letters(state, false)
      const now = letters(other, false)
      const from = now.findIndex((letter, index) => letter !== was[index])
      const word = itemAt(each, one)

      if (word.startsWith('N') || word.endsWith('A')) {
        continue
      }

      changed += 1
      expect(now.slice(from, from + 4).map((letter) => letter.charAt(0)).join('')).toBe('NOVA')
      expect(now.toSpliced(from, 4), `${toMarkdown(state.doc.content)} | ${words}`).toEqual(was.toSpliced(from, word.length))
      expect(other.doc.childCount).toBe(state.doc.childCount)
      expect(undone(other).doc.eq(state.doc), `${toMarkdown(state.doc.content)} | ${words}`).toBe(true)
    }

    expect(asked).toBeGreaterThan(2500)
    expect(held).toBeGreaterThan(1000)
    /* One block of words that can be changed, with a table, a line across or the place of a drawing in the selection. */
    expect(beside).toBeGreaterThan(300)
    expect(changed).toBeGreaterThan(1000)
  }, SLOW)

  it('is found in a selection that begins before it', () => {
    const state = at('A [prva](https://a.example) b', 1, 5)

    expect(linkIn(state)?.attrs.href).toBe('https://a.example')
  })

  it('is taken off the words around the cursor, or off the selection', () => {
    const inside = at('A [prva](https://a.example) b', 4)
    const selected = at('A [prva](https://a.example) b', 1, 7)

    expect(toMarkdown(inside.apply(removeLink(inside, schema.marks.link.create({ href: 'https://a.example' }))).doc.content)).toBe(
      'A prva b',
    )
    expect(toMarkdown(selected.apply(removeLink(selected, schema.marks.link.create({ href: 'https://a.example' }))).doc.content)).toBe(
      'A prva b',
    )
  })

  it('around the cursor is the run of words that carries it, and nothing where none does', () => {
    const state = at('[a **b**](https://x.example) c', 2)
    const link = schema.marks.link.create({ href: 'https://x.example' })

    /* Words of one link that carry different marks are two pieces, and still one link. */
    expect(aroundCursor(state, link)).toEqual({ from: 1, to: 4 })
    expect(aroundCursor(at('Reči', 2), link)).toEqual({ from: 2, to: 2 })
  })
})

/* The owner, 17.10.2026 (PDL „Ispravke sa ekrana 17.10.2026"): „https:// ne treba uopšte da
   popunjavam nego da se podrazumeva (dakle ti ga dodaj automatski)", and a mailbox typed into the
   field Link is a link to write to it. */
describe('where a link made in the box leads, for what was typed into its field Link', () => {
  it.each([
    ['runtrace.net', 'https://runtrace.net'],
    ['www.runtrace.net', 'https://www.runtrace.net'],
    ['  runtrace.net/lige?sezona=2027  ', 'https://runtrace.net/lige?sezona=2027'],
    ['runtrace.net:8080/x', 'https://runtrace.net:8080/x'],
    ['https://runtrace.net', 'https://runtrace.net'],
    ['http://runtrace.net/a', 'http://runtrace.net/a'],
    ['info@runtrace.net', 'mailto:info@runtrace.net'],
    ['Ime.Prezime+liga@mail.runtrace.net', 'mailto:Ime.Prezime+liga@mail.runtrace.net'],
    ['mailto:info@runtrace.net', 'mailto:info@runtrace.net'],
    ['/sr/statut', '/sr/statut'],
    /* A mailbox whose name looks like a host is a mailbox: what a press does is open a letter to it,
       with the whole of it in the field „To", which is no site opened under another's name. The
       boundary is written as a case so that moving it is a decision. */
    ['runtrace.net@zlo.example', 'mailto:runtrace.net@zlo.example'],
  ])('leads %s to %s', (typed, href) => {
    expect(hrefFor(typed)).toBe(href)
  })

  it.each([
    '',
    '   ',
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'www.runtrace.net@zlo.example',
    'https://runtrace.net@zlo.example',
    'runtrace',
    'info@runtrace',
    'info@rüntrace.net',
    'ime@primer.rs?subject=x',
    'mailto:ime@primer',
    'mailto:ime@primer.rs?subject=x',
    'mailto:www.runtrace.net@zlo.example',
    '//zlo.example',
    'runtrace .net',
    '.runtrace.net',
    'runtrace.',
  ])('leads %j nowhere, and the box says so', (typed) => {
    expect(hrefFor(typed)).toBeUndefined()
  })

  it('leads nowhere for an address that reads as one host and opens another, typed with or without its scheme', () => {
    expect(MISLEADING.length).toBeGreaterThan(20)

    for (const one of MISLEADING) {
      expect(hrefFor(one.typed), `${one.typed} (${one.how})`).toBeUndefined()
    }
  })

  it('leads every address that opens what it says where it says, the ones typed with www. under https', () => {
    for (const one of STAYS_A_LINK) {
      expect(hrefFor(one.typed), `${one.typed} (${one.why})`).toBe(hrefOf(one.typed))
    }
  })
})

describe('a paste', () => {
  it('is read as a written text, so a copied text comes back with its shape', () => {
    const state = at('Pre', 4)
    const { tr, dropped } = paste(state, '**jako** i _koso_', undefined)

    expect(dropped).toBe(0)
    expect(toMarkdown(state.apply(tr).doc.content)).toBe('Pre**jako** i _koso_')
  })

  it('goes in whole where it fits', () => {
    const state = at('Pre', 4, 4, 20)
    const { tr, dropped } = paste(state, 'dvanaest zn', 20)

    expect(dropped).toBe(0)
    expect(toMarkdown(state.apply(tr).doc.content)).toBe('Predvanaest zn')
  })

  it('is cut where the limit is, and says how much of it did not fit', () => {
    const state = at('Pre', 4, 4, 10)
    const { tr, dropped } = paste(state, 'abcdefghij', 10)

    expect(toMarkdown(state.apply(tr).doc.content)).toBe('Preabcdefg')
    expect(dropped).toBe(3)
  })

  it('is refused whole where there is no room at all', () => {
    const state = at('Pun', 4, 4, 3)
    const { tr, dropped } = paste(state, 'x', 3)

    expect(tr.docChanged).toBe(false)
    expect(dropped).toBe(1)
  })
})

describe('the limit', () => {
  it('is asked of the Markdown, which is what the server counts', () => {
    expect(sizeOf(at('**jako**', 1))).toBe(8)
  })

  it('refuses a change that makes the text longer than the field takes', () => {
    const state = at('Četiri', 7, 7, 6)
    const longer = state.tr.insertText('!')

    expect(fits(longer, state, 6)).toBe(false)
    expect(state.apply(longer).doc.textContent).toBe('Četiri')
  })

  it('lets through a change that does not make it longer, even over the limit', () => {
    const over = at('Predugačko', 3, 3, 4)
    const shorter = over.tr.delete(1, 3)

    expect(fits(shorter, over, 4)).toBe(true)
    expect(over.apply(shorter).doc.textContent).toBe('edugačko')
  })

  it('lets through a change where the field names none, and anything that changes nothing', () => {
    const state = at('Reči', 1)

    expect(fits(state.tr.insertText('x'.repeat(10000)), state, undefined)).toBe(true)
    expect(fits(state.tr, state, 0)).toBe(true)
  })
})
