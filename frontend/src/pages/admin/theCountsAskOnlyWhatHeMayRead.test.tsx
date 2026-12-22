import { configure, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { dataOr } from '../../data/useResource'
import { usePendingForTheCount } from './pending'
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
 * kartice koja nije javna, pa nestaje greška u konzoli". The way into administration and the alarm of the strip read
 * `GET /api/verification` (404 for a moderator who holds no queue at all), and the numbers read `GET /api/roster`, which
 * the screen „Takmičari” reads and nobody but the superadmin may open while the rights are not carried over. Asked for
 * whatever the moderator held, each was a failed read in the console on every screen of a moderator with one box ticked
 * (e2e phase 1, PR 885). Not to ask is derived by the coordinator on 07.12.2026 from those two decisions, not an option
 * the owner chose. The list of who owes a fee (`GET /api/payments`), the third, is asked by nobody since phase 5d of
 * „Takmičari”, and the cases hold that too.
 *
 * <p>Every case is rendered as a VISITOR and the server names the person (`GET /api/me`), which is how a moderator
 * really arrives, so the boxes are the server's and not the development switch's. No moderator is the only one of
 * his kind: the one with one queue, the one with a queue and a record, the one with no queue, and the superadmin,
 * are each a case.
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

describe('a moderator who holds one queue', () => {
  it('asks for the queue file from a screen that is not a queue, and never for the people or for who owes a fee', async () => {
    const asked = aServerThatNames('moderator', ['queue:payments', 'entity:leagues'])

    renderAt('/sr/administracija/lige')

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
    await waitFor(() => expect(timesAsked(asked, '/api/verification')).toBeGreaterThan(0))
    await settle()

    expect(timesAsked(asked, '/api/roster')).toBe(0)
    expect(timesAsked(asked, '/api/payments')).toBe(0)
  }, SLOW)
})

describe('a moderator who holds a record and no queue', () => {
  it('asks for neither, and is still taken to the record, because nobody waits for an answer he did not ask for', async () => {
    const asked = aServerThatNames('moderator', ['entity:pricing'])

    const { router } = renderAt('/sr/administracija')

    await waitFor(() => expect(router.state.location.pathname).toBe('/sr/administracija/cenovnik'))
    await settle()

    expect(timesAsked(asked, '/api/verification')).toBe(0)
    expect(timesAsked(asked, '/api/roster')).toBe(0)
  }, SLOW)
})

describe('a moderator who holds a queue and a record, and whose queue file has not come back yet', () => {
  it('is taken to the queue that has something waiting once the file arrives, and not to the record before it does', async () => {
    const disc = globalThis.fetch

    /* THE QUEUE FILE IS HELD FOR 400 ms, the answer being the disc's own: with the answer instant, the way into
       administration lands on the queue whether it waits for the file or not. */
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
    const stoodAt: string[] = []

    router.subscribe((state) => stoodAt.push(state.location.pathname))

    /* The address of the comments leads on to the screen „Događaji”, which turns him away, so where he was sent is read
       off the way and not off the end of it. */
    await waitFor(() => expect(stoodAt).toContain('/sr/administracija/dogadjaji'))
    expect(stoodAt).not.toContain('/sr/administracija/cenovnik')
  }, SLOW)
})

describe('the superadmin', () => {
  it('asks for the queue file and for the people, which he holds by his role and not by a list', async () => {
    const asked = aServerThatNames('superadmin', [])

    renderAt('/sr/administracija/lige')

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
    await waitFor(() => expect(timesAsked(asked, '/api/roster')).toBeGreaterThan(0))
    await waitFor(() => expect(timesAsked(asked, '/api/verification')).toBeGreaterThan(0))
    await settle()
    expect(timesAsked(asked, '/api/payments')).toBe(0)
  }, SLOW)
})

describe('a reader that stops being asked for', () => {
  it('holds nothing of what it read while it was, so a role that changed leaves no count behind', async () => {
    clearResourceCache()
    server = serverThat((path) => (path === '/api/verification' ? json([]) : null))

    const { result, rerender } = renderHook(({ may }: { may: boolean }) => usePendingForTheCount(may), {
      initialProps: { may: true },
    })

    await waitFor(() => expect(dataOr(result.current, null)).not.toBeNull())

    rerender({ may: false })

    expect(result.current.status).toBe('loading')
  }, SLOW)

  it('reads when it starts being asked for, which is how a role that arrives after the first screen gets its counts', async () => {
    clearResourceCache()
    server = serverThat((path) => (path === '/api/verification' ? json([]) : null))

    const { result, rerender } = renderHook(({ may }: { may: boolean }) => usePendingForTheCount(may), {
      initialProps: { may: false },
    })

    expect(result.current.status).toBe('loading')

    rerender({ may: true })

    await waitFor(() => expect(dataOr(result.current, null)).not.toBeNull())
  }, SLOW)
})
