import { act, cleanup, configure, screen, waitFor, within } from '@testing-library/react'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'
import { listed } from '../../test/renderBox'
import { clearResourceCache } from '../../data/client'
import { serverThat } from '../../test/serverAnswers'
import { theSeasonsOpenAre } from '../../test/setup'

/* Every wait is half of the case's own clock, so that one which never comes fails on what it asked for and not on the
   clock of the case (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

/**
 * THE RACES OF AN EVENT AS LANES (owner, 25.12.2026, „Start i cilj"), as they are written: which they are and in which
 * order, what each says about itself, and what whoever reads can do at its end.
 *
 * The event is a weekend of five races of three kinds, on two days, and a race of another event stands among them. The
 * order the file holds them in is not the owner's, and neither the longest nor the first is the one a case asks about.
 */
const SATURDAY = '2027-04-17'
const SUNDAY = '2027-04-18'
const EVENT = anEvent({ date: SATURDAY })
const RACES = [
  aRace({ id: 1, name: 'Pet', distanceKm: 5, category: 'short', date: SATURDAY }),
  aRace({ id: 2, name: 'Slobodna', kind: 'free', distanceKm: 0, date: SATURDAY }),
  aRace({ id: 3, name: 'Maraton', distanceKm: 42.2, category: 'marathon', ascentM: 1105, descentM: 90, date: SUNDAY }),
  aRace({ id: 4, name: 'Šest sati', kind: 'time', distanceKm: 0, limitSeconds: 6 * 3600, date: SATURDAY }),
  aRace({ id: 5, name: 'Polumaraton', ascentM: 0, descentM: 40, date: SUNDAY }),
  aRace({ id: 6, name: 'Dvanaest sati', kind: 'time', distanceKm: 0, limitSeconds: 12 * 3600, date: SUNDAY }),
  aRace({ id: 90, eventId: 9, name: 'Tuđa', distanceKm: 100, category: 'ultra' }),
]
const MEMBER = '000007'

const THE_LANES = { name: /^(Na startu|Danas na startu|Trke)$/ }
const lanes = () => within(screen.getByRole('region', THE_LANES)).getAllByRole('listitem')
/** The page with its lanes on it: the races are read after the event is. */
const openLanes = async (opened: Parameters<typeof openEvent>[0]) => {
  await openEvent(opened)
  await screen.findByRole('region', THE_LANES)
}
const laneOf = (name: string) => must(lanes().find((one) => within(one).queryByText(name) !== null), name)

describe('the lanes of an event', () => {
  it("are its own races in the owner's order, each with its measure at the finish, and a free one says it has none", async () => {
    await openLanes({ event: EVENT, races: RACES, today: '2027-01-01' })

    expect(lanes().map((one) => must(one.querySelector('b'), 'a name').textContent)).toEqual([
      'Maraton',
      'Polumaraton',
      'Pet',
      'Dvanaest sati',
      'Šest sati',
      'Slobodna',
    ])
    expect(lanes().map((one) => must(one.querySelector('.event-lane__end'), 'an end').textContent)).toEqual([
      '42,2 km',
      '21,1 km',
      '5 km',
      '12 h',
      '6 h',
      'slobodno',
    ])
  }, SLOW)

  it('are as long as the race is against the longest of its own kind, and never too short to be seen', async () => {
    await openLanes({ event: EVENT, races: RACES, today: '2027-01-01' })

    /* 5 of 42.2 is 0.118, which is drawn as 0.14; a limit is held against the longest limit; a free race is half. */
    expect(lanes().map((one) => one.style.getPropertyValue('--share'))).toEqual([
      '1.000',
      '0.500',
      '0.140',
      '1.000',
      '0.500',
      '0.500',
    ])
    expect(lanes().map((one) => one.style.getPropertyValue('--lane'))).toEqual([
      'var(--length-marathon)',
      'var(--length-half)',
      'var(--length-short)',
      'var(--length-unmeasured)',
      'var(--length-unmeasured)',
      'var(--length-unmeasured)',
    ])
  }, SLOW)

  it('say the day where the event has more than one, and the climb with the fall where either was entered', async () => {
    await openLanes({ event: EVENT, races: RACES, today: '2027-01-01' })

    expect(laneOf('Maraton').querySelector('small')).toHaveTextContent(
      /^ned 18\. · \+1\.105 \/ −90 muspon 1\.105 m, spust 90 m$/,
    )
    /* One of the two is enough. */
    expect(laneOf('Polumaraton').querySelector('small')).toHaveTextContent(/^ned 18\. · \+0 \/ −40 m/)
    /* The signs are for the eye and the words for the ear. */
    expect(within(laneOf('Maraton')).getByText('+1.105 / −90 m')).toHaveAttribute('aria-hidden', 'true')
    /* Neither: the day stands alone, and no pair of noughts says that somebody measured a flat course. */
    expect(laneOf('Pet').querySelector('small')?.textContent).toBe('sub 17.')
  }, SLOW)

  it('say nothing under the name on an event of one morning whose race has no climb', async () => {
    await openLanes({
      races: [aRace({ id: 1, name: 'Ravna' }), aRace({ id: 2, name: 'Brdska', ascentM: 30, descentM: 30 })],
      today: '2027-01-01',
    })

    expect(laneOf('Ravna').querySelector('small')).toBeNull()
    expect(laneOf('Brdska').querySelector('small')).toHaveTextContent(/^\+30 \/ −30 m/)
  }, SLOW)

  it.each([
    ['2027-04-16', 'Na startu'],
    [SATURDAY, 'Danas na startu'],
    [SUNDAY, 'Danas na startu'],
    ['2027-04-19', 'Trke'],
  ])('are headed on %s with „%s"', async (today, title) => {
    await openLanes({ event: EVENT, races: RACES, today })

    expect(screen.getByRole('region', { name: title })).toBeVisible()
    expect(lanes()).toHaveLength(6)
  }, SLOW)

  it('are not drawn at all where nobody has entered a race', async () => {
    await openEvent({ event: EVENT, races: RACES.slice(-1), today: '2027-01-01' })

    /* What stands on the portal beside it has been read by now: the calendar button of the head is there. */
    await waitFor(() => expect(document.querySelector('.resource')).toBeNull())
    expect(screen.queryByRole('region', { name: 'Na startu' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Staza' })).toBeNull()
  }, SLOW)

  it('on the second morning say today, and fade the races of the first and say to a visitor that they are over', async () => {
    await openLanes({ event: EVENT, races: RACES, today: SUNDAY })

    expect(laneOf('Maraton').querySelector('small')).toHaveTextContent(/^danas · /)
    expect(laneOf('Pet').querySelector('small')?.textContent).toBe('sub 17.')

    const over = lanes().filter((one) => one.classList.contains('event-lane--over'))

    expect(over.map((one) => one.querySelector('b')?.textContent)).toEqual(['Pet', 'Šest sati', 'Slobodna'])
    expect(over.map((one) => within(one).queryByText('održana') !== null)).toEqual([true, true, true])
    expect(within(laneOf('Maraton')).queryByText('održana')).toBeNull()
  }, SLOW)

  it('say of no race that it is over once the whole event is', async () => {
    await openLanes({ event: EVENT, races: RACES, today: '2027-04-19' })

    expect(screen.queryByText('održana')).toBeNull()
    expect(document.querySelector('.event-lane--over')).toBeNull()
  }, SLOW)
})

describe('the faces on a lane', () => {
  it("ring the reader's own and nobody else's, though he is not the first of them", async () => {
    await openLanes({
      event: EVENT,
      races: RACES,
      going: [
        { memberNumber: '000001', raceId: 1, resultEntered: false },
        { memberNumber: MEMBER, raceId: 1, resultEntered: false },
      ],
      competitors: [listed('000001'), listed(MEMBER)],
      as: 'competitor',
      member: MEMBER,
      today: '2027-01-01',
    })

    const rung = await waitFor(() => {
      const found = [...laneOf('Pet').querySelectorAll('.event-face--me')]

      expect(found).toHaveLength(1)

      return found
    })

    expect(rung[0]?.getAttribute('href')).toContain(MEMBER)
    expect(laneOf('Pet').querySelectorAll('.going__face')).toHaveLength(2)
  }, SLOW)
})

describe('the way to enter a result, at the end of a lane', () => {
  /* The server takes a member's own report of an open season alone, and anybody's from whoever checks results. */
  it('offers a member none for a race of a season that is closed, and the entry for others stays', async () => {
    const old = anEvent({ date: '2026-04-18' })
    const race = aRace({ id: 1, name: 'Pet', distanceKm: 5, date: '2026-04-18' })

    await openLanes({ event: old, races: [race], as: 'competitor', member: MEMBER, today: '2026-04-18' })
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect(screen.queryByRole('link', { name: /^Unesi rezultat/ })).toBeNull()

    cleanup()
    clearResourceCache()
    await openLanes({ event: old, races: [race], as: 'superadmin', today: '2026-04-18' })

    expect(await screen.findByRole('link', { name: /^Unesi rezultat/ })).toHaveAttribute(
      'href',
      '/sr/kalendar/nasa-trka-2027/rezultati?trka=1',
    )
  }, SLOW)


  it.each([
    ['the later year', [2028], ['Nova godina']],
    ['the earlier year', [2027], ['Stara godina']],
  ])('goes by the day of the race and not of the event, over the night between two years: %s', async (_which, seasons, names) => {
    const night = anEvent({ date: '2027-12-31' })
    const before = aRace({ id: 1, name: 'Stara godina', distanceKm: 5, category: 'short', date: '2027-12-31' })
    const after = aRace({ id: 2, name: 'Nova godina', distanceKm: 10, category: 'short', date: '2028-01-01' })

    theSeasonsOpenAre(seasons)
    const server = serverThat(() => null)
    onTestFinished(server.stop)

    await openLanes({ event: night, races: [before, after], as: 'competitor', member: MEMBER, today: '2028-01-01' })
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect(waysIn().map(([name]) => name)).toEqual(names)
  }, SLOW)

  it.each([
    ['a member whose fee stands', 'competitor', true, '/sr/kalendar/nasa-trka-2027/prijava?trka=1'],
    ['a member whose fee has lapsed', 'competitor', false, undefined],
    ['whoever checks results, his own fee lapsed', 'superadmin', false, '/sr/kalendar/nasa-trka-2027/rezultati?trka=1'],
  ] as const)('goes by the fee for a member himself and not for the entry for others: %s', async (_who, role, active, way) => {
    const server = serverThat((path) =>
      path === '/api/me'
        ? Response.json({ role, account: 1, member: { memberNumber: MEMBER, active }, seasonsOpenForAReport: [2027] })
        : null,
    )
    /* After the harness gives back the one the page stands on, which is stacked over this one. */
    onTestFinished(server.stop)

    await openLanes({ event: EVENT, races: RACES, as: role, member: MEMBER, today: SATURDAY })
    await waitFor(() => expect(server.asked.map((asked) => asked.path)).toContain('/api/me'))
    await act(async () => {
      await new Promise((later) => {
        setTimeout(later, 50)
      })
    })

    expect(waysIn()[0]?.[1]).toBe(way)
  }, SLOW)

  /** The races whose lane carries the way in, by name, with where it leads. */
  const waysIn = () =>
    lanes()
      .map((one) => [one.querySelector('b')?.textContent, within(one).queryByRole('link', { name: /^Unesi rezultat/ })?.getAttribute('href')])
      .filter(([, href]) => href !== undefined)

  it('leads a member to his own form with the race in the address, for a race whose day has come and no other', async () => {
    await openLanes({ event: EVENT, races: RACES, as: 'competitor', member: MEMBER, today: SATURDAY })

    await screen.findAllByRole('link', { name: /^Unesi rezultat/ })
    expect(waysIn()).toEqual([
      ['Pet', '/sr/kalendar/nasa-trka-2027/prijava?trka=1'],
      ['Šest sati', '/sr/kalendar/nasa-trka-2027/prijava?trka=4'],
      ['Slobodna', '/sr/kalendar/nasa-trka-2027/prijava?trka=2'],
    ])
    /* Each named by its own race, the visible word first. */
    expect(within(laneOf('Pet')).getByRole('link', { name: /^Unesi rezultat: Pet / })).toHaveTextContent('Unesi rezultat')
  }, SLOW)

  it('leads whoever checks results to the form for others', async () => {
    await openLanes({ event: EVENT, races: RACES, as: 'moderator', today: '2027-04-19' })

    await screen.findAllByRole('link', { name: /^Unesi rezultat/ })
    expect(waysIn()[0]).toEqual(['Maraton', '/sr/kalendar/nasa-trka-2027/rezultati?trka=3'])
    expect(waysIn()).toHaveLength(6)
  }, SLOW)

  it('stands in place of the word that the race is over', async () => {
    await openLanes({ event: EVENT, races: RACES, as: 'competitor', member: MEMBER, today: SUNDAY })

    await within(laneOf('Pet')).findByRole('link', { name: /^Unesi rezultat/ })
    expect(screen.queryByText('održana')).toBeNull()
  }, SLOW)
})
