import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { renderWithI18n } from '../test/render'

/* The wrapper as it is on the portal. Every other file is handed the editor itself in its place
   (`test/setup.ts` says why), so this is the one case that sees it load. */
const { TextEditor, TOOLS_IN_THE_ROW } = await vi.importActual<typeof import('./TextEditor')>('./TextEditor')

describe('the editor of a written text, as the portal loads it', () => {
  it('holds its place while it loads, takes no key there, and is the editor once it has', async () => {
    const { container } = renderWithI18n(
      <TextEditor
        id="opis"
        value="**Reči** po članu [[#c7]] i članu [[#gone]] i [obrazac](https://example.org/prijava)"
        maxLength={100}
        references={{ kind: 'article', targets: [{ key: 'c7', number: 11, kind: 'article', title: 'Rok', within: '' }] }}
        leftId="opis-left"
        label="Opis"
        onChange={() => undefined}
        onLeave={() => undefined}
      />,
    )

    /* The place first: the editor's shape, hidden from the reader whole, and nothing in it that could be typed
       into or pressed. Asked with `hidden: true`, because a query without it skips whatever `aria-hidden` covers and
       so answers null about anything inside the place, which measures nothing. The link in the text IS drawn there,
       and that it is not reached by Tab is `visibility: hidden`, which jsdom cannot see: Chrome measures it
       (`geometry/textEditorArrival.geometry.ts`, as does the height of the place). */
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('textbox', { hidden: true })).toBeNull()
    expect(screen.queryByRole('button', { hidden: true })).toBeNull()
    expect(container.firstElementChild).toContainElement(screen.getByRole('link', { hidden: true, name: 'obrazac' }))

    /* What the text refers to is a number there already, and never the key. */
    expect(container.firstElementChild).toHaveTextContent('Reči po članu 11 i članu ? i obrazac')

    /* And then the editor, with the text it was handed. */
    const box = await screen.findByRole('textbox', { name: 'Opis' })

    expect(within(box).getByText('Reči').tagName).toBe('STRONG')
    expect(screen.getByRole('button', { name: 'Podebljano' })).toBeVisible()
  })

  it('holds as many squares in its row as the editor has buttons there', async () => {
    renderWithI18n(
      <TextEditor
        id="opis"
        value=""
        maxLength={100}
        leftId="opis-left"
        label="Opis"
        onChange={() => undefined}
        onLeave={() => undefined}
      />,
    )

    const tools = await screen.findByRole('group', { name: 'Oblikovanje teksta' })

    expect(within(tools).getAllByRole('button')).toHaveLength(TOOLS_IN_THE_ROW)
  })
})
