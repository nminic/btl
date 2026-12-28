import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { createMemoryRouter, type RouteObject } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Answer } from '../pages/account/askTheServer'
import type { ABrowser } from './countVisits'

/* WHAT IS SAID OF A VISIT, read off the bodies that go to the server.

   THE AXES, and where they are kept apart: the page the visit began on is never the page left (three pages in a row),
   the source the browser read is never the one the server answers (so what is repeated is the server's), the side is
   both; a new path is a link, a redirect, a step back, a filter, a language and the page itself again. */

const ask = vi.fn<(path: string, said: object) => Promise<Answer>>()

vi.mock('../pages/account/askTheServer', () => ({
  askTheServer: (path: string, said: object) => ask(path, said),
}))

const EVERYWHERE: RouteObject[] = [{ path: '*', element: null }]

const BY_HAND: ABrowser = { search: '', host: 'portal.example', referrer: '', how: 'navigate', automated: false }

const BEGUN = { day: '2027-03-14', signedIn: false, source: 'site' }

const done = (body?: unknown): Answer => ({ got: 'done', body })

/* A module of its own for every case: the visit lives in it for as long as the page is open. */
let portal: typeof import('./countVisits')

beforeEach(async () => {
  vi.resetModules()
  portal = await import('./countVisits')
  ask.mockReset()
  ask.mockResolvedValueOnce(done(BEGUN)).mockResolvedValue(done())
})

afterEach(() => {
  vi.useRealTimers()
})

const settled = async () => {
  for (let turn = 0; turn < 20; turn += 1) {
    await Promise.resolve()
  }
}

async function opened(at: string, browser: Partial<ABrowser> = {}) {
  const router = createMemoryRouter(EVERYWHERE, { initialEntries: [at] })

  portal.countVisits(router, () => ({ ...BY_HAND, ...browser }), Promise.resolve())
  await settled()

  return router
}

const said = () => ask.mock.calls.map(([, body]) => body)

describe('what the server is told of a visit', () => {
  it('is the kind of the first page and where the visit came from, and no address', async () => {
    await opened('/sr/takmicar/000027?duzina=10', { referrer: 'https://www.google.com/search?q=petrovic' })

    expect(ask.mock.calls).toEqual([['/api/visits', { page: 'competitor', source: 'search', again: false }]])
  })

  it('is every page after it, with the page it was opened from and the visit it belongs to', async () => {
    const router = await opened('/sr')

    await router.navigate('/sr/kalendar')
    await settled()
    await router.navigate('/sr/timovi')
    await settled()
    await router.navigate('/sr/registracija')
    await settled()
    await router.navigate('/sr')
    await settled()
    await router.navigate('/sr/registracija')
    await settled()

    const begun = { ...BEGUN, page: 'home' }

    expect(said().slice(1)).toEqual([
      { page: 'calendar', from: 'home', begun, second: true, form: false },
      { page: 'teams', from: 'calendar', begun, second: false, form: false },
      { page: 'register', from: 'teams', begun, second: false, form: true },
      { page: 'home', from: 'register', begun, second: false, form: false },
      { page: 'register', from: 'home', begun, second: false, form: false },
    ])
  })

  it('says that the registration was opened already where the visit began on it', async () => {
    const router = await opened('/sr/registracija')

    await router.navigate('/sr')
    await router.navigate('/sr/registracija')
    await settled()

    expect(said()[2]).toMatchObject({ page: 'register', form: false })
  })

  it('repeats the side the server put the visit on', async () => {
    ask.mockReset()
    ask.mockResolvedValueOnce(done({ ...BEGUN, signedIn: true })).mockResolvedValue(done())
    const router = await opened('/sr')

    await router.navigate('/sr/kalendar')
    await settled()

    expect(said()[1]).toMatchObject({ begun: { signedIn: true } })
  })

  it('is nothing for a filter, a change of language, the page itself again or a letter of its case', async () => {
    const router = await opened('/sr/kalendar')

    await router.navigate('/sr/kalendar?mesec=2027-03')
    await router.navigate('/en/kalendar')
    await router.navigate('/en/Kalendar/')
    await settled()

    expect(said()).toHaveLength(1)
  })

  it('is one page where the portal sends the reader on by itself, and the page he asked for', async () => {
    const router = await opened('/sr')

    await router.navigate('/sr/moj-profil')
    await router.navigate('/sr/takmicar/000027', { replace: true })
    await router.navigate('/sr/kalendar')
    await settled()

    expect(said().slice(1)).toMatchObject([
      { page: 'myProfile', from: 'home' },
      { page: 'calendar', from: 'myProfile' },
    ])
  })

  it('is a page again when the reader steps back to it', async () => {
    const router = await opened('/sr')

    await router.navigate('/sr/kalendar')
    await router.navigate(-1)
    await settled()

    expect(said()[2]).toMatchObject({ page: 'home', from: 'calendar' })
  })

  it('waits for the language of an address that has none, at the start and later', async () => {
    const router = await opened('/')

    expect(said()).toEqual([])

    await router.navigate('/sr', { replace: true })
    await settled()
    expect(said()).toMatchObject([{ page: 'home' }])

    await router.navigate('/kalendar')
    await router.navigate('/sr/kalendar', { replace: true })
    await settled()
    expect(said().slice(1)).toMatchObject([{ page: 'calendar', from: 'home' }])
  })

  it('calls an address that leads nowhere by its own word', async () => {
    await opened('/sr/nema-ovoga')

    expect(said()).toMatchObject([{ page: 'notFound' }])
  })

  it('goes out only when the page has settled', async () => {
    let settle = () => {}
    const router = createMemoryRouter(EVERYWHERE, { initialEntries: ['/sr'] })

    portal.countVisits(router, () => BY_HAND, new Promise<void>((resolve) => { settle = resolve }))
    await settled()
    expect(said()).toEqual([])

    settle()
    await settled()
    expect(said()).toHaveLength(1)
  })

  it('is nothing at all where a program drives the browser', async () => {
    const router = await opened('/sr', { automated: true, search: '?fb=270314' })

    await router.navigate('/sr/kalendar')
    await settled()

    expect(said()).toEqual([])
    expect(portal.whereThisVisitCameFrom()).toEqual({})
  })
})

describe('what the server answers', () => {
  it.each<[string, Answer]>([
    ['nothing is counted', done()],
    ['the server is not reached', { got: 'nothing' }],
    ['too many asked', { got: 'wrong', status: 429 }],
    ['a body of another shape', done({ day: '2027-03-14', signedIn: 'no', source: 'site' })],
    ['a body with no source', done({ day: '2027-03-14', signedIn: false })],
    ['a body with no day', done({ signedIn: false, source: 'site' })],
  ])('ends the telling where %s', async (_, answer) => {
    ask.mockReset()
    ask.mockResolvedValue(answer)
    const router = await opened('/sr')

    await router.navigate('/sr/kalendar')
    await settled()

    expect(said()).toHaveLength(1)
    expect(portal.whereThisVisitCameFrom()).toEqual({})
  })

  it('leaves the second page to be said again where it was not taken', async () => {
    const router = await opened('/sr')

    ask.mockResolvedValueOnce({ got: 'nothing' })
    await router.navigate('/sr/registracija')
    await router.navigate('/sr/kalendar')
    await router.navigate('/sr/registracija')
    await settled()

    expect(said().slice(1)).toMatchObject([
      { page: 'register', second: true, form: true },
      { page: 'calendar', second: true, form: false },
      { page: 'register', second: false, form: true },
    ])
  })

  it('takes over a visit the server began because the day turned', async () => {
    const router = await opened('/sr', { search: '?fb=270314' })

    ask.mockResolvedValueOnce(done({ day: '2027-03-15', signedIn: true, source: 'direct' }))
    await router.navigate('/sr/kalendar')
    await router.navigate('/sr/timovi')
    await settled()

    expect(said()[2]).toMatchObject({
      page: 'teams',
      from: 'calendar',
      begun: { day: '2027-03-15', signedIn: true, source: 'direct', page: 'calendar' },
      second: true,
    })
    expect(portal.whereThisVisitCameFrom()).toEqual({ visitSource: 'direct' })
  })
})

describe('the mark of a post', () => {
  it('is said once, with the visit it began', async () => {
    await opened('/sr/kalendar?mesec=2027-03#dan', { search: '?mesec=2027-03&fb=270314b' })

    expect(said()).toEqual([{ page: 'calendar', source: 'facebook', post: '270314b', again: false }])
    expect(portal.whereThisVisitCameFrom()).toEqual({ visitSource: 'site', visitPost: '270314b' })
  })

  it('is said where the address was only the way to another', async () => {
    const router = await opened('/', { search: '?fb=270314' })

    await router.navigate('/sr', { replace: true })
    await settled()

    expect(said()).toEqual([{ page: 'home', source: 'facebook', post: '270314', again: false }])
  })

  it('leaves a registration of a visit with none saying only where it came from', async () => {
    await opened('/sr')

    expect(portal.whereThisVisitCameFrom()).toEqual({ visitSource: 'site' })
  })
})

describe('what is written into the browser', () => {
  it('is nothing', async () => {
    const wrote = vi.spyOn(Storage.prototype, 'setItem')
    const cookies = document.cookie
    const router = await opened('/sr', { search: '?fb=270314' })

    await router.navigate('/sr/kalendar')
    await settled()

    expect(said()).toHaveLength(2)
    expect(wrote).not.toHaveBeenCalled()
    expect(document.cookie).toBe(cookies)
  })
})

describe('what goes wrong in the counting', () => {
  it('goes no further where the browser cannot be read, and nothing is said', async () => {
    const router = createMemoryRouter(EVERYWHERE, { initialEntries: ['/sr'] })

    expect(() =>
      portal.countVisits(
        router,
        () => {
          throw new TypeError('performance.getEntriesByType is not a function')
        },
        Promise.resolve(),
      ),
    ).not.toThrow()
    await router.navigate('/sr/kalendar')
    await settled()

    expect(router.state.location.pathname).toBe('/sr/kalendar')
    expect(said()).toEqual([])
  })

  it('goes no further into the router than the page it went wrong on', async () => {
    let told: (state: Parameters<Parameters<import('./countVisits').ARouter['subscribe']>[0]>[0]) => void = () => undefined
    const at = (pathname: string) => ({
      location: { pathname, search: '', hash: '', state: null, key: 'one', unstable_mask: undefined },
      historyAction: 'PUSH' as const,
    })

    portal.countVisits(
      {
        state: at('/sr'),
        subscribe: (listener) => {
          told = listener
          return () => undefined
        },
      },
      () => BY_HAND,
      Promise.resolve(),
    )

    const broken = at('/sr/timovi')

    Object.defineProperty(broken, 'location', {
      get: () => {
        throw new Error('no address')
      },
    })
    expect(() => told(broken)).not.toThrow()

    told(at('/sr/kalendar'))
    await settled()
    expect(said()).toMatchObject([{ page: 'home' }, { page: 'calendar', from: 'home' }])
  })
})

describe('the count as the portal starts it', () => {
  const window = (of: { referrer?: string; how?: string; webdriver?: boolean }) => ({
    location: { hostname: 'portal.example' },
    document: { referrer: of.referrer ?? '' },
    navigator: { webdriver: of.webdriver ?? false },
    performance: { getEntriesByType: (type: string) => (type === 'navigation' && of.how !== undefined ? [{ type: of.how }] : []) },
  })

  async function started(of: Parameters<typeof window>[0], search = '') {
    vi.useFakeTimers()
    portal.countTheVisitsOfThePortal(createMemoryRouter(EVERYWHERE, { initialEntries: ['/sr'] }), window(of), search)
    await vi.advanceTimersByTimeAsync(499)

    const early = said()

    await vi.advanceTimersByTimeAsync(1)

    return { early, after: said() }
  }

  it('says nothing for half a second, and then the mark of the post the portal was opened through', async () => {
    const seen = await started({ referrer: 'https://www.google.com/' }, '?fb=270314')

    expect(seen.early).toEqual([])
    expect(seen.after).toEqual([{ page: 'home', source: 'facebook', post: '270314', again: false }])
  })

  it('reads the page the reader came from', async () => {
    expect((await started({ referrer: 'https://www.google.com/' })).after).toMatchObject([{ source: 'search' }])
  })

  it('knows its own host from another', async () => {
    expect((await started({ referrer: 'https://portal.example/sr' })).after).toMatchObject([{ source: 'reopened', again: false }])
  })

  it('reads how the page was loaded', async () => {
    expect((await started({ how: 'reload' })).after).toMatchObject([{ source: 'reopened', again: true }])
  })

  it('says nothing for a browser a program drives', async () => {
    expect((await started({ webdriver: true })).after).toEqual([])
  })

  it('is the one the file that starts the portal calls, with the router, the window and the query it was opened with', () => {
    const file = ts.createSourceFile(
      'main.tsx',
      readFileSync(join(process.cwd(), 'src/main.tsx'), 'utf-8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    )
    const calls = file.statements
      .filter(ts.isExpressionStatement)
      .map((one) => one.expression)
      .filter(ts.isCallExpression)
      .map((call) => `${call.expression.getText(file)}(${call.arguments.map((one) => one.getText(file)).join(', ')})`)

    expect(calls).toContain('countTheVisitsOfThePortal(router, window, openedWith)')
  })
})

