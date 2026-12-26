import { configure, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { ClockProvider } from '../../clock/ClockProvider'
import { I18nProvider } from '../../i18n/I18nProvider'
import { renderAt } from '../../test/render'
import { answeredWith, did, isResource, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { ConfirmNewAddress } from './ConfirmNewAddress'

/**
 * THE SCREEN THE LINK SENT TO A NEW ADDRESS OPENS (`EmailChangeApi`, PDL P28b). Opening it sends nothing: the
 * address moves only when the button is pressed, because a mail scanner opens links too.
 */

/* A wait that never succeeds ends by its own sentence and not by the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 2 })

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

const button = () => screen.getByRole('button', { name: 'Potvrdi novu adresu' })

describe('the link sent to a new address', () => {
  it('sends nothing on the way in, and says what the button will do', async () => {
    theRouteSays(did)
    renderAt(AT)

    expect(await screen.findByText('Pritisni dugme da nova adresa počne da važi.')).toHaveAttribute('role', 'status')
    expect(screen.getByRole('heading', { level: 1, name: 'Potvrda nove adrese' })).toBeVisible()
    expect(button()).toHaveAttribute('aria-disabled', 'false')
    expect(screen.queryByRole('link', { name: 'Prijava' })).not.toBeInTheDocument()
    expect(sent()).toEqual([])
  }, SLOW)

  it('sends nothing on the way in under StrictMode either, and one request on a press', async () => {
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

    await screen.findByRole('button', { name: 'Potvrdi novu adresu' })
    expect(sent()).toEqual([])

    await setupUser().click(button())
    await screen.findByText(/^Nova adresa važi od sada/)
    expect(sent()).toHaveLength(1)
  }, SLOW)

  it('spends the link on a press, on the route of a new address and once for two presses', async () => {
    let letGo = (): void => undefined
    theRouteSays(
      () =>
        new Promise<Response>((resolve) => {
          letGo = () => resolve(did())
        }),
    )
    renderAt(AT)

    await setupUser().click(await screen.findByRole('button', { name: 'Potvrdi novu adresu' }))
    await waitFor(() => expect(button()).toHaveAttribute('aria-disabled', 'true'))
    await setupUser().click(button())
    expect(screen.getByText('Potvrđujemo novu adresu, samo trenutak.')).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    letGo()
    const said = await screen.findByText(/^Nova adresa važi od sada\. Prijavljuješ se njom/)

    await waitFor(() => expect(said).toHaveFocus())
    expect(screen.queryByRole('button', { name: 'Potvrdi novu adresu' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Prijava' })).toHaveAttribute('href', '/sr/prijava')
    expect(sent().map((one) => [one.path, one.init?.method, one.init?.body])).toEqual([
      ['/api/email-change', 'POST', JSON.stringify({ token: 'iz-poruke' })],
    ])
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
    await setupUser().click(await screen.findByRole('button', { name: 'Potvrdi novu adresu' }))

    const alert = await screen.findByRole('alert')

    expect(alert).toHaveTextContent(words)
    await waitFor(() => expect(alert.parentElement).toHaveFocus())
    expect(screen.queryByRole('button', { name: 'Potvrdi novu adresu' })).not.toBeInTheDocument()
    expect(screen.queryByText(/^Nova adresa važi od sada/)).not.toBeInTheDocument()
  }, SLOW)

  it.each([
    ['there is no network', () => Promise.reject(new TypeError('offline')), null],
    ['the server is not there', () => answeredWith(503), null],
    ['the request could not be proven', () => answeredWith(403), null],
    ['there were too many tries', () => answeredWith(429), null],
    ['a reason nobody knows', () => refused('aReasonNobodyKnows'), 'aReasonNobodyKnows'],
  ])('keeps the button for another try when %s', async (_, failure, words) => {
    let tries = 0
    theRouteSays(() => (++tries === 1 ? failure() : did()))
    renderAt(AT)
    await setupUser().click(await screen.findByRole('button', { name: 'Potvrdi novu adresu' }))

    const alert = await screen.findByRole('alert')

    if (words !== null) {
      expect(alert).toHaveTextContent(words)
    }

    expect(button()).toHaveAttribute('aria-disabled', 'false')
    expect(screen.getByText('Pritisni dugme da nova adresa počne da važi.')).toBeVisible()

    await setupUser().click(button())

    await screen.findByText(/^Nova adresa važi od sada/)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(sent()).toHaveLength(2)
  }, SLOW)

  it('takes the sentence away while it tries again, so that the same one is announced again', async () => {
    let tries = 0
    let letGo = (): void => undefined
    theRouteSays(() =>
      ++tries === 1
        ? answeredWith(503)
        : new Promise<Response>((resolve) => {
            letGo = () => resolve(answeredWith(503))
          }),
    )
    renderAt(AT)
    await setupUser().click(await screen.findByRole('button', { name: 'Potvrdi novu adresu' }))
    const first = await screen.findByRole('alert')

    await setupUser().click(button())
    await screen.findByText('Potvrđujemo novu adresu, samo trenutak.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    letGo()
    expect(await screen.findByRole('alert')).not.toBe(first)
  }, SLOW)

  it('asks for nothing when the address carries no link', async () => {
    theRouteSays(did)
    renderAt('/sr/potvrda-nove-adrese')

    expect(await screen.findByText('Otvori vezu iz poruke koju ti je portal poslao.')).toBeVisible()
    expect(sent()).toEqual([])
  }, SLOW)
})
