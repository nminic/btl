import { act, configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache, timesDropped } from '../../data/client'
import { renderAt } from '../../test/render'
import { answeredWith, did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { must } from '../../test/at'
import { sayYes } from '../../test/deleteSheet'
import { SLOW } from '../../test/slow'
import { theDayTheSuiteIsReadAs } from '../../test/theDay'
import { seasonsALeagueMayBeMadeFor } from './leagueSeasons'

/**
 * THE SCREEN „LIGE” OF THE ADMINISTRATION (owner, 21.12.2026: „Potvrdjujem sve, radi dalje bez stajanja”, the plan
 * `predlozi/finalno/lige-plan-v1.html` accepted whole, with the six answers of PDL „[ODLUKE 21.12.2026 …]”, Lige, and
 * the two of „[IZMENA 21.12.2026 …]”): one table, a window of three parts, and every write the route the old screen
 * called.
 *
 * **NOTHING IN THE FIXTURE IS THE ONLY ONE OF ITS KIND, AND THE AXES ARE COUNTED.** The league every case acts on is
 * neither the first served nor the last, neither the lowest key nor the highest, not the only one of its season, and
 * counts ONE of the two races of its event (Beogradski maraton, 1133: races 125 and 126), while the league beside it
 * counts BOTH, so a count of the races left out read off the other league says nought. Beside them stand a league of a
 * frozen season, said frozen by the server, and one of a season that is not public on either day the suite is read
 * as (2029), with a mark.
 *
 * **The server here is stateful**: what is written is what the next read answers, because the screen reads the list
 * again after every write (`useHowManyTimesDropped`) and an answer frozen at the first read would hide that.
 */
/* EVERY WAIT IS GIVEN HALF OF WHAT A CASE HAS (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

/* jsdom scrolls nothing, and has no `scrollIntoView` at all: the window that opens at a part asks for it, so every
   case is given one that records where it was asked (the shape of `pages/league/leagueShowcase.test.tsx`). */
const scrolledTo: Element[] = []
const hadScroll = Element.prototype.scrollIntoView

beforeEach(() => {
  scrolledTo.length = 0
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolledTo.push(this)
  }
})

afterEach(() => {
  Element.prototype.scrollIntoView = hadScroll
})

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

/** The table, by its name. */
const TABLE = 'Lige (administracija)'

/** The league every case acts on. Written second of five and keyed third. */
const ACTED = 9
const ITS_NAME = 'Druga liga 2027'
const ITS_ADDRESS = 'druga-2027'

/** The one beside it, of the same season, counting BOTH races of the same event and no rules. */
const BESIDE = 7
const BESIDE_NAME = 'Prva liga 2027'

/** And the one whose season the server calls frozen. */
const FROZEN = 11
const FROZEN_NAME = 'Stara liga 2019'

/** And one of a season no day of the suite makes public, with a mark. */
const HIDDEN = 13
const HIDDEN_NAME = 'Daleka liga 2029'

type Row = {
  id: number
  slug: string
  name: string
  season: number
  rules: string
  prizes: string
  eventIds: number[]
  raceIds: number[]
  highlightsEvents: boolean
  frozen: boolean
  logo: string | null
  crop: null
  smallLogo: string | null
}

function theLeagues(): Row[] {
  return [
    { id: BESIDE, slug: 'prva-2027', name: BESIDE_NAME, season: 2027, rules: '', prizes: 'Nagrade prve',
      eventIds: [1133], raceIds: [125, 126], highlightsEvents: false, frozen: false, logo: null, crop: null, smallLogo: null },
    { id: ACTED, slug: ITS_ADDRESS, name: ITS_NAME, season: 2027, rules: 'Propozicije druge', prizes: '',
      eventIds: [1133], raceIds: [125], highlightsEvents: true, frozen: false, logo: null, crop: null, smallLogo: null },
    { id: FROZEN, slug: 'stara-2019', name: FROZEN_NAME, season: 2019, rules: '', prizes: '',
      eventIds: [], raceIds: [], highlightsEvents: false, frozen: true, logo: null, crop: null, smallLogo: null },
    { id: 15, slug: 'treca-2027', name: 'Treća liga 2027', season: 2027, rules: '', prizes: '',
      eventIds: [], raceIds: [], highlightsEvents: false, frozen: false, logo: null, crop: null, smallLogo: null },
    { id: HIDDEN, slug: 'daleka-2029', name: HIDDEN_NAME, season: 2029, rules: 'R', prizes: 'N',
      eventIds: [], raceIds: [], highlightsEvents: false, frozen: false,
      logo: '/mock/logo/runtrace-liga.svg', crop: null, smallLogo: '/mock/logo/runtrace-liga.small.svg' },
  ]
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/**
 * The leagues above in front of the disc reader, held as a list every write changes the way the route would, unless
 * a case says what a write is answered with. Every other read goes on to the disc, so the calendar is the real one.
 */
function serving(toAWrite?: (path: string, init: RequestInit | undefined) => Response | Promise<Response>) {
  clearResourceCache()

  const held = theLeagues()
  let next = 4212

  return serverThat((path, init) => {
    const how = init?.method ?? 'GET'

    if (path === '/api/leagues' && how === 'GET') {
      return json(held)
    }

    if (how === 'GET') {
      return null
    }

    if (toAWrite !== undefined) {
      return toAWrite(path, init)
    }

    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : {}
    const one = /^\/api\/leagues\/(\d+)$/.exec(path)

    if (path === '/api/leagues' && how === 'POST') {
      held.push({ ...Object(body), id: next, eventIds: [], raceIds: [], frozen: false, logo: null, crop: null, smallLogo: null })
      next += 1

      return json({ id: next - 1, slug: Reflect.get(Object(body), 'slug') }, 201)
    }

    if (one !== null && how === 'PUT') {
      const at = held.findIndex((each) => each.id === Number(one[1]))

      held[at] = { ...must(held[at], 'the league written'), ...Object(body) }

      return json(held[at])
    }

    if (one !== null && how === 'DELETE') {
      held.splice(held.findIndex((each) => each.id === Number(one[1])), 1)

      return did()
    }

    return did()
  })
}

/** What was written, and to where: the recording server's own account of it. */
function writes(asked: Asked[]): { path: string; how: string; body: unknown }[] {
  return asked
    .filter((one) => one.init?.method !== undefined && one.init.method !== 'GET')
    .map((one) => ({
      path: one.path,
      how: String(one.init?.method),
      body: typeof one.init?.body === 'string' ? JSON.parse(one.init.body) : null,
    }))
}

/** How many times the list of leagues was asked for. */
function readsOfTheList(asked: Asked[]): number {
  return asked.filter((one) => one.path === '/api/leagues' && (one.init?.method ?? 'GET') === 'GET').length
}

/** The row of a league, by its name. */
async function rowOf(name: string): Promise<HTMLElement> {
  const table = within(await screen.findByRole('table', { name: TABLE }))

  return must(
    table.getAllByRole('row').find((one) => one.textContent?.includes(name)),
    `the row of ${name}`,
  )
}

/** Opens „Izmena lige” of a league by its name, which is a button in its row. */
async function openIt(user: ReturnType<typeof setupUser>, name = ITS_NAME): Promise<HTMLElement> {
  await user.click(within(await rowOf(name)).getByRole('button', { name }))

  return screen.findByRole('dialog', { name: `Izmena lige: ${name}` })
}

/** Presses „Obriši ligu” in a row, and says yes. */
async function deleteNamed(user: ReturnType<typeof setupUser>, name: string) {
  await user.click(within(await rowOf(name)).getByRole('button', { name: `Obriši ligu ${name}` }))
  await sayYes(user, 'Obriši ligu?')
}

async function makeOne(user: ReturnType<typeof setupUser>) {
  await user.click(await screen.findByRole('button', { name: 'Nova liga' }))
  await user.type(await screen.findByLabelText(/^Naziv lige/), 'Vojvođanska liga 2027')
  await user.type(screen.getByLabelText(/^Adresa/), 'vojvodjanska-2027')
  await user.selectOptions(screen.getByLabelText(/^Sezona/), '2027')
}

describe('the table of the leagues', () => {
  it('opens on „Sve godine”, the newest season first and then by name (owner, 21.12.2026, Lige (1))', async () => {
    const server = serving()

    renderAt('/sr/administracija/lige', 'superadmin')

    const table = within(await screen.findByRole('table', { name: TABLE }))
    const names = table
      .getAllByRole('row')
      .slice(1)
      .map((one) => must(within(one).getAllByRole('button')[0], 'the name').textContent)

    expect(names).toEqual([HIDDEN_NAME, ITS_NAME, BESIDE_NAME, 'Treća liga 2027', FROZEN_NAME])
    expect(screen.getByRole('combobox', { name: 'Godina' })).toHaveValue('')
    expect(screen.queryByText('Zahteva akciju')).toBeNull()

    server.stop()
  }, SLOW)

  it('keeps the year chosen in the address, and says where a search finds what the year does not', async () => {
    const server = serving()
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/lige', 'superadmin')

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Godina' }), '2019')

    expect(router.state.location.search).toBe('?godina=2019')
    expect(within(await screen.findByRole('table', { name: TABLE })).getAllByRole('row')).toHaveLength(2)
    await user.selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '')
    expect(router.state.location.search).toBe('')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '2019')

    await user.type(screen.getByRole('searchbox', { name: 'Pretraži lige po nazivu' }), 'liga 2027')

    expect(await screen.findByText(/^U 2019\. nema lige za "liga 2027"\./)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'U svim godinama ima 3 pogotka' }))

    expect(router.state.location.search).toBe('')
    expect(within(await screen.findByRole('table', { name: TABLE })).getAllByRole('row')).toHaveLength(4)

    server.stop()
  }, SLOW)

  it('says a year holds no league, with the way back to every year', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige?godina=2031', 'superadmin')

    expect(await screen.findByText(/^Za 2031\. nema nijedne lige\./)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Sve godine' }))
    expect(await screen.findByRole('table', { name: TABLE })).toBeVisible()

    server.stop()
  }, SLOW)

  it('says the Balkan league is not made here where there is no league at all', async () => {
    const server = serverThat((path, init) => ((init?.method ?? 'GET') === 'GET' && path === '/api/leagues' ? json([]) : null))

    clearResourceCache()
    renderAt('/sr/administracija/lige', 'superadmin')

    expect(
      await screen.findByText('Još nema nijedne prateće lige. Balkanska trkačka liga broji sve trke i ne pravi se ovde.'),
    ).toBeVisible()

    server.stop()
  }, SLOW)

  it('says the state of each season in its row, frozen by the server and hidden by the day', async () => {
    const server = serving()

    renderAt('/sr/administracija/lige', 'superadmin', null, undefined, '2027-03-15')

    expect(await within(await rowOf(ITS_NAME)).findByText('javna od 21. 11. 2026.')).toBeVisible()
    expect(within(await rowOf(FROZEN_NAME)).getByText('zamrznuta 1. 1. 2020.')).toBeVisible()
    expect(within(await rowOf(HIDDEN_NAME)).getByText('skrivena do 21. 11. 2028.')).toBeVisible()

    server.stop()
  }, SLOW)

  it('counts the days of the races a league counts, and greys the races of its events it leaves out (P1 (b))', async () => {
    const server = serving()

    renderAt('/sr/administracija/lige', 'superadmin')

    const acted = within(await rowOf(ITS_NAME))
    const beside = within(await rowOf(BESIDE_NAME))

    /* Both count the one event: ONE day each, as the old column counted. */
    expect(await acted.findByRole('button', { name: '1' })).toBeVisible()
    expect(await beside.findByRole('button', { name: '1' })).toBeVisible()
    /* The race of that event left out of THIS league, and not of the one beside it, which counts both. */
    expect(acted.getByText('· 1 trka nije u ligi')).toBeVisible()
    expect(beside.queryByText(/nije u ligi/)).toBeNull()
    /* And a league with no race says so, with the way to add one. */
    expect(within(await rowOf('Treća liga 2027')).getByRole('button', { name: 'Bez događaja' })).toBeVisible()
    expect(within(await rowOf('Treća liga 2027')).getByRole('button', { name: 'Dodaj trku' })).toBeVisible()

    server.stop()
  }, SLOW)

  it('says what a league has and lacks, and a frozen one offers nothing to add', async () => {
    const server = serving()

    renderAt('/sr/administracija/lige', 'superadmin')

    const acted = within(await rowOf(ITS_NAME))

    expect(acted.getByRole('button', { name: 'Propozicije' })).toBeVisible()
    expect(acted.getByRole('button', { name: 'Dodaj nagrade' })).toBeVisible()
    expect(acted.getByRole('button', { name: 'Dodaj znak' })).toBeVisible()
    expect(within(await rowOf(HIDDEN_NAME)).getByRole('button', { name: 'Znak lige' })).toBeVisible()

    const frozen = within(await rowOf(FROZEN_NAME))

    expect(frozen.getByText('bez propozicija')).toBeVisible()
    expect(frozen.getByText('bez nagrada')).toBeVisible()
    expect(frozen.getByText('bez znaka')).toBeVisible()
    expect(frozen.getByText('samo izbacivanje')).toBeVisible()
    expect(frozen.queryByRole('button', { name: /^Dodaj/ })).toBeNull()
    expect(frozen.getByRole('checkbox', { name: `Istakni događaje lige ${FROZEN_NAME}` })).toBeDisabled()

    server.stop()
  }, SLOW)

  it('leads the address to the table of the league and the icon to the league on the page „Lige” (P2 (b))', async () => {
    const server = serving()

    renderAt('/sr/administracija/lige', 'superadmin')

    const acted = within(await rowOf(ITS_NAME))
    const address = acted.getByRole('link', { name: `/liga/${ITS_ADDRESS}` })
    const view = acted.getByRole('link', { name: `Pogledaj ligu ${ITS_NAME} na strani Lige, u novoj kartici` })

    expect(address).toHaveAttribute('href', `/sr/liga/${ITS_ADDRESS}`)
    expect(address).toHaveAttribute('target', '_blank')
    expect(view).toHaveAttribute('href', `/sr/lige?liga=${ITS_ADDRESS}`)
    expect(view).toHaveAttribute('target', '_blank')

    server.stop()
  }, SLOW)
})

describe('the controls of the bar and of the row', () => {
  it('puts the filters behind their button, takes a chosen one away by its chip, and clears a search', async () => {
    const server = serving()
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/lige?godina=2027', 'superadmin')

    const toggle = await screen.findByRole('button', { name: 'Filteri (1)' })

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await user.type(screen.getByRole('searchbox', { name: 'Pretraži lige po nazivu' }), 'nema je')
    expect(await screen.findByText(/^U 2027\. nema lige za "nema je"\./)).toBeVisible()
    await user.click(toggle)

    expect(screen.getByRole('button', { name: 'Filteri (2)' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Ukloni filter 2027' }))
    expect(router.state.location.search).toBe('')
    await user.click(screen.getByRole('button', { name: 'Ukloni filter nema je' }))
    expect(await screen.findByRole('table', { name: TABLE })).toBeVisible()

    await user.type(screen.getByRole('searchbox', { name: 'Pretraži lige po nazivu' }), 'nema je')
    await user.click(await screen.findByRole('button', { name: 'Poništi pretragu' }))
    expect(screen.getByRole('searchbox', { name: 'Pretraži lige po nazivu' })).toHaveValue('')

    server.stop()
  }, SLOW)

  it('opens the window from every word of a row, and the question of a deletion is put away untouched', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    for (const [name, word] of [
      [ITS_NAME, '1'],
      [ITS_NAME, 'Dodaj nagrade'],
      [BESIDE_NAME, 'Dodaj propozicije'],
      [BESIDE_NAME, 'Nagrade'],
      [ITS_NAME, 'Dodaj znak'],
    ] as const) {
      await user.click(await within(await rowOf(name)).findByRole('button', { name: word }))
      expect(await screen.findByRole('dialog', { name: `Izmena lige: ${name}` })).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    }

    await user.click(within(await rowOf(ITS_NAME)).getByRole('button', { name: `Obriši ligu ${ITS_NAME}` }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Obriši ligu?' })).getByRole('button', { name: 'Otkaži' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it('says the count is unknown where the calendar could not be read, and not nought', async () => {
    clearResourceCache()
    const server = serverThat((path, init) => {
      if ((init?.method ?? 'GET') !== 'GET') {
        return null
      }

      if (path === '/api/leagues') {
        return json(theLeagues())
      }

      return path === '/api/races' ? new Response(null, { status: 500 }) : null
    })

    renderAt('/sr/administracija/lige', 'superadmin')

    expect(await within(await rowOf(ITS_NAME)).findByText('nepoznato')).toBeVisible()

    server.stop()
  }, SLOW)
})

describe('the box „Istakni događaje” in the row (owner, 21.12.2026, Lige (3): at once, with the bubble)', () => {
  it('sends THIS league whole with the box turned, drops the calendar, reads the list again and says so', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    const box = within(await rowOf(ITS_NAME)).getByRole('checkbox', { name: `Istakni događaje lige ${ITS_NAME}` })
    const events = timesDropped('events')
    const reads = readsOfTheList(server.asked)

    expect(box).toBeChecked()
    await user.click(box)

    expect(await screen.findByText(`Događaji lige ${ITS_NAME} više nisu istaknuti u kalendaru.`)).toBeVisible()
    expect(writes(server.asked)).toEqual([
      {
        path: `/api/leagues/${String(ACTED)}`,
        how: 'PUT',
        body: { name: ITS_NAME, slug: ITS_ADDRESS, season: 2027, rules: 'Propozicije druge', prizes: '', highlightsEvents: false },
      },
    ])
    expect(timesDropped('events'), 'the calendar was not dropped').toBe(events + 1)
    await waitFor(() => expect(readsOfTheList(server.asked)).toBe(reads + 1))
    await waitFor(() => expect(within(screen.getByRole('table', { name: TABLE })).getByRole('checkbox', { name: `Istakni događaje lige ${ITS_NAME}` })).not.toBeChecked())

    server.stop()
  }, SLOW)

  it('says the events of a public league are highlighted when its box is ticked', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await user.click(within(await rowOf(BESIDE_NAME)).getByRole('checkbox', { name: `Istakni događaje lige ${BESIDE_NAME}` }))

    expect(await screen.findByText(`Događaji lige ${BESIDE_NAME} su istaknuti u kalendaru.`)).toBeVisible()

    server.stop()
  }, SLOW)

  it('says a league that is not public yet will have its events highlighted from the day it becomes public', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin', null, undefined, '2027-03-15')

    await user.click(within(await rowOf(HIDDEN_NAME)).getByRole('checkbox', { name: `Istakni događaje lige ${HIDDEN_NAME}` }))

    expect(
      await screen.findByText(`Događaji lige ${HIDDEN_NAME} biće istaknuti u kalendaru od 21. 11. 2028., kad liga postane javna.`),
    ).toBeVisible()

    server.stop()
  }, SLOW)

  it('goes back to where it stood and says why where the route refused, and drops nothing', async () => {
    const server = serving(() => refused('theSeasonIsFrozen', 409))
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    const box = within(await rowOf(ITS_NAME)).getByRole('checkbox', { name: `Istakni događaje lige ${ITS_NAME}` })
    const events = timesDropped('events')

    await user.click(box)

    expect(await screen.findByText('Sezona ove lige je zamrznuta. Liga se može obrisati, a iz nje se trke mogu samo izbaciti.')).toBeVisible()
    await waitFor(() => expect(box).toBeChecked())
    expect(timesDropped('events')).toBe(events)

    server.stop()
  }, SLOW)
})

describe('a league made, changed and taken away', () => {
  it('sends a new one to POST, and the window becomes its change at „Trke u ligi” under the DATABASE’S identity', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await makeOne(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const window = await screen.findByRole('dialog', { name: 'Izmena lige: Vojvođanska liga 2027' })

    expect(writes(server.asked)).toEqual([
      {
        path: '/api/leagues',
        how: 'POST',
        body: { name: 'Vojvođanska liga 2027', slug: 'vojvodjanska-2027', season: 2027, rules: '', prizes: '', highlightsEvents: false },
      },
    ])

    /* The box of races of the new league writes to ITS address, the identity the route handed out. */
    const box = await within(window).findByRole('combobox', { name: /^Dodaj događaj ili trku iz sezone 2027/ })

    await user.click(box)
    await user.type(box, 'Beogradski maraton')
    fireEvent.mouseDown(await screen.findByRole('option', { name: /^Beogradski maraton · .* · Ceo događaj$/ }))

    await waitFor(() =>
      expect(writes(server.asked).map((one) => one.path)).toEqual(['/api/leagues', '/api/leagues/4212/races']),
    )

    server.stop()
  }, SLOW)

  it('says so, and opens nothing, where a 201 carries no identity to open it under', async () => {
    const server = serving(() => answeredWith(201))
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await makeOne(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Osveži stranu/)
    expect(screen.queryByRole('dialog', { name: /^Izmena lige/ })).toBeNull()

    server.stop()
  }, SLOW)

  it('sends one league once, however many times Save is pressed while it is out', async () => {
    let answer = (): void => {}
    const held = new Promise<Response>((settle) => {
      answer = () => settle(json({ id: 4212, slug: 'vojvodjanska-2027' }, 201))
    })
    const server = serving(() => held)
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await makeOne(user)

    const form = must(screen.getByRole('button', { name: 'Sačuvaj' }).closest('form'), 'the form')

    fireEvent.submit(form)
    fireEvent.submit(form)
    fireEvent.submit(form)
    answer()

    await waitFor(() => expect(writes(server.asked).filter((one) => one.how === 'POST')).toHaveLength(1))

    server.stop()
  }, SLOW)

  it('opens „Nova liga” with every field of the form of a league, and refuses an empty obligatory one', async () => {
    /* Held for every entity by `entityForms.test.tsx` until 21.12.2026, which no longer reaches this screen: the
       form is drawn in a window under the name of its part, „Podaci”. */
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nova liga' }))

    const window = within(await screen.findByRole('dialog', { name: 'Nova liga' }))
    const form = within(window.getByRole('form', { name: 'Podaci' }))

    for (const label of [/^Naziv lige/, /^Adresa/, /^Sezona/, /^Propozicije/, /^Nagrade/, /^Istakni događaje/]) {
      expect(form.getAllByLabelText(label).length, String(label)).toBeGreaterThan(0)
    }

    await user.click(form.getByRole('button', { name: 'Sačuvaj' }))

    expect(form.getByLabelText(/^Naziv lige/)).toHaveAttribute('aria-invalid', 'true')
    expect(writes(server.asked)).toEqual([])

    server.stop()
  }, SLOW)

  it('leaves the window and its fields open while a save is out: only the events hold the reader', async () => {
    /* Owner, 04.10.2026 („blokada važi samo za obrazac događaja”), held of the leagues by
       `fieldsWhileSaving.test.tsx` until 21.12.2026. */
    let answer = (): void => {}
    const held = new Promise<Response>((settle) => {
      answer = () => settle(json({ id: 4212, slug: 'vojvodjanska-2027' }, 201))
    })
    const server = serving(() => held)
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await makeOne(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await waitFor(() => expect(writes(server.asked)).toHaveLength(1))

    expect(screen.getByLabelText(/^Naziv lige/)).not.toBeDisabled()
    expect(screen.getByLabelText(/^Naziv lige/)).not.toHaveAttribute('aria-disabled')
    expect(screen.getByRole('button', { name: 'Nazad na spisak' })).not.toHaveAttribute('aria-disabled')

    answer()
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Nova liga' })).toBeNull())
    server.stop()
  }, SLOW)

  it('offers the seasons of the day as choices, and opens a league on its own season', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nova liga' }))

    const offered = within(await screen.findByRole('combobox', { name: /^Sezona/ }))
      .getAllByRole('option')
      .map((one) => one.textContent)
      .filter((one) => one !== 'Izaberi')

    expect(offered).toEqual(seasonsALeagueMayBeMadeFor(theDayTheSuiteIsReadAs()).map(String))

    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const window = await openIt(user, HIDDEN_NAME)

    expect(within(window).getByRole('combobox', { name: /^Sezona/ })).toHaveValue('2029')

    server.stop()
  }, SLOW)

  it('sends a change to PUT on ITS OWN address, and the list is read again with it', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    const window = within(await openIt(user))
    const name = window.getByLabelText(/^Naziv lige/)

    await user.clear(name)
    await user.type(name, 'Druga liga 2027 i prijatelji')
    await user.click(window.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(writes(server.asked)).toEqual([
      {
        path: `/api/leagues/${String(ACTED)}`,
        how: 'PUT',
        body: {
          name: 'Druga liga 2027 i prijatelji',
          slug: ITS_ADDRESS,
          season: 2027,
          rules: 'Propozicije druge',
          prizes: '',
          highlightsEvents: true,
        },
      },
    ])
    expect(await screen.findByText('Podaci lige Druga liga 2027 i prijatelji su sačuvani.')).toBeVisible()

    /* The window stays and draws its form again over the league as the server now holds it. */
    await user.click(window.getByRole('button', { name: 'Nazad na spisak' }))
    await waitFor(() => expect(within(screen.getByRole('dialog', { name: /^Izmena lige/ })).getByLabelText(/^Naziv lige/)).toHaveValue('Druga liga 2027 i prijatelji'))
    expect(within(await rowOf('Druga liga 2027 i prijatelji')).getByRole('button', { name: 'Druga liga 2027 i prijatelji' })).toBeInTheDocument()

    server.stop()
  }, SLOW)

  it('says in words what the route refused, and keeps the form as it was', async () => {
    const server = serving(() => refused('theAddressIsTaken', 409))
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await makeOne(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Na toj adresi već stoji jedna liga.')
    expect(screen.getByLabelText(/^Naziv lige/)).toHaveValue('Vojvođanska liga 2027')

    server.stop()
  }, SLOW)

  it('opens a frozen league to be read and not changed, with the reason before anything is typed', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    const window = within(await openIt(user, FROZEN_NAME))

    expect(window.getByText('Sezona ove lige je zamrznuta. Trke se mogu samo izbaciti.')).toBeVisible()
    expect(window.queryByRole('textbox')).toBeNull()
    expect(window.queryByRole('combobox')).toBeNull()
    expect(window.queryByRole('button', { name: 'Sačuvaj' })).toBeNull()
    expect(window.queryByRole('button', { name: 'Izaberi znak' })).toBeNull()
    expect(window.getByText('Zamrznuta tabela se ne preračunava: izbačena trka nestaje sa spiska lige, a tabela ostaje onakva kakva je bila kad je zamrznuta.')).toBeVisible()

    server.stop()
  }, SLOW)

  it('sends a deletion to DELETE on ITS OWN address, takes that row away and nothing beside it', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await deleteNamed(user, ITS_NAME)

    expect(await screen.findByText('Liga je obrisana.')).toBeVisible()
    expect(writes(server.asked)).toEqual([{ path: `/api/leagues/${String(ACTED)}`, how: 'DELETE', body: {} }])

    await waitFor(() => expect(within(screen.getByRole('table', { name: TABLE })).queryByText(ITS_NAME)).toBeNull())
    expect(within(screen.getByRole('table', { name: TABLE })).getByText(BESIDE_NAME)).toBeVisible()

    server.stop()
  }, SLOW)

  it('deletes a league whose season has frozen, because the owner said it may (22.09.2026)', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await deleteNamed(user, FROZEN_NAME)

    await waitFor(() =>
      expect(writes(server.asked)).toEqual([{ path: `/api/leagues/${String(FROZEN)}`, how: 'DELETE', body: {} }]),
    )

    server.stop()
  }, SLOW)

  it('keeps the window and says why where the route refused the deletion', async () => {
    const server = serving(() => answeredWith(404))
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await deleteNamed(user, ITS_NAME)

    expect(await within(screen.getByRole('dialog', { name: 'Obriši ligu?' })).findByText(/404/)).toBeVisible()
    expect(within(screen.getByRole('table', { name: TABLE })).getByText(ITS_NAME)).toBeVisible()

    server.stop()
  }, SLOW)
})

describe('and the window of one is opened from the address (the pencil on the page of a league)', () => {
  it('opens THE league the address names, with its own values, and not the first served', async () => {
    const server = serving()

    renderAt(`/sr/administracija/lige?izmena=${String(ACTED)}`, 'superadmin')

    const window = within(await screen.findByRole('dialog', { name: `Izmena lige: ${ITS_NAME}` }))

    expect(window.getByLabelText(/^Naziv lige/)).toHaveValue(ITS_NAME)
    expect(window.getByLabelText(/^Adresa/)).toHaveValue(ITS_ADDRESS)

    server.stop()
  }, SLOW)

  it.each(['999999', '', '09', '9abc'])('opens no window where the address names %j', async (named) => {
    const server = serving()

    renderAt(`/sr/administracija/lige?izmena=${named}`, 'superadmin')

    expect(await screen.findByRole('table', { name: TABLE })).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()

    server.stop()
  }, SLOW)

  it('forgets the address when the window is closed, in place of the entry that opened it', async () => {
    const server = serving()
    const user = setupUser()
    const { router } = renderAt(`/sr/administracija/lige?izmena=${String(ACTED)}&godina=2027`, 'superadmin')

    await user.click(within(await screen.findByRole('dialog', { name: `Izmena lige: ${ITS_NAME}` })).getByRole('button', { name: 'Zatvori' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(router.state.location.search).toBe('?godina=2027')
    expect(router.state.historyAction).toBe('REPLACE')

    server.stop()
  }, SLOW)

  it('follows the address to another league while one is open', async () => {
    const server = serving()
    const user = setupUser()
    const { router } = renderAt('/sr/administracija/lige', 'superadmin')

    await openIt(user, BESIDE_NAME)
    await act(() => router.navigate(`/sr/administracija/lige?izmena=${String(ACTED)}`))

    expect(await screen.findByRole('dialog', { name: `Izmena lige: ${ITS_NAME}` })).toBeVisible()
    expect(screen.queryByRole('dialog', { name: `Izmena lige: ${BESIDE_NAME}` })).toBeNull()

    server.stop()
  }, SLOW)

  it('opens at the part the press in the row is about, and its links go to each part', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    /* The texts: their field, waited for, since the editor arrives after the window. */
    await user.click(within(await rowOf(ITS_NAME)).getByRole('button', { name: 'Propozicije' }))
    await waitFor(() => expect(scrolledTo.map((one) => one.id)).toContain('field-rules'))
    expect(document.activeElement?.id).toBe('field-rules')
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))

    /* The races: the box. */
    await user.click(within(await rowOf(ITS_NAME)).getByRole('button', { name: 'Dodaj trku' }))
    await waitFor(() => expect(screen.getByRole('combobox', { name: /^Dodaj događaj ili trku/ })).toHaveFocus())
    expect(scrolledTo.at(-1)).toBe(screen.getByRole('combobox', { name: /^Dodaj događaj ili trku/ }))

    /* And the links at the top of the window, to the mark and back to the data. */
    const window = within(screen.getByRole('dialog', { name: `Izmena lige: ${ITS_NAME}` }))

    await user.click(window.getByRole('button', { name: 'Znak lige' }))
    expect(screen.getByRole('heading', { name: 'Znak lige' })).toHaveFocus()
    await user.click(window.getByRole('button', { name: 'Podaci' }))
    expect(scrolledTo.at(-1)?.id).toBe('league-data-9')
    await user.click(window.getByRole('button', { name: 'Zatvori' }))

    /* The mark of a league with one, at its part. */
    await user.click(within(await rowOf(HIDDEN_NAME)).getByRole('button', { name: 'Znak lige' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Znak lige' })).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))

    /* A frozen league has no box, so its races open at their heading. */
    await user.click(within(await rowOf(FROZEN_NAME)).getByRole('button', { name: 'Bez događaja' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Trke u ligi' })).toHaveFocus())

    server.stop()
  }, SLOW)

  it('closes the window from „Nazad na spisak” where nothing was saved, and keeps it after a refused change', async () => {
    const server = serving(() => refused('theAddressIsTaken', 409))
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    const window = within(await openIt(user))

    await user.click(window.getByRole('button', { name: 'Sačuvaj' }))
    expect(await window.findByRole('alert')).toHaveTextContent('Na toj adresi već stoji jedna liga.')
    expect(screen.queryByText(/su sačuvani\.$/)).toBeNull()

    await user.click(window.getByRole('button', { name: 'Nazad na spisak' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    server.stop()
  }, SLOW)
})
