import { onTestFinished } from 'vitest'
import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearResourceCache } from '../../../data/client'
import type { PanelSeason } from '../../../data/types'
import { must } from '../../../test/at'
import servedSeason from '../../../test/mock/panel/season.json'
import servedRoster from '../../../test/mock/roster.json'
import servedWork from '../../../test/mock/verification.json'
import { moderatorWith, renderAt } from '../../../test/render'
import { answeredWith, serverThat, type Asked } from '../../../test/serverAnswers'
import { SLOW } from '../../../test/slow'
import { setupUser } from '../../../test/user'
import { rememberedRosterTerm, rememberRosterTerm } from '../../../session/theRosterChoiceOfTheReader'

/**
 * THE PANEL OF THE ADMINISTRATION (PDL, 27.12.2026, „Početni panel administracije se pravi po nacrtu”).
 *
 * The oldest task of every kind stands neither first nor last among its own, no two kinds have the same day or the same
 * number, and the day it is read on is none of them but one, so a day or a number read off the wrong place is another one.
 */

/* Every wait is given half of what a case has (the shape of `adminStrip.test.tsx`), so one that never succeeds fails on what it
   asks and not on the clock of the case. */
const A_CASE = SLOW

configure({ asyncUtilTimeout: A_CASE / 2 })
vi.setConfig({ testTimeout: A_CASE })

const TODAY = '2026-12-27'
const HUB = '/sr/administracija'

type Row = Record<string, unknown>
type Task = { kind: string; since: string }

const SOMEBODY: Row = must(servedRoster.competitors[0], 'a competitor of the sample')
const people = (tasks: Task[][]): Row[] => tasks.map((his, at) => ({ ...SOMEBODY, competitorId: 5000 + at, tasks: his }))

const TEAM: Row = must(servedWork.find((one) => one.queue === 'teams'), 'a team of the sample')
const COMMENT: Row = must(servedWork.find((one) => one.queue === 'comments'), 'a comment of the sample')

/** Six people with work, one of them with two kinds of it, and one with none. */
const PEOPLE = people([
  [{ kind: 'payment', since: '2026-12-25' }],
  [{ kind: 'payment', since: '2026-12-21' }, { kind: 'bio', since: '2026-12-26' }],
  [{ kind: 'payment', since: '2026-12-24' }],
  [{ kind: 'reminder', since: '2026-12-22' }],
  [{ kind: 'reminder', since: '2026-12-20' }],
  [{ kind: 'photo', since: '2026-12-27' }],
  [],
])
const TEAMS: Row[] = [{ ...TEAM, id: 1, date: '2026-12-19' }]
const COMMENTS: Row[] = [
  { ...COMMENT, id: 11, date: '2026-12-27' },
  { ...COMMENT, id: 12, date: '2026-12-26' },
]

let server: { asked: Asked[]; stop: () => void } | null = null

afterEach(() => {
  server?.stop()
  server = null
})

/** The three answers the panel is drawn from, each as given; a number is the status a route fails with. */
function serve({
  roster = PEOPLE,
  work = [...TEAMS, ...COMMENTS],
  season = servedSeason,
}: { roster?: Row[] | number; work?: Row[] | number; season?: PanelSeason | number } = {}) {
  const say = (answer: unknown) => (typeof answer === 'number' ? answeredWith(answer) : Response.json(answer))

  server = serverThat((path) => {
    switch (path) {
      case '/api/roster':
        return say(typeof roster === 'number' ? roster : { ...servedRoster, competitors: roster })
      case '/api/verification':
        return say(work)
      case '/api/panel/season':
        return say(season)
      default:
        return null
    }
  })

  return server
}

const openPanel = () => renderAt(HUB, 'superadmin', '000001', undefined, TODAY)
const column = (name: string) => screen.findByRole('region', { name })
/** Every row of a column as it is read, with where it leads. */
const rowsOf = (region: HTMLElement) =>
  within(region)
    .getAllByRole('listitem')
    .map((one) => [one.textContent, within(one).getByRole('link').getAttribute('href')])
const cells = (row: HTMLElement) => [...row.children].map((one) => one.textContent?.replace(/\s/g, ' '))
const leads = (name: RegExp | string, among: HTMLElement = document.body) =>
  decodeURIComponent(within(among).getByRole('link', { name }).getAttribute('href') ?? '')

describe('„Administracija”', () => {
  it('opens the panel to the administrator, and he stays on it', async () => {
    serve()
    const { router } = openPanel()

    expect(await screen.findByRole('heading', { level: 1, name: 'Administracija' })).toHaveClass('visually-hidden')
    expect(await screen.findByRole('heading', { level: 2, name: 'Čeka tvoju odluku' })).toBeVisible()
    expect(await screen.findByRole('heading', { level: 2, name: 'Sezona 2027' })).toBeVisible()
    expect(router.state.location.pathname).toBe(HUB)
  })

  it('sends a moderator on to his work, and asks nothing of the panel for him', async () => {
    const { asked } = serve()
    const { router } = renderAt(HUB, 'moderator', null, moderatorWith(['entity:teams']), TODAY)

    await waitFor(() => {
      expect(`${router.state.location.pathname}${router.state.location.search}`).toBe('/sr/administracija/timovi?prikaz=akcija')
    })
    expect(screen.queryByRole('heading', { name: 'Čeka tvoju odluku' })).toBeNull()
    expect(asked.map((one) => one.path)).not.toContain('/api/panel/season')
  })
})

describe('„Čeka tvoju odluku”', () => {
  it('says each kind with its number, its word and its oldest day, and leads to that kind alone', async () => {
    serve()
    openPanel()

    const at = '/sr/administracija/takmicari?prikaz=akcija&vrsta='

    expect(rowsOf(await column('Takmičari'))).toEqual([
      ['3 uplatenajstarija od 21.12.', `${at}payment`],
      ['1 biografijaod juče', `${at}bio`],
      ['1 fotografijaod danas', `${at}photo`],
      ['2 podsetnikanajstariji od 20.12.', `${at}reminder`],
    ])
    expect(rowsOf(await column('Događaji'))).toEqual([
      ['2 komentaranajstariji od juče', '/sr/administracija/dogadjaji?prikaz=akcija&vrsta=komentari'],
    ])
    expect(rowsOf(await column('Timovi'))).toEqual([['1 nov timod 19.12.', '/sr/administracija/timovi?prikaz=akcija&vrsta=novi']])
  })

  it('leads from the name of each screen to its whole work list', async () => {
    serve()
    openPanel()

    for (const [name, path] of [
      ['Takmičari', 'takmicari'],
      ['Događaji', 'dogadjaji'],
      ['Timovi', 'timovi'],
    ] as const) {
      expect(leads(name, await column(name))).toBe(`/sr/administracija/${path}?prikaz=akcija`)
    }
  })

  it('counts what the navigation beside it counts, a person of two kinds once', async () => {
    serve()
    openPanel()
    await column('Timovi')

    /* Six people, not the seven tasks of theirs, two comments and one team. */
    await waitFor(() => {
      expect(document.querySelector('.panel-tally')).toHaveTextContent(/^9$/)
    })
    expect(screen.getByRole('link', { name: /^Takmičari, 6 na čekanju$/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^Administracija, 9 na čekanju$/ })).toBeInTheDocument()
  })

  it('says in every column that nothing waits, and draws no number', async () => {
    serve({ roster: people([[]]), work: [] })
    openPanel()

    for (const name of ['Takmičari', 'Događaji', 'Timovi']) {
      expect(await within(await column(name)).findByText('Ništa ne čeka.')).toBeVisible()
    }
    expect(document.querySelector('.panel-tally')).toBeNull()
  })

  it('says it in the column whose answer did not come, and the rest of the panel stands', async () => {
    serve({ roster: 500 })
    openPanel()

    expect(await within(await column('Takmičari')).findByText('Podaci se ne mogu učitati.')).toBeVisible()
    expect(rowsOf(await column('Događaji'))).toHaveLength(1)
    expect(rowsOf(await column('Timovi'))).toHaveLength(1)
    expect(await screen.findByRole('heading', { level: 2, name: 'Sezona 2027' })).toBeVisible()
    expect(document.querySelector('.panel-tally')).toBeNull()
  })
})

describe('„Sezona”', () => {
  const ROSTER = '/sr/administracija/takmicari?prikaz=svi'
  const block = async () => must((await screen.findByRole('heading', { level: 2, name: /^Sezona/ })).closest('section'), 'the block')
  const legend = async () =>
    within(await block())
      .getAllByRole('listitem')
      .map((one) => [one.textContent, decodeURIComponent(within(one).getByRole('link').getAttribute('href') ?? '')])

  it('says who holds the season and on what, each number leading to those competitors', async () => {
    serve()
    openPanel()

    expect(await screen.findByText(/takmičara ima članstvo/)).toHaveTextContent('5 od 10 takmičara ima članstvo')
    expect(await legend()).toEqual([
      ['3 uplatilo', `${ROSTER}&osnov=uplata&sezona=2027`],
      ['1 oslobođeno članarine', `${ROSTER}&osnov=oslobodjenje&sezona=2027`],
      ['1 iz balansa', `${ROSTER}&osnov=balans&sezona=2027`],
      ['5 još nije uplatilo', `${ROSTER}&clanstvo=neaktivno&sezona=2027`],
    ])
    expect(document.querySelectorAll('.panel-season__bar > *')).toHaveLength(4)
  })

  it('draws no part nobody is in', async () => {
    serve({ season: { ...servedSeason, balance: 0, feeExempt: 0 } })
    openPanel()
    await screen.findByText(/takmičara ima članstvo/)

    expect((await legend()).map(([said]) => said)).toEqual(['3 uplatilo', '7 još nije uplatilo'])
    expect(document.querySelectorAll('.panel-season__bar > *')).toHaveLength(2)
  })

  it('says what the last thirty days brought, and leads to who came in them', async () => {
    serve()
    openPanel()

    expect(await screen.findByText(/U poslednjih 30 dana/)).toHaveTextContent('U poslednjih 30 dana stigla su 2 nova takmičara i 1 uplata.')
    expect(leads('2 nova takmičara')).toBe(`${ROSTER}&od=2026-11-28&sezona=2027`)
  })

  it('leads nowhere where nobody came', async () => {
    serve({ season: { ...servedSeason, recent: { ...servedSeason.recent, newcomers: 0, payments: 5 } } })
    openPanel()

    const said = await screen.findByText(/U poslednjih 30 dana/)

    expect(said).toHaveTextContent('U poslednjih 30 dana stiglo je 0 novih takmičara i 5 uplata.')
    expect(within(said).queryByRole('link')).toBeNull()
  })

  it('writes the months, the newest first, and each money under its own name and never together', async () => {
    serve()
    openPanel()

    const table = await screen.findByRole('table', { name: 'Po mesecima' })

    expect(within(table).getAllByRole('row').map(cells)).toEqual([
      ['Mesec', 'Novi', 'Uplate', 'RSD', 'EUR'],
      ['decembar', '2', '1', '0', '40'],
      ['novembar', '3', '1', '4.800', '0'],
      ['Do 31. oktobra', '5', '1', '4.200', '0'],
      ['Ukupno', '10', '3', '9.000', '40'],
    ])
    expect(within(table).getAllByRole('link').map((one) => [one.textContent, decodeURIComponent(one.getAttribute('href') ?? '')])).toEqual([
      ['2', `${ROSTER}&od=2026-12-01&do=2026-12-31&sezona=2027`],
      ['3', `${ROSTER}&od=2026-11-01&do=2026-11-30&sezona=2027`],
      ['10', `${ROSTER}&sezona=2027`],
      ['3', `${ROSTER}&osnov=uplata&sezona=2027`],
    ])
  })

  it('writes the year beside the months of two years, and leads from no month nobody came in', async () => {
    const january = { from: '2027-01-01', to: '2027-01-31', newcomers: 0, payments: 1, money: { EUR: 50, RSD: 0 } }

    serve({ season: { ...servedSeason, periods: [january, ...servedSeason.periods] } })
    openPanel()

    const table = await screen.findByRole('table', { name: 'Po mesecima' })

    expect(within(table).getAllByRole('rowheader').map((one) => one.textContent)).toEqual([
      'januar 2027.',
      'decembar 2026.',
      'novembar 2026.',
      'Do 31. oktobra 2026.',
      'Ukupno',
    ])
    expect(within(must(within(table).getAllByRole('row')[1], 'January')).queryByRole('link')).toBeNull()
    /* Four payments and three competitors who hold it by one: a link would open three. */
    const total = must(within(table).getAllByRole('row').at(-1), 'the last row')

    expect(cells(total)).toEqual(['Ukupno', '10', '4', '9.000', '90'])
    expect(within(total).getAllByRole('link').map((one) => one.textContent)).toEqual(['10'])
  })

  it('leads from no total of payments where there is none', async () => {
    serve({ season: { ...servedSeason, payment: 0, periods: servedSeason.periods.map((one) => ({ ...one, payments: 0 })) } })
    openPanel()

    const total = must(within(await screen.findByRole('table', { name: 'Po mesecima' })).getAllByRole('row').at(-1), 'the last row')

    expect(within(total).getAllByRole('link').map((one) => one.textContent)).toEqual(['10'])
  })

  it('says it in the block of the season when its answer did not come, asks again, and the rest stands', async () => {
    let answer: PanelSeason | number = 500
    const user = setupUser()

    server = serverThat((path) =>
      path === '/api/panel/season' ? (typeof answer === 'number' ? answeredWith(answer) : Response.json(answer)) : null,
    )
    openPanel()

    const its = await block()

    expect(await within(its).findByText('Podaci se ne mogu učitati.')).toBeVisible()
    expect(within(its).getByRole('heading', { level: 2, name: 'Sezona' })).toBeVisible()
    expect(within(await column('Takmičari')).getAllByRole('listitem').length).toBeGreaterThan(0)

    answer = servedSeason
    await user.click(within(its).getByRole('button', { name: /Pokušaj ponovo/ }))

    expect(await screen.findByRole('heading', { level: 2, name: 'Sezona 2027' })).toBeVisible()
  })

  it('is asked again when the list of the competitors is dropped', async () => {
    const { asked } = serve()
    const times = () => asked.filter((one) => one.path === '/api/panel/season').length

    openPanel()
    await screen.findByRole('table', { name: 'Po mesecima' })
    expect(times()).toBe(1)

    clearResourceCache('roster')

    await waitFor(() => {
      expect(times()).toBe(2)
    })
  })
})

describe('the words searched for on „Takmičari”', () => {
  const links = () => Array.from(document.querySelectorAll<HTMLAnchorElement>('.panel a[href]'))
  const toTheRoster = (one: HTMLAnchorElement) => one.getAttribute('href')?.startsWith('/sr/administracija/takmicari') === true

  it('are let go of by every link of the panel that opens that list, and by no other', async () => {
    server = serverThat((path) =>
      path === '/api/roster'
        ? Response.json({ ...servedRoster, competitors: PEOPLE })
        : path === '/api/verification'
          ? Response.json([...TEAMS, ...COMMENTS])
          : path === '/api/panel/season'
            ? Response.json(servedSeason)
            : path === '/api/panel/notes'
              ? Response.json({ notes: [{ id: 1, competitorId: 5000, firstName: 'Ana', lastName: 'Ana', memberNumber: null, body: 'x', writtenOn: '2026-12-20' }] })
              : null,
    )
    openPanel()
    await screen.findByRole('table', { name: 'Po mesecima' })
    await screen.findByRole('link', { name: 'Ana Ana' })

    const all = links()
    const roster = all.filter(toTheRoster)
    const others = all.filter((one) => !toTheRoster(one))

    expect(roster.length).toBeGreaterThan(8)
    expect(others.length).toBeGreaterThan(0)

    /* A press whose default is already prevented leaves the panel where it stands, so every link can be pressed on the one
       drawing of it; to the link it is the same plain press. */
    const stay = (pressed: Event) => {
      pressed.preventDefault()
    }

    document.addEventListener('click', stay, true)
    onTestFinished(() => document.removeEventListener('click', stay, true))

    for (const one of roster) {
      rememberRosterTerm('Petar')
      fireEvent.click(one)
      expect(rememberedRosterTerm(), one.outerHTML).toBe('')
    }

    for (const one of others) {
      rememberRosterTerm('Petar')
      fireEvent.click(one)
      expect(rememberedRosterTerm(), one.outerHTML).toBe('Petar')
    }

    /* A press that opens the list elsewhere (another tab or window, a download) leaves this tab on the
       panel, with its words. */
    for (const one of roster) {
      for (const how of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
        rememberRosterTerm('Petar')
        fireEvent.click(one, how)
        /* The middle button makes no click in a browser, only this. */
        fireEvent(one, new MouseEvent('auxclick', { bubbles: true, button: 1 }))
        expect(rememberedRosterTerm(), `${JSON.stringify(how)} ${one.outerHTML}`).toBe('Petar')
      }
    }

    rememberRosterTerm('')
  })

  it('leave the list a link of the panel opens with everybody the link counted', async () => {
    serve()
    openPanel()
    const user = setupUser()

    rememberRosterTerm('nobody by this name')
    await user.click(within(await column('Takmičari')).getByRole('link', { name: /^3 / }))

    expect(await screen.findByRole('searchbox')).toHaveValue('')
  })
})
