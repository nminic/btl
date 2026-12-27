import { act, cleanup, configure, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache, loadResource } from '../../data/client'
import en from '../../i18n/en.json'
import sr from '../../i18n/sr.json'
import { afterTheRace, EARLIER, EVENT, EVENTS, FULL, HALF, LAST_YEAR, NEXT, RACES, RUNS } from '../../test/afterARace'
import { must } from '../../test/at'
import { onA } from '../../test/band'
import { sayYes } from '../../test/deleteSheet'
import { aRace, aResult, anEvent } from '../../test/raceHistory'
import { listed } from '../../test/renderBox'
import { moderatorWith } from '../../test/render'
import { answeredWith, did, refused } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/**
 * THE PAGE OF AN EVENT ONCE IT HAS BEEN RUN (owner, 25. and 26.12.2026): which boxes stand for whom, and that each of them is
 * about THIS event, THIS reader and the right running of it. What a box draws of what it is handed is its own file's.
 */
/* Every case draws the whole page, and a wait that finds nothing says what it did not find before the case runs out. */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

const box = (name: string) => screen.getByRole('region', { name })
const findBox = (name: string) => screen.findByRole('region', { name })
const noBox = (name: string) => screen.queryByRole('region', { name }) === null
const headings = () => screen.getAllByRole('heading', { level: 2 }).map((one) => (one.textContent ?? '').trim())
const said = (of: Element | null | undefined) => (must(of, 'an element').textContent ?? '').replace(/\s+/g, ' ').trim()
/** The figure over a word of the blue row. */
const tile = (label: string) => said(must(
    [...document.querySelectorAll('.scoreboard .score')].find((one) => (one.textContent ?? '').includes(label)),
    label,
  ))
beforeEach(() => {
  onA('phone')
})

const competitor = { as: 'competitor', me: '000002' } as const

/** The server's answer to a member whose seasons are all closed for a report. */
const closedFor = (memberNumber: string) => (path: string) =>
  path === '/api/me'
    ? new Response(JSON.stringify({ role: 'competitor', account: 1, member: { memberNumber }, seasonsOpenForAReport: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    : null

/** The server's answer to a member whose fee stands or has lapsed, with the season of the event open for a report. */
const feeOf =
  (role: 'competitor' | 'moderator' | 'superadmin', active: boolean, rights: readonly string[] = []) => (path: string) =>
    path === '/api/me'
      ? new Response(
          JSON.stringify({
            role,
            account: 1,
            member: { memberNumber: '000003', active },
            seasonsOpenForAReport: [2026],
            ...(role === 'moderator' ? { rights } : {}),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        )
      : null

describe('the boxes of the page', () => {
  it('stand for a visitor in the order of the draft, none of them about him', async () => {
    await afterTheRace()
    await findBox('Ulazak u cilj')

    expect(box('Zbir svih naših članova').compareDocumentPosition(box('Ulazak u cilj'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(headings()).toEqual([
      'Ulazak u cilj',
      'Vredi zapamtiti',
      'Vidimo se opet',
      'Klub lojalnosti',
      'Istorijska poseta',
      'Rezultati članova 4',
      'Komentari',
    ])
  })

  it('has for a member who ran his own day beside what is worth remembering, and no way to report', async () => {
    await afterTheRace(competitor)
    await findBox('Tvoj dan')

    expect(headings().slice(0, 4)).toEqual([
      'Ulazak u cilj',
      'Vredi zapamtiti',
      'Tvoj dan',
      'Vidimo se opet',
    ])
    expect(noBox('Trčao si ovde?')).toBe(true)
  })

  it('adds up the runs of this event and of no other', async () => {
    await afterTheRace()
    await findBox('Ulazak u cilj')

    /* 21.1 three times and 42.2; the other event and the other years have more points than all of these. */
    await waitFor(() => expect(tile(sr.home.kilometers)).toContain('105,50'))
    await waitFor(() => expect(tile(sr.home.points)).toContain('54,75'))
  })

  it('says no points in the row of an event the league does not score, and takes its runs from their own list', async () => {
    const event = anEvent(20, '2026-12-05', { kind: 'unscored', name: 'Van lige' })
    const race = aRace(20, event)

    await afterTheRace({
      event,
      events: [...EVENTS, event],
      races: [...RACES, race],
      unscored: [
        aResult(1, race, event, '000001', { points: 0, seconds: 7000 }),
        aResult(2, race, event, '000003', { points: 0, seconds: 6500 }),
      ],
    })
    await findBox('Ulazak u cilj')

    await waitFor(() => expect(tile(sr.home.kilometers)).toContain('42,20'))
    await waitFor(() => expect(tile(sr.home.points)).toContain('–'))
    expect(within(screen.getByRole('table', { name: 'Rezultati članova' })).getAllByText(sr.profile.noPoints)).toHaveLength(2)
  })
})

describe('on the days of the event itself', () => {
  it('has the table of what has come in, one run as well, and none of the boxes', async () => {
    await afterTheRace({ today: '2026-12-13', runs: RUNS.slice(0, 1) })

    expect(within(await screen.findByRole('table', { name: 'Rezultati članova' })).getAllByRole('row')).toHaveLength(2)
    expect(noBox('Ulazak u cilj')).toBe(true)
    expect(noBox('Ime000001 Petrović')).toBe(true)
  })

  it('says that there are none yet, and before the event nothing at all', async () => {
    await afterTheRace({ today: '2026-12-12', runs: [] })
    expect(await screen.findByText(sr.event.noResults)).toBeVisible()
    cleanup()

    await afterTheRace({ today: '2026-12-11', runs: [] })
    await findBox('Klub lojalnosti')
    expect(screen.queryByText(sr.event.noResults)).toBeNull()
  })
})

describe('what is worth remembering', () => {
  it('names everybody but the reader, whose own is said in his day', async () => {
    await afterTheRace(competitor)
    await findBox('Tvoj dan')

    const words = [...box('Vredi zapamtiti').querySelectorAll('li')].map(said)

    expect(words).toHaveLength(3)
    expect(words.join()).not.toContain('Ime000002')
    expect(said(box('Tvoj dan').querySelector('.my-day__said'))).toBe('1:40 brže nego ovde 2025.')
  })

  it('names him with the others where nobody is signed in', async () => {
    await afterTheRace()

    expect(await findBox('Vredi zapamtiti')).toHaveTextContent('Ime000002 Petrović1:40 brže nego ovde 2025.')
  })

  it.each([
    ['desk', 7],
    ['tablet', 6],
    ['phone', 6],
  ] as const)('beside his day on a %s opens with %i of nine, with the next running under his day', async (band, first) => {
    onA(band)
    await afterTheRace({
      ...competitor,
      runs: [...RUNS, ...Array.from({ length: 6 }, (_, at) => aResult(60 + at, HALF, EVENT, `0000${String(20 + at)}`))],
    })
    await findBox('Tvoj dan')

    expect(within(box('Vredi zapamtiti')).getAllByRole('listitem')).toHaveLength(first)
    expect(box('Tvoj dan').parentElement).toBe(box('Vidimo se opet').parentElement)
    expect(box('Tvoj dan').parentElement).toHaveClass('event-page__column')
  })

  it('has no column where the calendar has no next running', async () => {
    await afterTheRace({
      ...competitor,
      events: EVENTS.filter((one) => one !== NEXT),
      runs: [...RUNS, ...Array.from({ length: 6 }, (_, at) => aResult(60 + at, HALF, EVENT, `0000${String(20 + at)}`))],
    })
    await findBox('Tvoj dan')

    expect(noBox('Vidimo se opet')).toBe(true)
    expect(document.querySelector('.event-page__column')).toBeNull()
  })
})

describe('the reader’s own day', () => {
  it('is his time, his points and his race, and the way to say what he thought of it', async () => {
    await afterTheRace(competitor)

    const day = await findBox('Tvoj dan')

    expect(said(day.querySelector('.my-day__figures'))).toBe('1:40:00 15,25 bodova')
    expect(said(day.querySelector('.my-day__what'))).toContain('Bokeški polumaraton.')
    expect(within(day).getByRole('link', { name: sr.event.addComment })).toHaveAttribute('href', '/sr/kalendar/trka-10/ocena')
  })

  /* Owner, 27.12.2026: „Mislim da treba da piše 2.23 boda." The running of the year before and the other members
     carry points that take another form, so the word cannot be chosen by anybody else's number. */
  it.each([
    [2.23, 1.05, '2,23 boda'],
    [2.21, 2.23, '2,21 bod'],
    [1.05, 2.21, '1,05 bodova'],
    /* Written with a nought at the end, which the bare numbers 2.2 and 21 do not have. */
    [2.2, 2.23, '2,20 bodova'],
    [21, 2.21, '21,00 bodova'],
  ])('writes the noun by the two decimals of his own %f points', async (points, lastYear, written) => {
    await afterTheRace({
      ...competitor,
      earlier: EARLIER.map((one) => (one.id === 30 ? { ...one, points: lastYear } : one)),
      runs: RUNS.map((one) => (one.id === 22 ? { ...one, points } : one)),
    })

    const day = await findBox('Tvoj dan')

    expect(said(day.querySelector('.my-day__figures'))).toBe(`1:40:00 ${written}`)
  })

  it('lists every run of his on this race with the length each was, and none of anybody else’s', async () => {
    await afterTheRace(competitor)

    const years = within(await findBox('Tvoj dan')).getByRole('list', { name: 'Ti na ovoj trci kroz godine' })

    expect(within(years).getAllByRole('listitem').map((one) => [...one.children].map(said))).toEqual([
      ['2024.', 'Maraton', '3:36:40', '20,00'],
      ['2025.', 'Polumaraton', '1:41:40', '14,00'],
      ['2026.', 'Polumaraton', '1:40:00', '15,25'],
    ])
    expect(years.querySelectorAll('.my-day__now')).toHaveLength(1)
    expect(years.querySelector('.my-day__now')).toHaveTextContent('2026.')
  })

  it.each([
    ['half', { category: 'half', distanceKm: 21.1, name: 'Polumaraton' }, 'Prvi polumaraton ovde.'],
    ['marathon', { category: 'marathon', distanceKm: 42.2, name: 'Maraton' }, 'Prvi maraton ovde.'],
    ['another length', { category: 'short', distanceKm: 10, name: 'Desetka' }, 'Prvi put na ovoj dužini ovde.'],
  ] as const)('says of the first %s here that it is one, to a member who has been here on another length', async (_, of, words) => {
    const race = aRace(7, EVENT, of)
    const before = aRace(8, LAST_YEAR, { distanceKm: 5, category: 'short', name: 'Petica' })

    await afterTheRace({
      ...competitor,
      races: [race, before],
      runs: [aResult(1, race, EVENT, '000002', { points: 1 }), aResult(2, race, EVENT, '000001')],
      /* He has run a longer and a better one elsewhere, so it is no first of the league and no record. */
      earlier: [
        aResult(3, before, LAST_YEAR, '000002'),
        ...EARLIER.filter((one) => one.eventSlug === 'trka-12'),
        aResult(4, aRace(9, EVENT, { category: 'marathon', distanceKm: 42.2 }), anEvent(77, '2025-01-01'), '000002', { date: '2025-01-01' }),
      ],
    })

    const day = await findBox('Tvoj dan')

    expect(said(day.querySelector('.my-day__said'))).toBe(words)
    expect(within(day).getAllByRole('listitem').map((one) => said(one.children[1]))).toContain('5 km')
  })

  it.each([
    [1, 'sr', 'Prvi put na 1 sat ovde.'],
    [2, 'sr', 'Prvi put na 2 sata ovde.'],
    [6, 'sr', 'Prvi put na 6 sati ovde.'],
    [12, 'sr', 'Prvi put na 12 sati ovde.'],
    [24, 'sr', 'Prvi put na 24 sata ovde.'],
    [48, 'sr', 'Prvi put na 48 sati ovde.'],
    [1.5, 'sr', "Prvi put na 1 h 30' ovde."],
    [24, 'en', 'First time over 24 hours here.'],
  ] as const)('says of a race to a limit of %s hours that it is the first of that length (%s)', async (hours, locale, words) => {
    const race = aRace(7, EVENT, { kind: 'time', distanceKm: 0, limitSeconds: hours * 3600, name: 'Na vreme' })
    const before = aRace(8, LAST_YEAR, { kind: 'time', distanceKm: 0, limitSeconds: 180_000, name: 'Na vreme' })

    await afterTheRace({
      ...competitor,
      locale,
      races: [race, before],
      runs: [aResult(1, race, EVENT, '000002', { points: 1, distanceKm: 5 }), aResult(2, race, EVENT, '000001')],
      earlier: [
        aResult(3, before, LAST_YEAR, '000002', { distanceKm: 200 }),
        ...EARLIER.filter((one) => one.eventSlug === 'trka-12'),
      ],
    })

    const day = await findBox(locale === 'sr' ? sr.event.after.day.title : en.event.after.day.title)

    expect(said(day.querySelector('.my-day__said'))).toBe(words)
  })

  it('says a record and not the first half here, where it is both', async () => {
    await afterTheRace({
      as: 'competitor',
      me: '000001',
      runs: [aResult(21, HALF, EVENT, '000001', { seconds: 4800, points: 18.5 }), ...RUNS.slice(1)],
    })

    expect(said((await findBox('Tvoj dan')).querySelector('.my-day__said'))).toBe('Lični rekord, 1:40 brži od prethodnog')
  })

  it('compares no time with a time of another length, and says a free race by its word', async () => {
    const free = aRace(7, EVENT, { kind: 'free', distanceKm: 0, category: undefined, name: 'Slobodna' })
    const before = aRace(8, LAST_YEAR, { kind: 'free', distanceKm: 0, name: 'Slobodna' })

    await afterTheRace({
      ...competitor,
      races: [free, before],
      runs: [aResult(1, free, EVENT, '000002', { points: 1 }), aResult(2, free, EVENT, '000001')],
      earlier: [aResult(3, before, LAST_YEAR, '000002', { seconds: 9000 }), ...EARLIER.filter((one) => one.eventSlug === 'trka-12')],
    })

    const day = await findBox('Tvoj dan')

    expect(said(day.querySelector('.my-day__said'))).toBe('Drugi put ovde')
    expect(within(day).getAllByRole('listitem').map((one) => said(one.children[1]))).toEqual(['slobodno', 'slobodno'])
  })

  it('has no list where this is his first run here, and no points where the league gives none', async () => {
    const event = anEvent(20, '2026-12-05', { kind: 'unscored', name: 'Van lige' })
    const race = aRace(20, event)

    await afterTheRace({
      ...competitor,
      event,
      events: [event],
      races: [race],
      earlier: [],
      unscored: [aResult(1, race, event, '000001', { points: 0 }), aResult(2, race, event, '000002', { points: 0 })],
    })

    const day = await findBox('Tvoj dan')

    expect(within(day).queryByRole('list')).toBeNull()
    expect(said(day.querySelector('.my-day__points'))).toBe(`–${sr.profile.noPoints}`)
  })
})

describe('the races a member has no result on yet, where he has one already', () => {
  const THIRD = aRace(7, EVENT, { name: 'Desetka', distanceKm: 10, category: 'short' })
  const ways = (day: HTMLElement) => within(day).queryAllByRole('link', { name: /^Unesi rezultat/ })

  it('are offered in his day, the one that is left by its name and never the one he ran', async () => {
    await afterTheRace(competitor)

    const way = await within(await findBox('Tvoj dan')).findByRole('link', { name: /^Unesi rezultat/ })

    expect(way).toHaveAccessibleName('Unesi rezultat: Bokeški maraton 2026. (42,2 km)')
    expect(way).toHaveAttribute('href', '/sr/kalendar/trka-10/prijava?trka=2')
    expect(way).toHaveClass('button--secondary')
  })

  it('are a list where several are left, and it has not his own', async () => {
    const user = setupUser()

    await afterTheRace({ as: 'competitor', me: '000003', races: [...RACES, THIRD] })

    const day = await findBox('Tvoj dan')

    await user.click(await within(day).findByRole('button', { name: 'Unesi rezultat' }))
    expect(ways(day).map((one) => one.getAttribute('href'))).toEqual([
      '/sr/kalendar/trka-10/prijava?trka=1',
      '/sr/kalendar/trka-10/prijava?trka=7',
    ])
  })

  it('are offered beside the only run as well', async () => {
    await afterTheRace({ ...competitor, runs: RUNS.filter((run) => run.memberNumber === '000002') })

    expect(await within(await findBox('Tvoj dan')).findByRole('link', { name: 'Unesi rezultat: Bokeški maraton 2026. (42,2 km)' })).toBeVisible()
  })

  it.each([
    ['who ran every race of the event', { ...competitor, races: RACES.filter((one) => one !== FULL), runs: RUNS.filter((run) => run.raceId === 1) }],
    ['whom no season is open for', { ...competitor, answers: closedFor('000002') }],
    ['who enters results for others', { as: 'superadmin', me: '000002' }],
  ] as const)('are not offered in the day of one %s', async (_, reader) => {
    const server = await afterTheRace({ ...reader })
    const day = await findBox('Tvoj dan')

    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })
    expect(ways(day)).toEqual([])
    expect(within(day).queryByRole('button', { name: 'Unesi rezultat' })).toBeNull()
  })
})

describe('the way to report a result', () => {
  const reader = { as: 'competitor', me: '000003', runs: RUNS.filter((one) => one.memberNumber !== '000003') } as const

  it('asks a member who has none here and leads him to the form of a race he chooses', async () => {
    const user = setupUser()

    await afterTheRace(reader)

    const ask = await findBox('Trčao si ovde?')

    expect(ask).toHaveTextContent('Upiši svoje vreme i pridruži se ostalima na ovoj strani. Bodovi se računaju sami.')
    expect(within(ask).queryByRole('link')).toBeNull()

    const open = within(ask).getByRole('button', { name: 'Unesi rezultat' })

    expect(open).toHaveAttribute('aria-expanded', 'false')
    await user.click(open)
    expect(open).toHaveAttribute('aria-expanded', 'true')
    /* The longest first, the order of the races everywhere. */
    expect(within(ask).getAllByRole('link').map((one) => one.getAttribute('href'))).toEqual([
      '/sr/kalendar/trka-10/prijava?trka=2',
      '/sr/kalendar/trka-10/prijava?trka=1',
    ])
    expect(within(ask).getAllByRole('link')[0]).toHaveAccessibleName(/^Unesi rezultat.*maraton/i)
  })

  it('leads straight to the form where the event had one race', async () => {
    await afterTheRace({ ...reader, races: RACES.filter((one) => one !== FULL) })

    expect(within(await findBox('Trčao si ovde?')).getByRole('link', { name: 'Unesi rezultat' })).toHaveAttribute(
      'href',
      '/sr/kalendar/trka-10/prijava?trka=1',
    )
  })

  it('tells him he may be the first where nobody has one, over the races, and says it once', async () => {
    await afterTheRace({ ...reader, runs: [] })

    expect(await findBox('Trčao si ovde?')).toHaveTextContent('Još niko nije upisao rezultat, pa možeš da budeš prvi.')
    expect(screen.getByRole('region', { name: 'Trke' })).toBeInTheDocument()
    expect(noBox('Ulazak u cilj')).toBe(true)
    expect(noBox('Zbir svih naših članova')).toBe(true)
    expect(screen.queryByText(sr.event.noResults)).toBeNull()
    expect(screen.queryByRole('table', { name: 'Rezultati članova' })).toBeNull()
  })

  it.each([
    ['a woman', 'F', 'M', 'Trčala si ovde?', 'pa možeš da budeš prva.'],
    ['a man', 'M', 'F', 'Trčao si ovde?', 'pa možeš da budeš prvi.'],
  ] as const)('asks %s in the words for him or her, whatever the others on the list are', async (_, hers, others, title, first) => {
    await afterTheRace({
      ...reader,
      runs: [],
      people: [listed('000001', { gender: others }), listed('000002', { gender: others }), listed('000003', { gender: hers })],
    })

    const ask = await findBox(title)

    expect(ask).toHaveTextContent(`Još niko nije upisao rezultat, ${first}`)
  })

  it('asks a reader the list does not carry as it asked everybody', async () => {
    await afterTheRace({ ...reader, runs: [], people: [listed('000001', { gender: 'F' }), listed('000002', { gender: 'F' })] })

    expect(await findBox('Trčao si ovde?')).toHaveTextContent('pa možeš da budeš prvi.')
  })

  it('asks a woman in English as it asks anybody', async () => {
    await afterTheRace({ ...reader, locale: 'en', runs: [], people: [listed('000003', { gender: 'F' })] })

    expect(await findBox(en.event.after.entry.ask)).toHaveTextContent(en.event.after.entry.first)
  })

  it('promises no points for an event the league does not score', async () => {
    const event = { ...EVENT, kind: 'unscored' } as const

    await afterTheRace({ ...reader, event, events: [event], runs: [] })

    expect(await findBox('Trčao si ovde?')).not.toHaveTextContent('Bodovi')
  })

  it.each([
    ['a visitor', { as: 'visitor', me: null }],
    ['a member no season is open for', { as: 'competitor', me: '000003' }],
  ] as const)('is not there for %s, who is told that there are no results', async (_, who) => {
    await afterTheRace({
      ...who,
      runs: [],
      answers: who.me === null ? undefined : closedFor(who.me),
    })

    expect(await screen.findByText(sr.event.noResults)).toBeVisible()
    expect(noBox('Trčao si ovde?')).toBe(true)
  })

  it('is not there before any race of it has been entered', async () => {
    await afterTheRace({ ...reader, runs: [], races: RACES.filter((one) => one.eventId !== EVENT.id) })
    await findBox('Klub lojalnosti')

    expect(noBox('Trčao si ovde?')).toBe(true)
  })

  it('is the entry for others for whoever checks results, who is told when there are none', async () => {
    await afterTheRace({ as: 'superadmin', me: null, runs: [], races: RACES.filter((one) => one !== FULL) })

    const entry = await findBox('Rezultati članova')

    expect(entry).toHaveTextContent(`${sr.event.noResults} Upiši rezultat u ime člana koji ga još nije poslao.`)
    expect(within(entry).getByRole('link', { name: 'Unesi rezultat' })).toHaveAttribute(
      'href',
      '/sr/kalendar/trka-10/rezultati?trka=1',
    )
  })

  it('stands over the table for one who ran here himself, because his day has taken the box', async () => {
    const user = setupUser()

    await afterTheRace({ as: 'superadmin', me: '000002' })
    await findBox('Tvoj dan')

    const table = await screen.findByRole('region', { name: /^Rezultati članova/ })

    await user.click(within(table).getByRole('button', { name: 'Unesi rezultat' }))
    expect(within(table).getAllByRole('link', { name: /^Unesi rezultat/ })[0]).toHaveAttribute(
      'href',
      '/sr/kalendar/trka-10/rezultati?trka=2',
    )
  })
})

describe('the only run of the day', () => {
  const one = (memberNumber: string) => ({ runs: RUNS.filter((run) => run.memberNumber === memberNumber) })

  it('has a box of its own with the total, and no table, no list and no second telling', async () => {
    await afterTheRace(one('000002'))
    await findBox('Ime000002 Petrović')

    expect(headings()).toEqual([
      'Ime000002 Petrović',
      'Ulazak u cilj',
      'Vidimo se opet',
      'Klub lojalnosti',
      'Istorijska poseta',
      'Komentari',
    ])
    expect(said(box('Ime000002 Petrović').querySelector('.my-day__what'))).toBe('Bokeški polumaraton. 1:40 brže nego ovde 2025.')
    const total = within(box('Ime000002 Petrović')).getByRole('region', { name: 'Zbir svih naših članova' })

    await waitFor(() => expect(total).toHaveTextContent('15,25'))
    expect(within(box('Ime000002 Petrović')).queryByRole('link', { name: sr.event.addComment })).toBeNull()
    expect(within(box('Ime000002 Petrović')).queryByRole('button')).toBeNull()
    expect(screen.queryByText(sr.event.noResults)).toBeNull()
  })

  it('is his day where it is the reader’s, with the way to rate it, to change it and to take it back', async () => {
    const server = await afterTheRace({ ...competitor, ...one('000002') })
    const day = await findBox('Tvoj dan')

    expect(day).toHaveClass('only-run')
    expect(day.querySelector('.ran-face--me')).not.toBeNull()
    expect(within(day).getByRole('link', { name: sr.event.addComment })).toHaveAttribute('href', '/sr/kalendar/trka-10/ocena')
    expect(await within(day).findByRole('link', { name: 'Izmeni rezultat: Ime000002 Petrović' })).toHaveAttribute(
      'href',
      '/sr/rezultat/novi?ispravka=22',
    )
    expect(within(day).getByRole('button', { name: 'Obriši: Ime000002 Petrović' })).toBeVisible()

    /* He is not asked for a second one, once the server has said that his season is open for a report. */
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })
    expect(noBox('Trčao si ovde?')).toBe(true)
  })

  it.each([
    ['a correction of it waits', () => new Response(JSON.stringify([{ state: 'waiting', amendsResultId: 22 }])), 0],
    ['a correction of another run waits', () => new Response(JSON.stringify([{ state: 'waiting', amendsResultId: 21 }])), 1],
    ['what he sent cannot be read', () => new Response(null, { status: 500 }), 0],
  ])('offers its pencil by what waits, the x either way: %s', async (_, sent, pencils) => {
    const server = await afterTheRace({
      ...competitor,
      ...one('000002'),
      answers: (path) => (path === '/api/me/result-submissions' ? sent() : null),
    })
    const day = await findBox('Tvoj dan')

    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me/result-submissions'))
    await act(async () => {
      await loadResource('me/result-submissions').catch(() => null)
    })
    expect(within(day).queryAllByRole('link', { name: /^Izmeni rezultat/ })).toHaveLength(pencils)
    expect(within(day).getByRole('button', { name: 'Obriši: Ime000002 Petrović' })).toBeVisible()
  })

  it('of somebody with no number is a member it cannot name', async () => {
    await afterTheRace({ runs: [aResult(1, HALF, EVENT, null)], earlier: [...EARLIER, aResult(70, must(RACES[2], 'a half'), LAST_YEAR, null, { seconds: 9000 })] })

    const nobody = await findBox('Član lige')

    /* Another run with no number is not known to be his, so nothing is said of what this one was to him. */
    expect(said(nobody.querySelector('.my-day__what'))).toBe('Bokeški polumaraton')
  })

  /* 000001 ran the marathon here in 2024 and the reader has never been: the years behind the words are the runner's. */
  it('of another member is told by his own years here, not by the reader’s', async () => {
    await afterTheRace({ as: 'competitor', me: '000003', ...one('000001') })

    expect(said((await findBox('Ime000001 Petrović')).querySelector('.my-day__what'))).toBe(
      'Bokeški polumaraton. Prvi polumaraton ovde.',
    )
  })

  it('stands beside the way to report for a member who has none', async () => {
    await afterTheRace({ as: 'competitor', me: '000003', ...one('000001') })

    expect(await findBox('Trčao si ovde?')).toHaveTextContent('pridruži se ostalima')
    expect(await findBox('Ime000001 Petrović')).toBeVisible()
  })
})

describe('the next running', () => {
  it('is the first one still ahead, with its place and the days left to it', async () => {
    await afterTheRace({ events: [...EVENTS, anEvent(13, '2028-12-09', { copiedFrom: 11, name: 'Još jedna' })] })

    const again = await findBox('Vidimo se opet')

    expect(within(again).getByRole('link', { name: 'Bokeški maraton 2027' })).toHaveAttribute('href', '/sr/kalendar/trka-11')
    expect(said(again.querySelector('.again__place'))).toBe('11. decembra 2027., Kotor · subota')
    expect(said(again.querySelector('.again__count'))).toBe('350 dana do starta')
  })

  it.each([
    ['sr', '2027-12-10', '1 dan do starta'],
    ['sr', '2027-12-08', '3 dana do starta'],
    ['en', '2027-12-10', '1 day to the start'],
    ['en', '2027-12-08', '3 days to the start'],
  ] as const)('in %s on %s says %s', async (locale, today, words) => {
    await afterTheRace({ locale, today })

    const again = await findBox((locale === 'sr' ? sr : en).event.after.again.title)

    expect(said(again.querySelector('.again__count'))).toBe(words)
  })

  it('says both days of a running of two, in words for a reader who cannot see the leaf', async () => {
    await afterTheRace({ races: [...RACES, aRace(66, NEXT, { date: '2027-12-12' })] })

    expect(said((await findBox('Vidimo se opet')).querySelector('.again__place'))).toBe(
      '11. decembra 2027. i 12. decembra 2027., Kotor · subota i nedelja',
    )
  })

  it('is not the event of the page nor a running that has passed, read off the page of last year', async () => {
    await afterTheRace({ event: LAST_YEAR })

    expect(within(await findBox('Vidimo se opet')).getByRole('link')).toHaveTextContent('Bokeški maraton 2027')
  })

  it('is no box on the day it is run', async () => {
    await afterTheRace({ today: NEXT.date })
    await findBox('Klub lojalnosti')

    expect(noBox('Vidimo se opet')).toBe(true)
  })
})

describe('the runnings before', () => {
  it('are said to be unreadable where they are, with the rest of the page whole, and are read again', async () => {
    const user = setupUser()
    let broken = true

    await afterTheRace({
      ...competitor,
      answers: (path) => (path.endsWith('/editions') && broken ? answeredWith(500) : null),
    })
    await findBox('Tvoj dan')

    expect(await screen.findByText(sr.event.after.unreadable)).toBeVisible()
    expect(screen.getAllByText(sr.event.after.unreadable)).toHaveLength(1)
    expect(noBox('Klub lojalnosti')).toBe(true)
    expect(noBox('Vidimo se opet')).toBe(true)
    /* Nothing that would need them is said, and his other years are not made up. */
    expect(within(box('Tvoj dan')).queryByRole('list')).toBeNull()
    expect(box('Tvoj dan').querySelector('.my-day__said')).toBeNull()
    expect(screen.queryByText(/put ovde/)).toBeNull()

    broken = false
    await user.click(screen.getByRole('button', { name: new RegExp(sr.event.after.visits.title) }))
    expect(await findBox('Klub lojalnosti')).toBeVisible()
  })

  it.each(['pair', 'under'] as const)('stand in the %s of the page by how many there are', async (place) => {
    onA('desk')
    const years = place === 'pair' ? 4 : 7
    const events = Array.from({ length: years }, (_, at) =>
      anEvent(100 + at, `${String(2015 + at)}-12-12`, { copiedFrom: at === 0 ? null : 99 + at }),
    )
    const races = events.map((one, at) => aRace(100 + at, one))

    await afterTheRace({
      event: { ...EVENT, copiedFrom: 99 + years },
      events: [...events, { ...EVENT, copiedFrom: 99 + years }],
      races: [...races, HALF, FULL],
      earlier: races.map((race, at) => aResult(200 + at, race, must(events[at], 'an event'), '000001')),
    })

    const club = await findBox('Klub lojalnosti')

    expect(club.closest('.event-page__pair') !== null).toBe(place === 'pair')
  })

  it('stand before the race too, with who is going, and leave the page whole when they cannot be read', async () => {
    const ahead = { today: '2027-11-01', event: NEXT, ...competitor, going: [{ memberNumber: '000001', raceId: 6 }] }

    await afterTheRace(ahead)

    const club = await findBox('Klub lojalnosti')

    await waitFor(() => expect(within(club).getByText('Ide')).toBeInTheDocument())
    expect(within(club).getByText('ide').closest('tr')).toHaveTextContent('Ime000001')
    expect(within(club).getAllByRole('columnheader').at(-1)).toHaveTextContent('2027')
  })

  it('have no such column for a visitor, who is not told who is going, nor where nobody is', async () => {
    await afterTheRace({ today: '2027-11-01', event: NEXT, going: [{ memberNumber: '000001', raceId: 6 }] })

    const club = await findBox('Klub lojalnosti')

    expect(within(club).queryByText('Ide')).toBeNull()
    expect(within(club).getAllByRole('columnheader').at(-1)).toHaveTextContent('2026')
  })

  it('before the race count nobody who goes to another event', async () => {
    await afterTheRace({ today: '2027-11-01', event: NEXT, ...competitor, going: [{ memberNumber: '000001', raceId: 1 }] })
    await findBox('Klub lojalnosti')

    expect(within(box('Klub lojalnosti')).queryByText('Ide')).toBeNull()
  })

  it('that cannot be read before the race are said so once', async () => {
    await afterTheRace({
      today: '2027-11-01',
      event: NEXT,
      answers: (path) => (path.endsWith('/editions') ? answeredWith(500) : null),
    })

    expect(await screen.findByText(sr.event.after.unreadable)).toBeVisible()
    expect(screen.getAllByText(sr.event.after.unreadable)).toHaveLength(1)
  })
})

describe('a run taken away', () => {
  it.each([
    ['from the rows of the table', RUNS],
    ['from the box of the only run', RUNS.filter((run) => run.memberNumber === '000002').slice(0, 1)],
  ])('brings what is said of it into sight, and nothing before it is said: %s', async (_from, runs) => {
    const user = setupUser()
    const seen: [string, unknown][] = []
    const before = Element.prototype.scrollIntoView

    Element.prototype.scrollIntoView = function (this: Element, how?: boolean | ScrollIntoViewOptions) {
      seen.push([this.textContent ?? '', how])
    }

    try {
      await afterTheRace({ ...competitor, runs, answers: (_, init) => (init?.method === 'DELETE' ? did() : null) })
      await findBox('Tvoj dan')
      expect(seen.filter(([words]) => words === '' || words === sr.results.deleted)).toEqual([])
      await press(user, 'Ime000002 Petrović')
      await screen.findByText(sr.results.deleted)

      expect(seen.filter(([words]) => words === '' || words === sr.results.deleted)).toEqual([
        [sr.results.deleted, { block: 'nearest' }],
      ])
    } finally {
      Element.prototype.scrollIntoView = before
    }
  }, SLOW)

  it('is not said of the deletion on the page of another event the reader goes to', async () => {
    const user = setupUser()
    const server = await afterTheRace({ ...competitor, answers: (_, init) => (init?.method === 'DELETE' ? did() : null) })

    await findBox('Tvoj dan')
    await press(user, 'Ime000002 Petrović')
    await screen.findByText(sr.results.deleted)
    await act(() => server.router.navigate(`/sr/kalendar/${LAST_YEAR.slug}`))
    await screen.findByRole('heading', { level: 1, name: LAST_YEAR.name })
    await findBox('Ulazak u cilj')

    expect(screen.queryByText(sr.results.deleted)).toBeNull()
  }, SLOW)


  const press = async (user: ReturnType<typeof setupUser>, name: string) => {
    await user.click(await screen.findByRole('button', { name: `Obriši: ${name}` }))
    await sayYes(user, sr.results.deleteAsk)
  }
  /** Whether what is said of the deletion stands before the box of the finish, which is at the top of the page. */
  const saidAtTheTop = async () => {
    const words = await screen.findAllByText(sr.results.deleted)

    expect(words).toHaveLength(1)

    return Boolean(must(words[0], 'the words').compareDocumentPosition(box('Ulazak u cilj')) & Node.DOCUMENT_POSITION_FOLLOWING)
  }

  it('from the box of the only run is said where that box stood', async () => {
    const user = setupUser()

    await afterTheRace({
      ...competitor,
      runs: [...RUNS.filter((run) => run.memberNumber === '000002'), ...RUNS.filter((run) => run.memberNumber !== '000002')].slice(0, 1),
      answers: (_, init) => (init?.method === 'DELETE' ? did() : null),
    })
    await findBox('Tvoj dan')
    /* The box of the finish goes with the run, so the place is asked against what stays. */
    await press(user, 'Ime000002 Petrović')

    const words = await screen.findAllByText(sr.results.deleted)
    const again = box('Vidimo se opet')

    expect(words).toHaveLength(1)
    expect(must(words[0], 'the words').compareDocumentPosition(again) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }, SLOW)

  it('from the rows of the table is said at the table and not at the top', async () => {
    const user = setupUser()

    await afterTheRace({ as: 'superadmin', answers: (_, init) => (init?.method === 'DELETE' ? did() : null) })
    await press(user, 'Ime000003 Petrović')

    expect(await saidAtTheTop()).toBe(false)
  }, SLOW)

  /* The second deletion is said in the words of the first, and is brought into sight as that one was (review of PR
     1043). */
  it('brings what is said of the next deletion into sight as well', async () => {
    const user = setupUser()
    const seen: string[] = []
    const before = Element.prototype.scrollIntoView

    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.textContent ?? '')
    }

    try {
      await afterTheRace({ as: 'superadmin', answers: (_, init) => (init?.method === 'DELETE' ? did() : null) })
      await press(user, 'Ime000003 Petrović')
      await screen.findByText(sr.results.deleted)
      await waitFor(() => expect(seen.filter((words) => words === sr.results.deleted)).toHaveLength(1))
      await press(user, 'Ime000002 Petrović')
      await waitFor(() => expect(seen.filter((words) => words === sr.results.deleted)).toHaveLength(2))
    } finally {
      Element.prototype.scrollIntoView = before
    }
  }, SLOW)

  it('by its member leaves the page, the total and the club, and he may report again', async () => {
    const user = setupUser()
    const sent: string[] = []

    await afterTheRace({
      ...competitor,
      answers: (path, init) => (init?.method === 'DELETE' ? (sent.push(path), did()) : null),
    })
    await findBox('Tvoj dan')
    await press(user, 'Ime000002 Petrović')

    expect(await screen.findByText(sr.results.deleted)).toBeVisible()
    expect(sent).toEqual(['/api/results/22'])
    expect(noBox('Tvoj dan')).toBe(true)
    await waitFor(() => expect(tile(sr.home.points)).toContain('39,50'))
    expect(within(screen.getByRole('table', { name: 'Rezultati članova' })).queryByText('Ime000002 Petrović')).toBeNull()
    expect(await findBox('Trčao si ovde?')).toBeVisible()
  }, SLOW)

  it('by whoever checks results goes through its race, and its sentence outlives the last run of the page', async () => {
    const user = setupUser()
    const sent: string[] = []

    await afterTheRace({
      as: 'superadmin',
      runs: RUNS.slice(2, 3),
      answers: (path, init) => (init?.method === 'DELETE' ? (sent.push(path), did()) : null),
    })
    await findBox('Ime000003 Petrović')
    await press(user, 'Ime000003 Petrović')

    expect(await screen.findByText(sr.results.deleted)).toBeVisible()
    expect(sent).toEqual(['/api/races/2/results/23'])
    expect(noBox('Ime000003 Petrović')).toBe(true)
    expect(noBox('Ulazak u cilj')).toBe(true)
  }, SLOW)

  it('and refused is said beside that run alone, and goes with the question', async () => {
    const user = setupUser()

    await afterTheRace({
      as: 'superadmin',
      answers: (_, init) => (init?.method === 'DELETE' ? refused('hisSubmissionWaits', 409) : null),
    })
    await press(user, 'Ime000003 Petrović')

    const words = await screen.findAllByText(sr.leagueResults.refused.hisSubmissionWaits)

    expect(words.map((one) => said(one.closest('tr'))).join()).toMatch(/^[^,]*Ime000003 Petrović/)
    expect(words).toHaveLength(1)
    expect(screen.queryByText(sr.results.deleted)).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Obriši: Ime000003 Petrović' }))
    await user.click(await screen.findByRole('button', { name: 'Odustani' }))
    expect(screen.queryByText(sr.leagueResults.refused.hisSubmissionWaits)).toBeNull()
  }, SLOW)

  it('that the server no longer has is read again, and is gone from the page', async () => {
    const user = setupUser()
    let gone = false

    await afterTheRace({
      ...competitor,
      answers: (path, init) => {
        if (init?.method === 'DELETE') {
          gone = true

          return answeredWith(404)
        }

        return path === '/api/results' && gone
          ? new Response(JSON.stringify([...EARLIER, ...RUNS.filter((one) => one.id !== 22)]), { status: 200 })
          : null
      },
    })
    await findBox('Tvoj dan')
    await press(user, 'Ime000002 Petrović')

    await waitFor(() => expect(noBox('Tvoj dan')).toBe(true))
    await waitFor(() => expect(tile(sr.home.points)).toContain('39,50'))
  }, SLOW)
})

describe('whom the box of the entry is offered to, by the season of the race', () => {
  /* The server's rule (`ResultWriteApi`, `theRaceIsOutsideTheSeason`; PDL P9, owner, 19. and 20.10.2026): a member reports
     a run of an open season alone. Whoever checks results enters any year (21.10.2026). The event is of 2026. */
  const reader = { me: '000003', runs: [], races: RACES.filter((one) => one !== FULL) }
  const mine = 'Trčao si ovde?'
  const league = 'Rezultati članova'

  it.each([
    ['a member, its year open', { as: 'competitor', seasons: [2026] }, mine],
    ['a member, the year after it alone open', { as: 'competitor', seasons: [2027] }, null],
    ['a member, no season open', { as: 'competitor', seasons: [] }, null],
    ['a moderator with no right to results, its year open', { as: 'moderator', moderator: moderatorWith([]), seasons: [2026] }, mine],
    ['a moderator with no right to results, its year closed', { as: 'moderator', moderator: moderatorWith([]), seasons: [2027] }, null],
    ['a moderator with the right, its year closed', { as: 'moderator', moderator: moderatorWith(['entity:events']), seasons: [2027] }, league],
    ['the superadmin, its year closed', { as: 'superadmin', seasons: [2027] }, league],
  ] as const)('%s', async (_who, how, offered) => {
    const server = await afterTheRace({ ...reader, ...how })
    await findBox('Klub lojalnosti')
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect([noBox(mine), noBox(league)]).toEqual([offered !== mine, offered !== league])
    /* And where nothing is offered, the page still says that there are no results yet. */
    if (offered === null) {
      expect(screen.getByText(sr.event.noResults)).toBeVisible()
    }
  })

  /* The server takes a result from a member whose fee stands and from nobody else (`ResultWriteApi`, `activeMember`;
     owner, 10. and 11.10.2026). Whoever checks results enters for others whatever his own fee is. */
  it.each([
    ['a member whose fee stands', 'competitor', true, [], mine],
    ['a member whose fee has lapsed', 'competitor', false, [], null],
    ['a moderator with no right to results, his fee standing', 'moderator', true, [], mine],
    ['a moderator with no right to results, his fee lapsed', 'moderator', false, [], null],
    ['a moderator with the right, his fee standing', 'moderator', true, ['entity:events'], league],
    ['a moderator with the right, his fee lapsed', 'moderator', false, ['entity:events'], league],
    ['the superadmin, his fee standing', 'superadmin', true, [], league],
    ['the superadmin, his fee lapsed', 'superadmin', false, [], league],
  ] as const)('%s', async (_who, as, active, rights, offered) => {
    const server = await afterTheRace({
      ...reader,
      as,
      moderator: as === 'moderator' ? moderatorWith([...rights]) : undefined,
      answers: feeOf(as, active, rights),
    })
    await findBox('Klub lojalnosti')
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect([noBox(mine), noBox(league)]).toEqual([offered !== mine, offered !== league])
    /* The sentence that calls for the first entry stands with the box of one's own alone. */
    expect(screen.queryByText(sr.event.noResults) !== null).toBe(offered === null)
  })

  it('offers a member with a result here no other race once his fee has lapsed, and offers it while it stands', async () => {
    const waysInDay = async (active: boolean) => {
      const server = await afterTheRace({ ...competitor, me: '000003', runs: RUNS, answers: feeOf('competitor', active) })
      const day = await findBox('Tvoj dan')

      await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
      await act(async () => {
        await new Promise((later) => {
          setTimeout(later, 50)
        })
      })

      const ways = within(day).queryAllByRole('link', { name: /^Unesi rezultat/ }).length

      /* Given back before the next opening stands its own in front, so that the two are never stacked. */
      server.stop()

      return ways
    }

    expect(await waysInDay(true)).toBeGreaterThan(0)
    cleanup()
    clearResourceCache()
    expect(await waysInDay(false)).toBe(0)
  })

  /* „IZMENI” AND „OBRIŠI” ON A RUN OF HIS OWN, by the same fact and from the same source: the server takes neither from a
     member whose fee has lapsed (`ResultWriteApi`, `change` and `remove`), and both stay with whoever checks results. */
  it.each([
    ['a member whose fee stands', 'competitor', true, [], 'his'],
    ['a member whose fee has lapsed', 'competitor', false, [], 'none'],
    ['a moderator with no right to results, his fee standing', 'moderator', true, [], 'his'],
    ['a moderator with no right to results, his fee lapsed', 'moderator', false, [], 'none'],
    ['a moderator with the right, his fee lapsed', 'moderator', false, ['entity:events'], 'all'],
    ['the superadmin, his fee lapsed', 'superadmin', false, [], 'all'],
  ] as const)('who may change and delete a run here: %s', async (_who, as, active, rights, offered) => {
    onA('desk')
    const server = await afterTheRace({
      ...competitor,
      me: '000003',
      as,
      moderator: as === 'moderator' ? moderatorWith([...rights]) : undefined,
      answers: feeOf(as, active, rights),
    })
    await findBox('Klub lojalnosti')
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    const table = within(screen.getByRole('table', { name: 'Rezultati članova' }))
    const deletes = table.queryAllByRole('button', { name: /^Obriši: / }).map((one) => one.getAttribute('aria-label') ?? one.textContent)
    const changes = [...table.queryAllByRole('link', { name: /^Izmeni/ }), ...table.queryAllByRole('button', { name: /^Izmeni/ })]
    const rows = table.getAllByRole('row').length - 1
    const count = offered === 'all' ? rows : offered === 'his' ? 1 : 0

    expect(rows).toBeGreaterThan(1)
    expect([deletes.length, changes.length]).toEqual([count, count])
    if (offered === 'his') {
      expect(deletes.join()).toContain('Ime000003')
    }
    expect(table.queryByRole('columnheader', { name: sr.event.options }) === null).toBe(offered === 'none')
  }, SLOW)

  it.each([
    ['stands', true, 1],
    ['has lapsed', false, 0],
  ])('draws in the box of the only run what a member may do with it, where his fee %s', async (_fee, active, count) => {
    const server = await afterTheRace({
      ...competitor,
      me: '000003',
      runs: RUNS.filter((run) => run.memberNumber === '000003').slice(0, 1),
      answers: feeOf('competitor', active),
    })
    const day = await findBox('Tvoj dan')

    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect([
      within(day).queryAllByRole('button', { name: /^Obriši: / }).length,
      within(day).queryAllByRole('link', { name: /^Izmeni/ }).length,
    ]).toEqual([count, count])
  }, SLOW)

  /* A rating is taken from a member whose fee stands and from nobody else (`CommentWriteApi`, `activeMember`), whatever
     else he is. The way in stands in his day, or in the box of the only run. */
  it.each([
    ['a member whose fee stands', 'competitor', true, [], 1],
    ['a member whose fee has lapsed', 'competitor', false, [], 0],
    ['a moderator with the right, his fee standing', 'moderator', true, ['entity:events'], 1],
    ['a moderator with the right, his fee lapsed', 'moderator', false, ['entity:events'], 0],
    ['the superadmin, his fee lapsed', 'superadmin', false, [], 0],
  ] as const)('who is offered to rate the event: %s', async (_who, as, active, rights, count) => {
    for (const runs of [RUNS, RUNS.filter((run) => run.memberNumber === '000003').slice(0, 1)]) {
      const server = await afterTheRace({
        ...competitor,
        me: '000003',
        as,
        moderator: as === 'moderator' ? moderatorWith([...rights]) : undefined,
        runs,
        answers: feeOf(as, active, rights),
      })
      const day = await findBox('Tvoj dan')

      await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
      await act(async () => {
        await new Promise((later) => {
          setTimeout(later, 50)
        })
      })

      expect(screen.queryAllByRole('link', { name: sr.event.addComment })).toHaveLength(count)
      expect(within(day).queryAllByRole('link', { name: sr.event.addComment })).toHaveLength(count)

      server.stop()
      cleanup()
      clearResourceCache()
    }
  }, SLOW)

  /* On the days of the event the way in stands beside its name (`EventActions.tsx`), and asks the same. */
  it.each([
    ['a member whose fee stands', 'competitor', true, 1],
    ['a member whose fee has lapsed', 'competitor', false, 0],
    ['a moderator with the right, his fee lapsed', 'moderator', false, 0],
    ['the superadmin, his fee lapsed', 'superadmin', false, 0],
  ] as const)('who is offered to rate it beside its name on its own day: %s', async (_who, as, active, count) => {
    const rights = as === 'moderator' ? ['entity:events'] : []
    const server = await afterTheRace({
      ...competitor,
      me: '000003',
      as,
      moderator: as === 'moderator' ? moderatorWith([...rights]) : undefined,
      today: EVENT.date,
      answers: feeOf(as, active, rights),
    })

    await screen.findByRole('heading', { level: 1, name: EVENT.name })
    await screen.findByRole('table', { name: 'Rezultati članova' })
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect(noBox('Tvoj dan')).toBe(true)
    expect(screen.queryAllByRole('link', { name: sr.event.addComment })).toHaveLength(count)
  }, SLOW)

  /* THE COLUMN OF THE OPTIONS STANDS WHERE A ROW THAT IS DRAWN HAS SOMETHING IN IT (review of PR 1047). */
  it('draws no column of options to a member who has no run here', async () => {
    onA('desk')
    const server = await afterTheRace({ ...competitor, me: '000003', runs: RUNS.filter((run) => run.memberNumber !== '000003'), answers: feeOf('competitor', true) })

    await findBox('Klub lojalnosti')
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    const table = within(screen.getByRole('table', { name: 'Rezultati članova' }))

    expect(table.getAllByRole('row').length).toBeGreaterThan(1)
    expect(table.queryByRole('columnheader', { name: sr.event.options })).toBeNull()
  }, SLOW)

  /* And the rows are those of the race that is chosen: his row under the twelfth of the whole table is the first of his. */
  it('draws the column of options once the race he ran is chosen', async () => {
    onA('desk')
    const user = setupUser()
    const one = must(RUNS.find((run) => run.memberNumber === '000003'), 'his run')
    const another = must(RUNS.find((run) => run.memberNumber === '000001'), 'somebody else')
    const runs = [...Array.from({ length: 13 }, (_, at) => ({ ...another, id: 900 + at, seconds: 5000 + at })), one]
    const server = await afterTheRace({ ...competitor, me: '000003', runs, answers: feeOf('competitor', true) })

    await findBox('Klub lojalnosti')
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    const table = () => within(screen.getByRole('table', { name: 'Rezultati članova' }))

    expect(table().queryByRole('columnheader', { name: sr.event.options })).toBeNull()
    await user.click(screen.getByRole('button', { name: /^42,2/ }))
    expect(table().getByRole('columnheader', { name: sr.event.options })).toBeInTheDocument()
    expect(table().getAllByRole('button', { name: /^Obriši: / })).toHaveLength(1)
  }, SLOW)

  it.each([
    ['twelfth', 12, true],
    ['thirteenth', 13, false],
  ])('draws the column of options where his row is drawn: %s of fourteen', async (_where, place, atOnce) => {
    onA('desk')
    const user = setupUser()
    const one = must(RUNS.find((run) => run.memberNumber === '000003'), 'his run')
    const another = must(RUNS.find((run) => run.memberNumber !== '000003'), 'somebody else')
    /* The table stands by race and then by time, so all fourteen are of his race and his place is said by his time. */
    const others = { ...one, memberNumber: another.memberNumber, runner: another.runner }
    const runs = Array.from({ length: 14 }, (_, at) => ({ ...(at + 1 === place ? one : { ...others, id: 900 + at }), seconds: 5000 + at }))
    const server = await afterTheRace({ ...competitor, me: '000003', runs, answers: feeOf('competitor', true) })

    await findBox('Klub lojalnosti')
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    const table = () => within(screen.getByRole('table', { name: 'Rezultati članova' }))
    const offered = () => [
      table().queryByRole('columnheader', { name: sr.event.options }) !== null,
      table().queryAllByRole('button', { name: /^Obriši: / }).length,
    ]

    expect(offered()).toEqual(atOnce ? [true, 1] : [false, 0])
    await user.click(screen.getByRole('button', { name: /^Prikaži svih/ }))
    expect(offered()).toEqual([true, 1])
  }, SLOW)

  it('says that there are no results to whoever checks them, of an event nobody has entered a race for', async () => {
    await afterTheRace({ as: 'superadmin', me: null, runs: [], races: RACES.filter((one) => one.eventId !== EVENT.id) })

    expect(await screen.findByText(sr.event.noResults)).toBeVisible()
    expect(noBox(league)).toBe(true)
  })

  /* A running over the night between two years: what decides is the day of the race and not of the event. */
  const night = anEvent(20, '2027-12-31', { name: 'Noćna trka' })
  const before = aRace(21, night, { name: 'Stara godina' })
  const after = aRace(22, night, { name: 'Nova godina', date: '2028-01-01', distanceKm: 5, category: 'short' })

  it.each([
    ['both years open, before ten on 1.1.', [2027, 2028], ['21', '22']],
    ['after ten on 1.1.', [2028], ['22']],
    ['the earlier alone', [2027], ['21']],
    ['neither', [2029], []],
  ])('offers the races of the open seasons alone: %s', async (_when, seasons, ids) => {
    const user = setupUser()

    await afterTheRace({
      as: 'competitor',
      me: '000003',
      event: night,
      events: [...EVENTS, night],
      races: [...RACES, before, after],
      runs: [],
      earlier: [],
      today: '2028-01-02',
      seasons,
    })

    if (ids.length === 0) {
      await screen.findByText(sr.event.noResults, { exact: false })
      expect(noBox(mine)).toBe(true)

      return
    }

    const entry = within(await findBox(mine))

    if (ids.length > 1) {
      await user.click(entry.getByRole('button', { name: 'Unesi rezultat' }))
    }

    expect(
      entry
        .getAllByRole('link', { name: /^Unesi rezultat/ })
        .map((one) => one.getAttribute('href')?.split('trka=')[1])
        .toSorted(),
    ).toEqual(ids)
  })

  it('offers a member with a result here no other race of a season that is closed', async () => {
    const server = await afterTheRace({ ...competitor, seasons: [2027] })
    const day = await findBox('Tvoj dan')

    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect(within(day).queryByRole('link', { name: /^Unesi rezultat/ })).toBeNull()
  })
})

describe('what is said once and about the right running', () => {
  it('offers a member who ran one way to say what he thought of the event, and it is in his day', async () => {
    await afterTheRace(competitor)
    const day = await findBox('Tvoj dan')

    await waitFor(() => expect(screen.getAllByRole('link', { name: sr.event.addComment })).toHaveLength(1))
    expect(within(day).getByRole('link', { name: sr.event.addComment })).toBeVisible()
  })

  it('has no column in the club for a running after the one of the page', async () => {
    await afterTheRace()
    const club = within(await findBox('Klub lojalnosti'))

    const years = club.getAllByRole('columnheader').map((one) => one.textContent ?? '')

    expect(years.filter((one) => one.includes('27'))).toEqual([])
    expect(years.filter((one) => one.includes('26'))).not.toEqual([])
  })

  it('counts the days to the start of a running of two days, to its first', async () => {
    const second = aRace(23, NEXT, { name: 'Drugi dan', date: '2027-12-12', distanceKm: 5, category: 'short' })

    await afterTheRace({ races: [...RACES, second] })

    expect(said((await findBox('Vidimo se opet')).querySelector('.again__count'))).toBe('350 dana do starta')
  })

  /* The points of an earlier year go by what that running was, not by what this one is. */
  it('says no points for a year the league did not score, in the day of a run it does', async () => {
    const unscored = { ...LAST_YEAR, kind: 'unscored' as const }

    await afterTheRace({
      ...competitor,
      events: EVENTS.map((one) => (one.id === LAST_YEAR.id ? unscored : one)),
      earlier: EARLIER.filter((run) => run.eventSlug !== LAST_YEAR.slug),
      unscored: EARLIER.filter((run) => run.eventSlug === LAST_YEAR.slug),
    })
    const day = await findBox('Tvoj dan')

    await waitFor(() => expect(day.querySelectorAll('li').length).toBeGreaterThan(1))

    const years = [...day.querySelectorAll('li')]
    const last = must(years.find((one) => said(one).startsWith('2025')), 'the unscored year')
    const own = must(years.find((one) => said(one).startsWith('2026')), 'this year')

    expect(last).toHaveTextContent(sr.profile.noPoints)
    expect(own).not.toHaveTextContent(sr.profile.noPoints)
  })
})
