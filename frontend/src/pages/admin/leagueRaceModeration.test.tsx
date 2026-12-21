import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache, timesDropped } from '../../data/client'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/* EVERY WAIT IS GIVEN HALF OF WHAT A CASE HAS (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

/**
 * THE PART „TRKE U LIGI” OF THE WINDOW „IZMENA LIGE” (the plan of 21.12.2026 accepted whole: „Jedno polje sa
 * predlozima iz sezone lige; izbor događaja dodaje sve njegove trke, izbor trke samo nju”, „„Izbaci” uz svaku trku”;
 * owner 21.12.2026, Lige (2): „2 od 3 trke” in the window; owner 03.10.2026: a frozen league may only drop a race).
 *
 * **The league acted on is neither the first served nor the lowest key**, and counts ONE of the two races of
 * Beogradski maraton (1133: 125 and 126, the calendar on the disc), while the league beside it counts BOTH, so the
 * share read off the other league says „2 od 2”. A league of a frozen season and one of a season the calendar holds no
 * event of stand beside them.
 */

const ACTED = 9
const BESIDE = 7
const FROZEN = 11
const EMPTY = 13
const FROZEN_WITH_RACES = 15

const LEAGUES = [
  { id: BESIDE, slug: 'prva-2027', name: 'Prva liga 2027', season: 2027, rules: '', prizes: '', eventIds: [1133],
    raceIds: [125, 126], highlightsEvents: false, frozen: false, logo: null, crop: null, smallLogo: null },
  { id: ACTED, slug: 'druga-2027', name: 'Druga liga 2027', season: 2027, rules: '', prizes: '', eventIds: [1133],
    raceIds: [125], highlightsEvents: true, frozen: false, logo: null, crop: null, smallLogo: null },
  /* Frozen, with rules, a mark and its events highlighted, so the window reads all three as text (the league of the
     frozen season in `adminLeagues.test.tsx` has none of them). */
  { id: FROZEN, slug: 'stara-2019', name: 'Stara liga 2019', season: 2019, rules: 'Pravila **stare** lige', prizes: 'Medalje _stare_ lige',
    eventIds: [599], raceIds: [], highlightsEvents: true, frozen: true, logo: '/mock/logo/runtrace-liga.svg', crop: null,
    smallLogo: '/mock/logo/runtrace-liga.small.svg' },
  /* Frozen AND counting one of the two races of an event of its season, so the window has a race left out of it to
     offer and nothing may offer it (the league of the frozen season above counts none, and so lists no event). */
  { id: FROZEN_WITH_RACES, slug: 'zamrznuta-2027', name: 'Zamrznuta liga 2027', season: 2027, rules: '', prizes: '', eventIds: [1133],
    raceIds: [125], highlightsEvents: false, frozen: true, logo: null, crop: null, smallLogo: null },
  { id: EMPTY, slug: 'daleka-2035', name: 'Daleka liga 2035', season: 2035, rules: '', prizes: '', eventIds: [],
    raceIds: [], highlightsEvents: false, frozen: false, logo: null, crop: null, smallLogo: null },
]

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/** The leagues above, every write answered in turn by what the case hands in, the last one again after that. */
function serving(...answers: (() => Response)[]) {
  clearResourceCache()
  let next = 0

  return serverThat((path, init) => {
    if (path === '/api/leagues' && (init?.method ?? 'GET') === 'GET') {
      return json(LEAGUES)
    }

    if ((init?.method ?? 'GET') === 'GET') {
      return null
    }

    const answer = answers[Math.min(next, answers.length - 1)] ?? did

    next += 1

    return answer()
  })
}

function writes(asked: Asked[]): { path: string; how: string; body: unknown }[] {
  return asked
    .filter((one) => one.init?.method !== undefined && one.init.method !== 'GET')
    .map((one) => ({
      path: one.path,
      how: String(one.init?.method),
      body: typeof one.init?.body === 'string' ? JSON.parse(one.init.body) : null,
    }))
}

/** The part „Trke u ligi” of the window of a league, opened from the address. */
async function thePart(id: number): Promise<HTMLElement> {
  renderAt(`/sr/administracija/lige?izmena=${String(id)}`, 'superadmin')

  return screen.findByRole('region', { name: 'Trke u ligi' })
}

describe('the races of a league, in its window', () => {
  it('lists the events it counts with how many of their races are in, and the race left out with a way in', async () => {
    const server = serving()
    const part = within(await thePart(ACTED))

    expect(await part.findByText('1 od 2 trke')).toBeVisible()
    expect(part.getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(1)
    expect(part.getByText(/· nije u ligi$/)).toBeVisible()

    const user = setupUser()

    await user.click(part.getByRole('button', { name: /^Dodaj u ligu: / }))

    await waitFor(() =>
      expect(writes(server.asked)).toEqual([{ path: `/api/leagues/${String(ACTED)}/races`, how: 'POST', body: { raceId: 126 } }]),
    )

    server.stop()
  }, SLOW)

  it('says „2 od 2” for the league beside it over the same event, and offers it nothing of that event', async () => {
    const server = serving()
    const part = within(await thePart(BESIDE))

    expect(await part.findByText('2 od 2 trke')).toBeVisible()
    expect(part.queryByRole('button', { name: /^Dodaj u ligu: / })).toBeNull()

    server.stop()
  }, SLOW)

  it('offers in one box the scored events of its own season whole and race by race, and sends what was chosen', async () => {
    const server = serving()
    const user = setupUser()
    const part = within(await thePart(ACTED))
    const box = await part.findByRole('combobox', { name: 'Dodaj događaj ili trku iz sezone 2027.' })

    await user.click(box)

    const offered = within(await screen.findByRole('listbox', { name: 'Događaji i trke iz sezone 2027.' }))
      .getAllByRole('option')
      .map((one) => one.textContent ?? '')

    /* Its own season and no other; the race it counts is not offered again, the one left out is. */
    expect(offered.length).toBeGreaterThan(0)
    expect(offered.every((one) => one.includes('2027') || !/\b20\d\d\b/.test(one))).toBe(true)
    expect(offered.some((one) => one.startsWith('Beogradski maraton · ') && one.endsWith('Ceo događaj'))).toBe(true)
    expect(offered.filter((one) => one.startsWith('Beogradski maraton · ') && !one.endsWith('Ceo događaj'))).toHaveLength(1)

    fireEvent.mouseDown(await screen.findByRole('option', { name: /^Beogradski maraton · .* · Ceo događaj$/ }))

    await waitFor(() =>
      expect(writes(server.asked)).toEqual([{ path: `/api/leagues/${String(ACTED)}/races`, how: 'POST', body: { eventId: 1133 } }]),
    )
    expect(box).toHaveValue('')

    server.stop()
  }, SLOW)

  it('sends one race where one race is chosen in the box', async () => {
    const server = serving()
    const user = setupUser()
    const part = within(await thePart(ACTED))
    const box = await part.findByRole('combobox', { name: 'Dodaj događaj ili trku iz sezone 2027.' })

    await user.type(box, 'Beogradski maraton')
    fireEvent.mouseDown(await screen.findByRole('option', { name: /^Beogradski maraton · (?!.*Ceo događaj)/ }))

    await waitFor(() =>
      expect(writes(server.asked)).toEqual([{ path: `/api/leagues/${String(ACTED)}/races`, how: 'POST', body: { raceId: 126 } }]),
    )

    server.stop()
  }, SLOW)

  it('falls back to one sentence where the route answered with no reason at all', async () => {
    const server = serving(() => new Response(null, { status: 500 }))
    const user = setupUser()
    const part = within(await thePart(ACTED))

    await user.click(await part.findByRole('button', { name: /^Izbaci trku/ }))

    expect(await part.findByRole('alert')).toHaveTextContent('Portal nije prihvatio izmenu. Osveži stranu pa pokušaj ponovo.')

    server.stop()
  }, SLOW)

  it('takes a race out of THIS league at its own address, drops the list and the calendar, and says so', async () => {
    const server = serving()
    const user = setupUser()
    const part = within(await thePart(ACTED))
    const leagues = timesDropped('leagues')
    const events = timesDropped('events')

    await user.click(await part.findByRole('button', { name: /^Izbaci trku/ }))

    await waitFor(() =>
      expect(writes(server.asked)).toEqual([{ path: `/api/leagues/${String(ACTED)}/races/125`, how: 'DELETE', body: {} }]),
    )
    expect(await screen.findByText('Trka je izbačena iz lige.')).toBeVisible()
    expect(timesDropped('leagues')).toBeGreaterThan(leagues)
    expect(timesDropped('events')).toBe(events + 1)

    server.stop()
  }, SLOW)

  it.each([
    ['theRaceIsNotOfTheLeaguesSeason', 'Ta trka nije iz sezone ove lige.'],
    ['anUnscoredRaceIsNotInALeague', 'Nebodovana trka se ne računa ni u jednoj ligi, pa se ne može dodati.'],
    ['somethingNew', 'Portal nije prihvatio izmenu. Osveži stranu pa pokušaj ponovo.'],
  ])('draws the refusal %s in its own words, and drops nothing', async (reason, words) => {
    const server = serving(() => refused(reason, 409))
    const user = setupUser()
    const part = within(await thePart(ACTED))
    const events = timesDropped('events')

    await user.click(await part.findByRole('button', { name: /^Dodaj u ligu: / }))

    expect(await part.findByRole('alert')).toHaveTextContent(words)
    expect(timesDropped('events')).toBe(events)

    server.stop()
  }, SLOW)

  it('says the session ended where the portal answered 401, and takes it away when the next press goes through', async () => {
    const server = serving(() => new Response(null, { status: 401 }), did)
    const user = setupUser()
    const part = within(await thePart(ACTED))

    await user.click(await part.findByRole('button', { name: /^Dodaj u ligu: / }))

    expect(await part.findByRole('alert')).toHaveTextContent('U međuvremenu si odjavljen')
    expect(part.getByRole('link', { name: 'Otvori prijavu u novoj kartici' })).toHaveAttribute('href', '/sr/prijava')

    await user.click(part.getByRole('button', { name: /^Dodaj u ligu: / }))

    await waitFor(() => expect(screen.queryByText(/U međuvremenu si odjavljen/)).toBeNull())

    server.stop()
  }, SLOW)

  it('says the site is locked where the proxy asked for the word of the trial period, with the way to a new tab', async () => {
    const server = serving(() => new Response(null, { status: 401, headers: { 'www-authenticate': 'Basic realm="restricted"' } }))
    const user = setupUser()
    const part = within(await thePart(ACTED))

    await user.click(await part.findByRole('button', { name: /^Izbaci trku/ }))

    expect(await part.findByRole('alert')).toHaveTextContent('Pregledač je zaboravio pristupnu šifru za probni period.')
    expect(part.getByRole('link', { name: 'Otvori u novoj kartici' })).toHaveAttribute('href', '/sr')

    server.stop()
  }, SLOW)

  it('offers a frozen league no box and no way in, and says what dropping a race does to its table', async () => {
    const server = serving()
    const part = within(await thePart(FROZEN))

    expect(part.queryByRole('combobox')).toBeNull()
    expect(part.queryByRole('button', { name: /^Dodaj u ligu/ })).toBeNull()
    expect(part.getByText(/^Zamrznuta tabela se ne preračunava/)).toBeVisible()

    const window = within(screen.getByRole('dialog', { name: 'Izmena lige: Stara liga 2019' }))

    expect(window.getByText('stare', { selector: 'strong' })).toBeVisible()
    expect(window.getByText('stare', { selector: 'em' })).toBeVisible()
    expect(window.getByText('da')).toBeVisible()
    expect(window.getByText('Ovo je znak koji liga sada nosi.')).toBeVisible()

    server.stop()
  }, SLOW)

  it('offers a frozen league that counts a race of an event no way to add the other race, only to drop the one it counts', async () => {
    const server = serving()
    const part = within(await thePart(FROZEN_WITH_RACES))

    /* The share stays as a fact to read, and the race left out is named as such with nothing to press on it. */
    expect(await part.findByText('1 od 2 trke')).toBeVisible()
    expect(part.getByText(/· nije u ligi$/)).toBeVisible()
    expect(part.getAllByRole('button', { name: /^Izbaci trku/ })).toHaveLength(1)
    expect(part.queryByRole('button', { name: /^Dodaj u ligu/ })).toBeNull()
    expect(part.queryByRole('combobox')).toBeNull()
    expect(part.queryByRole('textbox')).toBeNull()

    server.stop()
  }, SLOW)

  it('says so where the league counts nothing yet and its season has no event to offer', async () => {
    const server = serving()
    const part = within(await thePart(EMPTY))

    expect(await part.findByText('Ovoj ligi još nije dodeljena nijedna trka.')).toBeVisible()
    expect(part.getByText('U kalendaru nema nijednog događaja iz sezone 2035.')).toBeVisible()
    expect(part.queryByRole('combobox')).toBeNull()

    server.stop()
  }, SLOW)

  it('is a part of the window under its own heading, after the data and the mark', async () => {
    const server = serving()

    await thePart(ACTED)

    const window = must(screen.getByRole('dialog', { name: 'Izmena lige: Druga liga 2027' }), 'the window')
    const headings = within(window).getAllByRole('heading', { level: 2 }).map((one) => one.textContent)

    expect(headings.slice(-3)).toEqual(['Podaci', 'Znak lige', 'Trke u ligi'])

    server.stop()
  }, SLOW)
})
