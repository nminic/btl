import { act, screen, waitFor, within } from '@testing-library/react'
import axe from 'axe-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { at, must } from '../../test/at'
import { renderWithI18n } from '../../test/render'
import { setupUser } from '../../test/user'
import { I18nProvider } from '../../i18n/I18nProvider'
import type { References } from '../references'
import MarkdownEditor from './MarkdownEditor'
import type { EditorProps } from './props'

/**
 * „POZOVI SE NA ČLAN” (the plan of 25.12.2026): the article is chosen and never typed, and what the text keeps is its key.
 * The numbers here are neither the order of the list nor the digits of the keys, so a text that kept any of those says so.
 */
const ARTICLES: References = {
  kind: 'article',
  targets: [
    { key: 's9', number: 4, kind: 'section', title: 'Članarina', within: '' },
    { key: 'c7', number: 11, kind: 'article', title: 'Cena i rokovi', within: '4. Članarina' },
    { key: 'c2', number: 12, kind: 'article', title: 'Povraćaj', within: '4. Članarina' },
    { key: 'c5', number: 25, kind: 'article', title: '', within: '8. Takmičarske kategorije' },
  ],
}
const SECTIONS: References = { kind: 'section', targets: [{ key: 's9', number: 5, kind: 'section', title: 'Koliko čuvamo', within: '' }] }

const drawnWith = (props: Partial<EditorProps>, onChange: (text: string) => void) => (
  <MarkdownEditor
    id="tekst"
    value=""
    maxLength={2000}
    leftId="tekst-left"
    label="Tekst"
    tables
    references={ARTICLES}
    onChange={onChange}
    onLeave={() => undefined}
    {...props}
  />
)

function draw(props: Partial<EditorProps> = {}) {
  const onChange = vi.fn<(text: string) => void>()

  return { ...renderWithI18n(drawnWith(props, onChange), 'sr'), onChange }
}

afterEach(() => vi.restoreAllMocks())

const box = () => screen.getByRole('textbox', { name: 'Tekst' })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const last = (spy: { mock: { calls: string[][] } }) => spy.mock.calls.at(-1)?.[0]
const sheet = (name = 'Pozovi se na član') => screen.getByRole('dialog', { name })
const search = () => within(sheet()).getByRole('textbox', { name: 'Traži po broju ili naslovu' })
const offered = (name?: string) => within(within(sheet(name)).getByRole('list')).queryAllByRole('button').map((one) => one.textContent)
const drawn = () => [...box().querySelectorAll<HTMLElement>('.page-reference')]

/** The cursor after these words, which are the whole of a text of the editor. */
function put(words: string, offset = words.length): void {
  const walker = document.createTreeWalker(box(), NodeFilter.SHOW_TEXT)
  let found = walker.nextNode()

  while (found !== null && found.textContent !== words) {
    found = walker.nextNode()
  }

  const node = must(found, `the words ${words}`)
  const range = document.createRange()

  range.setStart(node, offset)
  act(() => {
    box().focus()
    document.getSelection()?.removeAllRanges()
    document.getSelection()?.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
  })
}

describe('a reference in the text', () => {
  it('is drawn as the number its box has, with its title, and is kept as the key', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po članu [[#c7]] i sekciji [[#s9]].' })

    expect(box()).toHaveTextContent('Po članu 11 i sekciji 4.')
    expect(drawn().map((one) => one.title)).toEqual(['Cena i rokovi', 'Članarina'])

    put(' i sekciji ')
    await user.keyboard('X')
    expect(last(onChange)).toBe('Po članu [[#c7]] i sekciji X[[#s9]].')
  })

  it('says another number the moment its box has one, and the text is not changed for it', () => {
    const { onChange, rerender } = draw({ value: 'Po članu [[#c7]].\n\n| Rok | {x} [[#c7]] |\n|---|---|\n| a | b |' })

    expect(within(box()).getByRole('columnheader', { name: '{x} 11' })).toBeVisible()
    rerender(
      <I18nProvider locale="sr">
        {drawnWith(
          { value: 'Po članu [[#c7]].\n\n| Rok | {x} [[#c7]] |\n|---|---|\n| a | b |', references: { ...ARTICLES, targets: ARTICLES.targets.map((one) => (one.key === 'c7' ? { ...one, number: 12 } : one)) } },
          onChange,
        )}
      </I18nProvider>,
    )
    expect(box()).toHaveTextContent('Po članu 12.')
    expect(within(box()).getByRole('columnheader', { name: '{x} 12' })).toBeVisible()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('is copied as it is kept, and pasted as the reference it was', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po članu **[[#c7]]**.' })

    expect(at(drawn(), 0).closest('strong')).not.toBeNull()
    put('Po članu ')
    await user.keyboard('{Control>}a{/Control}')

    const copied = must(await user.copy(), 'what was copied')

    expect(copied.getData('text/plain')).toBe('Po članu **[[#c7]]**.')
    await user.keyboard('X')
    expect(last(onChange)).toBe('X')
    await user.paste(copied)
    expect(last(onChange)).toBe('XPo članu **[[#c7]]**.')
    expect(drawn().map((one) => one.textContent)).toEqual(['11'])
  })

  it('is a question mark in a drawn table once its box is gone, because the window of the table is where it is put right', () => {
    draw({ value: '| Rok | [[#gone]] i [[#c7]] |\n|---|---|\n| a | b |' })
    expect(within(box()).getByRole('columnheader', { name: '? i 11' })).toBeVisible()
  })

  it('is the words it is where the screen numbers nothing', () => {
    draw({ value: 'Po članu [[#c7]].', references: undefined })
    expect(box()).toHaveTextContent('Po članu [[#c7]].')
    expect(screen.queryByRole('button', { name: /^Pozovi se/ })).toBeNull()
  })

  it.each([
    [ARTICLES, 'obrisan član'],
    [SECTIONS, 'obrisana sekcija'],
  ])('says in words that its box is gone, and a press on them chooses another (%#)', async (references, words) => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po [[#gone]].', references })

    expect(at(drawn(), 0)).toHaveTextContent(words)
    expect(at(drawn(), 0)).toHaveClass('page-reference--gone')
    expect(at(drawn(), 0).title).toBe('Klikni da izabereš drugi.')
    await user.click(at(drawn(), 0))

    const asks = screen.getByRole('dialog')

    await user.click(within(within(asks).getByRole('list')).getAllByRole('button')[0] ?? asks)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(last(onChange)).toBe(references === ARTICLES ? 'Po [[#c7]].' : 'Po [[#s9]].')
  })

  it('is chosen and not changed by a press on one that leads somewhere', async () => {
    const user = setupUser()

    draw({ value: 'Po [[#gone]] i [[#c7]].' })
    await user.click(at(drawn(), 1))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens no window by a press on one that is gone while the text is held', async () => {
    const user = setupUser()

    draw({ value: 'Po [[#gone]] i [[#c7]].', locked: true })
    await user.click(at(drawn(), 0))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button('Pozovi se na član')).toHaveAttribute('aria-disabled', 'true')
    await user.click(button('Pozovi se na član'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('says under the text where the chosen one leads, and is changed by Enter', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po [[#c7]]' })

    expect(screen.queryByText(/^Vodi na/)).toBeNull()
    put('Po ')
    await user.keyboard('{ArrowRight}')
    expect(await screen.findByText('Vodi na Član 11. Cena i rokovi')).toBeVisible()

    await user.keyboard('{Enter}')
    expect(within(sheet()).getByRole('button', { name: /^11\. / })).toHaveAttribute('aria-current', 'true')
    await user.type(search(), '12{Enter}')
    expect(last(onChange)).toBe('Po [[#c2]]')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(box()).toHaveFocus()
  })

  it('says of a section that it is one', async () => {
    const user = setupUser()

    draw({ value: 'Po [[#s9]]' })
    put('Po ')
    await user.keyboard('{ArrowRight}')
    expect(await screen.findByText('Vodi na sekciju 4. Članarina')).toBeVisible()
  })
})

describe('the window that chooses it', () => {
  it('finds an article by its number and by the words of its title and of its section, however they are typed', async () => {
    const user = setupUser()

    draw({ value: 'Po članu' })
    put('Po članu')
    await user.click(button('Pozovi se na član'))
    expect(search()).toHaveFocus()
    expect(offered()).toEqual(['11. Cena i rokovi 4. Članarina', '12. Povraćaj 4. Članarina', '25. (bez naslova) 8. Takmičarske kategorije'])

    for (const [typed, left] of [
      ['1', ['11', '12']],
      ['2', ['25']],
      ['povracaj', ['12']],
      ['CLANARINA', ['11', '12']],
      ['takmicarske', ['25']],
    ] as const) {
      await user.clear(search())
      await user.type(search(), typed)
      expect(offered().map((one) => one?.split('.')[0]), typed).toEqual(left)
    }

    await user.clear(search())
    await user.type(search(), 'nema ga')
    expect(offered()).toEqual([])
    expect(within(sheet()).getByRole('status')).toHaveTextContent('Nema nijednog sa tim brojem ili rečima.')
    await user.keyboard('{Enter}')
    expect(sheet()).toBeVisible()
  })

  it('writes it after the word with a blank of its own, and what is typed next goes on after it', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po članu' })

    put('Po članu')
    await user.click(button('Pozovi se na član'))
    await user.type(search(), '11{Enter}')
    expect(last(onChange)).toBe('Po članu [[#c7]]')
    await waitFor(() => expect(box()).toHaveFocus())
    await user.keyboard(' i')
    expect(last(onChange)).toBe('Po članu [[#c7]] i')
  })

  /* TWO NUMBERS WITH NOTHING BETWEEN THEM READ AS ONE, and the server puts out no such text (the review of PR 1016). */
  it.each([
    ['before a digit', '5 dana', 0, '[[#c7]] 5 dana'],
    ['after a digit', 'stav 5', 6, 'stav 5 [[#c7]]'],
    ['between two digits', 'od 55', 4, 'od 5 [[#c7]] 5'],
    ['before a word', 'dana', 0, '[[#c7]]dana'],
    ['after a blank', 'Po ', 3, 'Po [[#c7]]'],
    ['after a bracket', '(', 1, '([[#c7]]'],
  ])('keeps it apart from a number that stands beside it: %s', async (_named, words, offset, kept) => {
    const user = setupUser()
    const { onChange } = draw({ value: `${words}\n\nPosle` })

    put(words.trim() === words ? words : words.trimEnd(), Math.min(offset, words.trimEnd().length))

    if (words !== words.trimEnd()) {
      await user.keyboard(' ')
    }

    await user.click(button('Pozovi se na član'))
    await user.type(search(), '11{Enter}')
    expect(last(onChange)).toBe(`${kept}\n\nPosle`)
  })

  it.each([
    ['after another reference', 'Po [[#c2]]', '{End}', 'Po [[#c2]] [[#c7]]'],
    ['before another reference', '[[#c2]] je', '{Home}', '[[#c7]] [[#c2]] je'],
  ])('keeps it apart from another reference: %s', async (_named, value, key, kept) => {
    const user = setupUser()
    const { onChange } = draw({ value })
    const paragraph = must(box().querySelector('p'), 'the paragraph')
    const range = document.createRange()

    range.setStart(paragraph, key === '{Home}' ? 0 : 2)
    act(() => {
      box().focus()
      document.getSelection()?.removeAllRanges()
      document.getSelection()?.addRange(range)
      document.dispatchEvent(new Event('selectionchange'))
    })
    await user.click(button('Pozovi se na član'))
    await user.type(search(), '11{Enter}')
    expect(last(onChange)).toBe(kept)
  })

  it('stands at the beginning of a line without a blank before it', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Videti\nčlan' })

    put('član', 0)
    await user.click(button('Pozovi se na član'))
    await user.type(search(), '12')
    await user.keyboard('{Enter}')
    expect(last(onChange)).toBe('Videti\n[[#c2]]član')
    /* The text kept trims the beginning of a line, so the blank is looked for where he sees it. */
    expect(box().textContent).toBe('Videti12član')
  })

  it('goes from the box for searching to the ones found and back, by the arrows and by Enter', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po' })

    put('Po')
    await user.click(button('Pozovi se na član'))
    /* More than one is left, so Enter takes none of them. */
    await user.keyboard('{Enter}')
    expect(button(/^11\. /)).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(button(/^12\. /)).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(button(/^25\. /)).toHaveFocus()
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}')
    expect(search()).toHaveFocus()
    /* Nothing is found, so there is nowhere to go. */
    await user.keyboard('zzz{ArrowDown}')
    expect(search()).toHaveFocus()
    await user.clear(search())
    await user.keyboard('{ArrowDown}{ArrowDown}x{Enter}')
    expect(last(onChange)).toBe('Po [[#c2]]')
  })

  it('offers the sections where he asks for one, and the articles again', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po' })

    put('Po')
    await user.click(button('Pozovi se na član'))
    await user.click(button('Sekcija umesto člana'))
    expect(offered('Pozovi se na sekciju')).toEqual(['4. Članarina '])
    expect(within(sheet('Pozovi se na sekciju')).getByRole('textbox')).toHaveFocus()
    await user.click(button('Član umesto sekcije'))
    expect(offered()).toHaveLength(3)
    await user.click(button('Sekcija umesto člana'))
    await user.click(button(/^4\. Članarina/))
    expect(last(onChange)).toBe('Po [[#s9]]')
  })

  it('offers sections and nothing else on a page of sections', async () => {
    const user = setupUser()

    draw({ value: 'Po', references: SECTIONS })
    put('Po')
    await user.click(button('Pozovi se na sekciju'))
    expect(offered('Pozovi se na sekciju')).toEqual(['5. Koliko čuvamo '])
    expect(screen.queryByRole('button', { name: /umesto/ })).toBeNull()
  })

  it('is left by Escape and by its button with nothing written, keeps Tab in itself, and has no fault axe can see', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: 'Po' })

    put('Po')
    await user.click(button('Pozovi se na član'))
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(button('Otkaži')).toHaveFocus()
    await user.keyboard('{Tab}')
    expect(search()).toHaveFocus()
    await user.keyboard('{Tab}')
    expect(button(/^11\. /)).toHaveFocus()
    expect((await axe.run(sheet(), { rules: { 'color-contrast': { enabled: false } } })).violations).toEqual([])

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(box()).toHaveFocus()

    await user.click(button('Pozovi se na član'))
    await user.click(button('Otkaži'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('is not offered in the place of a table, where the window of the table takes a number', async () => {
    const user = setupUser()

    draw({ value: '| a | b |\n|---|---|\n| 1 | 2 |' })
    await user.click(button('Izmeni tabelu'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Otkaži' }))
    expect(button('Pozovi se na član')).toHaveAttribute('aria-disabled', 'true')
    await user.click(button('Pozovi se na član'))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('a reference in a box that is full', () => {
  const FULL = 'Rok je po članu'

  it('is not put in, and the window stays and says why', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: FULL, maxLength: FULL.length + 6 })
    const said = () => within(sheet()).getByRole('alert')

    put(FULL)
    await user.click(button('Pozovi se na član'))
    expect(said()).toHaveTextContent('')
    await user.click(within(sheet()).getByRole('button', { name: /Povraćaj/ }))

    expect(said()).toHaveTextContent(`Dosta je, granica je ${FULL.length + 6} znak.`)
    expect(onChange).not.toHaveBeenCalled()

    /* Asked for again, it says nothing until something is chosen. */
    await user.click(within(sheet()).getByRole('button', { name: 'Otkaži' }))
    await user.click(button('Pozovi se na član'))
    expect(said()).toHaveTextContent('')
  })

  it('takes one that fits to the letter', async () => {
    const user = setupUser()
    const kept = `${FULL} [[#c2]]`
    const { onChange } = draw({ value: FULL, maxLength: kept.length })

    put(FULL)
    await user.click(button('Pozovi se na član'))
    await user.click(within(sheet()).getByRole('button', { name: /Povraćaj/ }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(last(onChange)).toBe(kept)
  })
})

describe('a reference in a table', () => {
  const TABLE = '| Rok | Gde |\n|---|---|\n| kraj | član [[#c7]] |'
  const cell = (row: number, column: number) => screen.getByRole('textbox', { name: `Red ${row}, kolona ${column}` })

  it('is a number in braces in its field, and stays a reference when the table is written into the text', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TABLE })

    await user.click(button('Izmeni tabelu'))
    expect(cell(2, 2)).toHaveValue('član {11}')
    expect(screen.getByText(/^Za podebljano/)).toHaveTextContent('Broj člana u vitičastim zagradama, na primer {5}, prati taj član kad mu se broj promeni. Za broj sekcije piši {sekcija 5}.')
    await user.type(cell(2, 1), ' po {{12} i {{sekcija 4}')
    await user.click(button('Upiši u tekst'))
    expect(last(onChange)).toBe('| Rok | Gde |\n|---|---|\n| kraj po [[#c2]] i [[#s9]] | član [[#c7]] |')
    expect(within(box()).getByRole('cell', { name: 'kraj po 12 i 4' })).toBeVisible()
  })

  it('says how a section is typed where a page of articles gets its word wrong', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TABLE })

    await user.click(button('Izmeni tabelu'))
    await user.clear(cell(2, 2))
    await user.type(cell(2, 2), 'po {{sekciju 4}')
    await user.click(button('Upiši u tekst'))
    expect(screen.getByText('{sekciju 4} ne može tako da se upiše. Za sekciju upiši reč i broj, na primer {sekcija 4}.')).toBeVisible()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('says which number nothing has, and writes nothing until it is put right', async () => {
    const user = setupUser()
    const { onChange } = draw({ value: TABLE, references: { ...SECTIONS, targets: [...SECTIONS.targets, { key: 'c7', number: 1, kind: 'section', title: 'Prva', within: '' }] } })

    await user.click(button('Izmeni tabelu'))
    expect(screen.getByText(/^Za podebljano/)).toHaveTextContent('Broj sekcije u vitičastim zagradama, na primer {5}, prati tu sekciju kad joj se broj promeni.')
    await user.clear(cell(2, 2))
    await user.type(cell(2, 2), 'član {{99}')
    await user.click(button('Upiši u tekst'))
    expect(screen.getByText('{99} ne vodi nigde, jer tog broja nema. Ispravi ga ili obriši zagrade.')).toBeVisible()
    expect(onChange).not.toHaveBeenCalled()

    /* Written with a word, which is the other sentence (owner, 26.12.2026), and put back under the first one. */
    await user.clear(cell(2, 2))
    await user.type(cell(2, 2), 'po {{sekcija br. 1}')
    await user.click(button('Upiši u tekst'))
    expect(screen.getByText('{sekcija br. 1} ne može tako da se upiše. Upiši samo broj, na primer {1}.')).toBeVisible()
    await user.clear(cell(2, 2))
    await user.type(cell(2, 2), 'po {{član 1}')
    await user.click(button('Upiši u tekst'))
    expect(screen.getByText('{član 1} ne može tako da se upiše. Upiši samo broj, na primer {5}.')).toBeVisible()
    await user.clear(cell(2, 2))
    await user.type(cell(2, 2), '{{98}')
    await user.click(button('Upiši u tekst'))
    expect(screen.getByText('{98} ne vodi nigde, jer tog broja nema. Ispravi ga ili obriši zagrade.')).toBeVisible()
    expect(onChange).not.toHaveBeenCalled()

    await user.clear(cell(2, 2))
    await user.type(cell(2, 2), 'član {{5}')
    await user.click(button('Upiši u tekst'))
    expect(last(onChange)).toBe('| Rok | Gde |\n|---|---|\n| kraj | član [[#s9]] |')
  })
})
