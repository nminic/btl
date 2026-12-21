import { act, configure, renderHook, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import sr from '../i18n/sr.json'
import { translate } from '../i18n/translate'
import { RIGHTS, useMay } from '../pages/admin/rights'
import { SessionProvider } from '../session/SessionProvider'
import { expectFrontPage, moderatorWith, renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import { setupUser } from '../test/user'
import { RoleProvider } from './RoleProvider'
import { useRole } from './useRole'

/* Every wait of this file is given half of the time a case has, so a wait that never succeeds ends the case with the
   assertion's own words and not with the case's clock (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * A MODERATOR WHO REALLY SIGNS IN WORKS BY THE BOXES THE SERVER SAYS ARE HIS.
 *
 * Owner, PDL 06.12.2026: „Moderator koji se prijavi radi na ekranu po svojim pravima: nov inkrement uvodi rutu koja
 * prijavljenom moderatoru vraća njegova prava, pa meni i vrata Administracije rade po njima." Until that day a
 * moderator signed in against the server held no right on any screen (e2e phase 1, A1, PR 885), because `GET
 * /api/me` said nothing of his boxes and the record `useMay` reads was the development switch's alone.
 *
 * Every case here is rendered as a VISITOR, or as the switch's moderator, and the server is what names the person:
 * a case rendered as a moderator would be measuring the switch.
 */

const t = (key: string) => translate(sr, 'sr', key)

let server: { stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
}

/** What `GET /api/me` answers an account with no member record: the outer names of `MeApi.WhoIAm`. */
function anAccount(role: string, account: number, rights?: readonly string[]): Record<string, unknown> {
  return {
    role,
    account,
    mailLanguage: 'sr',
    seasonsOpenForAReport: [2027],
    mayLeave: false,
    ...(rights === undefined ? {} : { rights }),
  }
}

/** A server whose cookie names this answer from the first request, and leaves everything else to the disc. */
function aServerThatNames(answer: Record<string, unknown>): void {
  server = serverThat((path) => (path === '/api/me' ? json(answer) : null))
}

/** The link into the administration in the header, which is drawn for somebody with at least one box. */
function theWayIntoTheAdministration() {
  return screen.findByRole('link', { name: new RegExp(`^${t('nav.admin')}`) })
}

function Role() {
  return <span data-testid="role">{useRole().role}</span>
}

describe('a moderator the server names', () => {
  it('is let through the door his box opens, and the queue stands in the navigation beside him', async () => {
    /* The racing profile and not the results, which are the screen „Događaji” since its phase 4, the superadmin's alone until
       the rights are carried over by page. */
    aServerThatNames(anAccount('moderator', 7, ['queue:profiles']))
    renderAt('/sr/administracija/verifikacija/trkacki-profil')

    const nav = within(await screen.findByRole('navigation', { name: 'Odeljak Verifikacija' }))

    expect(nav.getByRole('link', { name: /Trkački profil/ })).toBeVisible()
    /* AND NOTHING HE WAS NOT GIVEN: one box opens one queue, and the boxes of the other queues stay shut. A server
       answer read as „every right there is" fails here. */
    expect(nav.queryByRole('link', { name: /Uplate/ })).not.toBeInTheDocument()
    expect(nav.queryByRole('link', { name: /Komentari/ })).not.toBeInTheDocument()
    expect(await theWayIntoTheAdministration()).toBeVisible()
  }, SLOW)

  it('is sent to the front page from a door no box of his opens', async () => {
    aServerThatNames(anAccount('moderator', 7, ['queue:results']))
    renderAt('/sr/administracija/cenovnik')

    await expectFrontPage()
    /* Measured after the answer and not before it: the administration is in the header, so the boxes arrived, and
       the price list was refused by them rather than by a visitor's role. */
    expect(await theWayIntoTheAdministration()).toBeVisible()
  }, SLOW)

  it('opens an entity and a queue by their own boxes, so neither group is spelt differently from the server', async () => {
    aServerThatNames(anAccount('moderator', 7, ['entity:pricing', 'queue:comments']))
    renderAt('/sr/administracija/cenovnik')

    expect(await screen.findByRole('heading', { level: 1, name: t('admin.pricing') })).toBeVisible()
  }, SLOW)

  it('is kept out of the moderators holding all twelve boxes, because no box is that door', async () => {
    aServerThatNames(anAccount('moderator', 7, RIGHTS.map((one) => one.key)))
    renderAt('/sr/administracija/moderatori')

    /* PDL P28a, owner 30.07.2026: „Ekran sa moderatorima vidi samo Superadmin." */
    await expectFrontPage()
    expect(await theWayIntoTheAdministration()).toBeVisible()
  }, SLOW)

  it('holds nothing when the answer names nothing he can be given, and the administration is not drawn', async () => {
    aServerThatNames(anAccount('moderator', 7, []))
    renderAt('/sr/administracija/verifikacija/rezultati')

    await expectFrontPage()
    expect(screen.getByRole('button', { name: 'Otvori nalog' })).toBeVisible()
    expect(screen.queryByRole('link', { name: new RegExp(`^${t('nav.admin')}`) })).not.toBeInTheDocument()
  }, SLOW)

  it('wins over the moderator the development switch had set, once the server has answered', async () => {
    /* The switch's moderator holds the price list; the server says this moderator holds the results. The owner
       chose that once the server has answered, the server decides (06.12.2026). */
    aServerThatNames(anAccount('moderator', 7, ['queue:results']))
    renderAt('/sr/administracija/cenovnik', 'moderator', null, moderatorWith(['entity:pricing']))

    await expectFrontPage()
  }, SLOW)
})

describe('a moderator nobody has named', () => {
  it('holds no box at all, which is what the role alone is worth', () => {
    /* No way in hands this over today: both places that sign somebody in hand a moderator his record, and the
       switch hands the one it names. The type lets it, so the answer to it is written and held. */
    const { result } = renderHook(() => useMay(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <RoleProvider initialRole="moderator" initialModerator={null}>
          <SessionProvider>{children}</SessionProvider>
        </RoleProvider>
      ),
    })

    expect(RIGHTS.filter((one) => result.current(one.key))).toEqual([])
  })
})

describe('a member with the record of a moderator beside him', () => {
  it('holds no box, because the boxes belong to the role and not to the record', () => {
    /* No way in hands this over since 06.12.2026: once the server answers, a member gets no record. The type still
       lets a record stand beside any role, and five screens ask `may` without the outer door (`Calendar`,
       `EventActions`, `EventDetail`, `Payments`, `whoReadsTheData`), so the answer is written here and held. */
    const { result } = renderHook(() => useMay(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <RoleProvider initialRole="competitor" initialModerator={moderatorWith(['entity:pricing', 'entity:events'])}>
          <SessionProvider>{children}</SessionProvider>
        </RoleProvider>
      ),
    })

    expect(RIGHTS.filter((one) => result.current(one.key))).toEqual([])
  })
})

describe('anybody else the server names', () => {
  it('is a superadmin who opens every door whatever list rides beside him', async () => {
    /* An empty list beside the superadmin's role, which `MeApi` never sends: read as his boxes it would shut every
       door, and the superadmin holds everything by his ROLE (`V5`, `rights_mode = 'all'`). */
    aServerThatNames(anAccount('superadmin', 7, []))
    renderAt('/sr/administracija/cenovnik')

    expect(await screen.findByRole('heading', { level: 1, name: t('admin.pricing') })).toBeVisible()
  }, SLOW)

  it('is a member who holds no box, even with a list beside him and the switch holding a moderator', async () => {
    aServerThatNames(anAccount('competitor', 7, ['entity:pricing']))
    renderAt('/sr/administracija/cenovnik', 'moderator', null, moderatorWith(['entity:pricing']), null, <Role />)

    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('competitor'))
    await expectFrontPage()
  }, SLOW)
})

describe('the boxes a superadmin changed in this tab', () => {
  /**
   * THE ORDER THE OWNER'S CHOICE OF 06.12.2026 NAMED: the superadmin changes X's boxes, signs out, and X signs in at
   * the same tab.
   *
   * What the superadmin's screen confirms it writes into the visit's overlay as well (`AdminModerators.tsx`, „AND THE
   * SESSION IS STILL WRITTEN TO"), keyed by X's id, and nothing clears that overlay at a sign out. The server is the
   * one that decides what X holds when X signs in, and here it says the price list is not his: a second superadmin
   * took the box back in between, which is why the server below does not keep what the PUT sent. A screen that read
   * X through the overlay would open the price list for him on the strength of the first superadmin's visit.
   */
  it('are not what the moderator holds when he signs in after him', async () => {
    const NENAD = 2
    let who: Record<string, unknown> | null = anAccount('superadmin', 1)

    server = serverThat((path, init) => {
      if (path === '/api/me') {
        return who === null ? new Response(null, { status: 401 }) : json(who)
      }

      const changed = /^\/api\/moderators\/(\d+)$/.exec(path)

      if (changed !== null && init?.method === 'PUT') {
        const sent: { rights?: unknown } = typeof init.body === 'string' ? JSON.parse(init.body) : {}

        return json({ id: Number(changed[1]), rights: sent.rights ?? [] })
      }

      if (path === '/api/sign-out') {
        who = null

        return new Response(null, { status: 204 })
      }

      if (path === '/api/sign-in') {
        who = anAccount('moderator', NENAD, ['queue:profiles'])

        return new Response(null, { status: 204 })
      }

      return null
    })

    const user = setupUser()
    const { router } = renderAt('/sr/administracija/moderatori')

    /* 1. The superadmin gives Nenad the price list, and the screen draws the box only once the route confirmed it. */
    const matrix = within(await screen.findByRole('table', { name: t('rights.title') }))
    const box = matrix.getByRole('checkbox', { name: 'Nenad Vujačić, uređivanje cenovnika' })

    expect(box).not.toBeChecked()
    await user.click(box)
    await waitFor(() => expect(box).toBeChecked())

    /* 2. He signs out, the way the header does it. */
    await user.click(screen.getByRole('button', { name: 'Otvori nalog' }))
    await user.click(await screen.findByRole('button', { name: t('myProfile.signOut') }))
    await expectFrontPage()

    /* 3. Nenad signs in at the same tab. */
    await act(() => router.navigate('/sr/prijava'))
    await user.type(await screen.findByLabelText('Adresa elektronske pošte'), 'nenad@primer.rs')
    await user.type(screen.getByLabelText('Lozinka'), 'ovo-je-probna-lozinka-123')
    await user.click(screen.getByRole('button', { name: 'Prijavi se' }))
    expect(await theWayIntoTheAdministration()).toBeVisible()

    /* 4. The price list is not his door. */
    await act(() => router.navigate('/sr/administracija/cenovnik'))
    await expectFrontPage()
    expect(screen.queryByRole('heading', { level: 1, name: t('admin.pricing') })).not.toBeInTheDocument()

    /* And the box the server does say is his is: the door above was shut by his boxes, not by his having none. */
    await act(() => router.navigate('/sr/administracija/verifikacija/trkacki-profil'))
    expect(
      within(await screen.findByRole('navigation', { name: 'Odeljak Verifikacija' })).getByRole('link', {
        name: /Trkački profil/,
      }),
    ).toBeVisible()
  }, SLOW)
})
