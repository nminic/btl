import { configure, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { clearResourceCache } from '../../data/client'
import { dataOr, usePaymentsDueForTheCount } from '../../data/useResource'
import { QUEUE } from './queues'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'

/* Every wait of this file is given half of the time a case has, so a wait that never succeeds ends the case with the
   assertion's own words and not with the case's clock (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * THE HEADER AND THE NAVIGATION ASK ONLY FOR WHAT THE SERVER WOULD GIVE THE PERSON AT THE KEYBOARD.
 *
 * Owner, PDL 06.12.2026: „Moderator koji se prijavi radi na ekranu po svojim pravima" and „Ekran ne traži oznake
 * kartice koja nije javna, pa nestaje greška u konzoli". The counts beside „Administracija" and beside the queues
 * are made of `GET /api/verification` (404 for a moderator who holds no queue at all) and `GET /api/payments` (404
 * without `queue:payments`), and they were asked for whatever the moderator held: a failed read in the console on
 * every screen of a moderator with one box ticked (e2e phase 1, PR 885). Which of the two is asked is derived by
 * the coordinator on 07.12.2026 from those two decisions, not an option the owner chose.
 *
 * <p>Every case is rendered as a VISITOR and the server names the person (`GET /api/me`), which is how a moderator
 * really arrives, so the boxes are the server's and not the development switch's. No moderator is the only one of
 * his kind: the one with the payments box, the one with a different queue, the one with no queue, and the
 * superadmin, are each a case.
 */

let server: { asked: Asked[]; stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

function aServerThatNames(role: string, rights: readonly string[]): Asked[] {
  server = serverThat((path) =>
    path === '/api/me'
      ? json({
          role,
          account: 7,
          mailLanguage: 'sr',
          seasonsOpenForAReport: [2027],
          mayLeave: false,
          ...(role === 'moderator' ? { rights } : {}),
        })
      : null,
  )

  return server.asked
}

const timesAsked = (asked: Asked[], address: string): number =>
  asked.filter((one) => one.path.split('?')[0] === address).length

/** Lets what is going to be asked be asked: the same pause the counter's own cases leave. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 150))

describe('a moderator who holds one queue and not the payments', () => {
  it('asks for the queue that counts him and never for who owes a fee', async () => {
    /* The racing profile, a queue that stands in the strip (the results are the screen „Događaji” since its phase 4). */
    const asked = aServerThatNames('moderator', ['queue:profiles'])

    renderAt('/sr/administracija/verifikacija/trkacki-profil')

    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Verifikacija' }))

    expect(nav.getByRole('link', { name: /Trkački profil/ })).toBeVisible()
    await waitFor(() => expect(timesAsked(asked, '/api/verification')).toBeGreaterThan(0))
    await settle()

    expect(timesAsked(asked, '/api/payments')).toBe(0)
    expect(timesAsked(asked, '/api/statements/lines')).toBe(0)
  }, SLOW)

  it('asks for the queue from a screen that is not one, where nothing but the header reads it', async () => {
    const asked = aServerThatNames('moderator', ['queue:results'])

    renderAt('/sr')

    await waitFor(() => expect(timesAsked(asked, '/api/verification')).toBeGreaterThan(0))
    await settle()

    expect(timesAsked(asked, '/api/payments')).toBe(0)
  }, SLOW)

  it('is taken from the way into administration to his queue, which is not held up by the answer he never asked for', async () => {
    const asked = aServerThatNames('moderator', ['queue:results'])

    const { router } = renderAt('/sr/administracija')

    await waitFor(() => expect(router.state.location.pathname).toBe(`/sr/${QUEUE.results.path}`))
    expect(timesAsked(asked, '/api/payments')).toBe(0)
  }, SLOW)
})

describe('a moderator who holds the payments and nothing else', () => {
  it('asks for who owes a fee, and for the queue file, which is answered for the queues he holds', async () => {
    const asked = aServerThatNames('moderator', ['queue:payments'])

    renderAt(`/sr/${QUEUE.payments.path}`)

    expect(await screen.findByRole('heading', { level: 1, name: translate(sr, 'sr', QUEUE.payments.labelKey) })).toBeInTheDocument()
    await waitFor(() => expect(timesAsked(asked, '/api/payments')).toBeGreaterThan(0))
    expect(timesAsked(asked, '/api/verification')).toBeGreaterThan(0)
  }, SLOW)
})

describe('a moderator who holds a record and no queue', () => {
  it('asks for neither, and is still taken to the record, because nobody waits for an answer he did not ask for', async () => {
    const asked = aServerThatNames('moderator', ['entity:pricing'])

    const { router } = renderAt('/sr/administracija')

    await waitFor(() => expect(router.state.location.pathname).toBe('/sr/administracija/cenovnik'))
    await settle()

    expect(timesAsked(asked, '/api/verification')).toBe(0)
    expect(timesAsked(asked, '/api/payments')).toBe(0)
  }, SLOW)
})

describe('a moderator who holds the payments, on a screen that is not the payments', () => {
  it('has the header ask who owes a fee, since nothing but the header reads it there', async () => {
    const asked = aServerThatNames('moderator', ['queue:payments'])

    renderAt('/sr')

    await waitFor(() => expect(timesAsked(asked, '/api/payments')).toBeGreaterThan(0))
  }, SLOW)
})

describe('a moderator who holds a queue and a record, and whose queue file has not come back yet', () => {
  it('is taken to the queue that has something waiting once the file arrives, and not to the record before it does', async () => {
    const disc = globalThis.fetch

    /* THE QUEUE FILE IS HELD FOR 400 ms, the answer being the disc's own, and what is held is the only thing that
       tells „waits for the queue file" from „waits for the payments, which he never asked for": with both
       answers instant, the way into administration lands on the queue whichever of the two it waits for. */
    server = serverThat((path) =>
      path === '/api/me'
        ? json({
            role: 'moderator',
            account: 7,
            mailLanguage: 'sr',
            seasonsOpenForAReport: [2027],
            mayLeave: false,
            rights: ['queue:comments', 'entity:pricing'],
          })
        : path === '/api/verification'
          ? new Promise<Response>((resolve) => setTimeout(resolve, 400)).then(() => disc(path))
          : null,
    )

    const { router } = renderAt('/sr/administracija')

    await waitFor(() => expect(router.state.location.pathname).toBe(`/sr/${QUEUE.comments.path}`))
    expect(timesAsked(server.asked, '/api/payments')).toBe(0)
  }, SLOW)
})

describe('the superadmin', () => {
  it('asks for both, which he holds by his role and not by a list', async () => {
    const asked = aServerThatNames('superadmin', [])

    renderAt('/sr/administracija/verifikacija/rezultati')

    await screen.findByRole('navigation', { name: 'Odeljak Verifikacija' })
    await waitFor(() => expect(timesAsked(asked, '/api/payments')).toBeGreaterThan(0))
    expect(timesAsked(asked, '/api/verification')).toBeGreaterThan(0)
  }, SLOW)
})

describe('a reader that stops being asked for', () => {
  it('holds nothing of what it read while it was, so a role that changed leaves no count behind', async () => {
    clearResourceCache()
    server = serverThat((path) => (path === '/api/payments' ? json({ season: 2027, accounts: [] }) : null))

    const { result, rerender } = renderHook(({ may }: { may: boolean }) => usePaymentsDueForTheCount(may), {
      initialProps: { may: true },
    })

    await waitFor(() => expect(dataOr(result.current, null)).not.toBeNull())

    rerender({ may: false })

    expect(result.current.status).toBe('loading')
  }, SLOW)

  it('reads when it starts being asked for, which is how a role that arrives after the first screen gets its counts', async () => {
    clearResourceCache()
    server = serverThat((path) => (path === '/api/payments' ? json({ season: 2027, accounts: [] }) : null))

    const { result, rerender } = renderHook(({ may }: { may: boolean }) => usePaymentsDueForTheCount(may), {
      initialProps: { may: false },
    })

    expect(result.current.status).toBe('loading')

    rerender({ may: true })

    await waitFor(() => expect(dataOr(result.current, null)).not.toBeNull())
  }, SLOW)
})
