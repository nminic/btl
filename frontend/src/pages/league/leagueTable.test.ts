import type { BtlEvent, Competitor, League, Race, Result } from '../../data/types'
import { at, first } from '../../test/at'
import { genderMark } from '../../data/categories'
import { leagueGroups, leagueTable } from './leagueTable'
import { whoRan } from '../../test/whoRan'

const person = (memberNumber: string): Competitor => ({
  memberNumber,
  firstName: 'Ime',
  lastName: memberNumber,
  gender: 'M',
  city: 'Beograd',
  country: 'RS',
  category: { season: 2027, ageBand: '40-54', beginner: false },
  categories: [{ season: 2027, ageBand: '40-54', beginner: false }],
  firstSeason: 2019,
  membershipBasis: 'payment',
  teamId: null,
  teamSince: null,
  profileHidden: false,
  birthdayShown: 'none',
  birthday: null,
  photo: null,
  smallPhoto: null,
  crop: null,
  bio: '',
})

/* The name is a parameter because one case really reads it: two events of one day
   are parted by their names, and the identity must not be able to answer for that. */
const event = (id: number, date: string, name = `Događaj ${String(id)}`): BtlEvent => ({
  id,
  slug: `dogadjaj-${String(id)}`,
  name,
  date,
  city: 'Beograd',
  country: 'RS',
  kind: 'race', description: '', link: '', startTime: '', startsAt: '', copiedFrom: null, featured: false, highlighted: false,
})

const race = (
  id: number,
  eventId: number,
  distanceKm = 10,
  date = '2027-04-03',
  /* What the race is called. It starts out as its event's name, so a case that
     does not care passes the same string every event carries; a case about the
     name passes its own. */
  name = 'Trka',
): Race => ({
  id,
  eventId,
  name,
  renamed: false,
  kind: 'length',
  startTime: '',
  cutoffSeconds: 0,
  endsAt: '',
  startsAt: '',
  limitSeconds: 0,
  date,
  distanceKm,
  ascentM: 0,
  descentM: 0,
  category: 'short',
  dots: ['short'],
})

let resultsMade = 0

const result = (memberNumber: string, raceId: number, points: number, inItsSeason = true): Result => ({
  id: (resultsMade += 1),
  memberNumber,
  raceId,
  raceName: 'Događaj',
  eventName: 'Događaj',
  eventSlug: 'dogadjaj',
  date: '2019-05-01',
  distanceKm: 10,
  ascentM: 0,
  descentM: 0,
  seconds: 3000,
  points,
  category: 'short',
  inItsSeason,
  inItsStanding: inItsSeason,
  runner: whoRan(memberNumber),
})

/* **Counts every race of the two events it holds**, which is the ordinary arrangement and the one
   the first block below is about: it measures how a grid is laid out, and a competition that
   counts the whole of its days cannot tell the races it counts from the days they fall on. That
   is what the second block is for (`partialLeague`), and nothing in this one stands in for it. */
const league: League = {
  id: 1,
  slug: 'l1',
  name: 'Proba',
  season: 2019,
  raceIds: [9, 10, 12],
  eventIds: [5, 4],
  rules: '',
  prizes: '',
  logo: null,
  crop: null,
  smallLogo: null,
  highlightsEvents: false,
  frozen: false,
}

const events = [event(4, '2019-05-01'), event(5, '2019-03-01'), event(6, '2019-04-01')]
/* Each race on the day of its own event, which is the ordinary case: an event
   that runs over more than one morning is the exception and has a test of its
   own below. The day is on the race and not read off the event (PDL P10). */
const races = [
  race(9, 4, 10, '2019-05-01'),
  race(10, 5, 21, '2019-03-01'),
  race(11, 6, 5, '2019-04-01'),
  race(12, 4, 5.5, '2019-05-01'),
]

describe('the grid of a competition', () => {
  it('takes its columns from the events of the competition, oldest first', () => {
    const table = leagueTable(league, events, races, [], [])

    /* e3 is not in the competition, so it is not a column, though it has a race of
       its own. e1 has two races and is one column, which is what changed on
       07.09.2026 (owner: „Datum i kaze se dogadjaj samo"). */
    expect(table.columns.map((one) => one.eventId)).toEqual([5, 4])
    expect(table.columns.map((one) => one.date)).toEqual(['2019-03-01', '2019-05-01'])
  })

  it('carries what the pointer is told and where the press lands', () => {
    /* The heading itself is only a day, so everything that says which event this is
       reaches the screen through these two: the name on the pointer and on the link
       out loud, and the address the link opens (`LeagueResults.tsx`). Measured by
       their own values, because the day is the same for a column that lost both. */
    const table = leagueTable(league, events, races, [], [])

    expect(first(table.columns).name).toBe('Događaj 5')
    expect(first(table.columns).slug).toBe('dogadjaj-5')
  })

  it('gives no column to an event that has no race yet', () => {
    /* An event may be entered a fortnight before anybody knows its distances
       (owner, 23.08.2026), and until a race is added to it there is nothing that
       could ever stand under such a column. The width of this table is its whole
       difficulty, so a column that can never carry a number is width spent on
       nothing. */
    const table = leagueTable(league, events, [race(10, 5, 21, '2019-03-01')], [], [])

    expect(table.columns.map((one) => one.eventId)).toEqual([5])
  })

  it('draws two events of one day as two columns, in the order of their names', () => {
    /* Owner, 07.09.2026: „ako dva dogadjaja imaju isti datum i neko stigne da ih
       istrci obe, svakako neka bude opcija 2", and option two was the day alone. So
       the two read the same date and are told apart by the name on the pointer and
       the page the press opens.

       The order is by the name and not by the order the file happens to be written
       in, or the table would shuffle between two columns nothing else parts. Read
       with the later name given first, so that a sort that does nothing is caught. */
    const sameDay = [event(7, '2019-03-01', 'Z drugi'), event(8, '2019-03-01', 'A prvi')]
    const table = leagueTable(
      { ...league, raceIds: [13, 14], eventIds: [7, 8] },
      sameDay,
      [race(13, 7, 10, '2019-03-01'), race(14, 8, 10, '2019-03-01')],
      [],
      [],
    )

    expect(table.columns.map((one) => one.eventId)).toEqual([8, 7])
  })

  it('has no row for a member without the right to rank, though his run counts in its season', () => {
    /* PDL, 28.10.2026: he „ne pojavljuje se u tabelama lige, rang listama". His run is the largest
       on a counted race and counts in its season (`inItsSeason`), so a table asking „was he a member"
       instead of „does he rank" puts him first. */
    const table = leagueTable(
      league,
      events,
      races,
      [result('000001', 9, 10), { ...result('000002', 9, 50), inItsStanding: false }],
      [person('000001'), person('000002')],
    )

    expect(table.rows.map((one) => one.competitor.memberNumber)).toEqual(['000001'])
  })

  it('has a row for everyone who ran at least one of them, and for nobody else', () => {
    const table = leagueTable(
      league,
      events,
      races,
      [result('000001', 9, 10), result('000003', 11, 99)],
      [person('000001'), person('000002'), person('000003')],
    )

    // 000002 ran nothing; 000003 ran only a race outside the competition.
    expect(table.rows.map((one) => one.competitor.memberNumber)).toEqual(['000001'])
  })

  it('totals only what it shows, and orders by that total', () => {
    const table = leagueTable(
      league,
      events,
      races,
      [
        result('000001', 9, 10),
        result('000001', 10, 5),
        result('000001', 11, 1000),
        result('000002', 10, 40),
      ],
      [person('000001'), person('000002')],
    )

    /* The thousand points are from a race outside the competition, so they are
       in neither the row nor the total; a reader has to be able to add the row
       up and land on the second column. */
    expect(table.rows.map((one) => one.total)).toEqual([40, 15])
    expect(first(table.rows).competitor.memberNumber).toBe('000002')
    expect(at(table.rows, 1).points.get(6)).toBeUndefined()
  })

  it('leaves an event somebody did not race out of the row rather than at nought', () => {
    const table = leagueTable(
      league,
      events,
      races,
      [result('000001', 9, 10)],
      [person('000001')],
    )

    // Nought would be a claim: it says they were there and scored nothing.
    expect(first(table.rows).points.get(4)).toBe(10)
    expect(first(table.rows).points.has(5)).toBe(false)
  })

  it('adds up two races of one event into the one cell that event has', () => {
    /* Owner, 07.09.2026, asked what two columns of one event should be now that the
       heading is only a day: „U teoriji neko moze imati rezultate na dve trke u
       istom dogadjaju i onda ce dole u njegovu celiju biti upisan zbir bodova sa obe
       trke."

       r1 and r4 are two races of e1, which is the ordinary shape of a marathon
       morning: the long one and the short one. The two numbers are different and
       neither is the sum, so a cell holding either of them alone is caught, and so
       is a cell holding the last one written. */
    const table = leagueTable(
      league,
      events,
      races,
      [result('000001', 9, 10), result('000001', 12, 7)],
      [person('000001')],
    )

    expect(first(table.rows).points.get(4)).toBe(17)
    expect(first(table.rows).total).toBe(17)
  })

  it('settles a tie by member number rather than by chance', () => {
    const table = leagueTable(
      league,
      events,
      races,
      [result('000005', 9, 20), result('000002', 10, 20)],
      [person('000005'), person('000002')],
    )

    expect(table.rows.map((one) => one.competitor.memberNumber)).toEqual(['000002', '000005'])
  })

  it('adds two results on one race rather than keeping the last of them', () => {
    /* Nothing on the portal should produce this, and a grid that quietly kept
       one of the two would hide it instead of showing it. Since 07.09.2026 the same
       line adds two races of one event as well, which is a thing the portal does
       produce; that case is above, and this one is still worth its own because the
       fault it describes is a different one. */
    const table = leagueTable(
      league,
      events,
      races,
      [result('000001', 9, 10), result('000001', 9, 7)],
      [person('000001')],
    )

    expect(first(table.rows).points.get(4)).toBe(17)
    expect(first(table.rows).total).toBe(17)
  })

  it('leaves out a run that counts in no season, even on a race the competition counts', () => {
    /* PDL P9, 18.10.2026: a run of a year its member was no member of „ne ulazi ni u jednu
       sezonsku tabelu". The same race and the same member as the case above, so the race and the
       member cannot be what decides; the second run is one of a year he was no member of. And a
       second man whose only run counts in none, who would otherwise have a row. */
    const table = leagueTable(
      league,
      events,
      races,
      [result('000001', 9, 10), result('000001', 9, 7, false), result('000002', 9, 50, false)],
      [person('000001'), person('000002')],
    )

    expect(table.rows.map((row) => row.competitor.memberNumber)).toEqual(['000001'])
    expect(first(table.rows).total).toBe(10)
  })
})

/**
 * A competition that counts some of the races of a day, which is what the record has said since
 * B40 and what nothing above could measure, because everything above counts a day whole.
 *
 * **What the owner decided, and the cases below are its sentences taken one at a time** (`PDL.md`,
 * 12.09.2026): „Moderacija lige: uređuje. Neograničen broj događaja i trka; izbor događaja bira
 * sve njegove trke odjednom, a sme se izabrati i samo neka trka." And on what taking one out does:
 * „Izbacivanje trke iz lige preuračunava tabelu. Bodovi te trke nestaju iz te lige, a rezultat
 * ostaje na profilu člana i u BTL bodovima. Tabela lige se uvek računa iz trenutnog spiska, pa
 * zaostalog stanja nema." And that one race may stand in several competitions at once.
 *
 * **Two sources of one fact, and every arrangement here is made so that they part.** A competition
 * names races (`raceIds`) and the days those fall on (`eventIds`), and a reading by days gives the
 * right answer whenever a competition counts a day whole. So no event below has all its races
 * counted except `B`, which is there to say that a reading that counts too little is caught too;
 * no member has results only on races the competition counts except `000003`, who is there for the
 * same reason; and no race id is the id of an event, so a number cannot be right by being the
 * other kind of id.
 */
describe('a competition that counts only some of the races of a day', () => {
  /* The days, and how much of each the competition counts:
       A (20)  three races on one morning, and the competition counts the middle one;
       B (21)  two races, and the competition counts both: the control;
       C (22)  one race, and the competition counts no race of the day;
       D (23)  one race on the same morning as A, which the competition does not count either. */
  const partialEvents = [
    event(20, '2019-06-01', 'Avala'),
    event(21, '2019-06-08', 'Beljanica'),
    event(22, '2019-06-15', 'Cer'),
    event(23, '2019-06-01', 'Deli Jovan'),
  ]
  const partialRaces = [
    race(31, 20, 10, '2019-06-01'),
    race(32, 20, 21, '2019-06-01'),
    race(33, 20, 42, '2019-06-01'),
    race(34, 21, 10, '2019-06-08'),
    race(35, 21, 21, '2019-06-08'),
    race(36, 22, 10, '2019-06-15'),
    race(37, 23, 10, '2019-06-01'),
  ]
  /* What the server answers for it: three races, and the two days they fall on in calendar order. */
  const partialLeague: League = {
    id: 2,
    slug: 'l2',
    name: 'Podskup',
    season: 2019,
    raceIds: [32, 34, 35],
    eventIds: [20, 21],
    rules: '',
    prizes: '',
    logo: null,
    crop: null,
    smallLogo: null,
    highlightsEvents: false,
    frozen: false,
  }

  /* **One member on a counted race and on two it does not count, all of one day.** 10 + 7 is 17,
     10 + 3 is 13 and 10 + 7 + 3 is 20, and none of the three is the 10 that is the answer, so the
     cell cannot be right by holding a sum of the wrong races. */
  const ran = [
    result('000001', 32, 10),
    result('000001', 31, 7),
    result('000001', 33, 3),
    result('000001', 34, 4),
    result('000001', 35, 1),
    /* Ran three days of it and not one race it counts. */
    result('000002', 31, 50),
    result('000002', 36, 60),
    result('000002', 37, 70),
    /* Ran one race it counts and nothing else: the member no reading can get wrong. */
    result('000003', 34, 8),
  ]
  const entrants = [person('000001'), person('000002'), person('000003')]

  const cellOf = (table: ReturnType<typeof leagueTable>, memberNumber: string, eventId: number) =>
    table.rows.find((row) => row.competitor.memberNumber === memberNumber)?.points.get(eventId)

  it('counts, of a day that holds more races than the competition counts, only the races it counts', () => {
    const table = leagueTable(partialLeague, partialEvents, partialRaces, ran, entrants)
    const top = first(table.rows)

    expect(top.competitor.memberNumber).toBe('000001')
    expect(top.points.get(20)).toBe(10)
    expect(top.points.get(21)).toBe(5)
    expect(top.total).toBe(15)
  })

  it('has no row for somebody who ran only races it does not count, though they ran its days', () => {
    const table = leagueTable(partialLeague, partialEvents, partialRaces, ran, entrants)

    expect(table.rows.map((one) => one.competitor.memberNumber)).toEqual(['000001', '000003'])
    expect(at(table.rows, 1).total).toBe(8)
  })

  it('gives a column to a day with one counted race, and none to a day with none, a shared one too', () => {
    const table = leagueTable(partialLeague, partialEvents, partialRaces, ran, entrants)

    /* `D` falls on the morning `A` does and has a race of its own, and it is not a column: what the
       pointer is told over a column is the events whose races of that day are in the competition,
       and none of `D`'s is. `C` is a day of its own with a race and is not a column either. */
    expect(table.columns.map((one) => one.eventId)).toEqual([20, 21])
    expect(table.columns.map((one) => one.date)).toEqual(['2019-06-01', '2019-06-08'])
    expect(table.columns.map((one) => one.name)).toEqual(['Avala', 'Beljanica'])
  })

  it('takes its columns and its cells from the races and not from the days the record names', () => {
    /* **The two fields parting the way only a hand-written file can part them** (`LeagueApi`
       derives the days from the races, so a server answer cannot): the days name two more that
       have races of their own, none of them counted. Every reading by days answers differently
       here, in the columns and in the rows and in the cells at once. */
    const stale = { ...partialLeague, eventIds: [20, 21, 22, 23] }

    expect(leagueTable(stale, partialEvents, partialRaces, ran, entrants)).toEqual(
      leagueTable(partialLeague, partialEvents, partialRaces, ran, entrants),
    )
  })

  it('takes the points of a race out of the table when the race is taken out, and out of nothing else', () => {
    /* `PDL.md`, 12.09.2026: „Bodovi te trke nestaju iz te lige, a rezultat ostaje na profilu člana
       i u BTL bodovima." The results are frozen, so anything that narrowed them in place to answer
       is a case that fails by throwing rather than a case that has to be noticed. */
    const given = ran.map((one) => ({ ...one }))

    for (const one of given) {
      Object.freeze(one)
    }

    Object.freeze(given)

    const without = leagueTable(
      { ...partialLeague, raceIds: [32, 35] },
      partialEvents,
      partialRaces,
      given,
      entrants,
    )

    /* `000001` keeps the ten of the middle race and loses the four of `34`, so `B` holds only the
       one point of `35`; `000003` ran nothing else, so there is no row for them at all. */
    expect(cellOf(without, '000001', 20)).toBe(10)
    expect(cellOf(without, '000001', 21)).toBe(1)
    expect(first(without.rows).total).toBe(11)
    expect(without.rows.map((one) => one.competitor.memberNumber)).toEqual(['000001'])
    /* And the result is where it was, for the profile and for the points of the league, which read
       the same results and never see this table. */
    expect(given).toHaveLength(ran.length)
    expect(given.some((one) => one.memberNumber === '000003' && one.raceId === 34)).toBe(true)
  })

  it('lets two competitions count the same race, and neither takes it from the other', () => {
    /* `PDL.md`, 12.09.2026: „Jedna trka sme da bude u više propratnih liga iste sezone." Both count
       the middle race of `A`; the second counts the one race of `C` as well, which is the one
       `000002` ran. */
    const other: League = { ...partialLeague, id: 3, slug: 'l3', raceIds: [32, 36], eventIds: [20, 22] }
    const one = leagueTable(partialLeague, partialEvents, partialRaces, ran, entrants)
    const another = leagueTable(other, partialEvents, partialRaces, ran, entrants)

    expect(cellOf(one, '000001', 20)).toBe(10)
    expect(cellOf(another, '000001', 20)).toBe(10)
    expect(cellOf(another, '000002', 22)).toBe(60)
    expect(another.rows.map((row) => row.competitor.memberNumber)).toEqual(['000002', '000001'])
    expect(another.columns.map((column) => column.eventId)).toEqual([20, 22])
  })

  it('totals only what has a column, so a reader can still add the row up', () => {
    /* A race the competition counts whose event is not among the events handed in: nothing is
       drawn for it, and the hundred points of it must not be in a total sitting beside cells that
       do not hold them. The first line of this function is what says the total is the sum of what
       is shown and nothing else. */
    const orphan = race(38, 24, 10, '2019-06-22')
    const table = leagueTable(
      { ...partialLeague, raceIds: [32, 34, 35, 38] },
      partialEvents,
      [...partialRaces, orphan],
      [...ran, result('000001', 38, 100)],
      entrants,
    )

    expect(table.columns.map((one) => one.eventId)).toEqual([20, 21])
    expect(first(table.rows).total).toBe(15)
  })
})

describe('the way a competition splits its ranking', () => {
  /* Owner, 31.08.2026: „Lige treba da imaju poredak samo po polu. Ne želim
     dodatna pravila", said of every competition and not of one („nego
     globalno!"). It overturned P15, under which each competition set its own
     split, and the setting went out of the model rather than being left switched
     off; the case that measured the other way went with it. */

  /** Four people: two women and two men, and within each pair two different age
   *  bands for the season 2019. The bands are still here on purpose, because they
   *  are what says the split is by gender and by nothing else. */
  const field = [
    { ...person('000001'), gender: 'M' as const, ageBand: '40-54' as const },
    { ...person('000002'), gender: 'M' as const, ageBand: '55+' as const },
    { ...person('000003'), gender: 'F' as const, ageBand: '40-54' as const },
    { ...person('000004'), gender: 'F' as const, ageBand: '55+' as const },
  ]

  const rowsOf = (people: Competitor[]) =>
    people.map((competitor) => ({ competitor, points: new Map<number, number>(), total: 0 }))

  it('splits into two, in every competition there is', () => {
    /* „Samo po polu" is not „no grouping"; it is grouping into two, and that is
       the half that is easy to lose. A competition ranking by gender that draws
       one list places a woman behind men she was never competing against.

       „In every competition" is the part that changed on 31.08.2026: this used to
       be one of two ways a competition could rank, chosen on the record, and the
       owner said there is one („Lige treba da imaju poredak samo po polu. Ne želim
       dodatna pravila", and „nego globalno!"). The case that measured the other way
       went with the setting rather than being kept as a description of something
       nothing can ask for. */
    const groups = leagueGroups(rowsOf(field))

    expect(groups.map((one) => one.code)).toEqual(['M', 'Ž'])
    expect(groups.map((one) => one.rows.length)).toEqual([2, 2])
  })

  it('draws no block for a gender nobody in the competition is', () => {
    /* A competition of one man would otherwise show an empty table for women,
       saying nothing except that the portal knows women exist. */
    const groups = leagueGroups(rowsOf([at(field, 0)]))

    expect(groups.length).toBe(1)
    expect(first(groups).code).toBe(genderMark(at(field, 0).gender))
  })

  it('keeps the order the table already settled inside each block', () => {
    /* `leagueTable` ranks by the total and breaks a tie on the smaller member
       number. Splitting must not reorder anything: a block is a slice of that
       order, and a sort here would be a second ranking nobody asked for. */
    const two = rowsOf([at(field, 0), { ...person('000000'), gender: 'M' as const, ageBand: '40-54' as const }])
    const groups = leagueGroups(two)

    expect(first(groups).rows.map((one) => one.competitor.memberNumber)).toEqual([
      '000001',
      '000000',
    ])
  })
})
