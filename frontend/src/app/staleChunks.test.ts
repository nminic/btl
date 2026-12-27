import { describe, expect, it, vi } from 'vitest'
import {
  aLanguageIsChosen,
  aReaderWaitsFor,
  howThePageWasLoaded,
  lookAhead,
  reloadOnceWhenAPieceIsGone,
  type APage,
  type Underway,
} from './staleChunks'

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

const under = (historyAction: string, location: Underway['location'] = GOING_TO): Underway => ({ state: 'loading', location, historyAction })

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

  it('is told nothing, and not that something fell over, by a browser that keeps no times', () => {
    expect(howThePageWasLoaded({})).toBeUndefined()
    expect(howThePageWasLoaded({ performance: {} })).toBeUndefined()
    expect(howThePageWasLoaded({ performance: { getEntriesByType: () => [{ type: 'reload' }] } })).toBe('reload')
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

/* ONE ENTRY FOR ONE DOCUMENT (review of PR 907, low 1): a second press before the reload lands REPLACES the
   entry the first one wrote, in its place, so a step back does not lead to a screen the reader never saw.
   The two presses go to two different addresses, so a second entry, or the second press written in the
   place after the first, is seen; and the first is a new entry while the second is a new entry too, so
   the second write cannot pass by being what the router had under way. */
const ELSEWHERE = { pathname: '/sr/kalendar', search: '', hash: '#jul', state: null, key: 'second' }

describe('a second press before the reload lands', () => {
  it('replaces the entry the first press wrote, in its place, and the page is read where the second was going', () => {
    const { page, fire, reload, readAt, entries } = aPage([{ type: 'navigate' }])
    let underway = under('PUSH')

    reloadOnceWhenAPieceIsGone(page, () => underway)
    fire('vite:preloadError', A_PIECE)
    underway = under('PUSH', ELSEWHERE)
    fire('vite:preloadError', A_PIECE)

    expect(reload).toHaveBeenCalledTimes(2)
    expect(entries.map((one) => one.url), 'a second entry was written, or the first one was not replaced').toEqual([
      '/sr/kalendar',
      STANDING_AT,
      '/sr/kalendar#jul',
    ])
    expect(readAt.at(-1), 'the second press was not written in the place of the first').toEqual({
      url: '/sr/kalendar#jul',
      state: { usr: null, key: 'second', idx: 4 },
    })
  })

  it('remembers the first write for its own document only: a page that listens afresh writes a new entry', () => {
    const first = aPage([{ type: 'navigate' }])
    const second = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(first.page, () => under('PUSH'))
    reloadOnceWhenAPieceIsGone(second.page, () => under('PUSH'))
    first.fire('vite:preloadError', A_PIECE)
    second.fire('vite:preloadError', A_PIECE)

    expect(second.entries.map((one) => one.url)).toEqual(['/sr/kalendar', STANDING_AT, '/sr/timovi?sezona=2027#tabela'])
  })
})

/* THE RELOAD GOES OUT WHEN THE WRITE FAILS (review of PR 907, low 2): Safari refuses a write to the history
   past a hundred in thirty seconds, with `SecurityError`, and the screen has already been told to wait. */
describe('a write the browser refuses', () => {
  it.each(['PUSH', 'REPLACE'])('still reads the page again, once, where it stands: %s', (action) => {
    const { page, fire, reload, readAt } = aPage([{ type: 'navigate' }])
    const refused = new DOMException('The operation is insecure.', 'SecurityError')

    page.history.pushState = () => {
      throw refused
    }
    page.history.replaceState = () => {
      throw refused
    }
    reloadOnceWhenAPieceIsGone(page, () => under(action))

    expect(() => fire('vite:preloadError', A_PIECE)).toThrow(refused)
    expect(reload).toHaveBeenCalledTimes(1)
    expect(readAt).toEqual([{ url: STANDING_AT, state: { usr: null, key: 'standing', idx: 3 } }])
  })
})

/* THE LIST OF LANGUAGES ON A STALE TAB (PDL, owner, 10.12.2026, „Meni jezika na staroj kartici: otvaranje
   menija ne osvežava ništa; tek izbor jezika učitava stranu, i to na adresi izabranog jezika, jednim
   klikom.”). The list looks ahead at the other book, and on a stale tab that is a missing piece nobody is
   waiting for.

   THE AXES: a look ahead out or settled; the router idle or under way; a language chosen or not, the
   reader still where he chose it or gone on; and the address of the language chosen is never the one the
   page stands at, so a reload where the page stands cannot pass for one where the reader chose to go. */
const AHEAD_AND_HELD = () => {
  let settle: () => void = () => undefined
  const held = new Promise<void>((_resolve, reject) => {
    settle = () => reject(new TypeError('Failed to fetch dynamically imported module: /assets/en-AAAA.js'))
  })

  lookAhead(() => held)

  return async () => {
    settle()
    await held.catch(() => undefined)
    await new Promise((settled) => setTimeout(settled, 0))
  }
}

describe('the list of languages on a tab opened before a deploy', () => {
  it('reads nothing again, writes nothing and hides nothing, for a piece only a look ahead was waiting for', async () => {
    const { page, fire, reload, entries } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => NOTHING_UNDER_WAY)
    const settle = AHEAD_AND_HELD()
    const event = fire('vite:preloadError', A_PIECE)

    await settle()

    expect(reload, 'opening the list read the page again').not.toHaveBeenCalled()
    expect(event.defaultPrevented, 'the failure was taken from the ask that is left to keep it').toBe(false)
    expect(entries.length).toBe(2)

    /* And once the look ahead has settled, a piece missing with nothing under way is read again as before. */
    fire('vite:preloadError', A_PIECE)
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('reads the page again where the router is going when a navigation is under way beside a look ahead', async () => {
    const { page, fire, readAt } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    const settle = AHEAD_AND_HELD()

    fire('vite:preloadError', A_PIECE)
    await settle()

    expect(readAt.map((one) => one.url)).toEqual(['/sr/timovi?sezona=2027#tabela'])
  })

  it('reads the page again where the router stands when it steps through the history beside a look ahead', async () => {
    const { page, fire, readAt, entries } = aPage([{ type: 'back_forward' }])

    reloadOnceWhenAPieceIsGone(page, () => under('POP'))
    const settle = AHEAD_AND_HELD()

    fire('vite:preloadError', A_PIECE)
    await settle()

    expect(readAt.map((one) => one.url)).toEqual([STANDING_AT])
    expect(entries.length).toBe(2)
  })

  it('reads the page again at the address of the language chosen, as a new entry, even with a look ahead out', async () => {
    const { page, fire, reload, readAt, entries } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => NOTHING_UNDER_WAY)
    const settle = AHEAD_AND_HELD()
    const answered = aLanguageIsChosen('/en/kalendar', () => true, undefined)
    const event = fire('vite:preloadError', A_PIECE)

    answered()
    await settle()

    expect(reload).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    expect(readAt.map(({ url, state }) => ({ url, usr: Reflect.get(Object(state), 'usr'), idx: Reflect.get(Object(state), 'idx') })), 'the page was not read again at the language chosen').toEqual([
      { url: '/en/kalendar', usr: null, idx: 4 },
    ])
    expect(typeof Reflect.get(Object(readAt[0]?.state), 'key')).toBe('string')
    expect(entries.map((one) => one.url)).toEqual(['/sr/kalendar', STANDING_AT, '/en/kalendar'])
  })

  it('reads the page again where the router is going when the reader pressed a link after choosing a language', () => {
    const { page, fire, readAt } = aPage([{ type: 'navigate' }])
    const answered = aLanguageIsChosen('/en/kalendar', () => true, undefined)

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    fire('vite:preloadError', A_PIECE)
    answered()

    expect(readAt.map((one) => one.url)).toEqual(['/sr/timovi?sezona=2027#tabela'])
  })

  /* The half „a navigation started since is later” with a navigation under way at the press as well (review
     of PR 916, low): the language overtook one navigation, and the reader has pressed a link since, so the
     navigation under way is not the one the press names. A press that only had to name SOME navigation,
     or any key at all, would win here. */
  it('reads the page again where the router is going when the link was pressed after a language that overtook another link', () => {
    const { page, fire, readAt } = aPage([{ type: 'navigate' }])
    const answered = aLanguageIsChosen('/en/kalendar', () => true, ELSEWHERE.key)

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    fire('vite:preloadError', A_PIECE)
    answered()

    expect(ELSEWHERE.key, 'the press names the navigation under way').not.toBe(GOING_TO.key)
    expect(readAt.map((one) => one.url)).toEqual(['/sr/timovi?sezona=2027#tabela'])
  })

  /* The other order (review of PR 910, low): the link first, its piece found missing and its entry written,
     and the language pressed before the reload lands. The router is still under way to the link, so being
     under way says nothing about which came last; the press names the navigation it overtook. */
  it('reads the page again at the language chosen when the reader chose it after pressing a link, in the entry the link wrote', () => {
    const { page, fire, readAt, entries } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => under('PUSH'))
    fire('vite:preloadError', A_PIECE)
    const answered = aLanguageIsChosen('/en/kalendar', () => true, GOING_TO.key)

    fire('vite:preloadError', A_PIECE)
    answered()

    expect(readAt.map((one) => one.url), 'the later press did not decide the address').toEqual([
      '/sr/timovi?sezona=2027#tabela',
      '/en/kalendar',
    ])
    expect(entries.map((one) => one.url), 'a step back no longer leads to the screen he left').toEqual([
      '/sr/kalendar',
      STANDING_AT,
      '/en/kalendar',
    ])
  })

  /* A reader waiting for the very piece a look ahead asked for (review of PR 910, low): the book is asked
     for once however many wait for it, so the look ahead being out says nothing about whether somebody else
     is waiting too. */
  it('reads the page again where it stands for a piece a reader waits for, even with a look ahead out', async () => {
    const { page, fire, reload, readAt } = aPage([{ type: 'navigate' }])

    reloadOnceWhenAPieceIsGone(page, () => NOTHING_UNDER_WAY)
    const settle = AHEAD_AND_HELD()
    let arrive: () => void = () => undefined
    const waited = aReaderWaitsFor(
      () =>
        new Promise<void>((arrived) => {
          arrive = arrived
        }),
    )
    const event = fire('vite:preloadError', A_PIECE)

    arrive()
    await waited
    await settle()

    expect(reload, 'the page of a reader waiting for the piece was left empty').toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
    expect(readAt.map((one) => one.url)).toEqual([STANDING_AT])

    /* And once he has his piece, a piece only the look ahead waits for is left to fail again. */
    const settleAgain = AHEAD_AND_HELD()

    fire('vite:preloadError', A_PIECE)
    await settleAgain()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('forgets a language chosen once the reader has gone on, and once its book has been answered', () => {
    for (const [why, still, answeredFirst] of [
      ['gone on', false, false],
      ['answered', true, true],
    ] as const) {
      const { page, fire, reload, readAt, entries } = aPage([{ type: 'navigate' }])
      const answered = aLanguageIsChosen('/en/kalendar', () => still, undefined)

      if (answeredFirst) {
        answered()
      }

      reloadOnceWhenAPieceIsGone(page, () => NOTHING_UNDER_WAY)
      fire('vite:preloadError', A_PIECE)
      answered()

      expect(reload, why).toHaveBeenCalledTimes(1)
      expect(readAt.map((one) => one.url), why).toEqual([STANDING_AT])
      expect(entries.length, why).toBe(2)
    }
  })
})
