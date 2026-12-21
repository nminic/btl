import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../data/client'
import { fakeQueue } from '../test/fakeQueue'
import served from '../test/mock/verification.json'
import { renderAt } from '../test/render'
import sr from '../i18n/sr.json'
import { translate } from '../i18n/translate'
import { QUEUE } from '../pages/admin/queues'
import { serverThat, type Asked } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import { typeATownTheCodebookKnows } from '../test/town'
import { setupUser } from '../test/user'
import { asTheSuperadmin } from '../test/theCardOfTeams'

/**
 * THE NUMBER BESIDE „ADMINISTRACIJA" FOLLOWS THE QUEUE IT COUNTS (PENDING 29561, from the review of
 * the change that made the queue drop after a member's own write).
 *
 * <p><b>The fault, measured on 19.10.2026 and written down by the review.</b> The shell stays
 * mounted from screen to screen, so the counter in the header reads `verification` once, when the
 * moderator arrives, and keeps what it read. A write that queues a row (a comment, a proposed team,
 * a picture) drops the answer from the cache once the server has taken it, and dropping says
 * nothing to a component that already holds the answer it was given: the header read „15" before
 * and after, while the card of the tab beside it went from three to four. That is the one thing
 * `Shell` says cannot happen, that the number over every screen and the column beside the work
 * disagree.
 *
 * <p><b>The axes, each stood on both sides.</b> What changed on the server: a row added (up) and
 * rows taken away (down), so a counter that only ever grows is told apart. WHICH name was dropped:
 * `verification`, which the counter follows, and another name, which it must not read again for
 * (the readers of every other name are as they were, `data/useResource.ts`). Where the drop came
 * from: a real write (a team proposed through the form) and the drop alone.
 */

/* Every wait is given less time than a case has, so a counter that never moves fails on its own
   assertion and not on the clock of the case, which says nothing about what was wrong. */
configure({ asyncUtilTimeout: SLOW / 2 })

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }
})

const DAY = '2026-10-15'

/** The number the header link says is waiting, out of its accessible name. */
async function headerCount(): Promise<number> {
  const link = await screen.findByRole('link', { name: /^Administracija, \d+ na čekanju$/ })
  const said = /(\d+) na čekanju$/.exec(link.getAttribute('aria-label') ?? '')

  return Number(said?.[1])
}

/** The number beside the screen „Timovi” in the navigation (the row „Novi timovi” is gone since phase 3), which the section
 *  counts off the same answer and draws as a digit that a reader hears in words, and does not draw at all while nothing
 *  waits. */
async function tabCount(): Promise<number> {
  const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))
  const link = await nav.findByRole('link', { name: /^Timovi(, |$)/ })

  return Number((link.textContent ?? '').replace(/\D/g, ''))
}

/** How many times the server was asked for the queue. */
function timesAskedForTheQueue(asked: Asked[]): number {
  return asked.filter((one) => one.path === '/api/verification').length
}

describe('the counter in the header', () => {
  it('counts a team the same member proposed, without a reload', async () => {
    /* A REAL WRITE and not the drop alone: the proposal goes through the form to the stand-in for
       `TeamWriteApi`, which puts a card on the queue, and the header is read before and after. The
       header never leaves the document in between. */
    const queue = fakeQueue()

    stops.push(queue.stop)

    const user = setupUser()
    /* THE HEADER IS THE SUM OF THE NUMBERS THE STRIP DRAWS (owner, 21.12.2026, PDL „ODLUKE 21.12.2026 … Timovi faza 3 (PR 946)", (c)), and
       the strip draws the teams on the screen „Timovi", which is the superadmin's alone: a moderator's header does not carry them. So the
       header is read as the superadmin, before and after, and the member proposes as a competitor in between. */
    const { router } = renderAt('/sr/administracija/timovi', 'moderator', '000002', undefined, DAY)

    await asTheSuperadmin(user, router)
    const before = await headerCount()

    await user.selectOptions(await screen.findByLabelText('Uloga'), 'competitor')
    await waitFor(() => {
      expect(screen.getByLabelText('Uloga')).toHaveValue('competitor')
    })
    await router.navigate('/sr/novi-tim')
    await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
    await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
    await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
    await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    await screen.findByRole('heading', { name: 'Predlog je poslat' })
    await asTheSuperadmin(user, router)

    await waitFor(async () => {
      expect(await headerCount()).toBe(before + 1)
    })
  }, SLOW)

  it('follows the queue down as well as up', async () => {
    /* The server stops serving every card of one queue, and drops are the only thing that tells the
       header: a counter that grew by one on every drop would pass the case above and fail this. */
    let gone = false
    const teams = served.filter((one) => one.queue === 'teams')

    expect(teams.length, 'the generated queue holds no teams, so nothing is measured').toBeGreaterThan(0)

    const server = serverThat((path) =>
      path === '/api/verification'
        ? new Response(JSON.stringify(gone ? served.filter((one) => one.queue !== 'teams') : served), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null,
    )

    stops.push(server.stop)

    renderAt('/sr/administracija/timovi', 'superadmin', '000002', undefined, DAY)

    const before = await headerCount()
    const tabBefore = await tabCount()

    expect(tabBefore, 'the navigation counts no teams, so nothing is measured').toBe(teams.length)

    gone = true
    act(() => {
      clearResourceCache('verification')
    })

    /* The header AND the number beside the queue in the navigation: both stand beside the outlet
       and neither is unmounted, and they are counted off one answer. */
    await waitFor(async () => {
      expect(await headerCount()).toBe(before - teams.length)
    })
    await waitFor(async () => {
      expect(await tabCount()).toBe(0)
    })
  }, SLOW)

  it('reads the queue again for a drop of the queue and for no other name', async () => {
    const server = serverThat(() => null)

    stops.push(server.stop)

    renderAt('/sr/administracija/verifikacija/trkacki-profil', 'moderator', '000002', undefined, DAY)
    await headerCount()

    const held = timesAskedForTheQueue(server.asked)

    expect(held, 'the queue was never asked for, so nothing is measured').toBeGreaterThan(0)

    act(() => {
      clearResourceCache('places')
    })
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(timesAskedForTheQueue(server.asked), 'a name the counter does not read made it ask').toBe(held)

    act(() => {
      clearResourceCache('verification')
    })

    await waitFor(() => {
      expect(timesAskedForTheQueue(server.asked)).toBe(held + 1)
    })

    /* And a full clear, which is how the tests start a visit and how nothing in production drops: it
       drops the queue as well, and a counter that did not hear of it would hold the old number. */
    act(() => {
      clearResourceCache()
    })

    await waitFor(() => {
      expect(timesAskedForTheQueue(server.asked)).toBe(held + 2)
    })
  }, SLOW)
})

/**
 * AND THE NUMBER OF WHO OWES A FEE FOLLOWS ITS LIST THE SAME WAY (owner, 26.11.2026: the number beside
 * „Uplate" went down only after a reload).
 *
 * <p>The payments queue is not in the file of verification but a derived list (`GET /api/payments`), and
 * the header and the navigation count it off their own reading of it (`usePaymentsDueForTheCount`). Both
 * are asked, and each on its own, because each reads it for itself: a fix in one leaves the other holding
 * what it read on arriving. Two people owe on arrival and one after the write, so a counter that only
 * ever grows, or never moves, is told apart.
 */
describe('the counters of who owes a fee', () => {
  const OWING = [
    { competitorId: 23, memberNumber: '000031', firstName: 'Jovana', lastName: 'Ilić', city: 'Beograd',
      currency: 'RSD', expected: 4500, price: 4500, balance: 0, mayBeDeleted: false },
    { competitorId: 12, memberNumber: '000004', firstName: 'Marko', lastName: 'Perić', city: 'Beograd',
      currency: 'RSD', expected: 4200, price: 4200, balance: 0, mayBeDeleted: false },
  ]

  /** The number beside „Uplate" in the navigation. */
  async function paymentsTabCount(): Promise<number> {
    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Verifikacija' }))
    const link = nav.getByRole('link', { name: new RegExp(`^${translate(sr, 'sr', QUEUE.payments.labelKey)}, `) })

    return Number((link.textContent ?? '').replace(/\D/g, ''))
  }

  /** Who owes: both people until somebody pays, then only Marko. */
  function serving() {
    let paid = false
    const server = serverThat((path, init) => {
      if (path === '/api/payments' && (init?.method ?? 'GET') === 'GET') {
        return new Response(JSON.stringify({ season: 2027, accounts: paid ? OWING.slice(1) : OWING }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      if (path === '/api/payments' && init?.method === 'POST') {
        paid = true

        return new Response(JSON.stringify({ paymentId: 1 }), { status: 201 })
      }

      if (path === '/api/statements/lines') {
        return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } })
      }

      return null
    })

    stops.push(server.stop)

    return { pay: () => (paid = true) }
  }

  it('counts one fewer in the header and beside „Uplate" once a payment is booked, without a reload', async () => {
    serving()
    const user = setupUser()

    renderAt(`/sr/${QUEUE.payments.path}`, 'moderator', '000002', undefined, DAY)

    const before = await headerCount()

    expect(await paymentsTabCount(), 'the navigation counts nobody owing, so nothing is measured').toBe(2)

    const name = await screen.findByText('Jovana Ilić')
    const row = name.closest('tr') ?? document.body

    await user.type(within(row).getByLabelText('Uplaćeno (RSD)'), '4500')
    await user.click(within(row).getByRole('button', { name: 'Aktiviraj' }))

    await waitFor(async () => {
      expect(await headerCount()).toBe(before - 1)
    })
    await waitFor(async () => {
      expect(await paymentsTabCount()).toBe(1)
    })
  }, SLOW)

  it('follows a drop of the list from another screen, and does not move for a drop of another name', async () => {
    const { pay } = serving()

    renderAt('/sr/administracija/verifikacija/trkacki-profil', 'moderator', '000002', undefined, DAY)

    const before = await headerCount()

    expect(await paymentsTabCount()).toBe(2)

    pay()
    act(() => {
      clearResourceCache('places')
    })
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(await headerCount(), 'a name the counter does not read made it read the list again').toBe(before)

    act(() => {
      clearResourceCache('payments')
    })

    await waitFor(async () => {
      expect(await headerCount()).toBe(before - 1)
    })
    await waitFor(async () => {
      expect(await paymentsTabCount()).toBe(1)
    })
  }, SLOW)
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
