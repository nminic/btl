import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import served from '../../test/mock/roster.json'
import { moderatorWith, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * THE OLD ADDRESSES OF THE SCREENS „ČLANOVI”, „UPLATE” AND „TRKAČKI PROFIL”, AND OF THEIR SECTION, LEAD TO THE SCREEN
 * „TAKMIČARI” (the draft of phase 5 the owner accepted on 21.12.2026, „Stare adrese vode na novi ekran”; Q2: „Stara adresa
 * ekrana Uplate vodi kako nacrt kaže, na „Zahteva akciju, vrsta Uplate””; Q1: „a stara adresa
 * `administracija/verifikacija` vodi na ekran Takmičari”).
 *
 * <p>Each is asked of the router as the address the reader ends on, whole, with the filter and the kinds, so an address that
 * leads to the right screen with the wrong choice is said. The four end on four different addresses, so one written for
 * another fails here. The axes: an address with a query and without one, the language it was read in, a choice the reader
 * made before, a work list that holds somebody and one that holds nobody, and a reader the screen turns away.
 */

/* Every wait is given less time than a case has, so an address that never arrives fails on its own assertion. */
configure({ asyncUtilTimeout: SLOW / 2 })

const SCREEN = '/sr/administracija/takmicari'

/* The choice is kept for the visit, so each case starts from a visit nobody has chosen in. */
beforeEach(forgetTheRosterChoice)

async function endsOn(from: string, role: Parameters<typeof renderAt>[1] = 'superadmin', moderator?: Parameters<typeof renderAt>[3]) {
  const { router } = renderAt(from, role, null, moderator)

  await waitFor(() => {
    expect(router.state.location.pathname).not.toBe(new URL(from, 'http://x').pathname)
  })

  return `${router.state.location.pathname}${router.state.location.search}`
}

const theScreen = () => screen.findByRole('heading', { level: 1, name: 'Takmičari' })

describe('the old addresses of the members, the payments and the racing profile', () => {
  it.each([
    ['/sr/administracija/clanovi', `${SCREEN}?prikaz=svi`],
    ['/sr/administracija/verifikacija/uplate', `${SCREEN}?prikaz=akcija&vrsta=payment`],
    ['/sr/administracija/verifikacija/trkacki-profil', `${SCREEN}?prikaz=akcija&vrsta=bio%2Cphoto`],
    ['/sr/administracija/verifikacija', SCREEN],
    /* A query the old screens never read is left behind, and does not choose anything on the new one. */
    ['/sr/administracija/clanovi?prikaz=akcija&vrsta=reminder', `${SCREEN}?prikaz=svi`],
    ['/sr/administracija/verifikacija/uplate?vrsta=bio', `${SCREEN}?prikaz=akcija&vrsta=payment`],
    ['/sr/administracija/verifikacija?prikaz=svi', SCREEN],
  ])('lead %s on to %s', async (from, to) => {
    expect(await endsOn(from)).toBe(to)
    expect(await theScreen()).toBeInTheDocument()
  }, SLOW)

  it('open the screen on what they name: the payments on the work list with the payments alone pressed', async () => {
    renderAt('/sr/administracija/verifikacija/uplate', 'superadmin')
    await theScreen()

    const kinds = await screen.findByRole('group', { name: 'Vrste radne liste' })

    expect(
      within(kinds)
        .getAllByRole('button')
        .filter((one) => one.getAttribute('aria-pressed') === 'true')
        .map((one) => one.textContent),
    ).toEqual(['Uplate 1'])
  }, SLOW)

  it('open „Zahteva akciju” of the payments where nothing waits too, where the screen by itself would open on everybody', async () => {
    clearResourceCache()
    const server = serverThat((path) =>
      path === '/api/roster'
        ? new Response(
            JSON.stringify({ ...served, competitors: served.competitors.map((one) => ({ ...one, tasks: [] })) }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )

    expect(await endsOn('/sr/administracija/verifikacija/uplate')).toBe(`${SCREEN}?prikaz=akcija&vrsta=payment`)
    expect(await screen.findByRole('button', { name: 'Zahteva akciju 0' })).toHaveAttribute('aria-pressed', 'true')

    server.stop()
  }, SLOW)

  it('lead in the language they were read in', async () => {
    expect(await endsOn('/en/administracija/verifikacija/uplate')).toBe('/en/administracija/takmicari?prikaz=akcija&vrsta=payment')
  }, SLOW)

  it('choose over what the reader chose last, which the address carries', async () => {
    const user = setupUser()
    const { router } = renderAt(`${SCREEN}?prikaz=akcija&vrsta=payment`, 'superadmin')

    await theScreen()
    await user.click(await screen.findByRole('button', { name: /^Svi takmičari \d+$/ }))
    await waitFor(() => {
      expect(router.state.location.search).toContain('prikaz=svi')
    })

    await act(async () => {
      await router.navigate('/sr/administracija/verifikacija/trkacki-profil')
    })

    await waitFor(() => {
      expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(`${SCREEN}?prikaz=akcija&vrsta=bio%2Cphoto`)
    })
  }, SLOW)

  it.each([
    '/sr/administracija/clanovi',
    '/sr/administracija/verifikacija/uplate',
    '/sr/administracija/verifikacija/trkacki-profil',
    '/sr/administracija/verifikacija',
  ])('leave no trace of %s in the history, so „back” goes past it', async (from) => {
    const { router } = renderAt('/sr/administracija/lige', 'superadmin')

    await screen.findByRole('heading', { level: 1, name: 'Lige' })
    await act(async () => {
      await router.navigate(from)
    })
    await theScreen()
    await act(async () => {
      await router.navigate(-1)
    })

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr/administracija/lige')
    })
  }, SLOW)

  /* A BOUNDARY, WRITTEN DOWN AND NOT DECIDED, the one of the events: the screen „Takmičari” is the superadmin's alone until the
     rights are carried over by page, so a moderator who holds an old right passes the door of the old address and is turned
     away by the door of the screen it leads to. There are no moderators (owner, 20.12.2026). */
  it.each([
    ['/sr/administracija/clanovi', 'entity:members'],
    ['/sr/administracija/verifikacija/uplate', 'queue:payments'],
    ['/sr/administracija/verifikacija/trkacki-profil', 'queue:profiles'],
    ['/sr/administracija/verifikacija', 'queue:profiles'],
  ])('turn a moderator who holds the right of %s (%s) away at the door of the screen', async (from, right) => {
    const { router } = renderAt(from, 'moderator', null, moderatorWith([right]))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
  }, SLOW)
})
