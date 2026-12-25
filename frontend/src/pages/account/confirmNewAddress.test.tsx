import { configure, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { ClockProvider } from '../../clock/ClockProvider'
import { I18nProvider } from '../../i18n/I18nProvider'
import { renderAt } from '../../test/render'
import { answeredWith, did, isResource, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { ConfirmNewAddress } from './ConfirmNewAddress'

/**
 * THE SCREEN THE LINK SENT TO A NEW ADDRESS OPENS (`EmailChangeApi`, PDL P28b). Nothing is typed and nothing is
 * pressed, so every case is about what it asked for on the way in and what it said about the answer.
 */

/* A wait that never succeeds ends by its own sentence and not by the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 4 })

/** The address as the letter carries it, with no language in it. */
const AT = '/potvrda-nove-adrese?token=iz-poruke'

let server: { asked: Asked[]; stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

/** The route answers what a case says, and everything else is the disc. */
function theRouteSays(answer: () => Response | Promise<Response>): void {
  server = serverThat((path) => {
    if (path === '/api/email-change') {
      return answer()
    }

    return path.startsWith('/api') && !isResource(path) ? answeredWith(404) : null
  })
}

const sent = () => (server?.asked ?? []).filter((one) => one.init?.method !== undefined)

describe('the link sent to a new address', () => {
  it('is spent once on the way in, on the route of a new address and on no other', async () => {
    theRouteSays(did)
    renderAt(AT)

    expect(await screen.findByText(/^Nova adresa važi od sada\. Prijavljuješ se njom/)).toBeVisible()
    expect(screen.getByRole('heading', { level: 1, name: 'Potvrda nove adrese' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Prijava' })).toHaveAttribute('href', '/sr/prijava')
    expect(sent().map((one) => [one.path, one.init?.method, one.init?.body])).toEqual([
      ['/api/email-change', 'POST', JSON.stringify({ token: 'iz-poruke' })],
    ])
  }, SLOW)

  it('is asked about once under StrictMode', async () => {
    theRouteSays(did)
    render(
      <StrictMode>
        <ClockProvider>
          <MemoryRouter initialEntries={['/?token=iz-poruke']}>
            <I18nProvider locale="sr">
              <ConfirmNewAddress />
            </I18nProvider>
          </MemoryRouter>
        </ClockProvider>
      </StrictMode>,
    )

    await screen.findByText(/^Nova adresa važi od sada/)
    await waitFor(() => expect(sent()).toHaveLength(1))
  }, SLOW)

  it('says only that it is working until the answer is in', async () => {
    let letGo = (): void => undefined
    theRouteSays(
      () =>
        new Promise<Response>((resolve) => {
          letGo = () => resolve(did())
        }),
    )
    renderAt(AT)

    expect(await screen.findByText('Potvrđujemo novu adresu, samo trenutak.')).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Prijava' })).not.toBeInTheDocument()

    letGo()
    expect(await screen.findByText(/^Nova adresa važi od sada/)).toBeVisible()
  }, SLOW)

  it.each([
    ['theLinkIsNotValid', 400, 'Veza je istekla ili je već iskorišćena. Prijavi se i zatraži novu u Podešavanjima.'],
    [
      'theAddressIsTaken',
      409,
      'Ova adresa je u međuvremenu registrovana na drugom nalogu, pa tvoja nije promenjena. Upiši drugu u Podešavanjima.',
    ],
  ])('says what is wrong when it is refused: %s', async (reason, status, words) => {
    theRouteSays(() => refused(reason, status))
    renderAt(AT)

    expect(await screen.findByRole('alert')).toHaveTextContent(words)
    expect(screen.queryByText(/^Nova adresa važi od sada/)).not.toBeInTheDocument()
  }, SLOW)

  it('asks for nothing when the address carries no link', async () => {
    theRouteSays(did)
    renderAt('/sr/potvrda-nove-adrese')

    expect(await screen.findByText('Otvori vezu iz poruke koju ti je portal poslao.')).toBeVisible()
    expect(sent()).toEqual([])
  }, SLOW)
})
