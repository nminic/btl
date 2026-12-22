import { act, configure, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { forgetTheTeamTableChoice, rememberTeamTableChoice } from '../../session/theTeamTableChoiceOfTheReader'
import { must } from '../../test/at'
import teamsServed from '../../test/mock/teams.json'
import verificationServed from '../../test/mock/verification.json'
import { renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { useTeamTableCount } from './useTeamTableCount'

/**
 * THE SCREEN „TIMOVI”, PHASE 2: NAVIGATION AND ADDRESSES (the plan of 20.12.2026: „Broj uz „Timovi” bez nule; stara adresa
 * reda „Novi timovi” vodi na novi ekran, na „Zahteva akciju”, da obeleživač i veza iz poruke ne završe u praznom”, and the
 * owner, 19.12.2026: „broj se pokazuje samo od 1 naviše”).
 *
 * The axes, each with both its states in the set-up: the number nought and one or more; a team with two things waiting
 * (rows are not items); the old address bare and with a query; the choice remembered from the last visit and the view the
 * address names.
 */

const NEW_SCREEN = '/sr/administracija/timovi'
const PROVISIONAL = '/sr/administracija/timovi-pregled'
const OLD_ADDRESS = '/sr/administracija/verifikacija/timovi'

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/** A waiting item of the queue of teams, as `/api/verification` serves it. */
function waiting(id: string, date: string, kind: '' | 'teamEdit' | 'teamLogo', subjectId: string) {
  const template = must(verificationServed.find((one) => one.queue === 'teams'), 'a team item in the mock')

  return { ...template, id, date, kind, subjectId }
}

const PROPOSAL = waiting('20', '2026-12-17', '', '')
const EDIT = waiting('10', '2026-12-18', 'teamEdit', '3')
const LOGO_OF_ANOTHER = waiting('30', '2026-12-16', 'teamLogo', '2')
/** The second thing waiting about the team the change is about: four items, three rows. */
const LOGO_OF_THE_SAME = waiting('40', '2026-12-19', 'teamLogo', '3')

function serving(queue: unknown[]) {
  clearResourceCache()

  return serverThat((path) =>
    path === '/api/teams' ? json(teamsServed) : path === '/api/verification' ? json(queue) : null,
  )
}

/** The entry of the strip that leads to the new screen. */
const entry = () => document.querySelector(`a[href="${NEW_SCREEN}"]`)

configure({ asyncUtilTimeout: SLOW / 2 })

beforeEach(forgetTheTeamTableChoice)

describe('the number beside „Timovi”', () => {
  it('counts the rows its view „Zahteva akciju” holds, a team with two things waiting once', async () => {
    const server = serving([PROPOSAL, EDIT, LOGO_OF_ANOTHER, LOGO_OF_THE_SAME])
    renderAt('/sr/administracija/clanovi', 'superadmin')

    /* Four items and three rows, so reading the number off the items of the queue „Novi timovi” (four) says four. */
    await waitFor(() => expect(entry()).toHaveAccessibleName('Timovi, 3 na čekanju'))
    expect(entry()).toHaveAttribute('href', NEW_SCREEN)

    server.stop()
  }, SLOW)

  it('says one where one thing waits', async () => {
    const server = serving([PROPOSAL])
    renderAt('/sr/administracija/clanovi', 'superadmin')

    await waitFor(() => expect(entry()).toHaveAccessibleName('Timovi, 1 na čekanju'))

    server.stop()
  }, SLOW)

  it('draws no number at all while nothing waits, and not a nought', async () => {
    const server = serving([])
    renderAt('/sr/administracija/clanovi', 'superadmin')

    await waitFor(() => expect(entry()).not.toBeNull())
    /* Read once the answers have arrived: the strip asks for them after it is drawn. */
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/verification')).toBe(true))
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/teams')).toBe(true))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    expect(entry()).toHaveAccessibleName('Timovi')
    expect(entry()?.querySelector('.adminsection__count')).toBeNull()

    server.stop()
  }, SLOW)

  /* The two answers the strip counts over, each in both its states: the items waiting (four, in three rows: team 3 has an
     edit and a logo) and the teams. A number counted over one answer and an empty list for the other says four where the
     screen says three, and a number is not drawn until it is known (the plan of 20.12.2026, „Stanja ekrana”). */
  const FOUR_ITEMS = [PROPOSAL, EDIT, LOGO_OF_ANOTHER, LOGO_OF_THE_SAME]
  const NEVER = (): Promise<Response> => new Promise(() => undefined)

  async function drawnAfterBothWereAsked(server: { asked: { path: string }[] }) {
    await waitFor(() => expect(entry()).not.toBeNull())
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/verification')).toBe(true))
    await waitFor(() => expect(server.asked.some((one) => one.path === '/api/teams')).toBe(true))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50))
    })
  }

  /* What the hook answers is read beside the strip, because the strip draws a nought and `undefined` alike: it is the
     only place where waiting for the items, which hold the number, can be told from not waiting for them. */
  function WhatTheHookSays() {
    return <output data-testid="the-count">{String(useTeamTableCount())}</output>
  }

  const renderWithTheHook = () => renderAt('/sr/administracija/clanovi', 'superadmin', null, undefined, null, <WhatTheHookSays />)

  const drawsNoNumber = () => {
    expect(entry()).toHaveAccessibleName('Timovi')
    expect(entry()?.querySelector('.adminsection__count')).toBeNull()
    expect(screen.getByTestId('the-count')).toHaveTextContent('undefined')
  }

  it('draws no number while the teams are on their way, though the items have come', async () => {
    clearResourceCache()
    const server = serverThat((path) =>
      path === '/api/teams' ? NEVER() : path === '/api/verification' ? json(FOUR_ITEMS) : null,
    )
    renderWithTheHook()

    await drawnAfterBothWereAsked(server)
    drawsNoNumber()

    server.stop()
  }, SLOW)

  it('draws no number while the teams cannot be read, though the items have come', async () => {
    clearResourceCache()
    const server = serverThat((path) =>
      path === '/api/teams'
        ? new Response('{}', { status: 500 })
        : path === '/api/verification'
          ? json(FOUR_ITEMS)
          : null,
    )
    renderWithTheHook()

    await drawnAfterBothWereAsked(server)
    drawsNoNumber()

    server.stop()
  }, SLOW)

  it('draws no number while the items are on their way, though the teams have come', async () => {
    clearResourceCache()
    const server = serverThat((path) =>
      path === '/api/teams' ? json(teamsServed) : path === '/api/verification' ? NEVER() : null,
    )
    renderWithTheHook()

    await drawnAfterBothWereAsked(server)
    drawsNoNumber()

    server.stop()
  }, SLOW)

  it('draws no number while the items cannot be read, though the teams have come', async () => {
    clearResourceCache()
    const server = serverThat((path) =>
      path === '/api/teams'
        ? json(teamsServed)
        : path === '/api/verification'
          ? new Response('{}', { status: 500 })
          : null,
    )
    renderWithTheHook()

    await drawnAfterBothWereAsked(server)
    drawsNoNumber()

    server.stop()
  }, SLOW)

  it('carries in the header the sum of the numbers the strip draws, and so counts the three rows of the teams and not their four items', async () => {
    const server = serving([PROPOSAL, EDIT, LOGO_OF_ANOTHER, LOGO_OF_THE_SAME])
    renderAt('/sr/administracija/clanovi', 'superadmin')

    await waitFor(() => expect(entry()).toHaveAccessibleName('Timovi, 3 na čekanju'))

    /* THE HEADER IS THE SUM OF THE NUMBERS THE STRIP DRAWS (owner, 21.12.2026, PDL „ODLUKE 21.12.2026 … Timovi faza 3 (PR 946)", (c):
       „Zaglavlje „Administracija N" je zbir brojeva koji stoje uz stavke trake (Timovi po redovima, ostale stavke po svom
       pravilu), pa se zaglavlje i traka nikad ne razilaze"). The teams are four items in three rows (a team with a logo of two
       members waiting is one row), and the strip says three: the header says it once, and no number of the strip is missing
       from it. It used to say four (review of PR 946, S3). */
    const said = (link: Element) => Number(/(\d+) na čekanju$/.exec(link.getAttribute('aria-label') ?? '')?.[1] ?? 0)
    const strip = [...document.querySelectorAll('.adminsection__link')].map(said)
    const header = await screen.findByRole('link', { name: /^Administracija, \d+ na čekanju$/ })

    expect(said(must(entry(), 'the entry „Timovi"')), 'the number beside „Timovi" is its rows').toBe(3)
    expect(said(header)).toBe(strip.reduce((one, other) => one + other, 0))

    server.stop()
  }, SLOW)
})

/** A run waiting on the results, on a race the calendar does not hold, which the work list of „Događaji” draws as a new race. */
function aRunWaiting() {
  const template = must(verificationServed.find((one) => one.queue === 'comments'), 'a comment in the mock')

  return {
    ...template,
    id: '50',
    queue: 'results',
    kind: '',
    subjectId: '',
    raceId: null,
    raceDate: '2027-03-07',
    raceKind: 'free',
    distanceKm: 12,
    ascentM: 100,
    descentM: 90,
    seconds: 3000,
    link: '',
    eventId: null,
    eventName: null,
    eventKind: null,
  }
}

describe('the header with every sort of work waiting at once', () => {
  it('is the sum of the numbers the strip draws, each piece of work counted once: Rezultati and Komentari are no rows, their work is „Događaji”, and Trkački profil keeps a row and loses its number to „Takmičari”', async () => {
    /* A FULL ROW OF THE VERIFICATION, which is where the header and the strip parted (review of PR 946, round 2, V1): the
       mock holds payments, profiles and comments, a run is added for the results, and four items of the teams stand in
       three rows. The strip drew Događaji, Rezultati and Komentari each with its own number and the header added only
       the last two. Since phase 4 of „Događaji” the two old rows are not in the strip at all (`standsInTheStrip`). */
    const server = serving([
      ...verificationServed.filter((one) => one.queue !== 'teams'),
      aRunWaiting(),
      PROPOSAL,
      EDIT,
      LOGO_OF_ANOTHER,
      LOGO_OF_THE_SAME,
    ])
    renderAt('/sr/administracija/clanovi', 'superadmin')

    await waitFor(() => expect(entry()).toHaveAccessibleName('Timovi, 3 na čekanju'))

    const said = (link: Element) => Number(/(\d+) na čekanju$/.exec(link.getAttribute('aria-label') ?? '')?.[1] ?? 0)
    const link = (name: RegExp) => screen.getByRole('link', { name })
    const events = await screen.findByRole('link', { name: /^Događaji, \d+ na čekanju$/ })

    /* The screen „Događaji” counts the comment of the sample four times and the run once: the work of the two old rows. */
    expect(said(events)).toBe(5)

    /* The two old rows are not in the strip any more. */
    for (const name of [/^Rezultati/, /^Komentari/]) {
      expect(screen.queryByRole('link', { name })).toBeNull()
    }

    /* „Trkački profil” is still in the strip, to be clicked, and says no number at all. */
    expect(link(/^Trkački profil$/).querySelector('.adminsection__count')).toBeNull()
    expect(link(/^Trkački profil$/)).not.toHaveAttribute('aria-label')

    const strip = [...document.querySelectorAll('.adminsection__link')].map(said)
    const header = await screen.findByRole('link', { name: /^Administracija, \d+ na čekanju$/ })
    const named = [/^Takmičari, /, /^Događaji, /, /^Timovi, /, /^Uplate i aktivacija članova, /]

    expect(said(header)).toBe(strip.reduce((one, other) => one + other, 0))
    expect(said(header)).toBe(named.reduce((sum, name) => sum + said(link(name)), 0))

    server.stop()
  }, SLOW)
})

describe('the old address of the row „Novi timovi”', () => {
  it.each([
    ['bare', OLD_ADDRESS],
    ['with a query the old queue never read', `${OLD_ADDRESS}?vrsta=logoi`],
  ])('sends the superadmin on to „Zahteva akciju” of the new screen, %s', async (_how, address) => {
    const server = serving([PROPOSAL, EDIT, LOGO_OF_ANOTHER])
    const { router } = renderAt(address, 'superadmin', '000001')

    await screen.findByRole('heading', { name: 'Timovi' })

    expect(router.state.location.pathname).toBe(NEW_SCREEN)
    expect(router.state.location.search).toBe('?prikaz=akcija')
    expect(await screen.findByRole('button', { name: 'Zahteva akciju 3' })).toHaveAttribute('aria-pressed', 'true')

    server.stop()
  }, SLOW)

  it('names „Zahteva akciju” even where nothing waits and the screen would open on „Svi timovi”, and over the choice remembered', async () => {
    rememberTeamTableChoice({ operational: 'all', kinds: null })
    const server = serving([])
    const { router } = renderAt(OLD_ADDRESS, 'superadmin', '000001')

    await screen.findByRole('heading', { name: 'Timovi' })

    expect(router.state.location.search).toBe('?prikaz=akcija')
    expect(await screen.findByRole('button', { name: 'Zahteva akciju 0' })).toHaveAttribute('aria-pressed', 'true')

    server.stop()
  }, SLOW)

  it('is not left in the history, so Back does not return to an address that sends on at once', async () => {
    const server = serving([PROPOSAL])
    const { router } = renderAt('/sr/administracija/clanovi', 'superadmin', '000001')

    await screen.findByRole('table', { name: 'Članovi' })
    await act(async () => {
      await router.navigate(OLD_ADDRESS)
    })
    await screen.findByRole('heading', { name: 'Timovi' })
    await act(async () => {
      await router.navigate(-1)
    })

    expect(router.state.location.pathname).toBe('/sr/administracija/clanovi')

    server.stop()
  }, SLOW)

  it('answers somebody who may not open administration what it answers an address the portal does not have, and never sends him on', async () => {
    const server = serving([PROPOSAL])
    const { router } = renderAt(OLD_ADDRESS, 'competitor', '000002')

    await screen.findByRole('heading', { level: 1, name: 'Balkanska trkačka liga' })

    expect(router.state.location.pathname).not.toBe(NEW_SCREEN)
    expect(router.state.location.search).toBe('')

    server.stop()
  }, SLOW)
})

describe('the address the screen stood at in phases 1 and 2', () => {
  it.each([
    ['bare', PROVISIONAL, ''],
    ['with the view and the kinds the reader had chosen', `${PROVISIONAL}?prikaz=akcija&vrsta=logoi`, '?prikaz=akcija&vrsta=logoi'],
  ])('sends on to the screen at its own address, %s, keeping what was chosen', async (_how, address, search) => {
    const server = serving([PROPOSAL, EDIT, LOGO_OF_ANOTHER])
    const { router } = renderAt(address, 'superadmin', '000001')

    await screen.findByRole('heading', { name: 'Timovi' })

    expect(router.state.location.pathname).toBe(NEW_SCREEN)
    expect(router.state.location.search).toBe(search)

    server.stop()
  }, SLOW)

  it('is not left in the history, so Back does not return to an address that sends on at once', async () => {
    const server = serving([PROPOSAL])
    const { router } = renderAt('/sr/administracija/clanovi', 'superadmin', '000001')

    await screen.findByRole('table', { name: 'Članovi' })
    await act(async () => {
      await router.navigate(PROVISIONAL)
    })
    await screen.findByRole('heading', { name: 'Timovi' })
    await act(async () => {
      await router.navigate(-1)
    })

    expect(router.state.location.pathname).toBe('/sr/administracija/clanovi')

    server.stop()
  }, SLOW)

  it('is shut to whoever may not open the screen, as the screen itself is, and sends him nowhere', async () => {
    const server = serving([PROPOSAL])
    const { router } = renderAt(PROVISIONAL, 'competitor', '000002')

    await screen.findByRole('heading', { level: 1, name: 'Balkanska trkačka liga' })

    expect(router.state.location.pathname).not.toBe(NEW_SCREEN)

    server.stop()
  }, SLOW)
})

