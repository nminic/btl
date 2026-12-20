import { act, configure, getConfig, renderHook, screen, waitFor, within } from '@testing-library/react'
import {
  arrivedResource,
  clearResourceCache,
  loadResource,
  type ResourceName,
} from '../../data/client'
import type { Competitor, Member } from '../../data/types'
import sr from '../../i18n/sr.json'
import { asMember, person } from '../../test/plate'
import { renderAt } from '../../test/render'
import { memberRowOf as rowOf, paymentSheet, recordInTheSheet, seasonBox, seasonsOf } from '../../test/memberRow'
import { answeredWith, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { must } from '../../test/at'
import { SLOW } from '../../test/slow'
import { namesThatReadTheFlag, READS_THE_FLAG_AND_IS_NOT_DROPPED } from '../../test/readsTheFlag'
import { WHAT_READS_OR_SHOWS_ACTIVE } from './whatActiveMoves'
import { useRowRefusal } from './useRowRefusal'

/**
 * „DA” ON A SHEET OF THIS ROW. Since the four reasons (owner, 19.12.2026) a cancellation asks a reason before it
 * sends, in the one window both screens share (`RosterDeactivate`), and these cases choose „Greška u evidenciji”,
 * the reason that undoes what was booked as their storno always did. The old screen keeps its question and its
 * „Da” and „Ne” there too.
 */
async function yes(user: ReturnType<typeof setupUser>, sheet: HTMLElement): Promise<void> {
  if (within(sheet).queryAllByRole('radio').length > 0) {
    await user.click(within(sheet).getByRole('radio', { name: /Greška u evidenciji/ }))
  }

  await user.click(within(sheet).getByRole('button', { name: 'Da' }))
}

async function no(user: ReturnType<typeof setupUser>, sheet: HTMLElement): Promise<void> {
  await user.click(within(sheet).getByRole('button', { name: 'Ne' }))
}

/**
 * „STORNIRAJ” AND THE CHANGE OF BASIS ON THE MEMBER'S ROW, AS THE MODERATOR MEETS THEM.
 *
 * What a basis offers is `memberMembership.test.ts`'s; this file holds what only a drawn row can show:
 * which rows carry which option, that each act asks in the owner's words before it sends, that „Ne”
 * sends nothing, that the request goes to that member's address with the basis the row showed, that a
 * refusal stays beside the row in the words of the act that met it, and which answers are asked again.
 *
 * **THE ROWS SEPARATE THE SECOND SOURCE OF EVERY VALUE**: one row on each of the three bases for the
 * season on sale, so a body that named a fixed basis is wrong on two of them; a fourth who holds an
 * older season on a payment and nothing on sale, so an option read off his last season rather than off
 * the season on sale is drawn where it must not be; and the moderator's own row is a row of its own,
 * so the inbox is asked again on it and on no other.
 */
/* Every wait is given half of what a case is given, for the reason `rowPayment.test.tsx` gives. */
configure({ asyncUtilTimeout: SLOW / 2 })

/** The two the screen asks for again the moment they are dropped, so their landing back in the cache
 *  proves nothing: a drop of theirs is a second request, and that is what is counted. */
const ASKED_AGAIN_AT_ONCE: ResourceName[] = ['members', 'competitors', 'teams'] // `teams` since the strip's number beside „Timovi (novi ekran)” reads it (`useTeamTableCount`)

describe('cancelling a season or changing its basis on a member’s row', () => {
  const PAID = '000002'
  const EXEMPT = '000004'
  const ON_THE_BALANCE = '000006'
  const AN_OLDER_SEASON = '000008'

  const COMPETITORS: Competitor[] = [
    person(PAID, 'Ana', 'Držić'),
    person(EXEMPT, 'Zoran', 'Vuković', { city: 'Niš' }),
    person(ON_THE_BALANCE, 'Mila', 'Tomić', { city: 'Podgorica', country: 'ME' }),
    person(AN_OLDER_SEASON, 'Ivan', 'Jović'),
  ]

  const ON_SALE = { seasonOnSale: 2028, membershipSeason: 2028, active: true }

  const ROWS: Member[] = [
    asMember(must(COMPETITORS[0], 'Ana'), {
      ...ON_SALE,
      membershipBasis: 'payment',
      seasons: [
        { season: 2027, basis: 'feeExempt', ranked: true },
        { season: 2028, basis: 'payment', ranked: true },
      ],
    }),
    asMember(must(COMPETITORS[1], 'Zoran'), {
      ...ON_SALE,
      membershipBasis: 'feeExempt',
      seasons: [{ season: 2028, basis: 'feeExempt', ranked: true }],
      currency: 'RSD',
      expected: 4200,
      price: 4200,
      balance: 1000,
    }),
    asMember(must(COMPETITORS[2], 'Mila'), {
      ...ON_SALE,
      membershipBasis: 'balance',
      seasons: [{ season: 2028, basis: 'balance', ranked: true }],
      currency: 'EUR',
      expected: 38,
      price: 35,
    }),
    asMember(must(COMPETITORS[3], 'Ivan'), {
      seasonOnSale: 2028,
      membershipBasis: undefined,
      membershipSeason: undefined,
      seasons: [{ season: 2027, basis: 'payment', ranked: true }],
      active: true,
    }),
  ]

  type Answering = (path: string, init: RequestInit | undefined) => Response | Promise<Response>

  /**
   * @param frozen the seasons the freeze has written down (`GET /api/frozen-seasons`). None by default:
   *               with 2028 on sale that is November 2027, when 2027 has ended and not frozen (owner,
   *               24.11.2026, „njena kućica je u tom prozoru neaktivna"). From 1 January 2028 at 16:00 to
   *               14 October 2028 2028 is still on sale and 2027 is frozen, which is the second state.
   */
  function serving(toTheRow: Answering = () => Response.json({ season: 2028, basis: null }), frozen: number[] = []) {
    clearResourceCache()

    return serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (path === '/api/frozen-seasons' && how === 'GET') {
        return Response.json(frozen.map((season) => ({ season })))
      }

      if (path === '/api/competitors' && how === 'GET') {
        return Response.json(COMPETITORS)
      }

      if (path === '/api/members' && how === 'GET') {
        return Response.json(ROWS)
      }

      if ((path.startsWith('/api/members/') || path.startsWith('/api/competitors/')) && how !== 'GET') {
        return toTheRow(path, init)
      }

      return null
    })
  }

  /** Every write the screen sent to a member's address, with its verb. */
  function sent(asked: Asked[]): { how: string; path: string; body: unknown }[] {
    return asked
      .filter((one) => (one.init?.method ?? 'GET') !== 'GET' && one.path.startsWith('/api/members/'))
      .map((one) => ({
        how: String(one.init?.method),
        path: one.path,
        body: JSON.parse(String(one.init?.body)),
      }))
  }

  function reads(asked: Asked[], address: string): number {
    return asked.filter((one) => one.path === address && (one.init?.method ?? 'GET') === 'GET').length
  }

  it('offers on each row exactly what its basis on sale allows, and the exemption on a row that holds none', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const paid = await rowOf(PAID)
    const exempt = await rowOf(EXEMPT)
    const balance = await rowOf(ON_THE_BALANCE)
    const older = await rowOf(AN_OLDER_SEASON)

    /* EVERY SYMBOL ON EVERY ROW (the coordinator's answer of 22.10.2026, P3): „Storniraj" told off where the
       row cannot use it, and still in the order of focus; „Upiši uplatu" switched off for real (owner, PDL
       20.10.2026: „ostaju pravo neaktivni (bez fokusa)"). */
    const offered = (row: HTMLElement, name: string) => {
      const button = within(row).getByRole('button', { name })

      return button.getAttribute('aria-disabled') !== 'true' && !button.hasAttribute('disabled')
    }

    for (const row of [paid, exempt, balance]) {
      expect(offered(row, 'Storniraj')).toBe(true)
      /* The season on sale is ticked, and clearing it is the cancellation. */
      expect(await seasonBox(user, row, 2028)).toBeChecked()
    }

    expect(within(await seasonsOf(user, paid)).getByRole('button', { name: 'Promeni osnov u oslobođenje' })).toBeInTheDocument()
    expect(offered(paid, 'Upiši uplatu')).toBe(false)

    expect(within(await seasonsOf(user, exempt)).queryByRole('button', { name: 'Promeni osnov u oslobođenje' })).toBeNull()
    expect(offered(exempt, 'Upiši uplatu')).toBe(true)

    expect(within(await seasonsOf(user, balance)).queryByRole('button', { name: 'Promeni osnov u oslobođenje' })).toBeNull()
    expect(offered(balance, 'Upiši uplatu')).toBe(false)

    /* AN OLDER SEASON ON A PAYMENT OFFERS NOTHING OF THAT SEASON: the payment of the season on sale, and
       ticking that season, which is the exemption. His 2027 is ticked and cannot be changed. */
    expect(offered(older, 'Storniraj')).toBe(false)
    expect(within(older).getByRole('button', { name: 'Storniraj' })).toBeEnabled()
    expect(within(paid).getByRole('button', { name: 'Upiši uplatu' })).toBeDisabled()
    expect(within(await seasonsOf(user, older)).queryByRole('button', { name: 'Promeni osnov u oslobođenje' })).toBeNull()
    expect(offered(older, 'Upiši uplatu')).toBe(true)
    expect(await seasonBox(user, older, 2028)).not.toBeChecked()
    expect(await seasonBox(user, older, 2027)).toBeChecked()
    expect(await seasonBox(user, older, 2027)).toBeDisabled()

    /* A PRESS ON A SYMBOL THE ROW CANNOT USE OPENS NOTHING. */
    await user.click(within(older).getByRole('button', { name: 'Storniraj' }))
    await user.click(within(paid).getByRole('button', { name: 'Upiši uplatu' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sent(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it.each([
    [PAID, 'payment', 'Storniraj uplatu za sezonu 2028?', 'Ana Držić, sezona 2028.'],
    [EXEMPT, 'feeExempt', 'Storniraj oslobođenje za sezonu 2028?', 'Zoran Vuković, sezona 2028.'],
    [ON_THE_BALANCE, 'balance', 'Storniraj aktivaciju iz balansa za sezonu 2028?', 'Mila Tomić, sezona 2028.'],
  ])(
    'asks before cancelling %s in the words of its basis, sends nothing on „Ne” and the basis it showed on „Da”',
    async (number, basis, question, whose) => {
      const server = serving()
      const user = setupUser()
      renderAt('/sr/administracija/clanovi', 'superadmin')

      const row = await rowOf(number)

      await user.click(within(row).getByRole('button', { name: 'Storniraj' }))

      const sheet = await screen.findByRole('dialog', { name: question })

      expect(within(sheet).getByText(whose)).toBeInTheDocument()

      await no(user, sheet)

      expect(screen.queryByRole('dialog')).toBeNull()
      expect(sent(server.asked)).toEqual([])

      await user.click(within(row).getByRole('button', { name: 'Storniraj' }))
      await yes(user, await screen.findByRole('dialog', { name: question }))

      await waitFor(() =>
        expect(sent(server.asked)).toEqual([
          { how: 'DELETE', path: `/api/members/${number}/membership`, body: { basis, season: 2028, reason: 'recordingError' } },
        ]),
      )

      server.stop()
    },
    SLOW,
  )

  /**
   * CLEARING THE BOX OF THE SEASON ON SALE IS THE CANCELLATION (owner, 22.10.2026, chosen with the
   * recommendation: „odštikliranje je storno te sezone"), the same question in the words of its basis and
   * the same request as „Storniraj". On a row that is not the first, and on a basis that is not the first
   * row's, so a request built off another row or another basis is a different request. „Ne" leaves the
   * box as the server answered it, and the focus goes back to the box.
   */
  it('cancels the season on sale when its box is cleared, and „Ne” leaves the box ticked', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(EXEMPT)
    const box = await seasonBox(user, row, 2028)

    await user.click(box)

    const sheet = await screen.findByRole('dialog', { name: 'Storniraj oslobođenje za sezonu 2028?' })

    expect(within(sheet).getByText('Zoran Vuković, sezona 2028.')).toBeInTheDocument()

    await no(user, sheet)

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(box).toBeChecked()
    expect(box).toHaveFocus()
    expect(sent(server.asked)).toEqual([])

    await user.click(box)
    await yes(user, await screen.findByRole('dialog', { name: 'Storniraj oslobođenje za sezonu 2028?' }))

    await waitFor(() =>
      expect(sent(server.asked)).toEqual([
        { how: 'DELETE', path: `/api/members/${EXEMPT}/membership`, body: { basis: 'feeExempt', season: 2028, reason: 'recordingError' } },
      ]),
    )
    expect(await screen.findByText('Članstvo je stornirano.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('asks before turning a payment into an exemption that the record of the payment is deleted', async () => {
    const server = serving(() => Response.json({ season: 2028, basis: 'feeExempt' }))
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(PAID)

    await user.click(within(await seasonsOf(user, row)).getByRole('button', { name: 'Promeni osnov u oslobođenje' }))
    await user.click(
      within(
        await screen.findByRole('dialog', {
          name: 'Promeni osnov u oslobođenje za sezonu 2028? Zapis o uplati se briše.',
        }),
      ).getByRole('button', { name: 'Da' }),
    )

    await waitFor(() =>
      expect(sent(server.asked)).toEqual([
        { how: 'PUT', path: `/api/members/${PAID}/membership`, body: { from: 'payment', to: 'feeExempt' } },
      ]),
    )
    expect(await screen.findByText('Osnov članstva je promenjen.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('books a payment over the exemption as a change of basis, and never as a payment of its own', async () => {
    const server = serving(() => Response.json({ season: 2028, basis: 'payment' }))
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(EXEMPT)

    /* 3.200 of 4.200 with a book of 1.000: the book covers the rest, so nothing is asked. */
    await recordInTheSheet(user, await paymentSheet(user, row), '3200')

    await waitFor(() =>
      expect(sent(server.asked)).toEqual([
        {
          how: 'PUT',
          path: `/api/members/${EXEMPT}/membership`,
          body: { from: 'feeExempt', to: 'payment', received: 3200, method: 'ips' },
        },
      ]),
    )
    expect(await screen.findByText('Osnov članstva je promenjen.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('says beside the row why a cancellation was refused, in its words, and asks nothing again', async () => {
    const server = serving(() => refused('theBasisHasChanged', 409))
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(ON_THE_BALANCE)

    await user.click(within(row).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))

    expect(
      await within(row).findByText(
        'Osnov za ovu sezonu se u međuvremenu promenio, pa ništa nije urađeno. Osveži stranicu.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(await rowOf(PAID)).queryByText(/u međuvremenu promenio/)).toBeNull()
    expect(reads(server.asked, '/api/members')).toBe(1)

    server.stop()
  }, SLOW)

  /**
   * EACH ACT IN THE WORDS OF ITS OWN ROUTE: the change meets a reason a cancellation cannot, and the
   * payment over the exemption meets one the row's own payment never does, which only the map of a
   * change of basis answers.
   */
  it('says a refused change, and a refused payment over the exemption, in the words of the change', async () => {
    const server = serving((path, init) =>
      init?.method === 'PUT' && path.includes(EXEMPT)
        ? refused('theBasisHasChanged', 409)
        : refused('thisChangeIsNotOffered', 400),
    )
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const paid = await rowOf(PAID)

    await user.click(within(await seasonsOf(user, paid)).getByRole('button', { name: 'Promeni osnov u oslobođenje' }))
    await yes(user, await screen.findByRole('dialog'))

    expect(
      await within(paid).findByText(sr.admin.membershipRefused.thisChangeIsNotOffered),
    ).toBeInTheDocument()
    /* A REFUSED CHANGE CHANGED NOTHING, so nothing is asked again: the list was read once. */
    expect(reads(server.asked, '/api/members')).toBe(1)

    const exempt = await rowOf(EXEMPT)

    await recordInTheSheet(user, await paymentSheet(user, exempt), '4200')

    expect(
      await within(exempt).findByText(sr.admin.membershipRefused.theBasisHasChanged),
    ).toBeInTheDocument()
    expect(reads(server.asked, '/api/members')).toBe(1)

    server.stop()
  }, SLOW)

  it('sends one request for two presses on „Da” with nothing awaited between them', async () => {
    let answer: (value: Response) => void = () => {}
    const server = serving(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve
        }),
    )
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(PAID)

    await user.click(within(row).getByRole('button', { name: 'Storniraj' }))

    const sheet = await screen.findByRole('dialog')

    await user.click(within(sheet).getByRole('radio', { name: /Greška u evidenciji/ }))

    const da = within(sheet).getByRole('button', { name: 'Da' })

    act(() => {
      da.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      da.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })

    await waitFor(() => expect(sent(server.asked)).toHaveLength(1))
    answer(Response.json({ season: 2028, basis: null }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    expect(sent(server.asked)).toHaveLength(1)

    server.stop()
  }, SLOW)

  it('takes the drawn „Član je obrisan." back when the next thing on the screen is a cancellation', async () => {
    /* The deletion's sentence is drawn (owner, 22.10.2026, PDL „Brisanje člana na ekranu članova"), the
       cancellation's is not: so a cancellation after a deletion must leave no „Član je obrisan." on the
       page over a list it is no longer about. The row deleted and the row cancelled are different. */
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin', PAID)

    const deleted = await rowOf(PAID)

    await user.click(within(deleted).getByRole('button', { name: 'Obriši: Ana Držić' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši člana?' })).getByRole('button', { name: 'Obriši' }))

    expect(await screen.findByText('Član je obrisan.')).toBeInTheDocument()

    const cancelled = await rowOf(EXEMPT)

    await user.click(within(cancelled).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))

    expect(await screen.findByText('Članstvo je stornirano.')).toBeInTheDocument()
    expect(screen.queryByText('Član je obrisan.')).toBeNull()

    server.stop()
  }, SLOW)

  it('asks again for every answer a cancellation changes, and leaves the inbox of another row alone', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin', PAID)

    const row = await rowOf(EXEMPT)

    const dropped: ResourceName[] = ['results', 'pairs'] // not `teams`: the strip holds it, see ASKED_AGAIN_AT_ONCE

    for (const name of dropped) {
      await loadResource(name)
    }

    /* THE INBOX IS COUNTED BY HOW OFTEN IT IS ASKED FOR, because the shell of a signed-in member holds
       a reader of it that asks again the moment it is told to. */
    await waitFor(() => expect(reads(server.asked, '/api/inbox')).toBeGreaterThan(0))
    const inboxReads = reads(server.asked, '/api/inbox')

    /* `payments` IS COUNTED THE WAY THE INBOX IS, NOT HELD AND CHECKED GONE: the counters beside
       „Administracija" and „Uplate" stay mounted and read it again the moment it is dropped
       (`usePaymentsDueForTheCount`), so „gone afterwards" is never a state anybody sees. */
    await waitFor(() => expect(reads(server.asked, '/api/payments')).toBeGreaterThan(0))
    const paymentsReads = reads(server.asked, '/api/payments')

    await user.click(within(row).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))

    await waitFor(() => expect(reads(server.asked, '/api/members')).toBe(2))
    expect(reads(server.asked, '/api/competitors')).toBe(2)
    await waitFor(() => expect(reads(server.asked, '/api/payments'), 'payments was not asked again').toBe(paymentsReads + 1))

    for (const name of dropped) {
      expect(arrivedResource(name), name).toBeUndefined()
    }

    expect(reads(server.asked, '/api/inbox'), 'the inbox was asked again for somebody else’s row').toBe(
      inboxReads,
    )
    expect(await screen.findByText('Članstvo je stornirano.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  /**
   * AND THE SAME FOR BOTH CHANGES OF BASIS, each through its own door: the change from a payment in the
   * list of seasons, and the payment over the exemption in the sheet of „Upiši uplatu". Each must drop the six
   * answers, read the list again, say that the basis changed, and leave the inbox of another row alone,
   * which is what tells it apart from `paymentRecorded`.
   */
  it.each([
    [PAID, 'the change to the exemption'],
    [EXEMPT, 'the payment over the exemption'],
  ])('asks again for every answer after %s (%s), and leaves the inbox of another row alone', async (number) => {
    const server = serving(() => Response.json({ season: 2028, basis: 'changed' }))
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin', AN_OLDER_SEASON)

    const row = await rowOf(number)
    const dropped: ResourceName[] = ['results', 'pairs'] // not `teams`: the strip holds it, see ASKED_AGAIN_AT_ONCE

    for (const name of dropped) {
      await loadResource(name)
    }

    await waitFor(() => expect(reads(server.asked, '/api/inbox')).toBeGreaterThan(0))
    const inboxReads = reads(server.asked, '/api/inbox')

    /* `payments` IS COUNTED THE WAY THE INBOX IS, NOT HELD AND CHECKED GONE: the counters beside
       „Administracija" and „Uplate" stay mounted and read it again the moment it is dropped
       (`usePaymentsDueForTheCount`), so „gone afterwards" is never a state anybody sees. */
    await waitFor(() => expect(reads(server.asked, '/api/payments')).toBeGreaterThan(0))
    const paymentsReads = reads(server.asked, '/api/payments')

    if (number === PAID) {
      await user.click(within(await seasonsOf(user, row)).getByRole('button', { name: 'Promeni osnov u oslobođenje' }))
      await yes(user, await screen.findByRole('dialog'))
    } else {
      await recordInTheSheet(user, await paymentSheet(user, row), '3200')
    }

    await waitFor(() => expect(reads(server.asked, '/api/members')).toBe(2))
    expect(reads(server.asked, '/api/competitors')).toBe(2)
    await waitFor(() => expect(reads(server.asked, '/api/payments'), 'payments was not asked again').toBe(paymentsReads + 1))

    for (const name of dropped) {
      expect(arrivedResource(name), name).toBeUndefined()
    }

    expect(reads(server.asked, '/api/inbox'), 'the inbox was asked again for somebody else’s row').toBe(
      inboxReads,
    )
    expect(await screen.findByText('Osnov članstva je promenjen.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  /**
   * A FROZEN SEASON'S BOX ACTS, AND SAYS AND SENDS ITS OWN SEASON (owner, 22.10.2026, „da dodam ili oduzmem
   * neku štikliranu unazad", and 24.11.2026, „posle zamrzavanja se sme štiklirati i odštiklirati"). 2027 is
   * frozen and 2028 on sale, and both are on the row, so a question or a body built off the season on sale
   * says 2028. Ana holds 2027 free of the fee and 2028 on a payment, so a basis read off the season on sale
   * sends „payment"; Zoran holds nothing of 2027, so clearing and ticking are told apart by the row.
   */
  it('clears and ticks the box of a frozen season, in the words and with the season of that box', async () => {
    const server = serving(
      (_path, init) =>
        init?.method === 'POST'
          ? Response.json({ season: 2027, basis: 'feeExempt' }, { status: 201 })
          : Response.json({ season: 2027, basis: null }),
      [2027],
    )
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const ana = await rowOf(PAID)
    const cleared = await seasonBox(user, ana, 2027)

    await waitFor(() => expect(cleared).toBeEnabled())
    expect(cleared).toBeChecked()
    await user.click(cleared)

    const asked = await screen.findByRole('dialog', { name: 'Storniraj oslobođenje za sezonu 2027?' })

    expect(within(asked).getByText('Ana Držić, sezona 2027.')).toBeInTheDocument()
    await yes(user, asked)

    await waitFor(() =>
      expect(sent(server.asked)).toEqual([
        { how: 'DELETE', path: `/api/members/${PAID}/membership`, body: { basis: 'feeExempt', season: 2027, reason: 'recordingError' } },
      ]),
    )

    const zoran = await rowOf(EXEMPT)
    const ticked = await seasonBox(user, zoran, 2027)

    expect(ticked).toBeEnabled()
    expect(ticked).not.toBeChecked()
    await user.click(ticked)

    const granting = await screen.findByRole('dialog', { name: 'Odobri oslobođenje od članarine za sezonu 2027?' })

    expect(within(granting).getByText('Zoran Vuković, sezona 2027.')).toBeInTheDocument()
    await yes(user, granting)

    await waitFor(() =>
      expect(sent(server.asked).slice(1)).toEqual([
        { how: 'POST', path: `/api/members/${EXEMPT}/membership`, body: { basis: 'feeExempt', season: 2027 } },
      ]),
    )

    server.stop()
  }, SLOW)

  /** A season the box may not name now is refused in the owner's words of 24.11.2026. */
  it('says beside the row that the season cannot be changed now', async () => {
    const server = serving(() => refused('theSeasonIsNotOffered', 409), [2027])
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(AN_OLDER_SEASON)
    const box = await seasonBox(user, row, 2027)

    await waitFor(() => expect(box).toBeEnabled())
    await user.click(box)
    await yes(user, await screen.findByRole('dialog'))

    expect(await within(row).findByText(sr.admin.membershipRefused.theSeasonIsNotOffered)).toBeInTheDocument()

    server.stop()
  }, SLOW)

  /**
   * THE EXEMPTION OF A ROW THAT HOLDS NONE, in the window the owner chose on 20.10.2026: the year is the
   * season on sale and not his last season (2027 here), „Ne” sends nothing, „Da” sends the one basis a
   * grant may name, and the six answers are asked again while the inbox of another row is left alone.
   */
  it('asks before granting the exemption, for the season on sale, and asks every answer again once it is written', async () => {
    const server = serving(() => Response.json({ season: 2028, basis: 'feeExempt' }, { status: 201 }))
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin', PAID)

    const row = await rowOf(AN_OLDER_SEASON)
    const dropped: ResourceName[] = ['results', 'pairs'] // not `teams`: the strip holds it, see ASKED_AGAIN_AT_ONCE

    for (const name of dropped) {
      await loadResource(name)
    }

    await waitFor(() => expect(reads(server.asked, '/api/inbox')).toBeGreaterThan(0))
    const inboxReads = reads(server.asked, '/api/inbox')

    /* `payments` IS COUNTED THE WAY THE INBOX IS, NOT HELD AND CHECKED GONE: the counters beside
       „Administracija" and „Uplate" stay mounted and read it again the moment it is dropped
       (`usePaymentsDueForTheCount`), so „gone afterwards" is never a state anybody sees. */
    await waitFor(() => expect(reads(server.asked, '/api/payments')).toBeGreaterThan(0))
    const paymentsReads = reads(server.asked, '/api/payments')

    await user.click(await seasonBox(user, row, 2028))

    const sheet = await screen.findByRole('dialog', { name: 'Odobri oslobođenje od članarine za sezonu 2028?' })

    expect(within(sheet).getByText('Ivan Jović, sezona 2028.')).toBeInTheDocument()

    await no(user, sheet)

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(sent(server.asked)).toEqual([])

    await user.click(await seasonBox(user, row, 2028))
    await yes(user, await screen.findByRole('dialog'))

    await waitFor(() =>
      expect(sent(server.asked)).toEqual([
        { how: 'POST', path: `/api/members/${AN_OLDER_SEASON}/membership`, body: { basis: 'feeExempt', season: 2028 } },
      ]),
    )
    await waitFor(() => expect(reads(server.asked, '/api/members')).toBe(2))
    expect(reads(server.asked, '/api/competitors')).toBe(2)
    await waitFor(() => expect(reads(server.asked, '/api/payments'), 'payments was not asked again').toBe(paymentsReads + 1))

    for (const name of dropped) {
      expect(arrivedResource(name), name).toBeUndefined()
    }

    expect(reads(server.asked, '/api/inbox'), 'the inbox was asked again for somebody else’s row').toBe(
      inboxReads,
    )
    expect(await screen.findByText('Oslobođenje je upisano.')).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('says a refused grant beside its row in the words of a grant, and asks nothing again', async () => {
    const server = serving(() => refused('thisChangeIsNotOffered', 400))
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(AN_OLDER_SEASON)

    await user.click(await seasonBox(user, row, 2028))
    await yes(user, await screen.findByRole('dialog'))

    expect(await within(row).findByText(sr.admin.membershipRefused.thisChangeIsNotOffered)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(reads(server.asked, '/api/members')).toBe(1)

    server.stop()
  }, SLOW)

  it('asks for the inbox again when the row is the moderator’s own', async () => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin', EXEMPT)

    const row = await rowOf(EXEMPT)

    await waitFor(() => expect(reads(server.asked, '/api/inbox')).toBeGreaterThan(0))
    const inboxReads = reads(server.asked, '/api/inbox')

    await user.click(within(row).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))

    await waitFor(() => expect(reads(server.asked, '/api/inbox')).toBeGreaterThan(inboxReads))

    server.stop()
  }, SLOW)

  /**
   * EVERY CACHED ANSWER THAT READS THE FLAG IS ASKED AGAIN AFTER A CHANGE OF A SEASON (PENDING 29656),
   * through each of the four doors that ends in `seasonChanged`: the cancellation, the change of a
   * basis, the grant and the payment over the exemption. The names are the backend's, read out of its
   * SQL above; each is loaded and confirmed in hand BEFORE the press, so „gone afterwards" is a change
   * this case can see and not a guess about a resource nobody had asked for.
   */
  it.each([
    ['the cancellation', PAID],
    ['the change to the exemption', PAID],
    ['the grant', AN_OLDER_SEASON],
    ['the payment over the exemption', EXEMPT],
  ])('drops every answer that reads the flag after %s', async (door, number) => {
    const server = serving()
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin', ON_THE_BALANCE)

    const row = await rowOf(number)
    const names = namesThatReadTheFlag().filter((name) => name !== READS_THE_FLAG_AND_IS_NOT_DROPPED)
    const dropped = names.filter((name) => !ASKED_AGAIN_AT_ONCE.includes(name))

    for (const name of dropped) {
      await loadResource(name)
      expect(arrivedResource(name), `${name} never landed, so nothing below was measured`).toBeDefined()
    }

    const before = ASKED_AGAIN_AT_ONCE.map((name) => reads(server.asked, `/api/${name}`))

    if (door === 'the cancellation') {
      await user.click(within(row).getByRole('button', { name: 'Storniraj' }))
      await yes(user, await screen.findByRole('dialog'))
    } else if (door === 'the change to the exemption') {
      await user.click(within(await seasonsOf(user, row)).getByRole('button', { name: 'Promeni osnov u oslobođenje' }))
      await yes(user, await screen.findByRole('dialog'))
    } else if (door === 'the grant') {
      await user.click(await seasonBox(user, row, 2028))
      await yes(user, await screen.findByRole('dialog'))
    } else {
      await recordInTheSheet(user, await paymentSheet(user, row), '3200')
    }

    await waitFor(() => {
      for (const name of dropped) {
        expect(arrivedResource(name), `${name} was still cached after ${door}`).toBeUndefined()
      }
    })

    ASKED_AGAIN_AT_ONCE.forEach((name, at) => {
      expect(reads(server.asked, `/api/${name}`), `${name} was not asked again after ${door}`).toBe(
        (before[at] ?? 0) + 1,
      )
    })

    server.stop()
  }, SLOW)

  /**
   * THE FLOOR STANDS ON SOMETHING, and the exception stands on something. A derivation that found no
   * name would make the case above pass over an empty list, and an exception for a name that no longer
   * reads the flag would be a rule about nothing.
   */
  it('reads the flag off the backend: the names are found, and the one exception is still one', () => {
    const names = namesThatReadTheFlag()

    expect(names).toContain('competitors')
    expect(names).toContain('attendance')
    expect(names).toContain('comments')
    expect(names).toContain(READS_THE_FLAG_AND_IS_NOT_DROPPED)
    expect(names).not.toContain('ducats')
  })

  /**
   * THE ONE LIST THAT EVERY PATH MOVING THE FLAG DROPS (`whatActiveMoves.ts`) IS HELD TO THE BACKEND IN
   * BOTH DIRECTIONS, and not only through the screens that happen to be driven in this file: every name
   * the SQL reads the flag in is on it (bar the one exception), and nothing is on it that neither reads
   * the flag nor is one of the two screens the write itself is made on. The three paths (this file's four
   * doors, `rowPayment.test.tsx`'s payment and `paymentsActivation.test.tsx`'s activation) each drive it
   * from the screen.
   */
  it('keeps one list for every path that moves the flag, and it is the backend’s', () => {
    const reading = namesThatReadTheFlag().filter((name) => name !== READS_THE_FLAG_AND_IS_NOT_DROPPED)
    const THE_WRITES_ARE_MADE_ON: ResourceName[] = ['payments', 'members']

    for (const name of reading) {
      expect(WHAT_READS_OR_SHOWS_ACTIVE, `${name} reads the flag and is not dropped`).toContain(name)
    }

    expect(WHAT_READS_OR_SHOWS_ACTIVE).not.toContain(READS_THE_FLAG_AND_IS_NOT_DROPPED)

    for (const name of WHAT_READS_OR_SHOWS_ACTIVE) {
      expect(
        [...reading, ...THE_WRITES_ARE_MADE_ON],
        `${name} is dropped though nothing about it depends on the flag`,
      ).toContain(name)
    }
  })

  /**
   * A REFUSAL DROPS NOTHING, AND NEITHER DOES A RE-DRAW OF THE SCREEN. The two ways to get the new lines
   * wrong that the case above cannot see: dropping when the press is answered whatever the answer was, and
   * dropping in the body of the screen, where it would run on every render. The first is a refused
   * cancellation, the second a change of the filter, which draws the screen again with nothing written.
   */
  it('drops nothing for a refused cancellation, and nothing when the screen is only drawn again', async () => {
    const server = serving(() => refused('theBasisHasChanged', 409))
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const row = await rowOf(ON_THE_BALANCE)
    const names = namesThatReadTheFlag().filter(
      (name) => name !== READS_THE_FLAG_AND_IS_NOT_DROPPED && !ASKED_AGAIN_AT_ONCE.includes(name),
    )

    for (const name of names) {
      await loadResource(name)
    }

    await user.click(within(row).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))
    await within(row).findByText(/u međuvremenu promenio/)

    await user.selectOptions(screen.getByLabelText('Članstvo'), 'Svi')
    await screen.findByRole('table', { name: 'Članovi' })

    for (const name of names) {
      expect(arrivedResource(name), `${name} was dropped though nothing was written`).toBeDefined()
    }

    expect(reads(server.asked, '/api/members')).toBe(1)
    expect(reads(server.asked, '/api/competitors')).toBe(1)

    server.stop()
  }, SLOW)

  /**
   * THE SENTENCE OF A REFUSED CANCELLATION GOES WHEN A PAYMENT OVER THE EXEMPTION GOES THROUGH ON THE
   * SAME ROW (PENDING 29660), AND NO OTHER ROW'S REFUSAL GOES WITH IT.
   *
   * <p>Three rows are refused first and the success is on the second, so that „the first row", „the last
   * refused" and „every row" are three different answers: the first row (Ana) is refused a change, the
   * third (Mila) a cancellation in the very words of the second's (Zoran), so the sentence is told from
   * the other by the ROW it stands beside and not by its text. Asked of each row's own box.
   */
  it('takes the refusal of a row away when another control on that row goes through, and leaves the other rows’', async () => {
    const server = serving((path, init) => {
      if (init?.method === 'PUT' && path.includes(PAID)) {
        return refused('thisChangeIsNotOffered', 400)
      }

      if (init?.method === 'PUT') {
        return Response.json({ season: 2028, basis: 'payment' })
      }

      return refused('theBasisHasChanged', 409)
    })
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const refusedCancel = /u međuvremenu promenio/
    const paid = await rowOf(PAID)
    const exempt = await rowOf(EXEMPT)
    const balance = await rowOf(ON_THE_BALANCE)

    await user.click(within(balance).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))
    await within(balance).findByText(refusedCancel)

    await user.click(within(await seasonsOf(user, paid)).getByRole('button', { name: 'Promeni osnov u oslobođenje' }))
    await yes(user, await screen.findByRole('dialog'))
    await within(paid).findByText(sr.admin.membershipRefused.thisChangeIsNotOffered)

    await user.click(within(exempt).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))
    await within(exempt).findByText(refusedCancel)

    await recordInTheSheet(user, await paymentSheet(user, exempt), '3200')

    expect(await screen.findByText('Osnov članstva je promenjen.')).toBeInTheDocument()
    expect(within(exempt).queryByText(refusedCancel)).toBeNull()
    expect(within(balance).getByText(refusedCancel)).toBeInTheDocument()
    expect(within(paid).getByText(sr.admin.membershipRefused.thisChangeIsNotOffered)).toBeInTheDocument()

    /* AND A SCREEN DRAWN AGAIN WITH NOTHING WRITTEN LEAVES THEM STANDING. */
    await user.type(screen.getByRole('searchbox'), 'Tomić')
    expect(within(balance).getByText(refusedCancel)).toBeInTheDocument()

    /* AND A QUESTION ASKED AND TURNED DOWN IS NOT AN ACTION THAT WENT THROUGH. */
    await user.click(within(balance).getByRole('button', { name: 'Storniraj' }))
    await no(user, await screen.findByRole('dialog'))
    expect(within(balance).getByText(refusedCancel)).toBeInTheDocument()

    server.stop()
  }, SLOW)

  /**
   * THE OTHER DIRECTION OF THE SAME FAULT: the refusal is the payment's over the exemption and the success
   * is the cancellation beside it. Until 22.10.2026 the payment over the exemption was a second component
   * on the row, handed the count by its own line; the row is one component since, and this holds that
   * every act of it reads the one count.
   */
  it('takes the refusal of a payment over the exemption away when the exemption is cancelled', async () => {
    const server = serving((_path, init) =>
      init?.method === 'PUT' ? refused('theBasisHasChanged', 409) : Response.json({ season: 2028, basis: null }),
    )
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const exempt = await rowOf(EXEMPT)

    await recordInTheSheet(user, await paymentSheet(user, exempt), '3200')
    expect(await within(exempt).findByText(sr.admin.membershipRefused.theBasisHasChanged)).toBeInTheDocument()

    await user.click(within(exempt).getByRole('button', { name: 'Storniraj' }))
    await yes(user, await screen.findByRole('dialog'))

    expect(await screen.findByText('Članstvo je stornirano.')).toBeInTheDocument()
    expect(within(exempt).queryByText(sr.admin.membershipRefused.theBasisHasChanged)).toBeNull()

    server.stop()
  }, SLOW)

  /**
   * THE SAME ROW'S OWN NEXT SUCCESS, THROUGH THE CONTROLS THAT CANNOT SEE EACH OTHER'S STATE.
   *
   * <p>A refused payment is gone when the same control's next press goes through, which is the case the
   * finding's mutation survived; a refused payment is gone when a GRANT goes through beside it, which is
   * another control of the same row; and a refused deletion is gone when a payment goes through on its row
   * while the refused deletion beside ANOTHER row stays.
   */
  it('clears a refused payment on its own success and on a grant, and a refused deletion on a payment', async () => {
    let payments = 0
    const server = serving((path, init) => {
      if (init?.method === 'DELETE' && path.startsWith('/api/competitors/')) {
        return answeredWith(404)
      }

      if (path.endsWith('/payment')) {
        payments += 1

        return payments === 1 || payments === 3
          ? refused('theMembershipIsAlreadyHeld', 409)
          : new Response('{}', { status: 201 })
      }

      return Response.json({ season: 2028, basis: 'feeExempt' }, { status: 201 })
    })
    const user = setupUser()
    renderAt('/sr/administracija/clanovi', 'superadmin')

    const refusedPayment = sr.verification.activationRefused.theMembershipIsAlreadyHeld
    const refusedDeletion = /greška 404/
    const older = await rowOf(AN_OLDER_SEASON)
    const balance = await rowOf(ON_THE_BALANCE)

    /* A refused payment, then the same control's success. */
    await recordInTheSheet(user, await paymentSheet(user, older), '4800')
    await within(older).findByText(refusedPayment)

    await recordInTheSheet(user, await paymentSheet(user, older), '4800')
    expect(await screen.findByText('Uplata je upisana.')).toBeInTheDocument()
    expect(within(older).queryByText(refusedPayment)).toBeNull()

    /* A refused payment, then another control's success on the same row. */
    await recordInTheSheet(user, await paymentSheet(user, older), '4800')
    await within(older).findByText(refusedPayment)

    await user.click(await seasonBox(user, older, 2028))
    await yes(user, await screen.findByRole('dialog'))
    expect(await screen.findByText('Oslobođenje je upisano.')).toBeInTheDocument()
    expect(within(older).queryByText(refusedPayment)).toBeNull()

    /* A refused deletion is gone when a payment goes through on ITS row. The screen holds one refused
       deletion at a time, so it is the row pressed last that carries it. */
    async function refuseTheDeletionOf(row: HTMLElement, name: string) {
      await user.click(within(row).getByRole('button', { name: `Obriši: ${name}` }))
      await user.click(within(await screen.findByRole('dialog', { name: 'Obriši člana?' })).getByRole('button', { name: 'Obriši' }))
      expect(await within(row).findByText(refusedDeletion)).toBeInTheDocument()
    }

    await refuseTheDeletionOf(older, 'Ivan Jović')
    await recordInTheSheet(user, await paymentSheet(user, older), '4800')
    await waitFor(() => expect(within(older).queryByText(refusedDeletion)).toBeNull())

    /* ...and stays when the payment goes through on ANOTHER row. */
    await refuseTheDeletionOf(balance, 'Mila Tomić')
    await recordInTheSheet(user, await paymentSheet(user, older), '4800')
    await waitFor(() => expect(payments).toBe(5))
    expect(within(balance).getByText(refusedDeletion)).toBeInTheDocument()

    server.stop()
  }, SLOW)
})

/**
 * THE HOOK THAT HOLDS A ROW'S REFUSAL, ASKED ALONE (PENDING, review of PR 605, 20.10.2026, measured).
 *
 * <p>`useRowRefusal.ts` says the setter does not close over the count: a refusal that arrives after
 * another action's success is a refusal of an action that did not go through, and it is shown, and a
 * setter that stamped the refusal with the count of the render that sent the request would hide it on
 * arrival. Nothing held it: the setter bound to the counter of that render passed 34 of 34. **Asked of the
 * hook and not of the row**, and that is measured rather than convenient: on the row the actions are
 * sent one at a time (a payment that is out holds the cancellation and the grant beside it on the same
 * row, which a case here tried and was refused by the screen), so the order the finding names is not
 * one the controls can make. The setter is the same function either way, and this is the order in which
 * a setter that closed over the count and one that does not give different answers.
 */
describe('the refusal beside a row, held by its hook', () => {
  it('shows a refusal that arrives after the count has moved, and drops it when the count moves again', () => {
    const { result, rerender } = renderHook(({ settled }) => useRowRefusal<string>(settled), {
      initialProps: { settled: 0 },
    })
    const sentUnderTheFirstCount = result.current[1]

    rerender({ settled: 1 })
    act(() => {
      sentUnderTheFirstCount('late refusal')
    })

    expect(result.current[0]).toBe('late refusal')

    rerender({ settled: 2 })

    expect(result.current[0]).toBeNull()
  })

  it('keeps a refusal while the count stands, whatever else is drawn', () => {
    const { result, rerender } = renderHook(({ settled }) => useRowRefusal<string>(settled), {
      initialProps: { settled: 3 },
    })

    act(() => {
      result.current[1]('refused')
    })
    rerender({ settled: 3 })
    rerender({ settled: 3 })

    expect(result.current[0]).toBe('refused')
  })
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
