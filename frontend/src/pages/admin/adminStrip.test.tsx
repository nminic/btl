import { configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROUTES } from '../../app/routes'
import { DETAILS } from '../../app/screens'
import { clearResourceCache } from '../../data/client'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import type { ServedPendingItem } from '../../data/types'
import { QUEUE, QUEUES } from './queues'
import { whereAdministrationOpens } from './useQueueCounts'

/**
 * THE ICONS OF ADMINISTRATION: a strip beside the work from 51.25em (owner, 28.11.2026, PDL P21, O10) and a row under the
 * main navigation below it (owner, 23.12.2026: „Na mobilnom treba da vude 8 ikonica ispod glavne navigacije na isti fazon”).
 *
 * They are one list and jsdom applies no stylesheet, so what is held here is what the icons say and where they lead, at
 * every width at once; how they are laid out at 360, 768, 820 and 1280 is asked of Chrome (`geometry/adminStrip.geometry.ts`).
 *
 * The numbers are set apart on purpose: every queue waits on a different number, so a tally that read the
 * number of the queue beside it cannot pass for the right one.
 */

/* EVERY WAIT OF THIS FILE IS GIVEN LESS TIME THAN A CASE HAS (the shape of `saveWhileSaving.test.tsx`). The
   global wait is `SLOW` (`test/setup.ts`) and a case here has the five seconds vitest gives it, so a wait that
   never succeeded ended on the clock of the case (`Test timed out in 5000ms`), measured on four cases of the
   way in under one mutation, and a series that does not tell the two apart counts it as caught. */
const A_CASE = 5_000

configure({ asyncUtilTimeout: A_CASE / 2 })

const SAMPLE: ServedPendingItem[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/verification.json'), 'utf-8'),
)

const SERVED_ROSTER: { competitors: Record<string, unknown>[] } = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/roster.json'), 'utf-8'),
)

/** The list of „Takmičari” with work on this many people, two tasks on each, so a number of tasks cannot pass for theirs. */
function peopleWithWork(people: number): Record<string, unknown>[] {
  const one = must(SERVED_ROSTER.competitors[0], 'a competitor of the sample')
  const tasks = [
    { kind: 'bio', since: '2026-12-16' },
    { kind: 'photo', since: '2026-12-17' },
  ]

  return Array.from({ length: people }, (_, at) => ({ ...one, competitorId: 5000 + at, tasks }))
}

/** The verification file with this many waiting in each queue, taken from the sample's own items. */
function waitingOf(teams: number, profiles: number, comments: number): ServedPendingItem[] {
  const of = (queue: string) => SAMPLE.filter((one) => one.queue === queue)
  const more = (queue: string, how: number) =>
    Array.from({ length: how }, (_, at) => {
      const one = must(of(queue)[at % of(queue).length], `an item of ${queue}`)

      return { ...one, id: one.id * 1000 + at }
    })

  return [...more('teams', teams), ...more('profiles', profiles), ...more('comments', comments)]
}

/**
 * The two lists the numbers come from, answered as given. The people of „Takmičari” are the sample's, five of them
 * with work, unless told otherwise. `held` keeps the verification file on its way until it is let go.
 */
function serve(
  items: ServedPendingItem[],
  competitors: Record<string, unknown>[] = SERVED_ROSTER.competitors,
  held: Promise<void> = Promise.resolve(),
  rosterHeld: Promise<void> = Promise.resolve(),
) {
  return serverThat((path, init) => {
    if ((init?.method ?? 'GET') !== 'GET') {
      return null
    }

    if (path === '/api/verification') {
      return held.then(() => Response.json(items))
    }

    if (path === '/api/roster') {
      return rosterHeld.then(() => Response.json({ ...SERVED_ROSTER, competitors }))
    }

    return null
  })
}

let server: { stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

const records = () => within(screen.getByRole('navigation', { name: 'Odeljak Podaci' }))
/** Every link of the strip, whatever section it stands in, so a section that came back would be read as well. */
const stripLinks = () => [...document.querySelectorAll<HTMLElement>('nav.adminsection__sector a')]
const drawingOf = (link: HTMLElement) =>
  [...link.querySelectorAll('svg[data-symbol]')].map((one) => one.getAttribute('data-symbol'))

describe('the strip', () => {
  it(
    'names every screen of administration the router serves, each with a drawing of its own',
    async () => {
      /* THE FLOOR, asked of the router and not of a list: every address under administration that the
         router serves and that does not carry a value is opened as the superadmin, who may open all of
         them. Each is a screen: it stays where it was opened (the way in is the one address that sends on), and the
         strip has to name it as the screen in view. A screen added to the route table without a place in the strip
         fails here on the day it is added, and so does an address that only leads elsewhere. */
      const addresses = [...ROUTES.map((one) => one.path), ...DETAILS.map((one) => one.path)].filter(
        (path) => path.startsWith('administracija/') && !path.includes(':'),
      )

      expect(addresses.length).toBeGreaterThan(7)

      for (const path of addresses) {
        const { router, unmount } = renderAt(`/sr/${path}`, 'superadmin')

        const here = await waitFor(
          () => must(stripLinks().find((one) => one.getAttribute('aria-current') === 'page'), 'the screen in view'),
          { timeout: 4000 },
        )

        expect(router.state.location.pathname, 'the address leads elsewhere').toBe(`/sr/${path}`)
        expect(here.getAttribute('href'), path).toBe(`/sr/${path}`)

        unmount()
      }

      /* And the drawings: one on every entry, never the same twice. */
      renderAt('/sr/administracija/lige', 'superadmin')
      await screen.findByRole('link', { name: 'Lige', current: 'page' })

      const drawings = stripLinks().map(drawingOf)

      expect(drawings.every((one) => one.length === 1)).toBe(true)
      expect(new Set(drawings.flat()).size).toBe(drawings.length)
      /* Every screen is in the strip, and the strip names no address beyond them. */
      expect(stripLinks().map((one) => one.getAttribute('href')).sort()).toEqual(addresses.map((path) => `/sr/${path}`).sort())
    },
    SLOW * 6,
  )

  it('is the nine screens the owner named, in their order, each an icon with its name and no button in front of them', async () => {
    /* „Ostavi novih 8 strana. Na mobilnom treba da vude 8 ikonica ispod glavne navigacije” (owner, 23.12.2026). Nothing is
       opened to reach them: every one is a link, and no button stands in the section. „Posete” joined them on 27.12.2026, and
       „Moderatori” stays the last of them (owner, 27.12.2026: „Dugme moderatora ide na kraju, nakon statistika”). */
    server = serve([], [])
    renderAt('/sr/administracija/lige', 'superadmin')
    await records().findByRole('link', { name: 'Lige', current: 'page' })

    const names = ['Takmičari', 'Događaji', 'Timovi', 'Lige', 'Sponzori', 'Statične strane', 'Cenovnik', 'Posete', 'Moderatori']

    expect(records().getAllByRole('link').map((one) => one.textContent)).toEqual(names)

    for (const link of records().getAllByRole('link')) {
      /* The word stays as the name for a screen reader where the eye sees the drawing alone, hidden by the stylesheet
         and never by the document (`geometry/adminStrip.geometry.ts` measures the drawing). */
      expect(must(link.querySelector('.adminsection__name'), 'the name in words')).not.toHaveAttribute('aria-hidden')
    }

    expect(within(must(document.querySelector<HTMLElement>('.adminsection__sectors'), 'the section')).queryAllByRole('button')).toEqual([])
  })

  it('is one section, „Podaci”, with a tally on the three screens that hold work and none on a record', async () => {
    /* Three teams wait, one comment on an event, and people with work are seven, so no number can pass for another. */
    server = serve(waitingOf(3, 2, 1), peopleWithWork(7))
    renderAt('/sr/administracija/lige', 'superadmin')

    for (const [name, count] of [['Takmičari', 7], ['Događaji', 1], ['Timovi', 3]] as const) {
      const link = await records().findByRole('link', { name: `${name}, ${String(count)} na čekanju` })
      const tally = must(link.querySelector('.adminsection__count'), `the tally of ${name}`)

      expect(tally.textContent).toBe(String(count))
      expect(tally.getAttribute('aria-hidden')).toBe('true')
    }

    expect(records().getByRole('link', { name: 'Lige' }).querySelector('.adminsection__count')).toBeNull()

    /* „Sekcija „Verifikacija” nestaje iz trake kad u njoj ne ostane nijedna stavka” (owner, 21.12.2026, Q1): neither the
       section nor any of the rows that were in it or of the screens that went with them. */
    expect(document.querySelectorAll('nav.adminsection__sector')).toHaveLength(1)
    expect(screen.queryByRole('navigation', { name: 'Odeljak Verifikacija' })).toBeNull()

    for (const name of [/^Rezultati/, /^Komentari/, /^Unos rezultata/, /^Novi timovi/, /^Uplate/, /^Trkački profil/, /^Članovi/]) {
      expect(records().queryByRole('link', { name })).toBeNull()
    }
  })

  it('draws „Takmičari” with no number where nobody has work, and the other numbers stand', async () => {
    /* „Stavka navigacije bez ičega na čekanju se vidi, ali bez broja; broj se pokazuje samo od 1 naviše” (owner, 19.12.2026). */
    server = serve(waitingOf(3, 0, 0), peopleWithWork(0))
    renderAt('/sr/administracija/lige', 'superadmin')

    await records().findByRole('link', { name: 'Timovi, 3 na čekanju' })

    expect(records().getByRole('link', { name: 'Takmičari' }).querySelector('.adminsection__count')).toBeNull()
  })

  it('draws a moderator the one entry of his box while the way in still waits for its numbers', async () => {
    /* He stands in administration only while the way in waits for its numbers, which are held here. */
    server = serve([], [], new Promise<void>(() => {}))
    renderAt('/sr/administracija', 'moderator', null, moderatorWith(['entity:events']))

    await screen.findByRole('heading', { level: 1, name: 'Administracija' })

    expect(stripLinks().map((one) => one.getAttribute('href'))).toEqual(['/sr/administracija/dogadjaji'])
    /* And no number beside it, since none has arrived (owner, 19.12.2026: „broj se pokazuje samo od 1 naviše”). */
    expect(document.querySelector('.adminsection__count')).toBeNull()
  })

  it.each([
    [1, '1'],
    [99, '99'],
    [100, '99+'],
  ])('writes %i people with work as „%s”', async (people, said) => {
    server = serve([], peopleWithWork(people))
    renderAt('/sr/administracija/lige', 'superadmin')

    const link = await records().findByRole('link', { name: `Takmičari, ${String(people)} na čekanju` })

    expect(must(link.querySelector('.adminsection__count'), 'the tally').textContent).toBe(said)
  })

  it('warns that the numbers are short where the list they are counted off fails, and says nothing where it has answered', async () => {
    server = serve([], peopleWithWork(3))
    const well = renderAt('/sr/administracija/lige', 'superadmin')

    await records().findByRole('link', { name: 'Takmičari, 3 na čekanju' })
    expect(records().queryByRole('alert')).toBeNull()

    well.unmount()
    server.stop()
    clearResourceCache()
    server = serverThat((path) => (path === '/api/verification' ? new Response('{}', { status: 500 }) : null))
    renderAt('/sr/administracija/lige', 'superadmin')

    expect(await records().findByRole('alert')).toHaveTextContent(sr.verification.shortCount)
    /* And the icons stand beside it, all of them. */
    expect(records().getAllByRole('link')).toHaveLength(9)
  })

  it('says more than 99 as „99+”, and the name says the whole number', async () => {
    server = serve(waitingOf(0, 0, 0), peopleWithWork(120))
    renderAt('/sr/administracija/lige', 'superadmin')

    const link = await records().findByRole('link', { name: 'Takmičari, 120 na čekanju' })

    expect(must(link.querySelector('.adminsection__count'), 'the tally').textContent).toBe('99+')
  })

  it('marks the screen in view, and only that one', async () => {
    renderAt('/sr/administracija/timovi', 'superadmin')

    const here = await records().findByRole('link', { name: 'Timovi', current: 'page' })

    expect(here).toHaveAttribute('aria-current', 'page')
    expect(stripLinks().filter((one) => one.hasAttribute('aria-current'))).toEqual([here])
  })

  it('shows a moderator only his own screens', async () => {
    /* His boxes given in no order of the strip, and the strip in its own. */
    renderAt(
      '/sr/administracija/lige',
      'moderator',
      null,
      moderatorWith(['entity:pricing', 'entity:members', 'entity:leagues']),
    )

    await records().findByRole('link', { name: 'Lige', current: 'page' })

    expect(stripLinks().map((one) => one.getAttribute('href'))).toEqual([
      '/sr/administracija/takmicari',
      '/sr/administracija/lige',
      '/sr/administracija/cenovnik',
    ])
  })

  it('carries no search and no button that widens it', async () => {
    /* Owner, 28.11.2026: O10 „ne širi se”, O12 the search of a member is not made. */
    renderAt('/sr/administracija/lige', 'superadmin')
    await records().findByRole('link', { name: 'Lige', current: 'page' })

    expect(records().queryAllByRole('button')).toEqual([])
    expect(records().queryAllByRole('searchbox')).toEqual([])
  })
})

describe('the box with the name beside an icon', () => {
  const box = () => document.querySelector<HTMLElement>('.action-tip--beside')
  const words = () => box()?.querySelector('.action-tip__words')?.getAttribute('data-word')

  it('opens under the pointer with the whole name, and Escape puts it away', async () => {
    const user = setupUser()
    server = serve(waitingOf(3, 2, 1), peopleWithWork(2))
    renderAt('/sr/administracija/lige', 'superadmin')

    const link = await records().findByRole('link', { name: 'Takmičari, 2 na čekanju' })

    expect(box()).toBeNull()

    fireEvent.pointerOver(link, { pointerType: 'mouse' })

    expect(words()).toBe('Takmičari, 2 na čekanju')
    expect(must(box(), 'the box').parentElement).toBe(document.body)

    await user.keyboard('{Escape}')

    expect(box()).toBeNull()
  })

  /* On the keyboard it opens as well, and that is asked of Chrome (`geometry/adminStrip.geometry.ts`): jsdom
     does not match `:focus-visible` on a link however it is reached (measured: `false` after three presses
     of Tab), and the box follows the focus the browser shows. */
})

/* A MODERATOR'S, since 27.12.2026: the administrator is opened the panel (`panel/panel.test.tsx`), and what leads on is asked of
   somebody who holds every box, so what decides is what waits and not a right he has not. */
describe('the way into administration', () => {
  /** The whole address the reader ends on, so a right screen with the wrong choice is said. */
  const endsAt = (router: ReturnType<typeof renderAt>['router']) => `${router.state.location.pathname}${router.state.location.search}`

  it('opens the first queue with something waiting in it, not the first queue', async () => {
    /* Nothing waits among the results and the teams, which stand before the profiles, and a comment waits after them. */
    server = serve(waitingOf(0, 2, 1), peopleWithWork(2))
    const { router } = renderAt('/sr/administracija', 'moderator')

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija&vrsta=bio%2Cphoto')
    })
  })

  it('opens „Takmičari”, everybody, where nothing is waiting', async () => {
    server = serve([], [])
    const { router } = renderAt('/sr/administracija', 'moderator')

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=svi')
    })
  })

  /* „klik na „Administracija” vodi na prvi red koji nešto čeka” (owner, 28.11.2026, PDL P21, O1). A payment, an address
     nobody confirmed and a reminder are tasks of a row of „Takmičari” and items of no queue, so the verification file is
     empty here and what leads in is the list of the competitors. */
  it.each(['payment', 'unconfirmed', 'reminder'])(
    'opens the work of „Takmičari”, every kind of it, where all that waits is a task of the kind %s',
    async (kind) => {
      const one = must(SERVED_ROSTER.competitors[0], 'a competitor of the sample')
      server = serve([], [{ ...one, tasks: [{ kind, since: '2026-12-16' }] }])
      const { router } = renderAt('/sr/administracija', 'moderator')

      await waitFor(() => {
        expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija')
      })
    },
  )

  /* The place of the payments among the queues: behind the results and before the teams. */
  it('opens the work of „Takmičari” before the teams where both wait', async () => {
    server = serve(waitingOf(2, 0, 0))
    const { router } = renderAt('/sr/administracija', 'moderator')

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija')
    })
  })

  it('counts no item of the queue of payments, which there is not', async () => {
    const payments = SAMPLE.filter((one) => one.queue === 'payments')

    expect(payments.length, 'the sample holds none, so nothing is measured').toBeGreaterThan(0)

    server = serve(payments, [])
    const { router } = renderAt('/sr/administracija', 'moderator')

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=svi')
    })
  })

  it('waits for the list of the competitors before it chooses', async () => {
    let letGo = () => {}
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    server = serve([], SERVED_ROSTER.competitors, Promise.resolve(), held)
    const { router } = renderAt('/sr/administracija', 'moderator')

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(router.state.location.pathname).toBe('/sr/administracija')

    letGo()

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija')
    })
  })

  it('leads each queue to the screen its work is on, with that work chosen', async () => {
    /* The addresses themselves are gone, so what they sent on to is said here: „klik na „Administracija” vodi na prvi red koji
       nešto čeka” (owner, 28.11.2026, O1). Every queue is asked with only itself waiting, and the five end on five different
       choices but the payments, whose work is every kind of „Takmičari”. */
    const led = Object.fromEntries(
      QUEUES.map((queue) => [queue.id, whereAdministrationOpens(QUEUES.map((one) => ({ queue: one, count: one.id === queue.id ? 1 : 0 })), [])]),
    )

    expect(led).toEqual({
      results: 'administracija/dogadjaji?prikaz=akcija&vrsta=prijave%2Cispravke%2Cnove-trke',
      payments: 'administracija/takmicari?prikaz=akcija',
      teams: 'administracija/timovi?prikaz=akcija',
      profiles: 'administracija/takmicari?prikaz=akcija&vrsta=bio%2Cphoto',
      comments: 'administracija/dogadjaji?prikaz=akcija&vrsta=komentari',
    })
  })

  it('opens the comments of „Događaji” where only they wait', async () => {
    server = serve(waitingOf(0, 0, 1), [])
    const { router } = renderAt('/sr/administracija', 'moderator')

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari')
    })
  })

  it('opens the first record a moderator may open, whatever waits on the screens he may not', async () => {
    /* Teams and comments wait and he holds the box of neither, so what waits there is not work he can reach: „Lige”. */
    server = serve(waitingOf(3, 0, 1))
    const { router } = renderAt('/sr/administracija', 'moderator', null, moderatorWith(['entity:leagues']))

    await screen.findByRole('heading', { level: 1, name: 'Lige' })
    expect(endsAt(router)).toBe('/sr/administracija/lige')
  })

  it.each([
    ['the events, where a comment waits', 'entity:events', '/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari'],
    ['the teams, where a team waits', 'entity:teams', '/sr/administracija/timovi?prikaz=akcija'],
    ['the members, where a biography waits', 'entity:members', '/sr/administracija/takmicari?prikaz=akcija&vrsta=bio%2Cphoto'],
  ])('leads a moderator who holds only %s to that work, and not to what waits on another section', async (_what, right, end) => {
    /* Something waits in all three sections, so the first queue of all is not the first of his. */
    server = serve(waitingOf(3, 2, 1), [])
    const { router } = renderAt('/sr/administracija', 'moderator', null, moderatorWith([right]))

    await waitFor(() => {
      expect(endsAt(router)).toBe(end)
    })
  })

  it('sends a moderator without a single box to the front page, whatever waits', async () => {
    server = serve(waitingOf(3, 2, 1))
    const { router } = renderAt('/sr/administracija', 'moderator', null, moderatorWith([]))

    await expectFrontPage()
    expect(router.state.location.pathname).toBe('/sr')
  })

  it('leads a moderator of a section where nothing waits to that section', async () => {
    server = serve(waitingOf(3, 0, 0), [])
    const { router } = renderAt('/sr/administracija', 'moderator', null, moderatorWith(['entity:events']))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr/administracija/dogadjaji')
    })
  })

  it('waits for the numbers before it chooses, and draws nothing of its own meanwhile', async () => {
    let letGo = () => {}
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    server = serve(waitingOf(3, 0, 0), [], held)
    const { router } = renderAt('/sr/administracija', 'moderator')

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(router.state.location.pathname).toBe('/sr/administracija')
    expect(screen.getByRole('heading', { level: 1, name: 'Administracija' })).toHaveClass('visually-hidden')

    letGo()

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr/administracija/timovi')
    })
  })

  it('names no screen where nothing waits and none is his', () => {
    expect(whereAdministrationOpens([], [])).toBe('')
    expect(whereAdministrationOpens([{ queue: QUEUE.comments, count: 0 }], [])).toBe('')
  })
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(A_CASE)
  })
})
