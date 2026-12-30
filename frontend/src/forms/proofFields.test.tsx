import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { inputElement } from '../test/at'
import { renderWithI18n } from '../test/render'
import { setupUser } from '../test/user'
import { FormRenderer } from './FormRenderer'
import { prijava } from './definitions'
import type { FormDef, FormValues } from './types'

/**
 * THE PROOF AS ONE CHOICE (owner, 30.12.2026, over the draft), drawn from the definition the two forms of a result ship, so
 * what counts as proof is the rule of the portal and not one written here.
 */
const PROOF: FormDef = { ...prijava, fields: prijava.fields.filter((one) => one.proof === true) }
const NAMES = ['Link', 'Slika', 'Komentar'] as const
type Kind = (typeof NAMES)[number]
const MISSING = 'Nedostaje dokaz. Dodaj link, sliku ili komentar.'
const PICTURE = new File(['sat'], 'sat.jpg', { type: 'image/jpeg' })

const button = (name: Kind) => screen.getByRole('button', { name })
const open = () => NAMES.filter((name) => button(name).getAttribute('aria-expanded') === 'true')
const link = () => screen.getByLabelText(/^Link ka zvaničnim/)
const picture = () => screen.getByLabelText(/^Slika kao dokaz/)
const comment = () => screen.getByLabelText(/^Komentar/)
const said = () => [...document.querySelectorAll('.field__error')].map((one) => one.textContent)

function theProof(initial: FormValues = {}, form = PROOF) {
  const user = setupUser()
  const sent = vi.fn()
  /** The files as the screen is handed them, which is what it would send. */
  const files = vi.fn()

  renderWithI18n(<FormRenderer form={form} initial={initial} onSubmit={sent} onPicture={files} />)

  return { user, sent, files, send: () => user.click(screen.getByRole('button', { name: 'Pošalji rezultat' })) }
}

describe('the choice of the proof', () => {
  it('stands as three buttons and no field, in one group that says what is enough', () => {
    theProof()

    expect(screen.getByRole('group', { name: 'Dokaz' })).toHaveAccessibleDescription(
      'Dovoljan je jedan. Uz sliku ide i kratak komentar.',
    )
    expect(open()).toEqual([])
    expect(document.querySelectorAll('input, textarea')).toHaveLength(0)
  })

  it('opens the one that is pressed, with the cursor in it, and closes it again while it is empty', async () => {
    const { user } = theProof()

    await user.click(button('Link'))
    expect(open()).toEqual(['Link'])
    expect(link()).toHaveFocus()
    /* The keyboard of an address on a telephone, and never the check of an address by the browser. */
    expect([link().getAttribute('inputmode'), link().getAttribute('type')]).toEqual(['url', 'text'])
    expect(button('Link')).toHaveAttribute('aria-controls', 'proof-link')

    await user.click(button('Link'))
    expect(open()).toEqual([])
    expect(button('Link')).not.toHaveAttribute('aria-controls')
  })

  it('keeps more than one open, in the order of the form and not of the presses', async () => {
    const { user } = theProof()

    await user.click(button('Komentar'))
    await user.click(button('Link'))

    expect(open()).toEqual(['Link', 'Komentar'])
    expect(link().compareDocumentPosition(comment()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeGreaterThan(0)
  })

  it('goes to a field that holds something rather than closing it', async () => {
    const { user } = theProof()

    await user.click(button('Link'))
    await user.type(link(), 'https://primer.rs')
    await user.click(button('Link'))

    expect(link()).toHaveValue('https://primer.rs')
    expect(link()).toHaveFocus()
  })

  it('opens the choice of a picture in the same press, and the comment it owes with it', async () => {
    const { user } = theProof()
    const chosen = vi.fn()

    document.addEventListener('click', (event) => {
      if (event.target instanceof HTMLInputElement) {
        chosen(event.target.type)
      }
    })
    await user.click(button('Slika'))

    expect(chosen).toHaveBeenCalledExactlyOnceWith('file')
    expect(open()).toEqual(['Slika', 'Komentar'])

    /* The change itself, because `user.upload` puts the cursor back on the box after it, which a browser does before it. */
    fireEvent.change(picture(), { target: { files: [PICTURE] } })
    expect(comment()).toHaveFocus()
    expect(comment()).toBeRequired()
    expect(comment()).toHaveAccessibleDescription(/Napiši odakle je rezultat/)
  })

  it('does not close the comment while a picture asks for it', async () => {
    const { user } = theProof()

    await user.click(button('Slika'))
    await user.click(button('Komentar'))
    expect(open()).toEqual(['Slika', 'Komentar'])
    expect(comment()).toHaveFocus()

    await user.type(comment(), 'Sat')
    await user.click(screen.getByRole('button', { name: 'Ukloni komentar' }))
    expect(open()).toEqual(['Slika', 'Komentar'])
    expect(comment()).toHaveValue('')
    expect(comment()).toHaveFocus()
  })
})

describe('the cross beside a proof', () => {
  it.each([
    ['link', 'Link', 'Ukloni link', { link: 'https://primer.rs', comment: 'Sat' }, ['Komentar']],
    ['comment', 'Komentar', 'Ukloni komentar', { link: 'https://primer.rs', comment: 'Sat' }, ['Link']],
  ] as const)('closes and empties the %s alone, and leaves the cursor on its button', async (_, name, cross, start, left) => {
    const { user } = theProof(start)

    expect(open()).toEqual(['Link', 'Komentar'])
    await user.click(screen.getByRole('button', { name: cross }))

    expect(open()).toEqual(left)
    expect(button(name)).toHaveFocus()
    /* What stands in the other is untouched. */
    expect(inputElementOrWords(name === 'Link' ? comment() : link())).toBe(name === 'Link' ? 'Sat' : 'https://primer.rs')

    await user.click(button(name))
    expect(inputValue(name)).toBe('')
  })

  it('closes an unwritten comment with the picture that opened it, and takes the file back from the screen', async () => {
    const { user, files } = theProof()

    await user.click(button('Slika'))
    await user.upload(picture(), PICTURE)
    await user.click(screen.getByRole('button', { name: 'Ukloni sliku' }))

    expect(open()).toEqual([])
    expect(button('Slika')).toHaveFocus()
    expect(files.mock.calls).toEqual([[PICTURE], [null]])
  })

  it('holds no picture once the choice of another is given up, which empties the box in Chrome', async () => {
    const { user, files, sent, send } = theProof()

    await user.click(button('Slika'))
    await user.upload(picture(), PICTURE)
    fireEvent.change(picture(), { target: { files: [] } })
    await send()

    expect(files.mock.calls).toEqual([[PICTURE], [null]])
    expect(open()).toEqual(['Slika', 'Komentar'])
    expect(said()).toEqual(['Nedostaje dokaz. Dodaj link, sliku ili komentar.'])
    expect(sent).not.toHaveBeenCalled()
  })

  it('leaves a written comment, which is a proof of its own, and says nothing more about it', async () => {
    const { user, send } = theProof()

    await user.click(button('Slika'))
    await user.upload(picture(), PICTURE)
    await send()
    expect(said()).toEqual(['Uz sliku napiši odakle je rezultat.'])

    await user.click(screen.getByRole('button', { name: 'Ukloni sliku' }))
    expect(said()).toEqual([])

    await user.click(button('Slika'))
    await user.type(comment(), 'Sat')
    await user.click(screen.getByRole('button', { name: 'Ukloni sliku' }))
    expect(open()).toEqual(['Komentar'])
    expect(comment()).toHaveValue('Sat')
  })
})

function inputElementOrWords(one: HTMLElement) {
  return one instanceof HTMLTextAreaElement ? one.value : inputElement(one).value
}

function inputValue(name: 'Link' | 'Komentar') {
  return inputElementOrWords(name === 'Link' ? link() : comment())
}

describe('a proof that arrives with the form', () => {
  it('opens what it holds and nothing else', () => {
    theProof({ comment: 'Sat' })

    expect(open()).toEqual(['Komentar'])
  })

  it('keeps a link open under the reader who empties it to write another', async () => {
    const { user } = theProof({ link: 'https://primer.rs/staro' })

    await user.clear(link())
    await user.type(link(), 'https://primer.rs/novo')

    expect(link()).toHaveValue('https://primer.rs/novo')
  })
})

describe('what is said about the proof', () => {
  it('is said once under the buttons where nothing is open, and the cursor goes to the first of them', async () => {
    const { user, sent, send } = theProof()

    await send()

    expect(said()).toEqual([MISSING])
    expect(button('Link')).toHaveFocus()
    for (const name of NAMES) {
      expect(button(name)).toHaveAccessibleDescription(MISSING)
    }
    expect(sent).not.toHaveBeenCalled()

    await user.click(button('Komentar'))
    expect(said()).toEqual([])
  })

  it('is said once on the first field that is open, and the cursor goes there', async () => {
    const { user, send } = theProof()

    await user.click(button('Komentar'))
    await user.type(comment(), '   ')
    await send()

    expect(said()).toEqual([MISSING])
    expect(comment()).toHaveFocus()
    expect(comment()).toHaveAttribute('aria-invalid', 'true')
    expect(button('Link')).not.toHaveAccessibleDescription(MISSING)
  })

  it('is said in the words of the form that has its own', async () => {
    const { send } = theProof({}, { ...PROOF, proofMissingKey: 'newResult.needsProof' })

    await send()

    expect(said()).toEqual([expect.stringContaining('Uz izmenu uračunatog rezultata mora da ide dokaz')])
  })

  it('says of a link that it is not one, and goes on saying it', async () => {
    const { user, send } = theProof()

    await user.click(button('Link'))
    await user.type(link(), 'trka.rs')
    await send()
    expect(said()).toEqual(['Link mora da počinje sa http:// ili https://.'])
    expect(link()).toHaveFocus()

    await user.click(button('Komentar'))
    await user.type(comment(), 'Sat')
    expect(said()).toEqual(['Link mora da počinje sa http:// ili https://.'])
  })

  it.each([
    ['a link', { link: 'https://primer.rs' }, true],
    ['words alone', { comment: 'Sat' }, true],
    ['a picture with words', { photo: 'sat.jpg', comment: 'Sat' }, true],
    ['all three', { link: 'https://primer.rs', photo: 'sat.jpg', comment: 'Sat' }, true],
    ['a picture alone', { photo: 'sat.jpg' }, false],
    ['a picture and a link, without words', { link: 'https://primer.rs', photo: 'sat.jpg' }, false],
    ['nothing', {}, false],
  ])('sends %s or not, by the rules of the league', async (_, start: FormValues, goes) => {
    const { sent, send } = theProof(start)

    await send()

    expect(sent.mock.calls.length > 0).toBe(goes)
  })

  it('marks what is still asked for and nothing else', async () => {
    const { user } = theProof()

    await user.click(button('Link'))
    await user.click(button('Slika'))
    expect([link(), comment()].map((one) => one.getAttribute('aria-required'))).toEqual(['true', 'true'])
    expect(picture()).not.toHaveAttribute('aria-required')

    await user.type(link(), 'https://primer.rs')
    /* The link is what proves it now, so it stays asked for and the words beside it do not. */
    expect(link()).toHaveAttribute('aria-required', 'true')
    expect(comment()).not.toHaveAttribute('aria-required')
    expect(screen.queryByText(/neobavezno/)).toBeNull()
  })
})
