import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { I18nProvider } from '../../i18n/I18nProvider'
import { setupUser } from '../../test/user'
import { ServerSaid } from './ServerSaid'
import { SignedOutWhileSaving } from './SignedOutWhileSaving'
import { TheSiteIsLocked } from './TheSiteIsLocked'

/**
 * WHAT A REFUSAL IS WHEN IT STANDS INSIDE THE BUBBLE OF `Toast` (owner, PDL, „Oblačić poruke ostaje „samo kako sam
 * rekao””: „donji ugao, 4 sekunde, isto za uspeh i grešku. Odbijeni detalji iz R4: hitna najava greške
 * (`role="alert"`)”). The bubble is a polite status, so the words inside it carry no alert of their own; every other
 * screen keeps the alert it always had, and that is asked here too, because a default that flipped would silence
 * forty screens at once.
 */

afterEach(cleanup)

function drawn(node: React.ReactNode) {
  render(
    <I18nProvider locale="sr">
      <MemoryRouter>{node}</MemoryRouter>
    </I18nProvider>,
  )
}

const REFUSED = { got: 'refused', reason: 'theMemberHasAPassword' } as const
const SESSION_ENDED = { got: 'wrong', status: 401 } as const

describe('a sentence of the server drawn inside the bubble', () => {
  it.each([
    ['a refusal by name', <ServerSaid key="r" answer={REFUSED} refusals={{ theMemberHasAPassword: 'server.malformed' }} announce={false} />],
    ['a locked site', <ServerSaid key="l" answer={{ got: 'locked' }} refusals={{}} announce={false} />],
    ['a session that ended', <ServerSaid key="s" answer={SESSION_ENDED} refusals={{}} announce={false} />],
    ['the lock drawn on its own', <TheSiteIsLocked key="t" announce={false} />],
    ['the session drawn on its own', <SignedOutWhileSaving key="o" answer={SESSION_ENDED} announce={false} />],
  ])('is not an alert: %s', (_name, node) => {
    drawn(node)

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('keeps the way to a new tab for the keyboard: the link is in the tab order', async () => {
    drawn(<ServerSaid answer={{ got: 'locked' }} refusals={{}} announce={false} />)

    const link = screen.getByRole('link', { name: 'Otvori u novoj kartici' })

    expect(link).not.toHaveAttribute('tabindex')
    await setupUser().tab()
    expect(link).toHaveFocus()
  })

  it('still says the words, and keeps the way to a new tab where there is one', () => {
    drawn(<ServerSaid answer={{ got: 'locked' }} refusals={{}} announce={false} />)

    expect(screen.getByText(/Pregledač je zaboravio pristupnu šifru/)).toBeVisible()
    expect(screen.getByRole('link', { name: 'Otvori u novoj kartici' })).toBeInTheDocument()
  })
})

describe('the same sentences on every other screen', () => {
  it.each([
    ['a refusal by name', <ServerSaid key="r" answer={REFUSED} refusals={{ theMemberHasAPassword: 'server.malformed' }} />],
    ['a locked site', <ServerSaid key="l" answer={{ got: 'locked' }} refusals={{}} />],
    ['a session that ended', <ServerSaid key="s" answer={SESSION_ENDED} refusals={{}} />],
    ['the lock drawn on its own', <TheSiteIsLocked key="t" />],
    ['the session drawn on its own', <SignedOutWhileSaving key="o" answer={SESSION_ENDED} />],
  ])('stay an alert: %s', (_name, node) => {
    drawn(node)

    expect(screen.getByRole('alert')).toBeInTheDocument()
  })
})
