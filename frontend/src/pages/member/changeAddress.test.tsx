import { configure, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { inputElement } from '../../test/at'
import { renderAt } from '../../test/render'
import { answeredWith, did, isResource, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * A MEMBER ASKS TO MOVE THE ADDRESS HE SIGNS IN WITH (PDL P28b), measured on the panel that asks: what leaves the
 * browser, what is said before the button and after it, and each way of being told no. Who is drawn the panel is
 * `settingsByStanding.test.tsx`'s, and what the server does with the request is `EmailChangeApiTest`'s.
 */

/* A wait that never succeeds ends by its own sentence and not by the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 2 })

const NEW = 'nova@primer.rs'
const PASSWORD = 'trcim.kroz.sumu.2027'
const SENT = `Na ${NEW} šaljemo poruku za potvrdu. Nova adresa važi tek kad je potvrdiš preko veze iz nje. Ako ne stigne za nekoliko minuta, pogledaj i neželjenu poštu.`

let server: { asked: Asked[]; stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

function theRouteSays(answer: () => Response | Promise<Response>): void {
  server = serverThat((path, init) => {
    if (path === '/api/me/email' && init?.method === 'PUT') {
      return answer()
    }

    return path.startsWith('/api') && !isResource(path) ? answeredWith(404) : null
  })
}

const sent = () => (server?.asked ?? []).filter((one) => one.init?.method === 'PUT')

const panel = async () => within(await screen.findByRole('region', { name: 'Adresa elektronske pošte' }))
const box = async () => (await panel()).getByRole('textbox', { name: /^Nova adresa/ })
const passwordBox = async () => inputElement((await panel()).getByLabelText(/^Tvoja lozinka/))
const button = async () => (await panel()).getByRole('button', { name: 'Promeni adresu' })

async function filled(email = NEW): Promise<void> {
  await setupUser().type(await box(), email)
  await setupUser().type(await passwordBox(), PASSWORD)
}

describe('asking to move the address one signs in with', () => {
  it('says before the button which address stands meanwhile and that the other devices go', async () => {
    renderAt('/sr/podesavanja', 'competitor', '000001')

    expect(await button()).toHaveAccessibleDescription(
      'Na novu adresu stiže poruka sa vezom za potvrdu. Dok je ne potvrdiš, prijavljuješ se starom adresom. Kad je potvrdiš, odjavljuju se svi uređaji osim ovog, a na staru adresu stiže obaveštenje.',
    )
    expect(await box()).toHaveAttribute('autocomplete', 'email')
    expect(await passwordBox()).toHaveAttribute('type', 'password')
    expect(await passwordBox()).toHaveAttribute('autocomplete', 'current-password')
  }, SLOW)

  it('sends the address and the password once, and says which address the link went to', async () => {
    let letGo = (): void => undefined
    theRouteSays(
      () =>
        new Promise<Response>((resolve) => {
          letGo = () => resolve(did())
        }),
    )
    renderAt('/sr/podesavanja', 'competitor', '000001')
    await filled(` ${NEW} `)

    await setupUser().click(await button())
    await waitFor(async () => expect(await button()).toHaveAttribute('aria-disabled', 'true'))
    await setupUser().click(await button())
    /* Typed after the press: the sentence names what was sent, not what stands in the box. */
    await setupUser().type(await box(), 'x')
    letGo()

    const said = await (await panel()).findByRole('status')

    expect(said).toHaveTextContent(SENT)
    await waitFor(() => expect(said).toHaveFocus())
    expect(sent().map((one) => [one.path, JSON.parse(String(one.init?.body))])).toEqual([
      ['/api/me/email', { email: NEW, password: PASSWORD }],
    ])
    expect((await panel()).queryByLabelText(/^Tvoja lozinka/)).not.toBeInTheDocument()
  }, SLOW)

  it('brings the form back empty for another address, the password with it', async () => {
    theRouteSays(did)
    renderAt('/sr/podesavanja', 'competitor', '000001')
    await filled()
    await setupUser().click(await button())
    await setupUser().click(await (await panel()).findByRole('button', { name: 'Upiši drugu adresu' }))

    expect(await box()).toHaveValue('')
    expect(await box()).toHaveFocus()
    expect(await passwordBox()).toHaveValue('')
    expect((await panel()).queryByRole('status')).not.toBeInTheDocument()
  }, SLOW)

  it.each([
    ['theFormIsNotComplete', 400, 'Nova adresa i lozinka moraju da budu popunjene.', 'form'],
    ['theAddressIsNotOne', 400, 'Nova adresa nije ispravna adresa elektronske pošte.', 'address'],
    ['thePasswordIsWrong', 400, 'Lozinka nije tačna. Pokušaj ponovo.', 'password'],
    ['theAddressIsAlreadyHis', 400, 'Ovo je već adresa tvog naloga.', 'address'],
    ['theAddressIsTaken', 409, 'Ova adresa je već registrovana na drugom nalogu. Upiši drugu.', 'address'],
    ['tooManyAttempts', 429, 'Previše pokušaja. Pokušaj ponovo za sat vremena.', 'form'],
  ])('says why it was refused, beside the box it is about: %s', async (reason, status, words, about) => {
    theRouteSays(() => refused(reason, status))
    renderAt('/sr/podesavanja', 'competitor', '000001')
    await filled()
    await setupUser().click(await button())

    expect(await (await panel()).findByRole('alert')).toHaveTextContent(words)

    for (const [one, name] of [
      [await box(), 'address'],
      [await passwordBox(), 'password'],
    ] as const) {
      expect(one, name).toHaveAttribute('aria-invalid', String(about === name))

      if (about === name) {
        expect(one, name).toHaveAccessibleDescription(words)
      } else {
        expect(one, name).not.toHaveAccessibleDescription()
      }
    }

    expect(await box()).toHaveValue(NEW)
    expect(await passwordBox()).toHaveValue(PASSWORD)
    expect(await button()).toHaveAttribute('aria-disabled', 'false')

    /* And it stops being said the moment either box is typed into. */
    await setupUser().type(reason === 'thePasswordIsWrong' ? await passwordBox() : await box(), 'x')
    expect((await panel()).queryByRole('alert')).not.toBeInTheDocument()
  }, SLOW)

  it('names each empty box, puts the cursor in the first of them, and asks the server nothing', async () => {
    theRouteSays(did)
    renderAt('/sr/podesavanja', 'competitor', '000001')

    await setupUser().type(await box(), '  ')
    await setupUser().click(await button())
    expect(await box()).toHaveFocus()
    expect(await box()).toHaveAccessibleDescription('Ovo polje je obavezno.')
    expect(await passwordBox()).toHaveAccessibleDescription('Ovo polje je obavezno.')

    await setupUser().type(await box(), NEW)
    expect(await box()).toHaveAttribute('aria-invalid', 'false')
    expect(await box()).not.toHaveAccessibleDescription()
    expect(await passwordBox()).toHaveAttribute('aria-invalid', 'true')

    await setupUser().click(await button())
    expect(await passwordBox()).toHaveFocus()

    await setupUser().type(await passwordBox(), 'x')
    expect(await passwordBox()).toHaveAttribute('aria-invalid', 'false')
    expect(await passwordBox()).not.toHaveAccessibleDescription()
    expect(sent()).toEqual([])
  }, SLOW)
})
