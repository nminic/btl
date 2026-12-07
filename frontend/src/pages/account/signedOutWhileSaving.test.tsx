import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { Locale } from '../../i18n/config'
import en from '../../i18n/en.json'
import { I18nProvider } from '../../i18n/I18nProvider'
import sr from '../../i18n/sr.json'
import { WhatTheServerSaid } from '../admin/WhatTheServerSaid'
import type { Answer } from './askTheServer'
import { ServerSaid } from './ServerSaid'

/**
 * THE SESSION ENDED UNDER A WRITE (owner, 06.12.2026, `btl-produkt/PDL.md`, „Kad sesija istekne usred
 * upisa"): a bare 401 is said as „you were signed out meanwhile, nothing was saved", with the way to
 * the sign-in page beside it, and it is said by both homes of the sentence (`ServerSaid`, and the
 * queues of administration through `WhatTheServerSaid`).
 *
 * <p><b>The words are the coordinator's proposal and the PDL says so</b>; what the owner chose is
 * that the screen says the reader was signed out meanwhile and what he typed stays in the form. That
 * is why the link opens a new tab: the same tab would unmount the form.
 */
type Trouble = Exclude<Answer, { got: 'done' }>

afterEach(cleanup)

function drawn(ui: React.ReactElement, locale: Locale = 'sr') {
  return render(
    <I18nProvider locale={locale}>
      <MemoryRouter>{ui}</MemoryRouter>
    </I18nProvider>,
  )
}

const BARE_401: Trouble = { got: 'wrong', status: 401 }

describe.each([
  ['ServerSaid', (answer: Trouble) => <ServerSaid answer={answer} refusals={{}} />],
  ['WhatTheServerSaid', (answer: Trouble) => <WhatTheServerSaid answer={answer} />],
] as const)('a bare 401 on a write, said by %s', (_name, draw) => {
  it.each([
    ['sr', sr],
    ['en', en],
  ] as const)('says the reader was signed out and nothing was saved, in %s', (locale, dictionary) => {
    drawn(draw(BARE_401), locale)

    expect(screen.getByRole('alert')).toHaveTextContent(dictionary.server.signedOut)
    expect(screen.getByRole('alert')).not.toHaveTextContent('401')
    expect(en.server.signedOut).not.toBe(sr.server.signedOut)
  })

  it('offers the sign-in page in a NEW tab, so the form that was typed stays where it is', () => {
    drawn(draw(BARE_401))

    const link = screen.getByRole('link', { name: sr.server.signedOutOpen })

    expect(link).toHaveAttribute('href', '/sr/prijava')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')?.split(' ')).toContain('noopener')
  })

  it('reads the link together with the sentence it answers', () => {
    drawn(draw(BARE_401), 'en')

    expect(screen.getByRole('link', { name: en.server.signedOutOpen })).toHaveAccessibleDescription(
      en.server.signedOut,
    )
    expect(screen.getByRole('link', { name: en.server.signedOutOpen })).toHaveAttribute(
      'href',
      '/en/prijava',
    )
  })

  it.each([
    [{ got: 'wrong', status: 404 }, 'wrong'],
    [{ got: 'wrong', status: 409 }, 'wrong'],
    [{ got: 'wrong', status: 500 }, 'wrong'],
    [{ got: 'wrong', status: 400 }, 'malformed'],
  ] as const)('leaves %j with its own sentence and no link to sign in', (answer, key) => {
    drawn(draw(answer))

    expect(screen.getByRole('alert')).toHaveTextContent(
      sr.server[key].replace('{status}', String(answer.status)),
    )
    expect(screen.queryByRole('link', { name: sr.server.signedOutOpen })).toBeNull()
  })

  it('leaves a 403, which is the token refused, with its own sentence', () => {
    drawn(draw({ got: 'rejected' }))

    expect(screen.getByRole('alert')).toHaveTextContent(sr.server.rejected)
    expect(screen.queryByRole('link', { name: sr.server.signedOutOpen })).toBeNull()
  })

  it('leaves “no answer” with its own sentence', () => {
    drawn(draw({ got: 'nothing' }))

    expect(screen.getByRole('alert')).toHaveTextContent(sr.server.nothing)
    expect(screen.queryByRole('link', { name: sr.server.signedOutOpen })).toBeNull()
  })
})

describe('what a route says about its own 401', () => {
  it('comes first, as for every other number', () => {
    drawn(<ServerSaid answer={BARE_401} refusals={{}} numbers={{ 401: 'server.nothing' }} />)

    expect(screen.getByRole('alert')).toHaveTextContent(sr.server.nothing)
    expect(screen.queryByRole('link', { name: sr.server.signedOutOpen })).toBeNull()
  })

  it('is not asked about by a number that is not 401', () => {
    drawn(<ServerSaid answer={BARE_401} refusals={{}} numbers={{ 404: 'server.nothing' }} />)

    expect(screen.getByRole('alert')).toHaveTextContent(sr.server.signedOut)
    /* AND THE WAY TO SIGN IN IS THERE, which is the half of the answer this case used to leave unread:
       a table of numbers the route gives a meaning to is not a reason to take the link away (review of
       PR 886, round 1). */
    expect(screen.getByRole('link', { name: sr.server.signedOutOpen })).toHaveAttribute('href', '/sr/prijava')
  })

  it('keeps the way to sign in on a screen whose route names refusals of its own', () => {
    drawn(<ServerSaid answer={BARE_401} refusals={{ theLinkIsNotValid: 'server.nothing' }} />)

    expect(screen.getByRole('alert')).toHaveTextContent(sr.server.signedOut)
    expect(screen.getByRole('link', { name: sr.server.signedOutOpen })).toHaveAttribute('href', '/sr/prijava')
  })

  it('keeps the way to sign in on a screen that hands in both a map of refusals and a table of numbers', () => {
    drawn(
      <ServerSaid
        answer={BARE_401}
        refusals={{ theLinkIsNotValid: 'server.nothing' }}
        numbers={{ 404: 'server.nothing' }}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent(sr.server.signedOut)
    expect(screen.getByRole('link', { name: sr.server.signedOutOpen })).toHaveAttribute('href', '/sr/prijava')
  })
})
