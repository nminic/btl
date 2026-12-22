import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../data/client'
import { fakeQueue } from '../test/fakeQueue'
import served from '../test/mock/verification.json'
import { renderAt } from '../test/render'
import roster from '../test/mock/roster.json'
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
  it('is the sum of the numbers the strip draws, and of nothing that waits in an old queue beside them', async () => {
    /* „Zaglavlje „Administracija N” je zbir brojeva koji stoje uz stavke trake” (owner, 21.12.2026). The biographies and the
       photographs wait on the same list as the teams and are counted once, by people, beside „Takmičari”. */
    for (const queue of ['profiles', 'payments']) {
      expect(served.filter((one) => one.queue === queue).length, `nothing waits in ${queue}, so nothing is measured`).toBeGreaterThan(0)
    }

    renderAt('/sr/administracija/lige', 'superadmin', '000002', undefined, DAY)

    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))
    const numbered = async (name: string) =>
      Number(/(\d+) na čekanju$/.exec((await nav.findByRole('link', { name: new RegExp(`^${name}, `) })).getAttribute('aria-label') ?? '')?.[1])
    const sum = (await numbered('Takmičari')) + (await numbered('Timovi')) + (await numbered('Događaji'))

    expect(sum).toBeGreaterThan(0)
    expect(await headerCount()).toBe(sum)
  }, SLOW)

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

    renderAt('/sr/administracija/lige', 'superadmin', '000002', undefined, DAY)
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
 * AND THE NUMBER OF PEOPLE WITH WORK FOLLOWS ITS LIST THE SAME WAY. The decision was made for the number beside „Uplate”
 * (owner, 26.11.2026: it went down only after a reload), and since phase 5d of „Takmičari” that work is counted on the list
 * of the screen „Takmičari” (`GET /api/roster`), by people.
 *
 * <p>Both the header and the strip are asked, and each on its own, because each reads the list for itself: a fix in one leaves
 * the other holding what it read on arriving. Work waits on five people on arrival and on four after the write, so a
 * counter that only ever grows, or never moves, is told apart.
 */
describe('the counters of the people with work', () => {
  /** The number beside „Takmičari” in the navigation. */
  async function peopleTabCount(): Promise<number> {
    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))
    const link = await nav.findByRole('link', { name: /^Takmičari, / })

    return Number((link.textContent ?? '').replace(/\D/g, ''))
  }

  /** The served list until somebody pays, then the same without the task of the payment. */
  function serving() {
    let paid = false
    const server = serverThat((path, init) => {
      if (path === '/api/roster' && (init?.method ?? 'GET') === 'GET') {
        const competitors = roster.competitors.map((one) =>
          paid ? { ...one, tasks: one.tasks.filter((task) => task.kind !== 'payment') } : one,
        )

        return new Response(JSON.stringify({ ...roster, competitors }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      if (path === '/api/payments' && init?.method === 'POST') {
        paid = true

        return new Response(JSON.stringify({ paymentId: 1 }), { status: 201 })
      }

      return null
    })

    stops.push(server.stop)

    return { pay: () => (paid = true) }
  }

  it('count one fewer in the header and beside „Takmičari” once a payment is booked, without a reload', async () => {
    serving()
    const user = setupUser()

    renderAt('/sr/administracija/takmicari', 'superadmin', '000002', undefined, DAY)

    expect(await peopleTabCount(), 'the navigation counts nobody, so nothing is measured').toBe(5)

    const before = await headerCount()

    await user.click(await screen.findByRole('button', { name: 'Potvrdi uplatu' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Aktiviranje članstva, 2027' })).getByRole('button', { name: 'Aktiviraj' }))

    await waitFor(async () => {
      expect(await peopleTabCount()).toBe(4)
    })
    await waitFor(async () => {
      expect(await headerCount()).toBe(before - 1)
    })
  }, SLOW)

  it('follow a drop of the list from another screen, and do not move for a drop of another name', async () => {
    const { pay } = serving()

    renderAt('/sr/administracija/lige', 'superadmin', '000002', undefined, DAY)

    expect(await peopleTabCount()).toBe(5)

    const before = await headerCount()

    pay()
    act(() => {
      clearResourceCache('places')
    })
    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(await headerCount(), 'a name the counter does not read made it read the list again').toBe(before)

    act(() => {
      clearResourceCache('roster')
    })

    await waitFor(async () => {
      expect(await headerCount()).toBe(before - 1)
    })
    await waitFor(async () => {
      expect(await peopleTabCount()).toBe(4)
    })
  }, SLOW)
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
