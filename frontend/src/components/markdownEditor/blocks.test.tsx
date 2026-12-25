import { act, fireEvent, screen, within } from '@testing-library/react'
import axe from 'axe-core'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FormRenderer } from '../../forms/FormRenderer'
import { dogadjaj, liga } from '../../forms/definitions'
import { at, must } from '../../test/at'
import { renderWithI18n } from '../../test/render'
import { setupUser } from '../../test/user'
import serbianPages from '../../test/mock/pages.json'
import { SLOW } from '../../test/slow'
import { TextEditor } from '../TextEditor'
import MarkdownEditor from './MarkdownEditor'
import englishPages from './pagesInEnglish.json'
import type { EditorProps } from './props'

/* A table and the place of a drawing on a screen: what a writer meets, presses and types. What is
   done to a text is held without a screen (`table.test.ts`, `tableText.test.ts`, `untouched.test.ts`); here, that the
   screen does it, says it, and can be used with no pointer. */

const TABLE = '| Ime | Cena |\n|---|---|\n| prvi | 10 |\n| drugi | 20 |'
const OTHER = '| Klub |\n|---|\n| Treći |'

function draw(props: Partial<EditorProps> = {}, locale: 'sr' | 'en' = 'sr') {
  const onChange = vi.fn<(text: string) => void>()
  const onLeave = vi.fn<(text: string) => void>()
  const drawn = renderWithI18n(
    <>
      <MarkdownEditor
        id="opis"
        value=""
        maxLength={2000}
        leftId="opis-left"
        label="Opis"
        tables
        onChange={onChange}
        onLeave={onLeave}
        {...props}
      />
      <button type="button">Posle</button>
    </>,
    locale,
  )

  return { ...drawn, onChange, onLeave }
}

const box = (name = 'Opis') => screen.getByRole('textbox', { name })
const button = (name: string) => screen.getByRole('button', { name })
const last = (spy: { mock: { calls: string[][] } }) => spy.mock.calls.at(-1)?.[0]
const sheet = (name = 'Tabela u tekstu') => screen.getByRole('dialog', { name })
const noSheet = () => expect(screen.queryByRole('dialog')).toBeNull()
const cell = (row: number, column: number) => screen.getByRole('textbox', { name: `Red ${row}, kolona ${column}` })
/** The words of every field of the window, row by row. */
const fields = () => within(sheet()).getAllByRole('textbox').map((one) => (one instanceof HTMLTextAreaElement ? one.value : ''))
const drawing = () => screen.getByRole('group', { name: /^Ovde portal prikazuje/ })

/** The cursor put after `words`, and over them where it is asked, the way a browser tells the editor
 *  of it (`MarkdownEditor.test.tsx`). `to` is the words the selection ends after. */
function put(words: string, to: string | null = null, where = box()): void {
  const find = (one: string) => {
    const walker = document.createTreeWalker(where, NodeFilter.SHOW_TEXT)
    let found = walker.nextNode()

    while (found !== null && found.textContent !== one) {
      found = walker.nextNode()
    }

    if (found === null) {
      throw new Error(`no words ${one}`)
    }

    return found
  }
  const range = document.createRange()

  range.setStart(find(words), to === null ? words.length : 0)
  range.setEnd(find(to ?? words), (to ?? words).length)

  act(() => {
    where.focus()
    document.getSelection()?.removeAllRanges()
    document.getSelection()?.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
}

/** Every way of changing a text the specification of these events names (Input Events Level 2), and the three
 *  more of Safari's: what is left to the browser would be done by it to the paragraph beside the block. */
const names = (stem: string, ends: string) => ends.split(' ').map((end) => `${stem}${end}`)
const WRITTEN = names('insert', 'Text ReplacementText FromYank')
const DELETED = names('delete', 'WordBackward WordForward SoftLineBackward SoftLineForward EntireSoftLine HardLineBackward HardLineForward ByDrag ByCut Content ContentBackward ContentForward ByComposition CompositionText')
const NOTHING = [
  ...names('insert', 'OrderedList UnorderedList HorizontalRule FromDrop FromPaste FromPasteAsQuotation Transpose Link FromComposition'),
  ...names('history', 'Undo Redo'),
  ...names('format', 'Underline StrikeThrough Superscript Subscript JustifyFull JustifyCenter JustifyRight JustifyLeft Indent Outdent Remove SetBlockTextDirection SetInlineTextDirection BackColor FontColor FontName'),
]

/** What the page holds as selected once `one` has the focus and all that hears of it has. Asked then, since jsdom puts the
 *  selection into whatever is given the focus, a moment later, which no browser does. */
function selectedOn(one: HTMLElement): { ranges: number; words: string } {
  const seen = { ranges: -1, words: '' }
  const look = () => {
    const selected = document.getSelection()

    seen.ranges = selected?.rangeCount ?? -1
    seen.words = String(selected)
  }

  document.addEventListener('focusin', look, { once: true })
  act(() => one.focus())

  return seen
}

/** What a keyboard that puts a word together writes in a field: the words, and that it is not done. */
function setValue(field: HTMLElement, value: string, isComposing: boolean): void {
  const own = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')

  act(() => {
    own?.set?.call(field, value)
    field.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing }))
  })
}

describe('a table in the editor', () => {
  it('is a table where the screen asks for one, and the lines it is written in where it does not', () => {
    const { unmount } = draw({ value: TABLE })

    expect(within(box()).getAllByRole('columnheader').map((one) => one.textContent)).toEqual(['Ime', 'Cena'])
    expect(within(box()).getAllByRole('cell').map((one) => one.textContent)).toEqual(['prvi', '10', 'drugi', '20'])

    unmount()
    draw({ value: TABLE, tables: undefined })

    expect(within(box()).queryByRole('table')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Tabela' })).toBeNull()
    expect(box()).toHaveTextContent('| prvi | 10 |')
    expect(screen.queryByRole('button', { name: 'Izmeni tabelu' })).toBeNull()
  })

  it('is made by the button, in a window that opens empty with the cursor in the first field', async () => {
    const user = setupUser()
    const { onChange, onLeave } = draw({ value: 'Reči' })

    put('Reči')

    expect(button('Tabela')).toHaveAttribute('title', 'Tabela')
    expect(button('Tabela')).toHaveAttribute('aria-haspopup', 'dialog')

    await user.click(button('Tabela'))

    expect(sheet()).toBeVisible()
    expect(fields()).toEqual(['', '', '', '', '', ''])
    expect(cell(1, 1)).toHaveFocus()
    expect(within(sheet()).queryByRole('button', { name: 'Obriši tabelu' })).toBeNull()

    await user.keyboard('Glava')
    await user.click(button('Upiši u tekst'))

    noSheet()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(last(onChange)).toBe('Reči\n\n| Glava | |\n|---|---|\n| | |\n| | |')
    /* The cursor is in the text again, as after every button of the row, and nobody left the editor on the way. */
    expect(box()).toHaveFocus()
    expect(onLeave).not.toHaveBeenCalled()
  })

  it('opens its window by its button, by a press on a cell and by Enter, with the words it holds', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n${TABLE}` })

    expect(button('Izmeni tabelu')).toHaveAttribute('aria-haspopup', 'dialog')

    await user.click(button('Izmeni tabelu'))

    expect(fields()).toEqual(['Ime', 'Cena', 'prvi', '10', 'drugi', '20'])
    /* From the button there is no cell it was pressed for, so the window is read from its heading. */
    expect(sheet().contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBeInstanceOf(HTMLTextAreaElement)

    await user.click(button('Otkaži'))

    noSheet()
    /* The cursor is in the text and on that table, so what is typed next goes after it, whichever way it was opened. */
    expect(box()).toHaveFocus()
    expect(within(box()).getByRole('table').closest('.ProseMirror-selectednode')).not.toBeNull()

    await user.click(within(box()).getByRole('cell', { name: '10' }))

    expect(cell(2, 2)).toHaveFocus()

    await user.keyboard('{Escape}')
    await user.click(within(box()).getByRole('columnheader', { name: 'Cena' }))

    expect(cell(1, 2)).toHaveFocus()

    await user.keyboard('{Escape}')

    put('Pre')
    /* The second line of the words beside the table is the table itself. */
    await user.keyboard('{Delete}{Enter}')

    expect(fields()).toEqual(['Ime', 'Cena', 'prvi', '10', 'drugi', '20'])

    await user.keyboard('{Escape}')

    noSheet()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('opens by Enter the one that is selected, and what is written goes in that one', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `${OTHER}\n\nReč\n\n${TABLE}` })

    put('Reč')
    await user.keyboard('{Delete}{Enter}')

    expect(fields()).toEqual(['Ime', 'Cena', 'prvi', '10', 'drugi', '20'])
    /* A field takes no more than the whole text may hold. */
    expect(cell(1, 1)).toHaveAttribute('maxlength', '2000')

    await user.type(cell(1, 1), 'na')
    await user.click(button('Upiši u tekst'))

    expect(last(onChange)).toBe(`${OTHER}\n\nReč\n\n${TABLE.replace('Ime', 'Imena')}`)
  })

  it('takes other words of a link in a cell, as many letters as the old ones had', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: '| Gde |\n|---|\n| [ovde](/a) |' })

    await user.click(within(box()).getByRole('cell', { name: 'ovde' }))
    await user.keyboard('{Control>}a{/Control}[[tamo](/a)')
    await user.click(button('Upiši u tekst'))

    expect(last(onChange)).toBe('| Gde |\n|---|\n| [tamo](/a) |')
    expect(within(box()).getByRole('cell', { name: 'tamo' })).toBeVisible()
  })

  it('opens at the row that was pressed where the table has no head to draw, and with no field beside the cells', async () => {
    const user = setupUser()

    draw({ value: '| | |\n|---|---|\n| a | b |\n| c | d |' })

    await user.click(within(box()).getByRole('cell', { name: 'd' }))

    expect(cell(3, 2)).toHaveFocus()

    await user.keyboard('{Escape}')
    fireEvent.click(within(box()).getByRole('table'))

    expect(document.activeElement).not.toBeInstanceOf(HTMLTextAreaElement)
  })

  it('changes where it stands, in the one place that was changed, and draws it at once', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n|Ime|  Cena |\n|:--|---|\n|prvi| 10 |\n\nPosle` })

    await user.click(within(box()).getByRole('cell', { name: '10' }))
    await user.keyboard('{Control>}a{/Control}**12** [[ovde](/clanarina)')
    await user.click(button('Upiši u tekst'))

    expect(last(onChange)).toBe('Pre\n\n|Ime|  Cena |\n|:--|---|\n|prvi| **12** [ovde](/clanarina) |\n\nPosle')

    const written = within(box()).getByRole('cell', { name: '12 ovde' })

    expect(written.querySelector('strong')).toHaveTextContent('12')
    /* Drawn as a link and not one: a press on it opens the window. */
    expect(written.querySelector('a')).not.toHaveAttribute('href')

    await user.click(within(written).getByText('ovde'))

    expect(cell(2, 2)).toHaveFocus()
  })

  it('takes a bar as a slash and a line break as a blank, seen at once, with the cursor where it was', async () => {
    const user = setupUser()

    draw({ value: TABLE })
    await user.click(within(box()).getByRole('cell', { name: 'drugi' }))
    await user.keyboard('{Home}a|b')

    expect(cell(3, 1)).toHaveValue('a/bdrugi')

    await user.paste('x\ny|')

    expect(cell(3, 1)).toHaveValue('a/bx y/drugi')

    await user.keyboard('Z')

    expect(cell(3, 1)).toHaveValue('a/bx y/Zdrugi')

    await user.keyboard('{Home}[[v](/a|b)')

    expect(cell(3, 1)).toHaveValue('[v](/a%7Cb)a/bx y/Zdrugi')
  })

  it('lets a keyboard that puts a word together finish it before the bar is changed', () => {
    draw({ value: TABLE })
    fireEvent.click(within(box()).getByRole('cell', { name: 'prvi' }))

    const field = cell(2, 1)

    fireEvent(field, new CompositionEvent('compositionstart', { bubbles: true }))
    setValue(field, 'a|', true)

    expect(field).toHaveValue('a|')

    fireEvent.compositionEnd(field)

    expect(field).toHaveValue('a/')

    /* Enter that only accepts a word goes nowhere. */
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true })

    expect(field).toHaveFocus()
  })

  it('is walked with the keyboard alone: Tab through the fields, Enter down a column, and round the window', async () => {
    const user = setupUser()

    draw({ value: TABLE })
    await user.click(within(box()).getByRole('columnheader', { name: 'Ime' }))
    await user.tab()

    expect(button('Obriši kolonu 2')).toHaveFocus()

    await user.tab()

    expect(cell(1, 2)).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(cell(2, 2)).toHaveFocus()

    await user.keyboard('{Enter}{Enter}')

    /* Under the last there is none, and Enter makes no second line in it. */
    expect(cell(3, 2)).toHaveFocus()
    expect(cell(3, 2)).toHaveValue('20')

    /* The ring of the window: off the first thing in it backwards is its last button, and back. */
    act(() => button('Obriši kolonu 1').focus())
    await user.tab({ shift: true })

    expect(sheet().contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(button('Obriši kolonu 1'))

    await user.tab()

    expect(button('Obriši kolonu 1')).toHaveFocus()
  })

  it('gains a row and a column after the one the cursor was last in, and at the end where it was in none', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TABLE })

    await user.click(within(box()).getByRole('cell', { name: 'prvi' }))
    await user.click(button('Dodaj red'))

    expect(cell(3, 1)).toHaveFocus()
    await user.keyboard('nov')
    await user.click(button('Dodaj kolonu'))

    expect(cell(3, 2)).toHaveFocus()
    await user.keyboard('K')
    await user.click(button('Upiši u tekst'))

    expect(last(onChange)).toBe('| Ime | | Cena |\n|---|---|---|\n| prvi | | 10 |\n| nov | K | |\n| drugi | | 20 |')

    await user.click(button('Izmeni tabelu'))
    await user.click(button('Dodaj red'))

    expect(cell(5, 1)).toHaveFocus()

    await user.click(button('Otkaži'))
    await user.click(button('Odbaci'))
    await user.click(button('Izmeni tabelu'))
    await user.click(button('Dodaj kolonu'))

    expect(cell(1, 4)).toHaveFocus()
  })

  it('loses a row and a column by the cross beside them, down to one of each, and the focus goes to the next cross', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TABLE })

    await user.click(within(box()).getByRole('cell', { name: 'drugi' }))
    await user.click(button('Obriši red 2'))

    expect(button('Obriši red 2')).toHaveFocus()
    expect(fields()).toEqual(['Ime', 'Cena', 'drugi', '20'])

    await user.click(button('Obriši red 2'))

    expect(button('Obriši red 1')).toHaveFocus()
    expect(button('Obriši red 1')).toHaveAttribute('aria-disabled', 'true')

    await user.click(button('Obriši red 1'))
    await user.click(button('Obriši kolonu 2'))

    expect(button('Obriši kolonu 1')).toHaveFocus()
    expect(button('Obriši kolonu 1')).toHaveAttribute('aria-disabled', 'true')

    await user.click(button('Obriši kolonu 1'))

    expect(fields()).toEqual(['Ime'])

    /* The row the cursor was in is gone, so a new one goes at the end. */
    await user.click(button('Dodaj red'))

    expect(cell(2, 1)).toHaveFocus()

    await user.click(button('Upiši u tekst'))

    expect(last(onChange)).toBe('| Ime |\n|---|\n| |')
  })

  it('asks before what was changed is thrown away, by the button and by Escape, and not where nothing was', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TABLE })

    await user.click(within(box()).getByRole('cell', { name: 'prvi' }))
    await user.keyboard('X{Escape}')

    expect(sheet('Odbaciti izmene u tabeli?')).toHaveTextContent('Izmene u tabeli neće ući u tekst.')

    await user.click(button('Nastavi sa izmenom'))

    expect(cell(2, 1)).toHaveValue('prviX')

    await user.click(button('Otkaži'))
    await user.click(button('Odbaci'))

    noSheet()
    expect(onChange).not.toHaveBeenCalled()
    expect(within(box()).getByRole('cell', { name: 'prvi' })).toBeVisible()

    /* Changed and put back is not changed. */
    await user.click(within(box()).getByRole('cell', { name: 'prvi' }))
    await user.keyboard('X{Backspace}{Escape}')

    noSheet()
  })

  it('is left as it was where its window is confirmed with nothing changed, and that is no step to undo', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: '|Ime|\n|---|\n| | ' })

    await user.click(button('Izmeni tabelu'))
    await user.click(button('Upiši u tekst'))

    noSheet()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('is deleted from its window, after a question that says what goes', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n${OTHER}\n\n${TABLE}` })

    /* By the button, which goes with the table, so the cursor cannot be given back to it. */
    await user.click(at(screen.getAllByRole('button', { name: 'Izmeni tabelu' }), 1))
    await user.click(button('Obriši tabelu'))

    const asked = sheet('Obriši tabelu?')

    expect(asked).toHaveTextContent('Tabela nestaje iz teksta, zajedno sa svim što u njoj piše.')

    await user.click(within(asked).getByRole('button', { name: 'Otkaži' }))

    expect(sheet()).toBeVisible()

    await user.click(button('Obriši tabelu'))
    await user.click(within(sheet('Obriši tabelu?')).getByRole('button', { name: 'Obriši tabelu' }))

    noSheet()
    expect(last(onChange)).toBe(`Pre\n\n${OTHER}`)
    expect(box()).toHaveFocus()

    await user.keyboard('{Control>}z{/Control}')

    expect(last(onChange)).toBe(`Pre\n\n${OTHER}\n\n${TABLE}`)
  })

  it('is not put in the text with no word in it, nor where the text would be too long, and says why', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Reči', maxLength: 60 })
    const said = () => within(sheet()).getByRole('alert')

    await user.click(button('Tabela'))

    expect(said()).toBeEmptyDOMElement()

    await user.click(button('Upiši u tekst'))

    expect(said()).toHaveTextContent('Tabela je prazna. Upiši nešto bar u jedno polje.')

    await user.type(cell(1, 1), 'x'.repeat(30))

    expect(said()).toBeEmptyDOMElement()

    await user.click(button('Upiši u tekst'))

    expect(said()).toHaveTextContent('Sa ovom tabelom tekst je predugačak. Skrati tabelu.')
    expect(onChange).not.toHaveBeenCalled()

    await user.type(cell(1, 1), '{Backspace}'.repeat(25))
    await user.click(button('Upiši u tekst'))

    expect(last(onChange)).toMatch(/^Reči\n\n\| xxxxx \| \|/)
  })

  it('emptied in its window is not put in the text empty: it is deleted by the button that says so', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: '| a |' })

    await user.click(within(box()).getByRole('columnheader', { name: 'a' }))
    await user.keyboard('{Backspace}')
    await user.click(button('Upiši u tekst'))

    expect(within(sheet()).getByRole('alert')).not.toBeEmptyDOMElement()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('is reached with the arrows, makes room beside it, and stays when something is typed', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `${TABLE}\n\nPosle` })

    put('Posle', 'Posle')
    await user.keyboard('{ArrowLeft}')
    act(() => {
      const start = document.getSelection()

      start?.collapse(start.anchorNode, 0)
      document.dispatchEvent(new Event('selectionchange'))
    })
    /* To the table, over it to a paragraph of its own before it, and back over it. */
    await user.keyboard('{Backspace}')
    fireEvent.keyDown(box(), { key: 'ArrowUp', keyCode: 38 })
    await user.keyboard('Uvod')

    expect(last(onChange)).toBe(`Uvod\n\n${TABLE}\n\nPosle`)

    await user.keyboard('{Delete}Q')

    expect(last(onChange)).toBe(`Uvod\n\n${TABLE}\n\nQ\n\nPosle`)
  })

  it('is selected by a deletion with no key beside it, and taken out by the next, and the browser deletes nothing by itself', () => {
    const { onChange } = draw({ value: `Pre\n\n${TABLE}\n\nPosle` })
    const table = () => within(box()).queryByRole('table')?.closest('.md-editor__table')
    const asks = (inputType: string, cancelable = true) =>
      fireEvent(box(), new InputEvent('beforeinput', { inputType, bubbles: true, cancelable }))

    put('Pre')

    /* Among words it is the browser's, and so is one it does not let anybody take over. */
    expect(asks('deleteContentBackward')).toBe(true)
    expect(asks('deleteContentForward', false)).toBe(true)
    expect(table()).not.toHaveClass('md-editor__chosen')

    const cells = within(box()).getAllByRole('cell')

    expect(asks('deleteContentForward')).toBe(false)
    expect(table()).toHaveClass('md-editor__chosen')
    /* Marked and not drawn again: a cell that goes away under a press is a press that opens nothing. */
    expect(cells.every((one) => one.isConnected)).toBe(true)
    expect(onChange).not.toHaveBeenCalled()

    expect(asks('deleteContentForward')).toBe(false)
    expect(table()).toBeUndefined()
    expect(last(onChange)).toBe('Pre\n\nPosle')
  })

  it('that is selected, alone, as a drawing or among words, is met by everything a browser can ask to change, and no word beside it is touched', { timeout: SLOW }, () => {
    const LIST = '1. jedan\n2. dva'
    const TEXTS = {
      table: `${LIST}\n\n${TABLE}\n\nprvi drugi`,
      drawing: `${LIST}\n\n[[gallery]]\n\nprvi drugi`,
      words: `Uvod ovde\n\n${TABLE}\n\nprvi drugi`,
    }

    const asked = (which: keyof typeof TEXTS, inputType: string, data: string | null = null) => {
      const { unmount, onChange } = draw({ value: TEXTS[which], drawing: 'prices' })

      if (which === 'words') {
        put('Uvod ovde', 'prvi drugi')
      } else {
        put('dva')
        fireEvent.keyDown(box(), { key: 'ArrowDown', keyCode: 40 })
        expect(box().querySelectorAll('.ProseMirror-selectednode')).toHaveLength(1)
      }

      const left = fireEvent(box(), new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true }))
      const opened = screen.queryByRole('dialog') !== null
      const shapes = [...box().children].map((one) => one.nodeName)
      const breaks = box().querySelectorAll('br:not(.ProseMirror-trailingBreak)').length
      const text = last(onChange) ?? TEXTS[which]

      unmount()

      return { left, opened, text, shapes, breaks }
    }
    const texts = (inputType: string, data: string | null = null) =>
      (['table', 'drawing', 'words'] as const).map((which) => {
        const { left, opened, text } = asked(which, inputType, data)

        expect(left, `${inputType} over ${which}`).toBe(false)
        expect(opened, `${inputType} over ${which}`).toBe(which === 'table' && /^insert(Paragraph|LineBreak)$/.test(inputType))

        return text
      })
    const same = Object.values(TEXTS)

    for (const inputType of NOTHING) {
      expect(texts(inputType, inputType === 'insertLink' ? 'https://runtrace.net' : null), inputType).toEqual(same)
    }

    for (const inputType of WRITTEN) {
      expect(texts(inputType, 'Q'), inputType).toEqual([TEXTS.table.replace('prvi drugi', 'Q\n\nprvi drugi'), TEXTS.drawing.replace('prvi', 'Q\n\nprvi'), 'Q'])
      expect(texts(inputType), inputType).toEqual(same)
    }

    for (const inputType of DELETED) {
      expect(texts(inputType), inputType).toEqual([`${LIST}\n\nprvi drugi`, TEXTS.drawing, ''])
    }

    expect(texts('formatBold')).toEqual([TEXTS.table, TEXTS.drawing, `**Uvod ovde**\n\n${TABLE}\n\n**prvi drugi**`])
    expect(texts('formatItalic')).toEqual([TEXTS.table, TEXTS.drawing, `_Uvod ovde_\n\n${TABLE}\n\n_prvi drugi_`])
    /* As the key is: the window of the table, an empty line under the drawing, and the words gone. */
    expect(texts('insertParagraph')).toEqual([TEXTS.table, TEXTS.drawing, ''])
    expect(asked('drawing', 'insertParagraph').shapes).toEqual(['OL', 'DIV', 'P', 'P'])
    expect(texts('insertLineBreak')).toEqual([TEXTS.table, TEXTS.drawing, ''])
    expect(['insertParagraph', 'insertLineBreak'].map((one) => asked('words', one).breaks)).toEqual([0, 1])
  })

  it('with nothing on any button of the editor left for a browser to write in, and all of it given back with the cursor', async () => {
    const user = setupUser()
    const value = `Pre\n\n${TABLE}\n\nIzmedju\n\n[[gallery]]\n\nPosle`
    const { container, onChange } = draw({ value, drawing: 'prices' })
    const selected = () => [...box().querySelectorAll('.ProseMirror-selectednode')].map((one) => one.classList[0])
    /* All that takes the focus, read off what is drawn, but the text itself and the button after the editor. */
    const stops = [...container.querySelectorAll<HTMLElement>('button, input, textarea, select, a[href], [tabindex]')].filter((one) => one !== button('Posle'))
    const clipboardData = { getData: () => 'nalepljeno', setData: () => undefined, clearData: () => undefined, files: [] }

    expect(stops.filter((one) => box().contains(one))).toHaveLength(5)
    expect(stops).toHaveLength(11)

    for (const [words, block] of [['Pre', 'md-editor__table'], ['Izmedju', 'md-editor__drawing']] as const) {
      for (const stop of stops) {
        put(words)
        fireEvent.keyDown(box(), { key: 'ArrowDown', keyCode: 40 })
        expect(selected()).toEqual([block])
        expect(document.getSelection()?.rangeCount).toBe(1)

        /* A browser writes where its selection is, wherever the focus is. */
        expect(selectedOn(stop).ranges, `${stop.title}${stop.textContent}`).toBe(0)

        for (const inputType of [...WRITTEN, ...DELETED, ...NOTHING, 'insertParagraph', 'insertLineBreak', 'formatBold', 'formatItalic']) {
          fireEvent(stop, new InputEvent('beforeinput', { inputType, data: 'Q', bubbles: true, cancelable: true }))
        }

        for (const key of ['Q', 'Backspace', 'Delete', 'ArrowDown']) {
          fireEvent.keyDown(stop, { key, keyCode: { Backspace: 8, Delete: 46, ArrowDown: 40 }[key] ?? 81 })
          fireEvent.keyPress(stop, { key, charCode: 81 })
        }

        for (const type of ['compositionstart', 'compositionupdate', 'compositionend']) {
          fireEvent(stop, new CompositionEvent(type, { bubbles: true, data: 'Q' }))
        }

        fireEvent.paste(stop, { clipboardData })
        fireEvent.cut(stop, { clipboardData })
        fireEvent.drop(stop, { dataTransfer: clipboardData })

        expect(onChange, `${stop.title}${stop.textContent}`).not.toHaveBeenCalled()
        expect(stop).toHaveFocus()
        expect(selected()).toEqual([block])
      }
    }

    /* Given back with the focus: the next letter goes after the block. */
    put('Pre')
    fireEvent.keyDown(box(), { key: 'ArrowDown', keyCode: 40 })
    await user.tab()
    expect(button('Izmeni tabelu')).toHaveFocus()
    await user.tab({ shift: true })
    expect(box()).toHaveFocus()
    fireEvent.keyPress(box(), { key: 'Q', charCode: 81 })
    expect(last(onChange)).toBe(value.replace('Izmedju', 'Q\n\nIzmedju'))
  })

  /* In the same turn as the focus: a browser puts a cursor of its own at the start of the text first, and a letter may come
     before it says so (`textEditorTable.geometry.ts` holds the letter). */
  it('gives the page what was selected back with the focus, once, to the text it was taken from, and never under a mouse', () => {
    const value = `Pre\n\n${TABLE}\n\nPosle`
    const none = { ranges: 0, words: '' }
    const words = { ranges: 1, words: 'Posle' }

    draw({ value })
    draw({ value, label: 'Drugi', id: 'drugi', leftId: 'drugi-left' })

    const [edit, other] = screen.getAllByRole('button', { name: 'Izmeni tabelu' })
    const press = must(edit, 'the button of the first table')
    const elsewhere = at(screen.getAllByRole('button', { name: 'Posle' }), 0)

    put('Posle', 'Posle')
    expect(selectedOn(press)).toEqual(none)
    expect(selectedOn(must(other, 'the button of the second table'))).toEqual(none)
    expect(selectedOn(box())).toEqual(words)

    /* Once: what the page lets go of by itself later is not put back. */
    act(() => elsewhere.focus())
    document.getSelection()?.removeAllRanges()
    expect(selectedOn(box())).toEqual(none)

    /* Taken from one editor by a button of the other. */
    put('Posle', 'Posle', box('Drugi'))
    expect(selectedOn(press)).toEqual(none)
    expect(selectedOn(box('Drugi'))).toEqual(words)

    /* A table that is selected, let go by a button of the toolbar. */
    put('Pre')
    fireEvent.keyDown(box(), { key: 'ArrowDown', keyCode: 40 })
    expect(selectedOn(at(screen.getAllByRole('button', { name: 'Podebljano' }), 0))).toEqual(none)
    expect(selectedOn(box()).ranges).toBe(1)
    expect(box().querySelector('.ProseMirror-selectednode')).not.toBeNull()

    put('Posle', 'Posle')
    act(() => press.focus())
    fireEvent.mouseDown(within(box()).getByText('Posle'))
    expect(selectedOn(box())).toEqual(none)
  })

  it('gives the focus to the text when the window of a new one is closed, opened from the toolbar by a key', async () => {
    const user = setupUser()

    draw({ value: 'Pre' })
    act(() => button('Tabela').focus())
    await user.keyboard('{Enter}')
    await user.click(button('Otkaži'))
    noSheet()
    expect(box()).toHaveFocus()
  })

  it('and words that are selected stay in sight as selected on a button of the toolbar, which acts on them', () => {
    draw({ value: `Pre\n\n${TABLE}` })
    put('Pre', 'Pre')
    expect(selectedOn(button('Podebljano'))).toEqual({ ranges: 1, words: 'Pre' })
  })

  it('selected, takes back what was written before when a browser asks to undo, and brings it again when it asks to redo', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n${TABLE}` })
    const asks = (inputType: string) => fireEvent(box(), new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }))

    put('Pre')
    await user.keyboard('!')
    expect(last(onChange)).toBe(`Pre!\n\n${TABLE}`)
    fireEvent.keyDown(box(), { key: 'ArrowDown', keyCode: 40 })
    expect(box().querySelector('.ProseMirror-selectednode')).not.toBeNull()

    expect(asks('historyUndo')).toBe(false)
    expect(last(onChange)).toBe(`Pre\n\n${TABLE}`)

    fireEvent.keyDown(box(), { key: 'ArrowDown', keyCode: 40 })
    expect(box().querySelector('.ProseMirror-selectednode')).not.toBeNull()
    expect(asks('historyRedo')).toBe(false)
    expect(last(onChange)).toBe(`Pre!\n\n${TABLE}`)
  })

  it('is marked with the words around it when they are selected, and a drawing too, and a line across the page is not', () => {
    draw({ value: `Pre\n\n${TABLE}\n\n---\n\n[[gallery]]\n\nPosle`, drawing: 'prices' })

    const marked = () => box().querySelectorAll('.md-editor__chosen')

    put('Pre')

    expect(marked()).toHaveLength(0)

    put('Pre', 'Posle')

    expect([...marked()].map((one) => one.classList[0])).toEqual(['md-editor__table', 'md-editor__drawing'])
  })

  it('whose window is open is the one that is written, deleted and moved, and not the one that is selected', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n${OTHER}\n\n${TABLE}\n\nPosle` })
    const ofSecond = (name: string) => at(screen.getAllByRole('button', { name }), 1)
    const selectFirst = async () => {
      put('Pre')
      await user.keyboard('{Delete}')

      expect(at(within(box()).getAllByRole('table'), 0).closest('.ProseMirror-selectednode')).not.toBeNull()
    }

    await selectFirst()
    await user.click(ofSecond('Izmeni tabelu'))

    expect(cell(1, 1)).toHaveValue('Ime')

    await user.type(cell(1, 1), 'na')
    await user.click(button('Upiši u tekst'))

    expect(last(onChange)).toBe(`Pre\n\n${OTHER}\n\n${TABLE.replace('Ime', 'Imena')}\n\nPosle`)

    await selectFirst()
    await user.click(ofSecond('Pomeri dole'))

    expect(last(onChange)).toBe(`Pre\n\n${OTHER}\n\nPosle\n\n${TABLE.replace('Ime', 'Imena')}`)

    await selectFirst()
    await user.click(ofSecond('Izmeni tabelu'))
    await user.click(button('Obriši tabelu'))
    await user.click(within(sheet('Obriši tabelu?')).getByRole('button', { name: 'Obriši tabelu' }))

    expect(last(onChange)).toBe(`Pre\n\n${OTHER}\n\nPosle`)
  })

  it('is moved by its arrows, which keep the cursor and say where it stands, and is one step to undo', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Prvo\n\n${TABLE}\n\nDrugo` })

    act(() => button('Pomeri gore').focus())
    await user.keyboard('{Enter}')

    expect(last(onChange)).toBe(`${TABLE}\n\nPrvo\n\nDrugo`)
    expect(button('Pomeri gore')).toHaveFocus()
    expect(button('Pomeri gore')).toHaveAttribute('aria-disabled', 'true')
    expect(at(screen.getAllByRole('status'), 0)).toHaveTextContent('Pomereno na početak teksta.')

    await user.click(button('Pomeri dole'))

    expect(last(onChange)).toBe(`Prvo\n\n${TABLE}\n\nDrugo`)
    expect(button('Pomeri dole')).toHaveFocus()
    expect(at(screen.getAllByRole('status'), 0)).toHaveTextContent('Pomereno posle: Prvo')

    put('Drugo')
    await user.keyboard('{Control>}z{/Control}')

    expect(last(onChange)).toBe(`${TABLE}\n\nPrvo\n\nDrugo`)
  })

  it('is not dragged, alone or among words, and a press beside it lets go of what was selected with it', async () => {
    const user = setupUser()

    draw({ value: `Pre\n\n${TABLE}\n\nPosle\n\n[[gallery]]\n\nKraj`, drawing: 'prices' })

    const chosen = () => box().querySelectorAll('.md-editor__chosen').length
    const table = within(box()).getByRole('table')
    const words = within(box()).getByText('Kraj')
    /* `false` where what began was stopped. */
    const dragged = (from: Element) => fireEvent.dragStart(from, { dataTransfer: { clearData: () => undefined, setData: () => undefined, files: [] } })

    put('Kraj')
    expect(dragged(words)).toBe(true)
    fireEvent.dragEnd(words)

    put('Pre')
    await user.keyboard('{Delete}')
    expect(chosen()).toBe(1)
    expect(dragged(table)).toBe(false)
    /* Also where the page holds nothing selected, as before the text is entered: the editor would drag it by itself. */
    document.getSelection()?.removeAllRanges()
    expect(dragged(table)).toBe(false)
    fireEvent.mouseDown(words)
    expect(chosen()).toBe(0)

    put('Pre', 'Kraj')
    expect(chosen()).toBe(2)
    expect(dragged(words)).toBe(false)

    /* The other button of a mouse asks for a menu over what is selected, Shift makes it longer, and a press on a block
       is the block's. */
    fireEvent.mouseDown(words, { button: 2 })
    fireEvent.mouseDown(words, { shiftKey: true })
    fireEvent.mouseDown(table)
    fireEvent.mouseDown(drawing())
    expect(chosen()).toBe(2)

    fireEvent.mouseDown(words)
    expect(chosen()).toBe(0)
    expect(document.getSelection()?.rangeCount).toBe(0)
  })

  it('is not dragged where the page selected it from outside the text, which the editor does not hear of', () => {
    draw({ value: `Pre\n\n${TABLE}\n\nKraj` })
    put('Kraj')

    const words = within(box()).getByText('Kraj')
    const dragged = () => fireEvent.dragStart(words, { dataTransfer: { clearData: () => undefined, setData: () => undefined, files: [] } })

    act(() => document.getSelection()?.setBaseAndExtent(document.body, 0, words, 1))
    expect(box().querySelector('.md-editor__chosen, .ProseMirror-selectednode')).toBeNull()
    expect(dragged()).toBe(false)

    fireEvent.mouseDown(words)
    expect(document.getSelection()?.rangeCount).toBe(0)
  })

  it('stays where a keyboard puts a word together over it, and the word has its own paragraph', () => {
    const { onChange } = draw({ value: `Pre\n\n${TABLE}\n\nPosle` })

    put('Pre')
    fireEvent.keyDown(box(), { key: 'Delete', keyCode: 46 })
    fireEvent(box(), new CompositionEvent('compositionstart', { bubbles: true }))

    expect([...box().children].map((one) => one.nodeName)).toEqual(['P', 'DIV', 'P', 'P'])
    expect(within(box()).getByRole('table')).toBeVisible()
    /* Nothing was written yet, so nothing is told. */
    expect(last(onChange) ?? `Pre\n\n${TABLE}\n\nPosle`).toBe(`Pre\n\n${TABLE}\n\nPosle`)
  })

  it('is what is selected where a browser holds a stretch of its words, and the words beside it are not touched', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Iznad\n\n${TABLE}\n\nPosle` })

    put('Ime', '20')
    await user.keyboard('{Backspace}')

    expect(last(onChange)).toBe('Iznad\n\nPosle')
  })

  it('takes what is let go from outside as a paste where tables are asked for, and the editor\'s own way where not', () => {
    const dataTransfer = { getData: (type: string) => (type === 'text/plain' ? 'a\tb\r\nc\td' : ''), files: [] }
    /* Where it is let go, which jsdom, with nothing laid out, has to be told. */
    const letGoAfter = (words: string) => {
      const on = within(box()).getByText(words)
      const offsetNode = on.firstChild ?? on
      const spot = vi.spyOn(document, 'elementFromPoint').mockReturnValue(on)
      const caret = Object.assign(document, {
        caretPositionFromPoint: () => ({ offsetNode, offset: words.length }),
      })

      try {
        fireEvent.drop(on, { dataTransfer })
      } finally {
        spot.mockRestore()
        Reflect.deleteProperty(caret, 'caretPositionFromPoint')
      }
    }
    const { onChange, unmount } = draw({ value: 'Pre\n\nPosle', maxLength: 43 })

    letGoAfter('Pre')

    expect(last(onChange)).toBe('Pre\n\n| a | b |\n|---|---|\n| c | d |\n\nPosle')

    /* And what does not fit any more is said, as after a paste. */
    letGoAfter('Posle')

    expect(at(screen.getAllByText(/^Nalepljeni tekst je skraćen za/), 0)).toBeVisible()

    unmount()

    const second = draw({ value: 'Pre\n\nPosle', tables: undefined })

    letGoAfter('Pre')

    expect(last(second.onChange)).not.toContain('|---|')
  })

  it('keeps the window of each of two tables, and of each of two editors, to itself', async () => {
    const user = setupUser()
    const english = vi.fn<(text: string) => void>()
    const serbian = vi.fn<(text: string) => void>()
    const both = { maxLength: 2000, tables: true, onLeave: () => undefined }

    renderWithI18n(
      <>
        <MarkdownEditor {...both} id="sr" leftId="sr-left" label="Srpski" value={`${TABLE}\n\n${OTHER}`} onChange={serbian} />
        <MarkdownEditor {...both} id="en" leftId="en-left" label="Engleski" value={TABLE.replace('prvi', 'first')} onChange={english} />
      </>,
    )

    await user.click(at(screen.getAllByRole('button', { name: 'Izmeni tabelu' }), 1))

    expect(fields()).toEqual(['Klub', 'Treći'])

    await user.type(cell(2, 1), '!')
    await user.click(button('Upiši u tekst'))

    expect(last(serbian)).toBe(`${TABLE}\n\n${OTHER.replace('Treći', 'Treći!')}`)
    expect(english).not.toHaveBeenCalled()

    await user.click(at(screen.getAllByRole('button', { name: 'Izmeni tabelu' }), 2))
    await user.type(cell(2, 1), '!')
    await user.click(button('Upiši u tekst'))

    expect(last(english)).toBe(TABLE.replace('prvi', 'first!'))
    expect(serbian).toHaveBeenCalledTimes(1)
  })

  it('is gone through and left as it was, in either of two editors of one section, and is written in only where the reader is', async () => {
    const user = setupUser()
    const bodyOf = (all: { slug: string; sections: { body: string }[] }[]) =>
      at(all.find((page) => page.slug === 'politika-privatnosti')?.sections.map((section) => section.body) ?? [], 4)
    const texts = { Srpski: bodyOf(serbianPages), Engleski: bodyOf(englishPages) }
    const told = { Srpski: vi.fn<(text: string) => void>(), Engleski: vi.fn<(text: string) => void>() }
    const both = { maxLength: 9000, tables: true, onLeave: () => undefined }

    renderWithI18n(
      (['Srpski', 'Engleski'] as const).map((name) => (
        <TextEditor
          {...both}
          key={name}
          id={name}
          leftId={`${name}-left`}
          describedBy={`${name}-left`}
          label={name}
          value={texts[name]}
          onChange={told[name]}
        />
      )),
    )
    await screen.findByRole('textbox', { name: 'Engleski' })

    /* Both begin with a table, so both begin with the empty line before it, which is counted nowhere. */
    for (const [name, text] of Object.entries(texts)) {
      expect(text).toMatch(/^\|/)
      expect(box(name).firstElementChild?.textContent).toBe('')
      expect(box(name)).toHaveAccessibleDescription(`Još ${String(9000 - text.length)} znakova`)
    }

    for (const name of ['Engleski', 'Srpski', 'Engleski', 'Srpski']) {
      await user.click(box(name))
      await user.keyboard('{Control>}z{/Control}{Control>}y{/Control}')
      expect(box(name)).toHaveFocus()
    }

    expect(told.Srpski).not.toHaveBeenCalled()
    expect(told.Engleski).not.toHaveBeenCalled()

    put('Kome prosleđujemo', null, box('Srpski'))
    fireEvent.keyDown(box('Srpski'), { key: 'Enter', keyCode: 13 })

    expect(told.Srpski).toHaveBeenCalledTimes(1)
    expect(told.Engleski).not.toHaveBeenCalled()

    await user.click(box('Engleski'))
    await user.keyboard('{Control>}z{/Control}')

    expect(told.Srpski).toHaveBeenCalledTimes(1)
    expect(told.Engleski).not.toHaveBeenCalled()
  })

  it('closes its window where the text is replaced from outside, since that table is no longer in it', async () => {
    const user = setupUser()
    const Replaced = () => {
      const [value, setValue] = useState(TABLE)

      return (
        <>
          <button type="button" onClick={() => setValue('Drugi tekst')}>
            Zameni
          </button>
          <MarkdownEditor
            id="opis"
            leftId="opis-left"
            label="Opis"
            maxLength={2000}
            tables
            value={value}
            onChange={setValue}
            onLeave={() => undefined}
          />
        </>
      )
    }

    renderWithI18n(<Replaced />)
    await user.click(within(box()).getByRole('cell', { name: 'prvi' }))

    expect(sheet()).toBeVisible()

    fireEvent.click(button('Zameni'))

    noSheet()
    expect(box()).toHaveTextContent('Drugi tekst')
  })

  it('is held with the rest of a held form: no button and no press opens its window', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `${TABLE}\n\n[[gallery]]`, drawing: 'prices', locked: true })

    for (const name of ['Izmeni tabelu', 'Tabela', 'Pomeri gore', 'Pomeri dole']) {
      for (const one of screen.getAllByRole('button', { name })) {
        expect(one, name).toHaveAttribute('aria-disabled', 'true')
        await user.click(one)
      }
    }

    await user.click(within(box()).getByRole('cell', { name: 'prvi' }))

    noSheet()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('meets every rule axe can ask of it, a drawing beside it and its window open', async () => {
    const user = setupUser()
    const { baseElement } = draw({ value: `Reči\n\n${TABLE}\n\n[[gallery]]`, drawing: 'ducats' })

    for (const open of [false, true]) {
      if (open) {
        await user.click(within(box()).getByRole('cell', { name: 'prvi' }))
      }

      const results = await axe.run(baseElement, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })

      expect(results.passes.length).toBeGreaterThan(0)
      expect(results.violations.map((one) => one.id)).toEqual([])
    }
  })

  it('and all its words are English on the English side', async () => {
    const user = setupUser()

    draw({ value: `${TABLE}\n\n[[gallery]]`, drawing: 'prices' }, 'en')

    expect(button('Table')).toBeVisible()
    expect(screen.getAllByRole('button', { name: 'Move up' })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Move down' })).toHaveLength(2)
    expect(screen.getByRole('group', { name: /^The portal shows the membership price list here/ })).toBeVisible()

    await user.click(button('Edit the table'))

    const open = sheet('Table in the text')

    expect(open).toHaveTextContent('For bold, type **word**, and for a link, [word](address).')

    for (const name of ['Add a row', 'Add a column', 'Delete row 2', 'Delete column 1', 'Put into the text', 'Cancel']) {
      expect(within(open).getByRole('button', { name })).toBeVisible()
    }

    await user.type(within(open).getByRole('textbox', { name: 'Row 1, column 2' }), '!{Escape}')

    expect(sheet('Discard the changes to the table?')).toHaveTextContent('The changes to the table will not be added to the text.')

    await user.click(button('Keep editing'))
    await user.click(button('Delete the table'))

    expect(sheet('Delete the table?')).toHaveTextContent(
      'The table is removed from the text, along with everything written in it.',
    )
  })
})

describe('the place of a drawing in the editor', () => {
  const TEXT = 'Prvo\n\nDrugo\n\n[[gallery]]\n\nTreće'

  it('says which drawing it is, and where no drawing is named it is the line it is written as', () => {
    const { unmount } = draw({ value: TEXT, drawing: 'prices' })

    expect(drawing()).toHaveTextContent(
      'Ovde portal prikazuje cenovnik članarine. Možeš da pomeriš ovaj deo, ali ne i da ga obrišeš.',
    )

    unmount()

    const second = draw({ value: TEXT, drawing: 'ducats' })

    expect(drawing()).toHaveTextContent('Ovde portal prikazuje dukate.')

    second.unmount()
    draw({ value: TEXT })

    expect(box()).toHaveTextContent('[[gallery]]')
    expect(screen.queryByRole('button', { name: 'Pomeri gore' })).toBeNull()
  })

  it('is moved with the keyboard, keeps the cursor on the button, and says where it stands', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TEXT, drawing: 'prices' })
    const said = () => at(screen.getAllByRole('status'), 0).textContent

    act(() => button('Pomeri gore').focus())
    await user.keyboard('{Enter}')

    expect(last(onChange)).toBe('Prvo\n\n[[gallery]]\n\nDrugo\n\nTreće')
    expect(button('Pomeri gore')).toHaveFocus()
    expect(said()).toBe('Pomereno posle: Prvo')

    await user.keyboard('{Enter}')

    expect(last(onChange)).toBe('[[gallery]]\n\nPrvo\n\nDrugo\n\nTreće')
    expect(said()).toBe('Pomereno na početak teksta.')
    expect(button('Pomeri gore')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Pomeri gore')).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(onChange).toHaveBeenCalledTimes(2)

    await user.click(button('Pomeri dole'))

    expect(last(onChange)).toBe('Prvo\n\n[[gallery]]\n\nDrugo\n\nTreće')
    expect(button('Pomeri dole')).toHaveFocus()
  })

  it('leaves room to write where Enter takes out the whole list beside it', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: '[[gallery]]\n\n- jedan\n- dva', drawing: 'prices' })

    put('jedan', 'dva')
    await user.keyboard('{Enter}')
    expect(last(onChange)).toBe('[[gallery]]')
    expect(drawing()).toBeInTheDocument()
  })

  it('cannot be moved up from the start of a text nor down from its end, whatever stands at the other end', () => {
    const { unmount } = draw({ value: 'Prvo\n\nDrugo\n\n[[gallery]]', drawing: 'prices' })

    expect(button('Pomeri dole')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Pomeri gore')).not.toHaveAttribute('aria-disabled')

    unmount()
    draw({ value: '[[gallery]]\n\nPrvo\n\nDrugo', drawing: 'prices' })

    expect(button('Pomeri gore')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Pomeri dole')).not.toHaveAttribute('aria-disabled')
  })

  it('says the start of a long block it stands after, and not the whole of it', async () => {
    const user = setupUser()

    draw({ value: `[[gallery]]\n\n${'reč '.repeat(40)}`, drawing: 'prices' })
    await user.click(button('Pomeri dole'))

    expect(at(screen.getAllByRole('status'), 0).textContent).toBe(`Pomereno posle: ${'reč '.repeat(15).trim()}…`)
  })

  it('stays through Backspace over everything, a cut and a key, and says it cannot be deleted', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TEXT, drawing: 'prices' })

    await user.click(box())
    await user.keyboard('{Control>}a{/Control}{Backspace}')

    expect(last(onChange)).toBe('[[gallery]]')
    expect(at(screen.getAllByRole('status'), 0)).toHaveTextContent(
      'Možeš da pomeriš ovaj deo, ali ne i da ga obrišeš.',
    )

    await user.keyboard('{Control>}a{/Control}')
    fireEvent.cut(box(), { clipboardData: { clearData: () => undefined, setData: () => undefined } })

    expect(drawing()).toBeInTheDocument()

    await user.keyboard('{Control>}a{/Control}X')

    expect(last(onChange)).toContain('[[gallery]]')
    expect(last(onChange)).toContain('X')

    await user.keyboard('{Control>}z{/Control}{Control>}z{/Control}{Control>}z{/Control}')

    expect(last(onChange)).toBe(TEXT)
  })

  it('says it cannot be deleted only where somebody tried to, and not when an empty line beside a table is', () => {
    const { onChange } = draw({ value: `${TABLE}\n\n${OTHER}\n\n[[gallery]]\n\nKraj`, drawing: 'prices' })
    const said = () => at(screen.getAllByRole('status'), 0).textContent
    const [first] = box().querySelectorAll('.md-editor__table')
    const between = first?.nextElementSibling ?? box()

    expect(between.textContent).toBe('')
    act(() => {
      box().focus()
      document.getSelection()?.collapse(between, 0)
      document.dispatchEvent(new Event('selectionchange'))
    })
    fireEvent.keyDown(box(), { key: 'Backspace', keyCode: 8 })
    fireEvent.keyDown(box(), { key: 'Backspace', keyCode: 8 })

    expect(said()).toBe('')

    put('Kraj')
    fireEvent.keyDown(box(), { key: 'a', keyCode: 65, ctrlKey: true })
    fireEvent.keyDown(box(), { key: 'Backspace', keyCode: 8 })

    expect(last(onChange)).toBe('[[gallery]]')
    expect(said()).toBe('Možeš da pomeriš ovaj deo, ali ne i da ga obrišeš.')
  })
})

/* Three changes one after the other, the one in the middle made by a window, by a button or by a block taken out, and as many
   undos: each takes back one of them and nothing else, however fast they followed (review of PR 977, round 6, S1). The
   ones around it touch it wherever they can: the history takes two changes for one only where they do. */
describe('what a window or a button did is one step to undo', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  type Hand = ReturnType<typeof setupUser>
  type Act = (user: Hand) => Promise<void>

  const keys = (pressed: string): Act => (user) => user.keyboard(pressed)
  const press = (name: string): Act => (user) => user.click(button(name))
  /** The text again, from a button of a block: what is typed goes to the text. */
  const back = (then: Act): Act => async (user) => {
    act(() => box().focus())
    await then(user)
  }
  /** A word more in the first field of the window of the table, by its button, and its answer. */
  const written = (more: string): Act => async (user) => {
    await user.click(button('Izmeni tabelu'))
    await user.type(cell(1, 1), more)
    await user.click(button('Upiši u tekst'))
  }
  const made: Act = async (user) => {
    await user.click(button('Tabela'))
    await user.keyboard('Glava')
    await user.click(button('Upiši u tekst'))
  }
  const linked = (words: string, address: string): Act => async (user) => {
    await user.click(button('Veza'))

    const [shown, leads] = within(sheet('Veza')).getAllByRole('textbox')

    if (shown === undefined || leads === undefined) {
      throw new Error('the box for a link has no two fields')
    }

    await user.clear(shown)
    await user.type(shown, words)
    await user.clear(leads)
    await user.type(leads, address)
    await user.click(button('Dodaj'))
  }
  const over = (words: string, then: Act): Act => async (user) => {
    put(words, words)
    await then(user)
  }
  const deletedInWindow: Act = async (user) => {
    await user.click(button('Izmeni tabelu'))
    await user.click(button('Obriši tabelu'))
    await user.click(within(sheet('Obriši tabelu?')).getByRole('button', { name: 'Obriši tabelu' }))
  }

  /** A word under the block that stands after `words`, which is selected first, by the key. */
  const under = (words: string): Act => async (user) => {
    put(words)
    await user.keyboard('{Delete}y')
  }

  /** From the words above a block to the ones under it, taken out together. */
  const ACROSS: [Act, Act, Act] = [
    keys('x'),
    (user) => {
      put('Prex', 'Posle')

      return user.keyboard('{Backspace}')
    },
    keys('y'),
  ]

  /** What is done, the button that does it where one does, the text and the cursor before, and the three changes. */
  const DONE: { what: string; by?: string; value: string; start?: string; drawing?: 'prices'; acts: [Act, Act, Act] }[] = [
    { what: 'bold', by: 'Podebljano', value: 'Reči', start: 'Reči', acts: [keys('x'), over('Rečix', press('Podebljano')), keys('y')] },
    { what: 'bold by its key', value: 'Reči', start: 'Reči', acts: [keys('x'), over('Rečix', keys('{Control>}b{/Control}')), keys('y')] },
    { what: 'italic', by: 'Kurziv', value: 'Reči', start: 'Reči', acts: [keys('x'), over('Rečix', press('Kurziv')), keys('y')] },
    { what: 'a heading', by: 'Naslov', value: 'Reči', start: 'Reči', acts: [keys('x'), press('Naslov'), keys('y')] },
    { what: 'a list', by: 'Spisak', value: 'Reči', start: 'Reči', acts: [keys('x'), press('Spisak'), keys('y')] },
    { what: 'a list of a heading', value: '## Reči', start: 'Reči', acts: [keys('x'), press('Spisak'), keys('y')] },
    { what: 'a new link', by: 'Veza', value: 'Reči', start: 'Reči', acts: [keys('x'), linked('ovde', '/a'), keys('{Backspace}')] },
    { what: 'a link with other words', value: '[ovde](/a)', acts: [over('ovde', linked('tamo', '/b')), over('tamo', linked('negde', '/c')), over('negde', keys('y'))] },
    {
      what: 'a link taken off',
      value: '[ovde](/a)',
      acts: [
        over('ovde', linked('drugde', '/b')),
        over('drugde', async (user) => {
          await user.click(button('Veza'))
          await user.click(button('Ukloni vezu'))
        }),
        over('drugde', keys('y')),
      ],
    },
    { what: 'a new table', by: 'Tabela', value: 'Reči', start: 'Reči', acts: [made, made, keys('{Backspace}')] },
    { what: 'a table written in its window', by: 'Izmeni tabelu', value: TABLE, acts: [written('a'), written('b'), keys('{Backspace}')] },
    { what: 'a table deleted in its window', value: TABLE, acts: [written('a'), deletedInWindow, keys('y')] },
    { what: 'a table deleted in its window, and the words under it joined to the ones above', value: `Pre\n\n${TABLE}\n\nPosle`, acts: [written('a'), deletedInWindow, keys('{Backspace}')] },
    /* An empty paragraph or an item a deletion leaves where it begins or ends in a list is no word that came (PR 991, N1). */
    ...[
      { around: 'words', value: `Pre\n\n${TABLE}\n\nPosle` },
      { around: 'words and a list', value: `Pre\n\n${TABLE}\n\n- Posle\n- dva` },
      { around: 'a list and words', value: `- nula\n- Pre\n\n${TABLE}\n\nPosle` },
      { around: 'a heading and a list', value: `## Pre\n\n${TABLE}\n\n1. Posle\n2. dva` },
    ].map(({ around, value }) => ({
      what: `${around}, deleted with a table between`,
      value,
      start: 'Pre',
      acts: ACROSS,
    })),
    { what: 'a table deleted by Backspace', value: TABLE, acts: [written('a'), keys('{Backspace}'), keys('y')] },
    { what: 'a table deleted by Delete', value: TABLE, acts: [written('a'), keys('{Delete}'), keys('y')] },
    {
      what: 'a table deleted by the keyboard of a telephone',
      value: TABLE,
      acts: [
        written('a'),
        () => {
          fireEvent(box(), new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteContentBackward' }))

          return Promise.resolve()
        },
        keys('y'),
      ],
    },
    { what: 'a table moved up', by: 'Pomeri gore', value: `Pre\n\nPosle\n\n${TABLE}`, acts: [written('a'), press('Pomeri gore'), press('Pomeri gore')] },
    { what: 'a table moved down', by: 'Pomeri dole', value: `${TABLE}\n\nPre\n\nPosle`, acts: [written('a'), press('Pomeri dole'), press('Pomeri dole')] },
    { what: 'a table moved and brought back', value: `Pre\n\n${TABLE}\n\nPosle`, acts: [written('a'), press('Pomeri gore'), written('b')] },
    { what: 'a table moved, and a word written under it', value: `Pre\n\nPosle\n\n${TABLE}`, acts: [written('a'), press('Pomeri gore'), under('Pre')] },
    { what: 'a drawing moved up', value: 'Pre\n\nPosle\n\n[[gallery]]\n\nKraj', drawing: 'prices', start: 'Kraj', acts: [keys('x'), press('Pomeri gore'), press('Pomeri gore')] },
    { what: 'a drawing moved down', value: 'Pre\n\n[[gallery]]\n\nPosle\n\nKraj', drawing: 'prices', start: 'Pre', acts: [keys('x'), press('Pomeri dole'), press('Pomeri dole')] },
  ]
  /** So much after what was done before it. */
  const later = (gap: number) => vi.advanceTimersByTime(gap)

  /** The changes, and then every undo and every redo: what the text was at each. */
  async function walked({ value, start, drawing: shown, acts }: { value: string; start?: string; drawing?: 'prices'; acts: Act[] }, gap: number) {
    vi.useFakeTimers({ toFake: ['Date'] })

    const user = setupUser()
    const { onChange } = draw({ value, drawing: shown })
    const now = () => last(onChange) ?? value
    const after = async (all: Act[]) => {
      const texts: string[] = []

      for (const one of all) {
        later(gap)
        await one(user)
        texts.push(now())
      }

      return texts
    }

    if (start !== undefined) {
      put(start)
    }

    return {
      done: [value, ...(await after(acts))],
      undone: await after(acts.map(() => back(keys('{Control>}z{/Control}')))),
      redone: await after(acts.map(() => back(keys('{Control>}y{/Control}')))),
    }
  }

  it('asks it of every button the editor draws', () => {
    draw({ value: `${TABLE}\n\n[[gallery]]`, drawing: 'prices' })

    const drawn = [...document.querySelectorAll('.md-editor button')].map((one) => one.getAttribute('aria-label') ?? one.textContent)

    expect(new Set(DONE.flatMap(({ by }) => by ?? []))).toEqual(new Set(drawn))
  })

  it.each(DONE.flatMap((one) => [0, 100, 400, 700].map((gap) => ({ ...one, gap }))))(
    '$what, $gap ms after what came before it and before what came after it',
    async ({ gap, ...one }) => {
      const { done, undone, redone } = await walked(one, gap)

      done.slice(1).forEach((text, before) => expect(text).not.toBe(done[before]))
      expect(undone).toEqual(done.slice(0, -1).reverse())
      expect(redone).toEqual(done.slice(1))
    },
    SLOW,
  )

  /* And what is typed is not: the letters of a word go together, as before. */
  it('letters of a word are one step within half a second, and two after it', async () => {
    const one = { value: 'Reči', start: 'Reči', acts: [keys('x'), keys('y')] }

    expect((await walked(one, 400)).undone[0]).toBe('Reči')

    document.body.replaceChildren()

    expect((await walked(one, 700)).undone[0]).toBe('Rečix')
  })

  it('a word written over a table and the words around it is one step with what it took, and apart from the letter before', async () => {
    const acts = [keys('q'), keys('{Control>}a{/Control}x'), keys('y')]
    const { done, undone } = await walked({ value: `Pre\n\n${TABLE}\n\nPosle`, start: 'Posle', acts }, 100)

    expect(done.slice(2)).toEqual(['x', 'xy'])
    expect(undone.slice(0, 2)).toEqual([done[1], done[0]])
  })
})

/* The change of 23.12.2026 reaches every text the editor writes, and not only the pages: a paragraph
   that was not touched is kept as it was written. One case for each of the three texts that were
   written with the editor before it. */
describe('a paragraph nobody touched, in the texts of the administration', () => {
  /* Two ways of writing that the editor would write its own way: a star for an item, and a table set
     in columns. */
  const OLD = 'Prvo\n\n\n*  stavka\n*  druga\n\n| a    |   b |\n|:-----|----:|\n\nPoslednje'

  it.each([
    ['the description of an event', dogadjaj, 'description', /^Opis/],
    ['the terms of a competition', liga, 'rules', /^Propozicije/],
    ['the prizes of a competition', liga, 'prizes', /^Nagrade/],
  ])('is kept to the letter in %s', async (_, form, name, label) => {
    const user = setupUser()
    const onSubmit = vi.fn()
    const only = { ...form, fields: form.fields.filter((field) => field.name === name) }

    expect(only.fields).toHaveLength(1)

    renderWithI18n(<FormRenderer form={only} initial={{ [name]: OLD }} onSubmit={onSubmit} />)

    const editor = await screen.findByRole('textbox', { name: label })

    expect(screen.queryByRole('button', { name: 'Tabela' })).toBeNull()

    put('Poslednje', null, editor)
    await user.keyboard('!')
    await user.click(button('Sačuvaj'))

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ [name]: `${OLD}!` }), {})
  })
})
