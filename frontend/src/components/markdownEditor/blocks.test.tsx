import { act, fireEvent, screen, within } from '@testing-library/react'
import axe from 'axe-core'
import { describe, expect, it, vi } from 'vitest'
import { FormRenderer } from '../../forms/FormRenderer'
import { dogadjaj, liga } from '../../forms/definitions'
import { at } from '../../test/at'
import { renderWithI18n } from '../../test/render'
import { setupUser } from '../../test/user'
import MarkdownEditor from './MarkdownEditor'
import type { EditorProps } from './props'

/* A table and the place of a drawing on a screen: what a writer meets, presses and types. What is
   done to a text is held without a screen (`table.test.ts`, `untouched.test.ts`); here, that the
   screen does it, says it, and can be used with no pointer. */

const TABLE = '| Ime | Cena |\n|---|---|\n| prvi | 10 |\n| drugi | 20 |'
const STRIP = ['Dodaj red', 'Dodaj kolonu', 'Obriši red', 'Obriši kolonu']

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
const strips = () => screen.getAllByRole('group', { name: 'Redovi i kolone' })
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
    expect(screen.queryAllByRole('group', { name: 'Redovi i kolone' })).toHaveLength(0)
  })

  it('is made by the button, which cannot act inside one and says so', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Reči' })

    put('Reči')

    expect(button('Tabela')).toHaveAttribute('title', 'Tabela')
    expect(button('Tabela')).not.toHaveAttribute('aria-disabled')

    await user.click(button('Tabela'))
    await user.keyboard('Glava')

    expect(last(onChange)).toBe('Reči\n\n| Glava | |\n|---|---|\n| | |\n| | |')
    expect(button('Tabela')).toHaveAttribute('aria-disabled', 'true')

    await user.click(button('Tabela'))

    expect(within(box()).getAllByRole('table')).toHaveLength(1)
  })

  it('is written with the keyboard alone: from cell to cell, a row more, and out of it both ways', async () => {
    const user = setupUser()
    const { onChange, onLeave } = draw({ value: `Pre\n\n${TABLE}` })

    put('Cena')
    await user.tab()
    await user.keyboard('X')

    expect(last(onChange)).toContain('| prviX | 10 |')

    await user.tab({ shift: true })
    await user.keyboard('Y')

    expect(last(onChange)).toContain('| Ime | CenaY |')

    put('20')
    await user.tab()

    /* From the last cell to the buttons, and the first of them adds a row and gives the cursor to it. */
    expect(button('Dodaj red')).toHaveFocus()

    await user.keyboard('{Enter}')
    await user.keyboard('nov')

    expect(last(onChange)).toMatch(/\| drugi \| 20 \|\n\| nov \| \|$/)
    expect(box()).toHaveFocus()

    await user.tab()
    await user.tab()

    for (const name of STRIP) {
      expect(button(name)).toHaveFocus()
      await user.tab()
    }

    expect(button('Posle')).toHaveFocus()
    expect(onLeave).toHaveBeenCalledTimes(1)

    put('Ime')
    await user.tab({ shift: true })

    expect(button('Tabela')).toHaveFocus()
  })

  it('gives its keys to a cell: Enter to the one under it, and no line, no join and no paragraph from the others', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n${TABLE}` })

    put('Cena')
    await user.keyboard('{Shift>}{Enter}{/Shift}{Delete}')

    expect(onChange).not.toHaveBeenCalled()

    await user.keyboard('{Enter}A{ArrowDown}')

    expect(last(onChange)).toContain('| prvi | 10A |')
    expect(last(onChange)).toMatch(/^Pre\n\n\| Ime \|/)
  })

  it('makes room in front of a table that begins a text with the arrow up, and between two with the arrow down', async () => {
    const user = setupUser()
    const two = draw({ value: `${TABLE}\n\n| c |\n|---|` })

    put('20')
    await user.keyboard('{ArrowDown}Izmedju')

    expect(last(two.onChange)).toBe(`${TABLE}\n\nIzmedju\n\n| c |\n|---|`)

    two.unmount()

    const { onChange } = draw({ value: TABLE })

    put('Ime')
    await user.keyboard('{ArrowUp}Uvod')

    expect(last(onChange)).toBe(`Uvod\n\n${TABLE}`)
  })

  it('changes by its buttons where the cursor is, and grows at its end where the cursor is elsewhere', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n${TABLE}` })

    put('Pre')

    expect(button('Obriši red')).toHaveAttribute('aria-disabled', 'true')
    expect(button('Dodaj red')).not.toHaveAttribute('aria-disabled')
    /* Out of the order of focus while the cursor is not in the table. */
    expect(button('Dodaj red')).toHaveAttribute('tabindex', '-1')

    await user.click(button('Obriši red'))
    await user.click(button('Obriši kolonu'))

    expect(onChange).not.toHaveBeenCalled()

    await user.click(button('Dodaj kolonu'))

    expect(last(onChange)).toContain('| Ime | Cena | |\n|---|---|---|')

    put('prvi')

    expect(button('Obriši red')).toHaveAttribute('tabindex', '0')

    await user.click(button('Obriši red'))

    expect(last(onChange)).not.toContain('prvi')

    await user.click(button('Obriši kolonu'))

    expect(last(onChange)).toBe('Pre\n\n| Cena | |\n|---|---|\n| 20 | |')
  })

  it('leaves the cells of what is typed or cut over several, and says what was cut', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `Pre\n\n${TABLE}` })
    const held = new Map<string, string>()
    const clipboardData = {
      clearData: () => held.clear(),
      setData: (type: string, value: string) => held.set(type, value),
      getData: (type: string) => held.get(type) ?? '',
    }

    put('Cena', 'drugi')
    fireEvent.cut(box(), { clipboardData })

    expect(last(onChange)).toBe('Pre\n\n| Ime | |\n|---|---|\n| | |\n| | 20 |')
    expect(held.get('text/plain')).toContain('| prvi | 10 |')

    await user.keyboard('{Control>}z{/Control}')

    expect(last(onChange)).toBe(`Pre\n\n${TABLE}`)
  })

  it('takes a dragged word into a cell as a word, and one dropped elsewhere as the editor always did', () => {
    const { onChange } = draw({ value: `Pre\n\n${TABLE}` })
    const dataTransfer = { getData: (type: string) => (type === 'text/plain' ? 'a|b' : ''), files: [] }
    /* Where the word is let go, which jsdom, with nothing laid out, has to be told. */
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

    letGoAfter('prvi')

    expect(last(onChange)).toBe(`Pre\n\n${TABLE.replace('prvi', 'prvia/b')}`)

    letGoAfter('Pre')

    expect(last(onChange)).toBe(`Prea|b\n\n${TABLE.replace('prvi', 'prvia/b')}`)
  })

  it('takes a link from the box for links into the cell the cursor is in', async () => {
    const user = setupUser()
    const { onChange } = draw({ tables: true, value: '| a | b |\n|---|---|\n| y | x |' })

    put('x')

    await user.click(button('Veza'))
    await user.type(screen.getByLabelText(/^Ispis/), 'cena')
    await user.type(screen.getByLabelText(/^Link/), 'primer.rs')
    await user.click(button('Dodaj'))

    expect(last(onChange)).toBe('| a | b |\n|---|---|\n| y | x[cena](https://primer.rs) |')
  })

  it('keeps the buttons of each of two tables, and of each of two editors, to itself', async () => {
    const user = setupUser()
    const english = vi.fn<(text: string) => void>()
    const serbian = vi.fn<(text: string) => void>()
    const both = { maxLength: 2000, tables: true, onLeave: () => undefined }

    renderWithI18n(
      <>
        <MarkdownEditor {...both} id="sr" leftId="sr-left" label="Srpski" value={`${TABLE}\n\n| c |\n|---|`} onChange={serbian} />
        <MarkdownEditor {...both} id="en" leftId="en-left" label="Engleski" value={TABLE.replace('prvi', 'first')} onChange={english} />
      </>,
    )

    put('prvi', null, box('Srpski'))

    const tabbable = () => strips().map((one) => at(within(one).getAllByRole('button'), 0).getAttribute('tabindex'))

    /* The English one stands where a text is entered, which is its first cell. */
    expect(tabbable()).toEqual(['0', '-1', '0'])

    put('c', null, box('Srpski'))

    expect(tabbable()).toEqual(['-1', '0', '0'])

    /* And Tab from its last cell, which is its only one, reaches the buttons under it and not the first there are. */
    await user.tab()

    expect(within(at(strips(), 1)).getByRole('button', { name: 'Dodaj red' })).toHaveFocus()

    put('prvi', null, box('Srpski'))

    await user.click(within(at(strips(), 0)).getByRole('button', { name: 'Obriši red' }))

    expect(last(serbian)).toBe('| Ime | Cena |\n|---|---|\n| drugi | 20 |\n\n| c |\n|---|')
    expect(english).not.toHaveBeenCalled()

    put('first', null, box('Engleski'))

    expect(tabbable()).toEqual(['0', '-1', '0'])

    await user.click(within(at(strips(), 2)).getByRole('button', { name: 'Obriši kolonu' }))

    expect(last(english)).toBe('| Cena |\n|---|\n| 10 |\n| 20 |')
    expect(serbian).toHaveBeenCalledTimes(1)
  })

  it('is held with the rest of a held form', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: `${TABLE}\n\n[[gallery]]`, drawing: 'prices', locked: true })

    for (const name of [...STRIP, 'Tabela', 'Pomeri gore']) {
      expect(button(name), name).toHaveAttribute('aria-disabled', 'true')
      await user.click(button(name))
    }

    expect(onChange).not.toHaveBeenCalled()
  })

  it('meets every rule axe can ask of it, a drawing beside it', async () => {
    const { container } = draw({ value: `Reči\n\n${TABLE}\n\n[[gallery]]`, drawing: 'ducats' })

    put('prvi')

    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })

    expect(results.passes.length).toBeGreaterThan(0)
    expect(results.violations.map((one) => one.id)).toEqual([])
  })

  it('and all its words are English on the English side', () => {
    draw({ value: `${TABLE}\n\n[[gallery]]`, drawing: 'prices' }, 'en')

    expect(screen.getByRole('group', { name: 'Rows and columns' })).toHaveTextContent(
      'Add a rowAdd a columnDelete the rowDelete the column',
    )
    expect(button('Table')).toBeVisible()
    expect(button('Move up')).toBeVisible()
    expect(button('Move down')).toBeVisible()
    expect(screen.getByRole('group', { name: /^The portal shows the membership price list here/ })).toBeVisible()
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
