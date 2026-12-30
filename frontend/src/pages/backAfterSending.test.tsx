import { act, screen, waitFor, within } from '@testing-library/react'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { at } from '../test/at'
import { renderAt } from '../test/render'
import { BACK_CASES } from '../test/backCases'
import { sources } from '../test/sources'
import { proofBox } from '../test/proof'
import { SLOW } from '../test/slow'
import { typeATownTheCodebookKnows } from '../test/town'
import { setupUser } from '../test/user'
import type { Role } from '../roles/context'
import { routeObjects } from '../app/routeObjects'
import { fakeQueue } from '../test/fakeQueue'

/** When the piece of a level arrives; replaced by a case that holds it back or loses it. */
const piece = vi.hoisted((): { arrives: () => Promise<void> } => ({ arrives: async () => undefined }))

vi.mock('../app/screens', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../app/screens')>()
  const { withEveryScreenLoaded } = await import('../test/loadedScreens')
  const loaded = await withEveryScreenLoaded(actual)
  /* The screens that lie under a confirmation. The front page, which lies under the one of a
     registration, comes with the portal itself and has no piece to wait for. */
  const levels = ['kalendar/:slug', 'moji-rezultati', 'timovi', 'tim/:slug']

  return {
    ...loaded,
    lazyRoute: (path: string, load: Parameters<(typeof actual)['lazyRoute']>[1]) =>
      levels.includes(path)
        ? {
            path,
            lazy: async () => {
              await piece.arrives()

              return { element: actual.guarded(path, await load()) }
            },
          }
        : loaded.lazyRoute(path, load),
  }
})

/* THE SERVER'S TEAMS ARE IN FRONT OF EVERY CASE HERE since 23.11.2026, because the screens of teams
 * speak to routes (`POST /api/teams/direct`, `PUT` and `DELETE /api/teams/{id}`) and read the lists
 * again after a write instead of keeping the row in the session. `fakeQueue()` remembers what was
 * written and serves the two lists it changes. */
let theServerOfTeams: { stop: () => void } | null = null

beforeEach(() => {
  theServerOfTeams = fakeQueue()
})

afterEach(() => {
  theServerOfTeams?.stop()
  theServerOfTeams = null
  piece.arrives = async () => undefined
})

/* Where the browser's own way back leads from a screen that says something was sent.
 *
 * Owner, 05.09.2026: „Back na pregledaču uvek treba da radi tako da kad bi vratilo na formu
 * koja je bila popunjena pa poslata, da se preskoči i vrati još na smisleni nivo nazad.
 * Primera radi Nazad sa potvrde poslatog rezultata treba da vodi na formu Moji rezultati, a
 * ne na formu za slanje rezultata."
 *
 * Each of these four screens drew its confirmation in place, so the address under it was
 * the form itself, filled in and already sent, and pressing back offered a member the
 * chance to send the same thing twice. The level that belongs under each is named in
 * `btl-produkt/PDL.md` and measured here.
 *
 * **The screen of the level is NOT on the page when the sending starts**, which is how a member
 * who has not opened it in this visit stands (30.12.2026). Every other file is handed every screen
 * already loaded (`test/setup.ts`), and with that the portal measured right here and wrong in the
 * browser: the router moves to a screen only once its piece is loaded, so the step that wrote the
 * level was still waiting when the next one called it off. Here the levels keep the router's own
 * `lazy`, and a case can hold the piece back or fail it. The case where the level had been opened
 * before is measured beside it.
 *
 * **Measured through the router's own history, not through a link**, because the control
 * that used to lead back is the thing being taken away: what is left is the browser, and
 * the browser is what this asks.
 */

const EVENT = 'fruskogorski-maraton-2010'
const ME = '000021'
/** A race of `maraton-maratona-2015`, for the report form. */
const RACE = '683'

type User = ReturnType<typeof setupUser>

/** One screen that confirms a sending: who sends, from where, how, and what lies under it. */
type Walk = {
  member: string
  today?: string
  form: string
  level: string
  /** Fills the form and presses the button named `button`. */
  send: (user: User) => Promise<void>
  button: string
  confirmation: () => Promise<HTMLElement>
}

async function fillTheRace(user: User): Promise<void> {
  await user.type(screen.getByLabelText(/Sati/), '1')
  await user.type(screen.getByLabelText(/Minuti/), '52')
  await user.type(screen.getByLabelText(/Sekunde/), '10')
  await user.type(await proofBox(user, 'Link'), 'https://primer.rs/rezultati')
}

const heading = (name: string) => () => screen.findByRole('heading', { name })

/* Keyed by the screens of `BACK_CASES`; the floor at the foot holds the two to each other. */
const WALKS: Record<string, Walk> = {
  'pages/event/RateEvent.tsx': {
    member: ME,
    form: `/sr/kalendar/${EVENT}/ocena`,
    level: `/sr/kalendar/${EVENT}`,
    send: async (user) => {
      await user.type(await screen.findByLabelText(/^Komentar/), 'Staza je bila jasno obeležena.')

      for (const name of ['Organizacija', 'Vrednost za novac', 'Staza']) {
        await user.click(at(within(screen.getByRole('radiogroup', { name })).getAllByRole('radio'), 4))
      }

      await user.click(screen.getByRole('button', { name: 'Pošalji' }))
    },
    button: 'Pošalji',
    confirmation: () => screen.findByText('Ocena je poslata, a komentar će se uskoro pojaviti.'),
  },
  /* The owner's own example, word for word: „Nazad sa potvrde poslatog rezultata treba
     da vodi na formu Moji rezultati, a ne na formu za slanje rezultata." */
  'pages/event/ReportResult.tsx': {
    member: '000007',
    form: `/sr/kalendar/maraton-maratona-2015/prijava?trka=${RACE}`,
    level: '/sr/moji-rezultati',
    send: async (user) => {
      await screen.findByLabelText(/Sati/)
      await fillTheRace(user)
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    },
    button: 'Pošalji rezultat',
    confirmation: heading('Rezultat je poslat'),
  },
  /* The same screen by another road, and the one that was left behind when the other
     four were put right: its confirmation was held by the screen, so the entry under it
     was this form, sent and filled in (review, 06.09.2026). */
  'pages/member/NewResult.tsx': {
    member: '000007',
    /* In the first season, where a run may be sent (PDL P9, 19.10.2026), on a new event whose race
       takes its name. */
    today: '2027-08-23',
    form: '/sr/rezultat/novi',
    level: '/sr/moji-rezultati',
    send: async (user) => {
      await user.type(await screen.findByLabelText(/^Događaj/), 'Probna trka')
      await user.type(screen.getByLabelText(/Datum trke/), '10052027')
      await user.type(screen.getByLabelText('Mesto'), 'Niš')
      await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')
      await user.type(screen.getByLabelText(/Dužina/), '21.1')
      await user.type(screen.getByLabelText(/Uspon/), '540')
      await user.type(screen.getByLabelText(/Spust/), '540')
      await fillTheRace(user)
      await user.click(screen.getByRole('button', { name: 'Pošalji rezultat' }))
    },
    button: 'Pošalji rezultat',
    confirmation: heading('Rezultat je poslat'),
  },
  'pages/member/ProposeTeam.tsx': {
    member: '000002',
    today: '2026-10-15',
    form: '/sr/novi-tim',
    level: '/sr/timovi',
    send: async (user) => {
      await user.type(await screen.findByLabelText(/Naziv tima/), 'Trkači Morave')
      await typeATownTheCodebookKnows(user, 'Čačak', 'RS')
      await user.type(screen.getByLabelText(/^Opis tima/), 'Trčimo zajedno već tri godine.')
      await user.click(screen.getByRole('button', { name: 'Pošalji predlog' }))
    },
    button: 'Pošalji predlog',
    confirmation: heading('Predlog je poslat'),
  },
  'pages/member/EditTeam.tsx': {
    member: '000001',
    today: '2026-10-15',
    form: '/sr/tim/dunavski-trkaci/izmena',
    level: '/sr/tim/dunavski-trkaci',
    send: async (user) => {
      await user.type(await screen.findByLabelText(/^Opis tima/), 'Dopisujemo par reči o timu.')
      await user.click(screen.getByRole('button', { name: 'Pošalji izmenu' }))
    },
    button: 'Pošalji izmenu',
    confirmation: heading('Izmena je poslata'),
  },
}

/* The screens walked here: all of `BACK_CASES` but the registration, whose walk is in its own file
   (`backCases.ts`) and whose level is the front page, which is never on its way. */
const WALKED = Object.keys(BACK_CASES).filter((one) => one !== 'pages/Registration.tsx')

function walkOf(screenFile: string): Walk {
  const walk = WALKS[screenFile]

  if (walk === undefined) {
    throw new Error(`no walk for ${screenFile}`)
  }

  return walk
}

/** A piece that is held back until the case lets it arrive or loses it. */
function heldBack(): { arrive: () => Promise<void>; lose: () => Promise<void> } {
  let resolve: () => void = () => undefined
  let reject: (why: Error) => void = () => undefined
  const coming = new Promise<void>((yes, no) => {
    resolve = yes
    reject = no
  })

  coming.catch(() => undefined)
  piece.arrives = () => coming

  /* A turn of the queue after it, so that whatever waited for the piece has had its say. */
  const settle = (what: () => void) =>
    act(async () => {
      what()
      await new Promise((done) => setTimeout(done, 0))
    })

  return {
    arrive: () => settle(resolve),
    lose: () => settle(() => reject(new TypeError('Failed to fetch dynamically imported module'))),
  }
}

/** The portal on its front page and then on the form, so that there is something before the form. */
async function onTheForm(walk: Walk, through: string[] = []) {
  const role: Role = 'competitor'
  const rendered = renderAt('/sr', role, walk.member, undefined, walk.today ?? null)
  const { router } = rendered

  for (const address of [...through, walk.form]) {
    await act(() => router.navigate(address))
    await waitFor(() => {
      expect(router.state.navigation.state).toBe('idle')
    })
  }

  return rendered
}

type Router = Awaited<ReturnType<typeof onTheForm>>['router']

const whereItIs = (router: Router) => `${router.state.location.pathname}${router.state.location.search}`

/* A step through the history that does not get where it should fails on its own assertion and not
   on the clock of the case, which would say nothing about where it got to. */
const ARRIVED = { timeout: 3000 }

async function press(router: Router, by: number, to: string): Promise<void> {
  await act(() => router.navigate(by))
  await waitFor(() => {
    expect(whereItIs(router)).toBe(to)
  }, ARRIVED)
}

/* **And one press further, which is where the replacing shows.** Without it the form is not gone
   from the history but pushed one step deeper: the first press still lands on the level and only
   the second one finds the form, filled in and already sent. A case that pressed once measured
   nothing, and both halves of the mechanism could be taken away with the package green (review,
   06.09.2026). */
async function backTwice(router: Router, level: string): Promise<void> {
  await act(() => router.navigate(-1))
  await waitFor(() => {
    expect(router.state.location.pathname).toBe(level)
  }, ARRIVED)
  await press(router, -1, '/sr')
}

describe('the way back from a confirmation', () => {
  it.each(WALKED)(
    'leads to the level where its screen was not on the page yet, with the confirmation shown meanwhile: %s',
    async (screenFile) => {
      const walk = walkOf(screenFile)
      const user = setupUser()
      const { router } = await onTheForm(walk)
      const level = heldBack()

      await walk.send(user)

      /* While the piece is on its way: the confirmation, and no button to send the same thing with. */
      const confirmation = await walk.confirmation()

      expect(router.state.navigation.location?.pathname).toBe(walk.level)
      expect(screen.queryByRole('button', { name: walk.button })).toBeNull()

      await level.arrive()

      expect(router.state.navigation.state).toBe('idle')
      expect(whereItIs(router)).toBe(walk.form)
      /* The very same node, so no screen of the level was drawn in between. */
      expect(confirmation).toBeInTheDocument()

      await backTwice(router, walk.level)

      /* And forward again is the confirmation, never the form. */
      await press(router, 1, walk.level)
      await press(router, 1, walk.form)

      expect(await walk.confirmation()).toBeVisible()
      expect(screen.queryByRole('button', { name: walk.button })).toBeNull()
    },
    SLOW,
  )

  it.each(WALKED)(
    'leads to the level where its screen had been opened before: %s',
    async (screenFile) => {
      const walk = walkOf(screenFile)
      const user = setupUser()
      const { router } = await onTheForm(walk, [walk.level])

      await walk.send(user)

      expect(await walk.confirmation()).toBeVisible()

      await act(() => router.navigate(-1))
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(walk.level)
      })
    },
    SLOW,
  )

  it.each(WALKED)(
    'still shows the confirmation where the screen of the level never arrives: %s',
    async (screenFile) => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const walk = walkOf(screenFile)
      const user = setupUser()
      const { router } = await onTheForm(walk)
      const level = heldBack()

      try {
        await walk.send(user)
        await walk.confirmation()
        await level.lose()

        expect(await walk.confirmation()).toBeVisible()
        expect(whereItIs(router)).toBe(walk.form)
        expect(router.state.navigation.state).toBe('idle')

        await backTwice(router, walk.level)
      } finally {
        errors.mockRestore()
      }
    },
    SLOW,
  )

  it('leaves a reader who pressed back while the level was on its way where he went', async () => {
    const walk = walkOf('pages/event/ReportResult.tsx')
    const user = setupUser()
    const { router } = await onTheForm(walk)
    const level = heldBack()

    await walk.send(user)
    await walk.confirmation()
    await press(router, -1, '/sr')
    await level.arrive()

    expect(whereItIs(router)).toBe('/sr')
    expect(router.state.navigation.state).toBe('idle')
  }, SLOW)

  it('takes a reader who pressed the link on the confirmation meanwhile to where it says', async () => {
    const walk = walkOf('pages/event/ReportResult.tsx')
    const user = setupUser()
    const { router } = await onTheForm(walk)
    const level = heldBack()

    await walk.send(user)
    await walk.confirmation()
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Moji rezultati' }))
    await level.arrive()

    await waitFor(() => {
      expect(router.state.navigation.state).toBe('idle')
    })
    expect(whereItIs(router)).toBe(walk.level)
    expect(screen.queryByRole('heading', { name: 'Rezultat je poslat' })).toBeNull()
  }, SLOW)
})

/**
 * And the floor under the cases above.
 *
 * Written after a review measured what they were worth: the mechanism itself
 * (`navigate(..., { replace: true })` in `pages/sent.ts`) could be taken away, and every
 * named level could be changed to the wrong address, with the whole package green
 * (06.09.2026). One case held one of the eight facts the decision names.
 *
 * **The list of screens is not written from memory but read off the imports.** Whatever
 * takes `useSend` out of `pages/sent.ts` is a screen that confirms a sending, under any
 * name, and the day a sixth does so this fails and asks for its case. That is the shape
 * `CLAUDE.md` calls a floor: the question is answered by something the language already
 * says out loud, not by a list somebody has to remember to extend.
 */
describe('every screen that confirms a sending', () => {
  it('is walked above with its level still on its way, or has none that could be', () => {
    expect([...Object.keys(WALKS), 'pages/Registration.tsx'].sort()).toEqual(Object.keys(BACK_CASES).sort())

    /* The registration's level is the front page: part of the portal itself, with no piece to
       wait for. */
    const locale = routeObjects.find((route) => route.path === '/:locale')
    const front = locale?.children?.find((route) => route.index === true)

    expect(front?.element).toBeDefined()
    expect(front?.lazy).toBeUndefined()
  })

  it('names a file that is really there, and a case really in it', () => {
    const wrong = Object.entries(BACK_CASES).filter(([, [file, address]]) => {
      const at = join(process.cwd(), 'src', file)
      const named = file.split('/').at(-1)
      /* By the listing rather than by `existsSync`: Windows answers yes to the wrong case and
         the gate runs on Linux, so the wrong name passed on the machine it was written on. */
      const there = readdirSync(dirname(at)).includes(named ?? '')

      const said = there ? readFileSync(at, 'utf8') : ''

      /* Both, because either alone is met by a file that has nothing to do with this: the
         address of the registration form appears in the sweep of every address too, and the
         walk appears in every file that measures history. Together they name a case that walks
         back from this screen. */
      return !there || !said.includes(address) || !said.includes('router.navigate(-1)')
    })

    expect(wrong).toEqual([])
  })

  it('has a case here saying where the way back leads', () => {
    const sending = sources()
      .filter(({ code }) => /import \{[^}]*\buseSend\b[^}]*\} from/.test(code))
      .map(({ path }) => relative(join(process.cwd(), 'src'), path).split(sep).join('/'))
      .sort()

    expect(sending).toEqual(Object.keys(BACK_CASES).sort())
  })
})
