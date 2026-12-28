import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import type { Roster, RosterRow } from '../../data/types'
import sr from '../../i18n/sr.json'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import served from '../../test/mock/roster.json'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { did, membersAsServed, serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { TEAM_DELETED } from '../teamDeleted'
import { goneIn, goneState } from './rosterGone'

/**
 * THE PAGE OF A COMPETITOR, PHASE 5c (owner, 21.12.2026, PDL „Takmičari faza 5”): N5, „na stranici takmičara novi blokovi
 * „Članstvo i preporuke” i „Pisma i nalog” stoje odmah ispod zaglavlja, a „Obriši profil” samo na dnu strane”; N6, „posle
 * brisanja sa stranice ekran vodi nazad na spisak, uz oblačić”; N7, „prozor brisanja se zove „Obriši profil?” kao ikonica i
 * jednom rečenicom kaže šta odlazi i da se ne može vratiti”.
 *
 * <p><b>The man of the page is never the first of his kind on the list</b>: 000001 stands after four members with a number,
 * and Sara Nikolić after two people without one, so a page that took the first row of its kind would draw somebody else.
 */

/* Every wait of this file is given half of the time a case has, so a wait that never succeeds ends the case with the
   assertion's own words and not with the case's clock (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

const HIS = '000001'
const LAPSED = '000032'
const ROSTER = '/sr/administracija/takmicari'

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/** The served sample, 000027 standing in as 000001 (a member the public list carries) and 000030 as 000032 (one it does not). */
function sample(change: (rows: RosterRow[]) => RosterRow[] = (rows) => rows, seasonOnSale = 2027): Roster {
  const rows: RosterRow[] = JSON.parse(JSON.stringify(served.competitors))
  const renamed = rows.map((one) =>
    one.memberNumber === '000027'
      ? { ...one, memberNumber: HIS, firstName: 'Vladan', lastName: 'Đurišić' }
      : one.memberNumber === '000030'
        ? { ...one, memberNumber: LAPSED, firstName: 'Vojislav', lastName: 'Antonijević' }
        : one,
  )

  return { seasonOnSale, competitors: change(renamed) }
}

/** What the form of the data reads, for whoever the page is about. */
function dataOf(memberNumber: string): Record<string, unknown> {
  return {
    memberNumber,
    firstName: 'Vladan',
    lastName: 'Đurišić',
    fatherName: 'Petar',
    gender: 'M',
    birthDate: '1980-04-02',
    idNumber: 'AB12345',
    email: 'vladan@primer.rs',
    emailConfirmed: true,
    viberCommunity: false,
    address: 'Bulevar 1',
    phone: '060111222',
    placeId: null,
    city: 'Beograd',
    country: 'RS',
    shirtSize: 'L',
  }
}

/**
 * A SERVER THAT REMEMBERS: the list is what `state.roster` holds at the moment it is asked, so a write that changes it is
 * seen by whoever reads the list after the write, and by nobody before.
 */
function serving(
  state: { roster: Roster },
  write: (path: string, init: RequestInit | undefined) => Response | null = () => null,
  more: (path: string) => Response | null = () => null,
  frozen: () => Response = () => json([{ season: 2027 }]),
) {
  clearResourceCache()

  return serverThat((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return write(path, init)
    }

    if (path === '/api/roster') {
      return json(state.roster)
    }

    if (path === '/api/frozen-seasons') {
      return frozen()
    }

    const data = /^\/api\/members\/(\d{6})\/data$/.exec(path)

    if (data !== null) {
      return json(dataOf(data[1] ?? ''))
    }

    const unnumbered = /^\/api\/members\/unnumbered\/(\d+)\/data$/.exec(path)

    if (unnumbered !== null) {
      return json({ ...dataOf(''), memberNumber: '', firstName: 'Sara', lastName: 'Nikolić' })
    }

    return more(path)
  })
}

async function block(name: string): Promise<HTMLElement> {
  return screen.findByRole('region', { name })
}

/** Whether `later` stands after `earlier` in the document, and outside it: a descendant follows its ancestor too. */
function standsAfter(earlier: HTMLElement, later: HTMLElement): boolean {
  return !earlier.contains(later) && (earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
}

beforeEach(() => {
  forgetTheRosterChoice()
})

describe('the blocks of the row under the head, and the deletion at the foot (N5)', () => {
  it('draws his own row, never the first member of the list, and in the order the owner chose', async () => {
    const server = serving({ roster: sample() })
    renderAt(`/sr/takmicar/${HIS}/podaci`, 'superadmin', null, undefined, '2026-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)
    const letters = await block(sr.rosterScreen.page.lettersTitle)
    const head = await screen.findByRole('heading', { level: 1, name: 'Vladan Đurišić' })
    const form = await screen.findByRole('heading', { name: sr.account.personalTitle })
    const deletion = screen.getByRole('button', { name: 'Obriši profil' })

    /* HIS ROW (000001 in the place of 000027): a payment for 2027, two referrals and a book. The first member of the list,
       000003, is exempt and brought one. */
    expect(within(membership).getByRole('checkbox', { name: 'Članstvo 2027, Vladan Đurišić' })).toBeChecked()
    expect(within(membership).getByText('4.800 RSD')).toBeVisible()
    expect(within(membership).getByRole('button', { name: 'Sve sezone' })).toBeVisible()
    expect(within(membership).getByRole('button', { name: '2 preporuke, Preporuke: Vladan Đurišić' })).toBeVisible()
    expect(within(membership).getByText(/^Prijava$/)).toBeVisible()
    expect(within(letters).getByText('Reset lozinke')).toBeVisible()
    expect(within(letters).getByRole('button', { name: 'Pošalji…' })).toHaveAccessibleDescription('Reset lozinke')

    /* THE ORDER: the head, the two blocks, the form, and the deletion last, in neither block. */
    expect(standsAfter(head, membership)).toBe(true)
    expect(standsAfter(membership, letters)).toBe(true)
    expect(standsAfter(letters, form)).toBe(true)
    expect(standsAfter(form, deletion)).toBe(true)
    expect(screen.queryByRole('button', { name: 'Obriši prijavu' })).toBeNull()

    server.stop()
  }, SLOW)

  /** Owner, 27.12.2026: „Evidencija majica moze”. The season of the page is the one on sale, as his membership beside it. */
  it('says whether the shirt of the season on sale was ordered and given, when and by whom, his size of today, and nothing to whoever is not its member', async () => {
    const held = (row: RosterRow): RosterRow => ({
      ...row,
      memberships: [2027, 2028, 2029].map((season) => ({ season, basis: 'feeExempt', ranked: true })),
      shirts: [
        { season: 2027, size: 'S', gender: 'M', orderedOn: '2027-01-03', orderedBy: 'Milena Savić', givenOn: '2027-01-09', givenBy: 'Nikola Minić' },
        { season: 2029, size: 'XL', gender: 'M', orderedOn: '2029-01-04', orderedBy: 'Milena Savić' },
      ],
    })
    const onSale = async (season: number, change: (row: RosterRow) => RosterRow) => {
      clearResourceCache()

      const server = serving({ roster: sample((rows) => rows.map((one) => (one.memberNumber === HIS ? change(one) : one)), season) })
      const drawn = renderAt(`/sr/takmicar/${HIS}/podaci`, 'superadmin', null, undefined, '2026-12-19')
      const line = within(await block(sr.rosterScreen.page.membershipTitle)).queryByText(`Majica ${season}`)
      const said = line === null ? null : line.nextElementSibling?.textContent

      drawn.unmount()
      server.stop()

      return said
    }

    expect(await onSale(2027, held)).toBe('S · naručena 03.01.2027. · Milena Savić · predata 09.01.2027. · Nikola Minić · sada M')
    expect(await onSale(2028, held)).toBe('M · nije naručena')
    expect(await onSale(2029, held)).toBe('XL · naručena 04.01.2029. · Milena Savić · nije predata · sada M')
    expect(await onSale(2029, (row) => ({ ...held(row), shirtSize: 'XL' }))).toBe('XL · naručena 04.01.2029. · Milena Savić · nije predata')
    expect(await onSale(2027, (row) => ({ ...held(row), memberships: [] }))).toBeNull()
  }, SLOW)

  it('draws „Pošalji…” as the envelope of the column Akcije: the word is its name, and its box says „Pošalji pismo” (N9)', async () => {
    const server = serving({ roster: sample() })
    renderAt(`/sr/takmicar/${HIS}/podaci`, 'superadmin', null, undefined, '2026-12-19')

    const letters = await block(sr.rosterScreen.page.lettersTitle)
    const send = within(letters).getByRole('button', { name: 'Pošalji…' })

    expect(send).toHaveTextContent('Pošalji…')
    expect(send.querySelector('svg')).not.toBeNull()
    expect(send.querySelector('.visually-hidden')).toHaveTextContent('Pošalji…')
    expect(document.querySelector('.action-tip')).toBeNull()

    fireEvent.pointerOver(send, { pointerType: 'mouse' })

    /* The box draws its words out of an attribute and holds no text (`ActionButton.tsx`). */
    expect(document.querySelector('.action-tip__words')?.getAttribute('data-word')).toBe('Pošalji pismo')

    server.stop()
  }, SLOW)

  it('draws the blocks for a member the public list does not carry, under the heading of his data (C4)', async () => {
    const server = serving({ roster: sample() })
    /* The list as the server serves it: every member whose fee stands, and 000032 is not one. */
    const list = membersAsServed()
    renderAt(`/sr/takmicar/${LAPSED}/podaci`, 'superadmin', null, undefined, '2026-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)

    expect(screen.getByRole('heading', { level: 1, name: sr.profile.parts.data })).toBeVisible()
    expect(within(membership).getByRole('button', { name: '1 preporuka, Preporuke: Vojislav Antonijević' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Obriši profil' })).toBeVisible()

    list.stop()
    server.stop()
  }, SLOW)

  it('draws no blocks and no deletion for somebody the list does not carry', async () => {
    const server = serving({ roster: sample((rows) => rows.filter((one) => one.memberNumber !== HIS)) })
    renderAt(`/sr/takmicar/${HIS}/podaci`, 'superadmin', null, undefined, '2026-12-19')

    await screen.findByRole('heading', { name: sr.account.personalTitle })
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/roster')).toBe(true))
    expect(screen.queryByRole('region', { name: sr.rosterScreen.page.membershipTitle })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Obriši profil' })).toBeNull()

    server.stop()
  }, SLOW)
})

describe('the windows of the row, opened from the page (C2, Master 5.4)', () => {
  it('opens the deactivation from the box of a held season, as the row does', async () => {
    const server = serving({ roster: sample() })
    const user = setupUser()
    renderAt(`/sr/takmicar/${HIS}/podaci`, 'superadmin', null, undefined, '2026-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)

    await user.click(within(membership).getByRole('checkbox', { name: 'Članstvo 2027, Vladan Đurišić' }))
    expect(await screen.findByRole('dialog', { name: 'Deaktiviranje članstva, 2027' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('says under „Sve sezone” that the past seasons cannot be changed where the frozen seasons were not read', async () => {
    const server = serving({ roster: sample() }, () => null, () => null, () => new Response('{}', { status: 500 }))
    const user = setupUser()
    renderAt(`/sr/takmicar/${HIS}/podaci`, 'superadmin', null, undefined, '2026-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)

    await user.click(within(membership).getByRole('button', { name: 'Sve sezone' }))

    const window = await screen.findByRole('dialog', { name: 'Sve sezone: Vladan Đurišić' })

    expect(within(window).getByText(sr.admin.pastSeasonsCannotBeChanged)).toBeVisible()
    await user.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    server.stop()
  }, SLOW)

  it('opens „Preporuke” in the season on sale, whatever season the list was left on', async () => {
    const roster = sample((rows) => rows, 2028)
    const server = serving({ roster }, () => null, (path) =>
      path === '/api/roster/105/referrals'
        ? json({ brought: [{ competitorId: 201, memberNumber: '000045', firstName: 'Luka', lastName: 'Marić', seasons: [2027] }], rewardsOfTheDeleted: 0, balance: { amount: 0, currency: 'RSD' } })
        : null,
    )
    const user = setupUser()
    renderAt(`/sr/takmicar/${HIS}/podaci`, 'superadmin', null, undefined, '2027-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)

    await user.click(within(membership).getByRole('button', { name: '2 preporuke, Preporuke: Vladan Đurišić' }))

    const window = await screen.findByRole('dialog', { name: /^Preporuke: Vladan Đurišić/ })

    expect(await within(window).findByRole('columnheader', { name: 'Stanje u 2028' })).toBeVisible()
    expect(within(window).getByText('nije član 2028')).toBeVisible()

    server.stop()
  }, SLOW)

  it('sends a letter through the window of the row, and the page and the list both read the row again (C3)', async () => {
    const state = { roster: sample() }
    const server = serving(state, (path) => {
      if (path === '/api/roster/110/letter') {
        state.roster = sample((rows) => rows.map((one) => (one.competitorId === 110 ? { ...one, letter: undefined } : one)))

        return json({ email: 'sara@primer.rs' })
      }

      return null
    })
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/podaci-clana/110', 'superadmin', null, undefined, '2026-12-19')

    const letters = await block(sr.rosterScreen.page.lettersTitle)

    /* Said in words and not only by the colour (review of PR 959, S2), and read with the button of the letter. */
    expect(within(letters).getByText('Podsetnik za uplatu · vreme je za slanje')).toHaveClass('roster__attention')
    expect(must(within(letters).getAllByRole('button', { name: 'Pošalji…' })[0], 'the first „Pošalji…”')).toHaveAccessibleDescription(
      'Podsetnik za uplatu · vreme je za slanje',
    )
    await user.click(must(within(letters).getAllByRole('button', { name: 'Pošalji…' })[0], 'the first „Pošalji…”'))

    const window = await screen.findByRole('dialog', { name: 'Podsetnik za uplatu' })

    await user.click(within(window).getByRole('button', { name: 'Pošalji' }))
    expect(await screen.findByText('Pismo je poslato na sara@primer.rs.')).toBeVisible()
    await waitFor(() => expect(within(letters).queryByText(/Podsetnik za uplatu/)).toBeNull())

    await router.navigate(ROSTER)
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })
    await user.click(screen.getByRole('button', { name: /^Svi takmičari/ }))
    expect(screen.getByRole('button', { name: 'Reset lozinke, Sara Nikolić' })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Podsetnik za uplatu, Sara Nikolić' })).toBeNull()

    server.stop()
  }, SLOW)
})

describe('the deletion from the page (N6, N7, C1, C5)', () => {
  it('asks „Obriši profil?” with what goes, deletes, and leads back to the list as it was left, with the bubble', async () => {
    const state = { roster: sample() }
    const server = serving(state, (path, init) => {
      if (path === `/api/competitors/${HIS}?account=delete` && init?.method === 'DELETE') {
        state.roster = sample((rows) => rows.filter((one) => one.memberNumber !== HIS))

        return did()
      }

      return null
    })
    const user = setupUser()
    renderAt(ROSTER, 'superadmin', null, undefined, '2026-12-19')

    await screen.findByRole('table', { name: 'Takmičari (administracija)' })
    await user.click(screen.getByRole('button', { name: 'Svi takmičari 10' }))
    expect(screen.queryByText('Član je obrisan.')).toBeNull()
    await user.click(screen.getByRole('link', { name: 'Vladan Đurišić' }))
    await user.click(await screen.findByRole('button', { name: 'Obriši profil' }))

    const sheet = await screen.findByRole('dialog', { name: 'Obriši profil?' })

    expect(within(sheet).getByText(sr.rosterScreen.deleteProfileSays)).toBeVisible()
    expect(within(sheet).getByText(sr.rosterScreen.deleteProfileOthers)).toBeVisible()
    await user.click(within(sheet).getByRole('button', { name: 'Obriši' }))

    expect(await screen.findByText('Član je obrisan.')).toBeVisible()
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })
    expect(screen.getByRole('button', { name: 'Svi takmičari 9' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('link', { name: 'Vladan Đurišić' })).toBeNull()

    server.stop()
  }, SLOW)

  it('deletes the registration of somebody without a number from his page, his own and not the first of his kind', async () => {
    const state = { roster: sample() }
    const server = serving(state, (path, init) => {
      if (path === '/api/members/unnumbered/110' && init?.method === 'DELETE') {
        state.roster = sample((rows) => rows.filter((one) => one.competitorId !== 110))

        return did()
      }

      return null
    })
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/podaci-clana/110', 'superadmin', null, undefined, '2026-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)

    expect(within(membership).getByText('0 preporuka')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Obriši profil' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Obriši prijavu' }))

    const sheet = await screen.findByRole('dialog', { name: sr.admin.registrationDeleteAsk })

    expect(within(sheet).getByText('Sara Nikolić')).toBeVisible()
    await user.click(within(sheet).getByRole('button', { name: 'Obriši' }))

    expect(await screen.findByText('Prijava je obrisana.')).toBeVisible()
    expect(router.state.location.pathname).toBe(ROSTER)
    expect(server.asked.filter((one) => one.init?.method === 'DELETE').map((one) => one.path)).toEqual(['/api/members/unnumbered/110'])

    server.stop()
  }, SLOW)

  it('holds the deletion while a paired payment waits, with the words of the row, and deletes nothing', async () => {
    const server = serving({ roster: sample() })
    const user = setupUser()
    renderAt('/sr/administracija/podaci-clana/108', 'superadmin', null, undefined, '2026-12-19')

    await block(sr.rosterScreen.page.membershipTitle)
    await user.click(screen.getByRole('button', { name: 'Obriši prijavu: Milica Tasić, nije dostupno dok uparena uplata čeka' }))

    const sheet = await screen.findByRole('dialog', { name: sr.rosterScreen.deleteHeldTitle })

    expect(within(sheet).getByText(sr.rosterScreen.deleteHeldSays)).toBeVisible()
    expect(within(sheet).queryByRole('button', { name: 'Obriši' })).toBeNull()
    expect(server.asked.filter((one) => one.init?.method === 'DELETE')).toEqual([])

    server.stop()
  }, SLOW)

  it('offers no deletion where the route would not let one through, and says that no letter is offered', async () => {
    const server = serving({
      roster: sample((rows) =>
        rows.map((one) =>
          one.competitorId === 109
            ? {
                ...one,
                mayBeDeleted: false,
                letter: undefined,
                mayReset: false,
                registeredOn: undefined,
                emailConfirmed: undefined,
                invitation: undefined,
                referrals: undefined,
                currency: undefined,
              }
            : one,
        ),
      ),
    })
    renderAt('/sr/administracija/podaci-clana/109', 'superadmin', null, undefined, '2026-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)
    const letters = await block(sr.rosterScreen.page.lettersTitle)

    expect(within(letters).getByText(sr.rosterScreen.page.noLetter)).toBeVisible()
    expect(within(membership).queryByText(sr.rosterScreen.columns.referrals)).toBeNull()
    expect(within(membership).queryByText(sr.rosterScreen.page.balance)).toBeNull()
    expect(within(membership).queryByText(/adresa|bez naloga/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Obriši/ })).toBeNull()

    server.stop()
  }, SLOW)

  it('names the last sending of a letter that went, and says the address is not confirmed', async () => {
    const server = serving({
      roster: sample((rows) =>
        rows.map((one) =>
          one.competitorId === 109 ? { ...one, lastSent: { confirmation: { id: 7, at: '2026-12-10T14:20:00Z' } } } : one,
        ),
      ),
    })
    renderAt('/sr/administracija/podaci-clana/109', 'superadmin', null, undefined, '2026-12-19')

    const membership = await block(sr.rosterScreen.page.membershipTitle)
    const letters = await block(sr.rosterScreen.page.lettersTitle)

    /* What is confirmed is named (review of PR 959, S4): „Datum prijave … · potvrđena” read as a confirmed date. */
    expect(within(membership).getByText(/· adresa nije potvrđena$/)).toBeVisible()
    expect(within(membership).getByText('Prijava')).toBeVisible()
    expect(within(membership).queryByText('Datum prijave')).toBeNull()
    expect(within(letters).getByText(/^Poslednje slanje: 10\.12\.2026/)).toBeVisible()

    server.stop()
  }, SLOW)
})

describe('the word the page leaves for the list with', () => {
  it.each([
    ['nothing at all', null],
    ['a word', 'nesto'],
    ['the word of a team', TEAM_DELETED],
    ['a deletion of something else', { rosterGone: 'team' }],
  ])('is no deletion: %s', (_what, said) => {
    expect(goneIn(said)).toBeNull()
  })

  it.each(['member', 'registration'] as const)('is the deletion it names: %s', (gone) => {
    expect(goneIn(goneState(gone))).toBe(gone)
  })
})
