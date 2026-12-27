import type { BtlEvent, League, Race } from '../../data/types'
import {
  addressWithYear,
  elsewhere,
  eventsInTheLeague,
  freezesOn,
  inOrder,
  lastPublicSeason,
  offersFor,
  outsideCount,
  publicFrom,
  shown,
  stateOf,
  yearIn,
  yearsOf,
} from './leagueTableList'

/**
 * WHAT THE SCREEN „LIGE” WORKS OUT OF THE LISTS IT IS SERVED (the plan of 21.12.2026 accepted whole, and the six
 * answers of PDL „[ODLUKE 21.12.2026 …]”, Lige, with P1 (b) of „[IZMENA 21.12.2026 …]”).
 *
 * <p><b>Nothing in a fixture is the only one of its kind.</b> Two leagues count races of the SAME event and choose
 * differently, so a count read off the other league answers differently; the event carries a race of another year
 * and the calendar an unscored event of the same season, both of which a league may not take; the league asked about
 * is never the first of the list; and every date of a decision is told apart from the date of reading.
 */

function league(id: number, name: string, season: number, raceIds: number[], frozen = false): League {
  return {
    id,
    slug: `liga-${String(id)}`,
    name,
    season,
    rules: '',
    prizes: '',
    raceIds,
    eventIds: [],
    logo: null,
    crop: null,
    smallLogo: null,
    highlightsEvents: false,
    frozen,
  }
}

function event(id: number, name: string, date: string, kind: BtlEvent['kind'] = 'race'): BtlEvent {
  return {
    id,
    slug: `d-${String(id)}`,
    name,
    date,
    city: 'Novi Sad',
    country: 'RS',
    kind,
    featured: false,
    highlighted: false,
    description: '',
    link: '',
    startTime: '',
    startsAt: '',
    copiedFrom: null,
  }
}

function race(id: number, eventId: number, date: string, distanceKm: number): Race {
  return {
    id,
    eventId,
    name: `Trka ${String(id)}`,
    renamed: false,
    date,
    kind: 'length',
    startTime: '',
    cutoffSeconds: 0,
    endsAt: '',
    startsAt: '',
    limitSeconds: 0,
    distanceKm,
    ascentM: 0,
    descentM: 0,
    category: 'short',
    dots: ['short'],
  }
}

const EVENTS = [
  event(30, 'Novosadski polumaraton', '2028-04-12'),
  event(10, 'BBKT', '2028-01-10'),
  event(20, 'Zimski noćni', '2028-02-06'),
  /* Unscored, of the same season: a league may not take its race. */
  event(40, 'Okupljanje', '2028-03-01', 'unscored'),
]

const RACES = [
  race(101, 10, '2028-01-10', 12),
  race(102, 10, '2028-01-10', 6),
  race(103, 10, '2028-01-10', 3),
  /* The same event, a race of the year after: not of the league's season. */
  race(104, 10, '2029-01-02', 1),
  race(201, 20, '2028-02-06', 21.1),
  race(301, 30, '2028-04-12', 21.1),
  race(302, 30, '2028-04-12', 5),
  race(401, 40, '2028-03-01', 5),
]

/* Two leagues of one season over the same event, choosing differently, and the one asked about is the second. */
const OTHER = league(1, 'Prva liga 2028', 2028, [101, 102, 103, 201])
const ASKED = league(2, 'RunTrace liga 2028', 2028, [101, 102, 201])

describe('the year of the address', () => {
  it('reads a year and nothing else as one, and „Sve godine” otherwise', () => {
    expect(yearIn(new URLSearchParams('godina=2027'))).toBe(2027)
    expect(yearIn(new URLSearchParams(''))).toBeNull()
    expect(yearIn(new URLSearchParams('godina=sve'))).toBeNull()
    expect(yearIn(new URLSearchParams('godina=20270'))).toBeNull()
  })

  it('sets and takes away the year and keeps every other word of the address', () => {
    const was = new URLSearchParams('izmena=9&godina=2027')

    expect(addressWithYear(was, 2028).toString()).toBe('izmena=9&godina=2028')
    expect(addressWithYear(was, null).toString()).toBe('izmena=9')
  })
})

describe('the rows of the table', () => {
  const MANY = [
    league(5, 'Zimska liga 2027', 2027, []),
    league(6, 'RunTrace liga 2028', 2028, []),
    league(7, 'Brdska liga 2027', 2027, []),
    league(8, 'Avalska liga 2028', 2028, []),
    league(9, 'RunTrace liga 2029', 2029, []),
  ]

  it('stand by season, the newest first, then by name (owner, 21.12.2026: „Sve godine”, novije prvo)', () => {
    expect(inOrder(MANY, 'sr').map((one) => one.name)).toEqual([
      'RunTrace liga 2029',
      'Avalska liga 2028',
      'RunTrace liga 2028',
      'Brdska liga 2027',
      'Zimska liga 2027',
    ])
  })

  it('keeps two leagues of one name and one season in the order of their keys', () => {
    expect(inOrder([league(21, 'Ista', 2027, []), league(20, 'Ista', 2027, [])], 'sr').map((one) => one.id)).toEqual([20, 21])
  })

  it('offers the years of which a league stands, the newest first, each once', () => {
    expect(yearsOf(MANY)).toEqual([2029, 2028, 2027])
  })

  it('keeps the year chosen and the leagues whose name holds what was typed, every season of one name', () => {
    expect(shown(MANY, null, 'runtrace', 'sr').map((one) => one.id)).toEqual([9, 6])
    expect(shown(MANY, 2028, 'runtrace', 'sr').map((one) => one.id)).toEqual([6])
    expect(shown(MANY, 2027, '', 'sr').map((one) => one.id)).toEqual([7, 5])
  })

  it('says how many a search finds across the years only where the year chosen found nothing elsewhere to say', () => {
    expect(elsewhere(MANY, 2027, 'runtrace')).toBe(2)
    expect(elsewhere(MANY, null, 'runtrace')).toBeNull()
    expect(elsewhere(MANY, 2027, '')).toBeNull()
    expect(elsewhere(MANY, 2027, 'nema je')).toBeNull()
  })
})

describe('the state of the season of a league', () => {
  it('is frozen where the server says so and nowhere else, whatever its season and the day', () => {
    /* The source swapped: a league of a past season the server does not call frozen is not drawn frozen, and one
       of the running season it calls frozen is. */
    expect(stateOf(league(1, 'a', 2027, [], true), '2027-03-15')).toBe('frozen')
    expect(stateOf(league(1, 'a', 2027, [], false), '2028-06-01')).toBe('public')
  })

  it('is hidden for the next season until 21 November and public from that day (PDL, „Ciklus od 21. novembra”)', () => {
    expect(stateOf(league(1, 'a', 2028, []), '2027-11-20')).toBe('hidden')
    expect(stateOf(league(1, 'a', 2028, []), '2027-11-21')).toBe('public')
    /* Two years ahead stays hidden on that day too: „up to and including the one on sale”. */
    expect(stateOf(league(1, 'a', 2029, []), '2027-11-21')).toBe('hidden')
    /* Through 2026 the league of 2027 is public: there is no season before it to be the next of. */
    expect(stateOf(league(1, 'a', 2027, []), '2026-12-21')).toBe('public')
  })

  it('reads the last public season as the server does, the season on sale', () => {
    expect(lastPublicSeason('2026-12-21')).toBe(2027)
    expect(lastPublicSeason('2027-03-15')).toBe(2027)
    expect(lastPublicSeason('2027-11-21')).toBe(2028)
  })

  it('names the day of the decision of the season, not the day of reading', () => {
    expect(publicFrom(2028)).toBe('2027-11-21')
    expect(freezesOn(2027)).toBe('2028-01-01')
  })
})

describe('the races of the events a league counts (owner, 21.12.2026, Lige (2) and P1 (b))', () => {
  it('lists the events it counts a race of, in the order of the calendar, with what it counts and what it leaves out', () => {
    const listed = eventsInTheLeague(ASKED, RACES, EVENTS)

    expect(listed.map((one) => one.event.id)).toEqual([10, 20])
    expect(listed[0]?.counted.map((one) => one.id)).toEqual([101, 102])
    /* 103 is left out; 104 is of the year after, which the league may not take, so it is not offered. */
    expect(listed[0]?.outside.map((one) => one.id)).toEqual([103])
    expect(listed[1]?.outside).toEqual([])
  })

  it('goes by the name of two events of one day that nobody wrote an hour for', () => {
    const sameDay = [event(51, 'Drugi', '2028-05-01'), event(50, 'Prvi', '2028-05-01')]
    const both = [race(501, 50, '2028-05-01', 5), race(511, 51, '2028-05-01', 5)]

    expect(eventsInTheLeague(league(4, 'L', 2028, [501, 511]), both, sameDay).map((one) => one.event.id)).toEqual([51, 50])
    expect(offersFor(league(4, 'L', 2028, []), both, sameDay, (one) => one.name, () => '5 km').map((one) => one.id)).toEqual([
      'e51',
      'r511',
      'e50',
      'r501',
    ])
  })

  it('counts the races left out of THIS league, and not of the other one over the same event', () => {
    expect(outsideCount(ASKED, RACES, EVENTS)).toBe(1)
    expect(outsideCount(OTHER, RACES, EVENTS)).toBe(0)
  })

  it('counts nothing for a frozen league, which can take no race in', () => {
    expect(outsideCount({ ...ASKED, frozen: true }, RACES, EVENTS)).toBe(0)
  })

  it('counts no race of an event the league counts nothing of', () => {
    expect(outsideCount(league(3, 'Prazna', 2028, []), RACES, EVENTS)).toBe(0)
  })
})

describe('what the box of the part „Trke u ligi” offers', () => {
  const offered = offersFor(
    ASKED,
    RACES,
    EVENTS,
    (one) => `${one.name} · ceo događaj`,
    (one) => `${String(one.distanceKm)} km`,
  )

  it('offers every event of its season with a race it may still take, whole and race by race, and nothing it counts', () => {
    /* Event 10 has a race of the year after, so it is not offered whole: the route would refuse all of it. */
    expect(offered.map((one) => one.id)).toEqual(['r103', 'e30', 'r301', 'r302'])
    expect(offered.map((one) => one.label)).toEqual([
      'BBKT · 3 km',
      'Novosadski polumaraton · ceo događaj',
      'Novosadski polumaraton · 21.1 km',
      'Novosadski polumaraton · 5 km',
    ])
  })

  it('offers no unscored event and no race of another year', () => {
    expect(offered.some((one) => one.event.id === 40)).toBe(false)
    expect(offered.some((one) => one.race?.id === 104)).toBe(false)
  })
})
