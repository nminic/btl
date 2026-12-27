import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Answer } from '../pages/account/askTheServer'

/* A LINK OUT OF A FACEBOOK POST, FOLLOWED THROUGH THE PORTAL'S OWN ROUTER, whose screens are loaded one by one.

   Review of the count of visits, 27.12.2026: a router with nothing to load said every one of these worked, while in a
   browser each of them was an empty page („Maximum call stack size exceeded"). The mark was taken out through the router
   while a screen was still on its way. So nothing here stands in for the router: `router.ts` is imported anew at the
   address, which is what a page being opened is. */

/* The real table: the setup hands every other file one whose screens are there already (`test/setup.ts`). */
vi.mock('./screens', async (original) => original<typeof import('./screens')>())

const ask = vi.fn<(path: string, said: object) => Promise<Answer>>()

vi.mock('../pages/account/askTheServer', async (original) => ({
  ...(await original<typeof import('../pages/account/askTheServer')>()),
  askTheServer: (path: string, said: object) => ask(path, said),
}))

beforeEach(() => {
  vi.resetModules()
  ask.mockReset()
  ask.mockResolvedValue({ got: 'done', body: undefined })
})

async function opened(address: string) {
  window.history.pushState({ kept: address }, '', address)

  const steps = window.history.length
  const { countVisits } = await import('./countVisits')
  const { openedWith, router } = await import('./router')

  countVisits(
    router,
    () => ({ search: openedWith, host: 'portal.example', referrer: '', how: 'navigate', automated: false }),
    Promise.resolve(),
  )

  return { router, steps }
}

const here = () => `${window.location.pathname}${window.location.search}${window.location.hash}`

const said = () => ask.mock.calls.map(([, body]) => body)

describe('a link with the mark of a post, on a screen that is loaded on its own', () => {
  it.each([
    ['/sr/kalendar?fb=261227', '/sr/kalendar', 'calendar'],
    ['/en/registracija?fb=261227', '/en/registracija', 'register'],
    ['/sr/lige?mesec=1&fb=261227&x=a%20b#vrh', '/sr/lige?mesec=1&x=a%20b#vrh', 'leagues'],
  ])('%s is drawn at %s and said once', async (address, left, page) => {
    const { router, steps } = await opened(address)

    /* Really on its way, which is the state the fault needed. */
    expect(router.state.initialized).toBe(false)

    await waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 15_000 })
    await waitFor(() => expect(said()).toHaveLength(1))

    expect(router.state.errors).toBeNull()
    expect(router.state.navigation.state).toBe('idle')
    expect(here()).toBe(left)
    expect(`${router.state.location.pathname}${router.state.location.search}${router.state.location.hash}`).toBe(left)
    expect(window.history.length).toBe(steps)
    expect(said()).toEqual([{ page, source: 'facebook', post: '261227', again: false }])
  }, 20_000)

  it('is nowhere to be found on the way back, after a page opened before the first was drawn', async () => {
    const { router, steps } = await opened('/sr/kalendar?fb=261227')

    await router.navigate('/sr/timovi')
    expect(here()).toBe('/sr/timovi')
    expect(window.history.length).toBe(steps + 1)

    await router.navigate(-1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/sr/kalendar'), { timeout: 15_000 })
    expect(here()).toBe('/sr/kalendar')

    await router.navigate(1)
    await waitFor(() => expect(router.state.location.pathname).toBe('/sr/timovi'), { timeout: 15_000 })
    expect(window.history.length).toBe(steps + 1)
  }, 20_000)

  it('stays as it was written where it is no mark', async () => {
    const { router } = await opened('/sr/kalendar?fb=medalje')

    await waitFor(() => expect(router.state.initialized).toBe(true), { timeout: 15_000 })
    await waitFor(() => expect(said()).toHaveLength(1))
    expect(here()).toBe('/sr/kalendar?fb=medalje')
    expect(said()).toEqual([{ page: 'calendar', source: 'direct', again: false }])
  }, 20_000)
})
