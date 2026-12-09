import { describe, expect, it, vi } from 'vitest'
import { reloadOnceWhenAPieceIsGone, type APage, type Underway } from './staleChunks'

/* A PIECE OF THE PORTAL THAT A DEPLOY REPLACED (`app/staleChunks.ts`).

   THE AXES, and where the set-up keeps each pair apart:

   - how the browser says the page was loaded: by following a link or an address, from the history, by a
     reload, or it does not say at all. Only the first two are read again, so „once" can pass neither as
     „never" nor as „every time";
   - Vite's own event against any other failure on the page, so the reload is not something every error
     sets off;
   - WHERE the page is read again (PDL, owner, 09.12.2026, „posle ponovnog učitavanja portal sam otvara
     ekran koji je čitalac tražio”): the address the page stands at is never the one the navigation is
     going to, so a reload at the first cannot pass for one at the second; the address going to carries a
     query and a part after `#`, so neither can be dropped unseen; and the state of the navigation is an
     object of its own, so an entry without it is seen;
   - how the router was going to move: a new entry (a link, `navigate()`), the entry replaced, a step
     through the browser's history, or nothing under way. The page stands at an entry whose place is not
     the first (3), so a new entry counted from nothing (1) and a replaced one counted as new (4) are both
     seen, and one case stands on an entry with no place at all;
   - WHEN the navigation is read: the one under way when the piece is found missing, never the one under
     way when the page began listening, so a second press that overtook the first is where the reader goes. */

const A_PIECE = new TypeError('Failed to fetch dynamically imported module: /assets/Teams-AAAA.js')

const STANDING_AT = '/sr'

const GOING_TO = { pathname: '/sr/timovi', search: '?sezona=2027', hash: '#tabela', state: { signInBack: '/sr/moja-clanarina' }, key: 'going' }

const NOTHING_UNDER_WAY: Underway = { state: 'idle', location: undefined, historyAction: undefined }

const under = (historyAction: string, location = GOING_TO): Underway => ({ state: 'loading', location, historyAction })

type Entry = { state: unknown; url: string }

/** A page standing at an entry of a history of its own, which says where each reload would read it. */
function aPage(loaded: unknown[], standing: unknown = { usr: null, key: 'standing', idx: 3 }) {
  const listeners = new Map<string, ((event: Event) => void)[]>()
  const entries: Entry[] = [{ state: { usr: null, key: 'before', idx: 2 }, url: '/sr/kalendar' }, { state: standing, url: STANDING_AT }]
  let at = 1
  const readAt: Entry[] = []
  const reload = vi.fn(() => {
    readAt.push(entries[at] ?? { state: undefined, url: 'nowhere' })
  })
  const page: APage = {
    addEventListener: (type, listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener])
    },
    location: { reload },
    history: {
      get state() {
        return entries[at]?.state
      },
      pushState: (state, _unused, url) => {
        entries.splice(at + 1, entries.length, { state, url })
        at += 1
      },
      replaceState: (state, _unused, url) => {
        entries[at] = { state, url }
      },
    },
    performance: { getEntriesByType: (type) => (type === 'navigation' ? loaded : []) },
  }

  return {
    page,
    reload,
    readAt,
    entries,
    fire: (type: string, payload: unknown) => {
      const event = new Event(type, { cancelable: true })

      Reflect.set(event, 'payload', payload)

      for (const listener of listeners.get(type) ?? []) {
        listener(event)
      }

      return event
    },
  }
}

describe('a piece that is gone after a deploy', () => {
  it.each(['navigate', 'back_forward'])(
    'reads a page loaded by %s again once, and says so to Vite, so the screen does not fail first',
    (how) => {
      const { page, fire, reload } = aPage([{ type: how }])

      reloadOnceWhenAPieceIsGone(page, () => NOTHING_UNDER_WAY)
      const event = fire('vite:preloadError', A_PIECE)

      expect(reload).toHaveBeenCalledTimes(1)
      expect(event.defaultPrevented).toBe(true)
    },
  )

  it('does not read again a page that a reload brought, which a fresh page did not find the piece on either, and writes nothing', () => {
    const { page, fire, reload, entries } = aPage([{ type: 'reload' }])

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    const event = fire('vite:preloadError', A_PIECE)

    expect(reload).not.toHaveBeenCalled()
    expect(event.defaultPrevented, 'the failure was hidden from the screen and nothing was done').toBe(false)
    expect(entries.map((one) => one.url), 'an entry was written for a page that is not read again').toEqual(['/sr/kalendar', STANDING_AT])
  })

  it('does nothing where the browser does not say how the page was loaded, since that is the circle', () => {
    for (const loaded of [[], [{}], [{ type: 7 }]]) {
      const { page, fire, reload, entries } = aPage(loaded)

      reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
      const event = fire('vite:preloadError', A_PIECE)

      expect(reload, JSON.stringify(loaded)).not.toHaveBeenCalled()
      expect(event.defaultPrevented).toBe(false)
      expect(entries.length, JSON.stringify(loaded)).toBe(2)
    }
  })

  it('answers no failure but the one Vite names', () => {
    const { page, fire, reload } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    fire('error', A_PIECE)
    fire('unhandledrejection', A_PIECE)

    expect(reload).not.toHaveBeenCalled()
  })
})

describe('where the page is read again', () => {
  it('a new entry under way (a link, `navigate()`): read at its address with the query and the part after #, the entry left behind kept', () => {
    const { page, fire, reload, readAt, entries } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    fire('vite:preloadError', A_PIECE)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(readAt, 'the page was not read again at the address the reader asked for').toEqual([
      { url: '/sr/timovi?sezona=2027#tabela', state: { usr: GOING_TO.state, key: 'going', idx: 4 } },
    ])
    expect(entries.map((one) => one.url), 'the entry the reader left is not the one a step back reaches').toEqual(['/sr/kalendar', STANDING_AT, '/sr/timovi?sezona=2027#tabela'])
  })

  it('a new entry from an entry that has no place yet is counted from the first place', () => {
    const { page, fire, readAt } = aPage([{ type: 'navigate' }], null)

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    fire('vite:preloadError', A_PIECE)

    expect(readAt).toEqual([{ url: '/sr/timovi?sezona=2027#tabela', state: { usr: GOING_TO.state, key: 'going', idx: 1 } }])
  })

  it('the entry replaced under way: read at its address, in the same place, and nothing left behind', () => {
    const { page, fire, readAt, entries } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => under('REPLACE'))
    fire('vite:preloadError', A_PIECE)

    expect(readAt).toEqual([{ url: '/sr/timovi?sezona=2027#tabela', state: { usr: GOING_TO.state, key: 'going', idx: 3 } }])
    expect(entries.map((one) => one.url)).toEqual(['/sr/kalendar', '/sr/timovi?sezona=2027#tabela'])
  })

  it.each([
    ['a step through the browser\'s history, which has already moved the address', under('POP')],
    ['nothing under way, the first screen of a page', NOTHING_UNDER_WAY],
    ['a navigation that is not loading', { state: 'submitting', location: GOING_TO, historyAction: 'PUSH' }],
  ])('%s: read where the page stands, and nothing written', (_what, underway) => {
    const { page, fire, reload, readAt, entries } = aPage([{ type: 'back_forward' }])

    reloadOnceWhenAPieceIsGone(page, () => underway)
    fire('vite:preloadError', A_PIECE)

    expect(reload).toHaveBeenCalledTimes(1)
    expect(readAt).toEqual([{ url: STANDING_AT, state: { usr: null, key: 'standing', idx: 3 } }])
    expect(entries.length).toBe(2)
  })

  it('the navigation under way when the piece is found missing, and not the one under way when the page began to listen', () => {
    const { page, fire, readAt } = aPage([{ type: 'navigate' }])
    let underway = under('PUSH', { ...GOING_TO, pathname: '/sr/kalendar', search: '', hash: '', key: 'first' })

    reloadOnceWhenAPieceIsGone(page, () => underway)
    underway = under('PUSH')
    fire('vite:preloadError', A_PIECE)

    expect(readAt.map((one) => one.url), 'the page was read again where an overtaken press was going').toEqual(['/sr/timovi?sezona=2027#tabela'])
  })
})
