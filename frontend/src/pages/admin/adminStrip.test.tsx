import { configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROUTES } from '../../app/routes'
import { DETAILS } from '../../app/screens'
import { must } from '../../test/at'
import { moderatorWith, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import type { ServedPendingItem } from '../../data/types'
import { QUEUE } from './queues'
import { whereAdministrationOpens } from './useQueueCounts'

/**
 * THE STRIP OF ICONS BESIDE ADMINISTRATION, AND THE TWO BUTTONS THAT TAKE ITS PLACE ON A TELEPHONE (owner,
 * 28.11.2026, PDL P21, O5 and O10).
 *
 * jsdom applies no stylesheet, so the strip and the buttons are both in the document at every width and
 * what is held here is what they say and where they lead; how they are laid out at 360, 768, 820 and 1280
 * is asked of Chrome (`geometry/adminStrip.geometry.ts`).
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

/** No entry of the strip sends on any more: the row „Novi timovi” went out of it in phase 3 of „Timovi” and the rows
 *  „Rezultati”, „Komentari” and „Unos rezultata za događaj” in phase 4 of „Događaji” (the plan of 20.12.2026), „Članovi”,
 *  „Uplate” and „Trkački profil” in phase 5d of „Takmičari”, and their addresses, like the addresses the two screens stood
 *  at before, send on without being in the strip
 *  (`TeamAddressesThatLeadHere`, `EventAddressesThatLeadHere`, `RosterAddressesThatLeadHere`). The two sections and the way in are
 *  the other addresses that send on, and none of them is in the strip either. */
const ENTRIES_THAT_SEND_ON: string[] = []

describe('the strip', () => {
  it(
    'names every screen of administration the router serves, each with a drawing of its own',
    async () => {
      /* THE FLOOR, asked of the router and not of a list: every address under administration that the
         router serves and that does not carry a value is opened as the superadmin, who may open all of
         them. An address that stays where it was opened is a screen, and the strip has to name it as the
         screen in view; one that sends on (the two sections and the way in) is not a screen of its own
         (owner, 30.07.2026), and the strip names where it sent. A screen added to the route table without
         a place in the strip fails here on the day it is added. */
      const addresses = [...ROUTES.map((one) => one.path), ...DETAILS.map((one) => one.path)].filter(
        (path) => path.startsWith('administracija/') && !path.includes(':'),
      )

      expect(addresses.length).toBeGreaterThan(10)

      const stayed: string[] = []
      const sentOn: string[] = []

      for (const path of addresses) {
        const { router, unmount } = renderAt(`/sr/${path}`, 'superadmin')

        const here = await waitFor(
          () => must(stripLinks().find((one) => one.getAttribute('aria-current') === 'page'), 'the screen in view'),
          { timeout: 4000 },
        )

        if (router.state.location.pathname === `/sr/${path}`) {
          stayed.push(path)
          expect(here.getAttribute('href'), path).toBe(`/sr/${path}`)
        } else {
          sentOn.push(path)
        }

        unmount()
      }

      /* And the drawings: one on every entry, never the same twice. */
      renderAt('/sr/administracija/lige', 'superadmin')
      await screen.findByRole('link', { name: 'Lige', current: 'page' })

      const drawings = stripLinks().map(drawingOf)

      expect(drawings.every((one) => one.length === 1)).toBe(true)
      expect(new Set(drawings.flat()).size).toBe(drawings.length)
      /* Every screen that stayed is in the strip, and the strip names no address beyond them. */
      expect(stripLinks().map((one) => one.getAttribute('href')).sort()).toEqual(
        [...stayed, ...ENTRIES_THAT_SEND_ON].map((path) => `/sr/${path}`).sort(),
      )
      /* The entries that send on are exactly the ones named above: an address that begins to send on without being
         named there is a screen the strip names and nobody can stay on. */
      expect(sentOn.filter((path) => stripLinks().some((one) => one.getAttribute('href') === `/sr/${path}`)).sort()).toEqual(
        [...ENTRIES_THAT_SEND_ON].sort(),
      )
    },
    SLOW * 6,
  )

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
       section nor its button, and none of the rows that were in it or of the screens that went with them. */
    expect(document.querySelectorAll('nav.adminsection__sector')).toHaveLength(1)
    expect(screen.queryByRole('navigation', { name: 'Odeljak Verifikacija' })).toBeNull()
    expect(document.querySelectorAll('.adminsection__toggle')).toHaveLength(1)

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

  it('draws no section and no button for whoever holds no screen of it', async () => {
    /* He stands in administration only while the way in waits for its numbers, which are held here. */
    server = serve([], [], new Promise<void>(() => {}))
    renderAt('/sr/administracija', 'moderator', null, moderatorWith(['queue:comments']))

    await screen.findByRole('heading', { level: 1, name: 'Administracija' })

    expect(document.querySelector('.adminsection')).not.toBeNull()
    expect(document.querySelectorAll('nav.adminsection__sector')).toHaveLength(0)
    expect(document.querySelectorAll('.adminsection__toggle')).toHaveLength(0)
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
    /* The records whose screens a moderator may open. What the queue of the profiles held is the screen „Takmičari” since its
       phase 5d, which is the superadmin's alone until the rights are carried over by page (a boundary written down in the
       report of that phase; there are no moderators, owner, 20.12.2026), so his right to it draws nothing here. */
    renderAt(
      '/sr/administracija/lige',
      'moderator',
      null,
      moderatorWith(['entity:leagues', 'entity:pricing', 'queue:profiles']),
    )

    await records().findByRole('link', { name: 'Lige', current: 'page' })

    expect(stripLinks().map((one) => one.getAttribute('href')).sort()).toEqual([
      '/sr/administracija/cenovnik',
      '/sr/administracija/lige',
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

describe('the button on a telephone', () => {
  it.each([
    /* Not the first of its section, so the first entry cannot pass for the screen in view. */
    ['administracija/timovi', 'Podaci, sada Timovi', 'Timovi'],
    ['administracija/dogadjaji', 'Podaci, sada Događaji', 'Događaji'],
    ['administracija/takmicari', 'Podaci, sada Takmičari', 'Takmičari'],
  ])('at %s says the screen in view', async (path, name, shows) => {
    renderAt(`/sr/${path}`, 'superadmin')

    const here = await screen.findByRole('button', { name })

    expect(here.textContent).toBe(shows)
    /* The words it shows are in its name (WCAG 2.2 SC 2.5.3). */
    expect(name).toContain(shows)
  })

  it('opens the section under itself and folds it away again', async () => {
    const user = setupUser()
    renderAt('/sr/administracija/timovi', 'superadmin')

    const data = await screen.findByRole('button', { name: 'Podaci, sada Timovi' })
    const panel = must(document.getElementById(must(data.getAttribute('aria-controls'), 'controls')), 'panel')

    expect(data).toHaveAttribute('aria-expanded', 'false')
    expect(panel.className).not.toContain('adminsection__panel--open')

    await user.click(data)

    expect(data).toHaveAttribute('aria-expanded', 'true')
    expect(panel.className).toContain('adminsection__panel--open')

    await user.click(data)

    expect(data).toHaveAttribute('aria-expanded', 'false')
    expect(panel.className).not.toContain('adminsection__panel--open')
  })
})

describe('the way into administration', () => {
  /** The whole address the reader ends on, so a right screen with the wrong choice is said. */
  const endsAt = (router: ReturnType<typeof renderAt>['router']) => `${router.state.location.pathname}${router.state.location.search}`

  it('opens the first queue with something waiting in it, not the first queue', async () => {
    /* Nothing waits among the results and the teams, which stand before the profiles, and a comment waits after them. */
    server = serve(waitingOf(0, 2, 1), peopleWithWork(2))
    const { router } = renderAt('/sr/administracija', 'superadmin')

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija&vrsta=bio%2Cphoto')
    })
  })

  it('opens „Takmičari”, everybody, where nothing is waiting', async () => {
    server = serve([], [])
    const { router } = renderAt('/sr/administracija', 'superadmin')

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
      const { router } = renderAt('/sr/administracija', 'superadmin')

      await waitFor(() => {
        expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija')
      })
    },
  )

  /* The place of the payments among the queues: behind the results and before the teams. */
  it('opens the work of „Takmičari” before the teams where both wait', async () => {
    server = serve(waitingOf(2, 0, 0))
    const { router } = renderAt('/sr/administracija', 'superadmin')

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija')
    })
  })

  it('counts no item of the queue of payments, which there is not', async () => {
    const payments = SAMPLE.filter((one) => one.queue === 'payments')

    expect(payments.length, 'the sample holds none, so nothing is measured').toBeGreaterThan(0)

    server = serve(payments, [])
    const { router } = renderAt('/sr/administracija', 'superadmin')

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
    const { router } = renderAt('/sr/administracija', 'superadmin')

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(router.state.location.pathname).toBe('/sr/administracija')

    letGo()

    await waitFor(() => {
      expect(endsAt(router)).toBe('/sr/administracija/takmicari?prikaz=akcija')
    })
  })

  it('counts no queue the moderator may not open, and for one without the members opens his first record', async () => {
    /* Teams wait, and he has no right to them; his own two queues are empty. So nothing is waiting
       for HIM, and he may not open the members: his first record is the events. */
    server = serve(waitingOf(3, 0, 0))
    const { router } = renderAt(
      '/sr/administracija',
      'moderator',
      null,
      moderatorWith(['entity:events', 'queue:results', 'queue:profiles']),
    )

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr/administracija/dogadjaji')
    })
  })

  it('opens the first queue he may where he holds no record and nothing waits', async () => {
    server = serve([], [])
    const { router } = renderAt('/sr/administracija', 'moderator', null, moderatorWith(['queue:comments']))

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr/administracija/verifikacija/komentari')
    })
  })

  it('waits for the numbers before it chooses, and draws nothing of its own meanwhile', async () => {
    let letGo = () => {}
    const held = new Promise<void>((resolve) => {
      letGo = resolve
    })
    server = serve(waitingOf(3, 0, 0), [], held)
    const { router } = renderAt('/sr/administracija', 'superadmin')

    await screen.findByRole('navigation', { name: 'Odeljak Podaci' })
    await new Promise((resolve) => setTimeout(resolve, 200))

    expect(router.state.location.pathname).toBe('/sr/administracija')
    expect(screen.getByRole('heading', { level: 1, name: 'Administracija' })).toHaveClass('visually-hidden')

    letGo()

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sr/administracija/verifikacija/timovi')
    })
  })

  it('answers the front page where it is handed nothing at all, which the door never lets reach it', () => {
    expect(whereAdministrationOpens([], [])).toBe('')
    expect(whereAdministrationOpens([{ queue: QUEUE.comments, count: 0 }], [])).toBe(QUEUE.comments.path)
  })
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(A_CASE)
  })
})
