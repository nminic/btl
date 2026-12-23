import { act, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { moderatorWith, renderAt } from '../../test/render'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { EVENT_TABLE_PATH, EVENT_TABLE_PROVISIONAL_PATH } from './eventTableList'
import { needFor } from './needs'

/**
 * THE OLD ADDRESSES OF THE EVENTS LEAD TO THE SCREEN „DOGAĐAJI” (the plan of 20.12.2026, „Faza 4: prelaz. Preusmerenje tri
 * stare adrese”, and „Adrese. Stare adrese ekrana Rezultati i Komentari vode na novi ekran, na „Zahteva akciju” sa izabranom
 * svojom vrstom, a adresa ekrana Unos rezultata na novi ekran”; the fourth is the address the screen stood at in phases 1 to
 * 3, owner, 20.12.2026, PDL „Događaji faza 1, PR 941”, (a)).
 *
 * <p>Each is asked of the router as the address the reader ends on, whole, with the view and the kinds, so an address that
 * leads to the right screen with the wrong kinds is said. The kinds are four, and each address names a different set of them
 * (three, one, all), so one set written for another fails here.
 */

const SCREEN = '/sr/administracija/dogadjaji'

async function endsOn(from: string, role: Parameters<typeof renderAt>[1] = 'superadmin', moderator?: Parameters<typeof renderAt>[3]) {
  const { router } = renderAt(from, role, null, moderator)

  await waitFor(() => {
    expect(router.state.location.pathname).not.toBe(new URL(from, 'http://x').pathname)
  })

  return `${router.state.location.pathname}${router.state.location.search}`
}

describe('the old addresses of the events', () => {
  it.each([
    ['/sr/administracija/verifikacija/rezultati', `${SCREEN}?prikaz=akcija&vrsta=prijave%2Cispravke%2Cnove-trke`],
    ['/sr/administracija/verifikacija/komentari', `${SCREEN}?prikaz=akcija&vrsta=komentari`],
    ['/sr/administracija/unos-rezultata', `${SCREEN}?prikaz=dogadjaji`],
    ['/sr/administracija/dogadjaji-pregled', SCREEN],
    ['/sr/administracija/dogadjaji-pregled?prikaz=dogadjaji&period=predstojeci&godina=2027', `${SCREEN}?prikaz=dogadjaji&period=predstojeci&godina=2027`],
  ])('lead %s on to %s', async (from, to) => {
    expect(await endsOn(from)).toBe(to)
    expect(await screen.findByRole('heading', { level: 1, name: 'Događaji' })).toBeInTheDocument()
  }, SLOW)

  /* The address of phases 1 to 3 only leads on, so what a reader may open through it is what the screen allows and no walk
     tells a missing row of `needs.ts` apart; the row is asked of the table itself (review of PR 960, phase 4, N1). */
  it('asks of the address of phases 1 to 3 what it asks of the screen', () => {
    expect(needFor(EVENT_TABLE_PROVISIONAL_PATH)).toEqual(needFor(EVENT_TABLE_PATH))
    expect(needFor(EVENT_TABLE_PROVISIONAL_PATH)).toBeDefined()
  })

  it('lead in the language they were read in', async () => {
    expect(await endsOn('/en/administracija/verifikacija/komentari')).toBe('/en/administracija/dogadjaji?prikaz=akcija&vrsta=komentari')
  }, SLOW)

  it('choose the kinds over what the reader chose last, which the address carries', async () => {
    const user = setupUser()
    const { router } = renderAt(`${SCREEN}?prikaz=akcija&vrsta=prijave`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: 'Događaji' })
    await user.click(await screen.findByRole('button', { name: /^Komentari \d+$/ }))

    await act(async () => {
      await router.navigate('/sr/administracija/verifikacija/rezultati')
    })

    await waitFor(() => {
      expect(`${router.state.location.pathname}${router.state.location.search}`).toBe(
        `${SCREEN}?prikaz=akcija&vrsta=prijave%2Cispravke%2Cnove-trke`,
      )
    })
  }, SLOW)

  /* A BOUNDARY, WRITTEN DOWN AND NOT DECIDED: the screen „Događaji” is the superadmin's alone until the rights are carried over
     by page (the plan of 20.12.2026, „Jedno pravo po strani”), so a moderator who holds the queue of results passes the door
     of its old address and is turned away by the door of the screen it leads to. There are no moderators (owner, 20.12.2026). */
  it('turn a moderator who holds the old right away at the door of the screen', async () => {
    const { router } = renderAt('/sr/administracija/verifikacija/rezultati', 'moderator', null, moderatorWith(['queue:results']))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr')
    })
  }, SLOW)
})
