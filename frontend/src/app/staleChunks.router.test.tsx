import { act, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { createBrowserRouter, Link, RouterProvider, useNavigate, type RouteObject } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { reloadOnceWhenAPieceIsGone } from './staleChunks'

/* THE ENTRY OF THE HISTORY WRITTEN BEFORE THE RELOAD IS THE ONE THE ROUTER WOULD HAVE WRITTEN
   (`app/staleChunks.ts`, `theEntry`). Its shape, `{ usr, key, idx }`, is the router's inside knowledge and
   not a promise of its interface, so it is held here to what the REAL browser router writes for the same
   navigation when the piece does arrive: a release of react-router that writes another shape fails this
   file and not a reader's tab.

   THE AXES:
   - the piece arrives (the router writes the entry) against the piece is gone (`staleChunks` writes it),
     the same navigation each time, and what is compared is the address, the state and the place; the key
     is held to the key of the location each one was writing, since the router makes a fresh one per
     navigation;
   - a link, `navigate()` from the code, as the sign in page sends a reader back (`SignIn.tsx`), and a
     navigation that replaces the entry. The page stands at a place that is not the first, so a place
     counted from nothing is seen. */

const GOING_TO = '/sr/timovi?sezona=2027#tabela'

const CAME_FROM = { signInBack: '/sr/moja-clanarina' }

function Presses() {
  const navigate = useNavigate()

  return (
    <>
      <h1>Prva strana</h1>
      <Link to={GOING_TO} state={CAME_FROM}>
        Veza
      </Link>
      <Link to={GOING_TO} state={CAME_FROM} replace>
        Zamena
      </Link>
      <button type="button" onClick={() => void navigate(GOING_TO, { state: CAME_FROM })}>
        Iz koda
      </button>
    </>
  )
}

/** What Vite does for a piece that is not there: the event once the request has come back, and `undefined`
 *  where somebody prevented it. Never in the same moment the router asks, since a request is never answered
 *  in it. */
function aPieceThatIsGone(vite: EventTarget): () => Promise<{ element: ReactElement }> {
  return async () => {
    await new Promise((answered) => setTimeout(answered, 0))

    const event = new Event('vite:preloadError', { cancelable: true })

    vite.dispatchEvent(event)

    if (!event.defaultPrevented) {
      throw new Error('nobody answered')
    }

    return new Promise<{ element: ReactElement }>(() => undefined)
  }
}

const aPieceThatArrives = async () => ({ element: <h1>Timovi</h1> })

let routers: { dispose: () => void }[] = []

afterEach(() => {
  for (const one of routers) {
    one.dispose()
  }

  routers = []
})

/** Stands the page at /sr, in the fourth place of its history, under a real browser router. */
function aRouterOver(lazy: RouteObject['lazy']) {
  window.history.replaceState({ usr: null, key: 'standing', idx: 3 }, '', '/sr')

  const router = createBrowserRouter([
    { path: '/sr', element: <Presses /> },
    { path: '/sr/timovi', lazy },
  ])

  routers.push(router)

  const { unmount } = render(<RouterProvider router={router} />)

  return { router, unmount }
}

type Written = { url: string; usr: unknown; idx: unknown; keyIsTheLocations: boolean; length: number }

function readTheEntry(key: string, before: number): Written {
  const state: unknown = window.history.state

  return {
    url: `${window.location.pathname}${window.location.search}${window.location.hash}`,
    usr: Reflect.get(Object(state), 'usr'),
    idx: Reflect.get(Object(state), 'idx'),
    keyIsTheLocations: Reflect.get(Object(state), 'key') === key,
    length: window.history.length - before,
  }
}

async function whenItArrives(press: string): Promise<Written> {
  const { router, unmount } = aRouterOver(aPieceThatArrives)
  const before = window.history.length

  await act(async () => {
    screen.getByRole(press === 'Iz koda' ? 'button' : 'link', { name: press }).click()
  })
  await screen.findByRole('heading', { level: 1, name: 'Timovi' })

  const written = readTheEntry(router.state.location.key, before)

  unmount()

  return written
}

async function whenItIsGone(press: string): Promise<Written> {
  const vite = new EventTarget()
  const { router } = aRouterOver(aPieceThatIsGone(vite))
  const before = window.history.length
  let written: Written | undefined
  const page = {
    addEventListener: (type: string, listener: (event: Event) => void) => vite.addEventListener(type, listener),
    location: {
      reload: () => {
        written = readTheEntry(router.state.navigation.location?.key ?? 'none', before)
      },
    },
    history: window.history,
    performance: { getEntriesByType: () => [{ type: 'navigate' }] },
  }

  reloadOnceWhenAPieceIsGone(page, () => router.state.navigation)

  await act(async () => {
    screen.getByRole(press === 'Iz koda' ? 'button' : 'link', { name: press }).click()
  })
  await vi.waitFor(() => {
    expect(written, 'the page was not read again').toBeDefined()
  })

  expect(screen.getByRole('heading', { level: 1, name: 'Prva strana' }), 'the screen before did not stay until the reload').toBeVisible()

  return written ?? readTheEntry('', before)
}

describe('the entry written before the reload', () => {
  it.each(['Veza', 'Iz koda', 'Zamena'])('is the one the router writes for the same navigation: %s', async (press) => {
    const arrived = await whenItArrives(press)
    const gone = await whenItIsGone(press)

    expect(arrived.keyIsTheLocations, 'the router does not write the key of its location').toBe(true)
    expect(arrived.url).toBe(GOING_TO)
    expect(arrived.usr).toEqual(CAME_FROM)
    expect(gone, 'the entry written before the reload is not the one the router writes').toEqual(arrived)
  })
})
