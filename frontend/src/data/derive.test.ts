import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  dotsAt,
  CATEGORIES,
  boardOfTen,
  categoriesOf,
  topByCategory,
  defaultMonth,
  eventSpan,
  eventsOnDay,
  monthDrawing,
  monthGrid,
  isWithinTheCalendar,
  monthsWithEvents,
  bestOfficialSeason,
  bestSingleRaces,
  citiesOf,
  upcomingSeries,
  memberOf,
  membersOf,
  rankingFor,
  rankMembers,
  topByKilometers,
  topByProgress,
  topByTimeOnCourse,
  topPairs,
  pairsNow,
  pairOf,
  pairsFrom,
  rankTeams,
  resultsOf,
  seasonsOfTheTable,
  seasonsOnOffer,
  seasonsWithResults,
  totalsByMember,
  totalsOf,
  withPlaces,
  monthFrom,
} from './derive'
import { teamOf } from './derive'
import type { Drawn } from './derive'
import { firstSeasonAllowed } from './categories'
import { at, first } from '../test/at'
import { DOTS } from './types'
import type { AgeBand } from './categories'
import type {
  BtlEvent,
  Competitor,
  Race,
  RaceCategory,
  RacingPair,
  Result,
  Team,
} from './types'
import { whoRan } from '../test/whoRan'

/** A member who stands in the table of 2027 in one band, and whose card says the same. */
const inBand = (ageBand: AgeBand, beginner = false): Pick<Competitor, 'category' | 'categories'> => ({
  category: { season: 2027, ageBand, beginner },
  categories: [{ season: 2027, ageBand, beginner }],
})

const competitor = (memberNumber: string, extra: Partial<Competitor> = {}): Competitor => ({
  memberNumber,
  firstName: 'Ime',
  lastName: 'Prezime',
  gender: 'M',
  city: 'Beograd',
  country: 'RS',
  category: { season: 2027, ageBand: '40-54', beginner: false },
  categories: [{ season: 2027, ageBand: '40-54', beginner: false }],
  firstSeason: 2027,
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
  ...extra,
})

/* One apiece, counted up, because a result is identified by a number and two
   results of one member on one day are still two rows (`data/types.ts`). The case
   that reads an identity writes its own over this. */
let resultsMade = 0

const result = (memberNumber: string | null, date: string, points: number, extra: Partial<Result> = {}): Result => ({
  id: (resultsMade += 1),
  memberNumber,
  raceId: 36,
  raceName: 'Trka',
  eventName: 'Trka',
  eventSlug: 'trka',
  date,
  distanceKm: 10,
  ascentM: 100,
  descentM: 100,
  seconds: 3000,
  points,
  category: 'short',
  inItsSeason: true,
  inItsStanding: true,
  runner: whoRan(memberNumber),
  ...extra,
})

describe('the team somebody is in', () => {
  /* Three doors ask this question and they must not answer it differently: the button
     on the standing, the address that founds a team, and the queue that decides one.
     Asked here rather than through each of the three, because it is one fact.

     **Nought is the whole reason this exists.** There is no database in this prototype:
     what changes during a visit is kept in the session, and the session keeps every value
     as text (`session/context.ts`), so taking somebody out of a team is writing an empty
     string over `teamId` and `null` cannot be written at all. That string is read back
     into the shape the record keeps, and a team is identified by a number since
     20.09.2026, so what arrives here is `Number('')`, which is 0 (`forms/records.ts`,
     `like`). Read as a team, nought would refuse the founder of a team they had just
     deleted the new one the owner allowed them (05.09.2026: „ne brani mu se da napravi
     novi tim"). */
  it('is nothing at all for nought, exactly as for nothing written', () => {
    expect(teamOf({ teamId: 0 })).toBe(null)
    expect(teamOf({ teamId: null })).toBe(null)
    /* And for nobody at all: a signed-in person with no competitor record is not in a
       team either, and the doors read that the same way. */
    expect(teamOf(undefined)).toBe(null)
  })

  it('is the team itself when there is one, which is what the other six readers compare', () => {
    expect(teamOf({ teamId: 35 })).toBe(35)
    /* And a team made during this visit is a team like any other: its identity is below
       nought, because a `bigserial` never is (`admin/raceIds.ts`, `nextIdentity`), and
       nothing here may read that as „no team". This is the case a reading written as
       „anything that is not a positive number is nobody's team" would fail. */
    expect(teamOf({ teamId: -1 })).toBe(-1)
  })
})

describe('totals', () => {
  it('adds up every measure', () => {
    expect(totalsOf([result('000001', '2027-01-01', 5), result('000001', '2027-02-01', 3)])).toEqual({
      races: 2,
      kilometers: 20,
      ascent: 200,
      descent: 200,
      seconds: 6000,
      points: 8,
    })
  })

  it('is zero for nobody', () => {
    expect(totalsOf([]).races).toBe(0)
  })
})

describe('seasonsWithResults', () => {
  it('lists each season once, newest first', () => {
    const results = [
      result('000001', '2025-05-05', 1),
      result('000001', '2027-05-05', 1),
      result('000002', '2025-06-06', 1),
    ]

    expect(seasonsWithResults(results)).toEqual([2027, 2025])
  })
})

describe('resultsOf', () => {
  const results = [
    result('000001', '2026-01-01', 1),
    result('000001', '2027-03-03', 1),
    result('000002', '2027-04-04', 1),
  ]

  it('takes one competitor, newest first', () => {
    expect(resultsOf(results, '000001').map((r) => r.date)).toEqual(['2027-03-03', '2026-01-01'])
  })

  it('narrows to one season when asked', () => {
    expect(resultsOf(results, '000001', 2026)).toHaveLength(1)
  })
})

describe('rankingFor', () => {
  const competitors = [
    competitor('000001'),
    competitor('000002'),
    competitor('000004', { ...inBand('55+'), firstName: 'Vukašin' }),
    competitor('000003', { gender: 'F' }),
  ]

  const results = [
    result('000001', '2027-01-01', 10),
    result('000002', '2027-01-01', 6),
    result('000002', '2027-02-01', 4),
    result('000004', '2027-02-01', 4),
    result('000003', '2027-01-01', 20),
    result('000001', '2026-01-01', 99),
  ]

  it('keeps the men and the women apart', () => {
    const men = rankingFor(competitors, results, { season: 2027, gender: 'M' })

    expect(men.map((row) => row.competitor.memberNumber)).toEqual(['000002', '000001', '000004'])
    expect(rankingFor(competitors, results, { season: 2027, gender: 'F' })).toHaveLength(1)
  })

  it('sums every race of the season and no other season', () => {
    const men = rankingFor(competitors, results, { season: 2027, gender: 'M' })
    const leader = first(men)
    const second = at(men, 1)

    expect(leader.points).toBe(10)
    expect(leader.races).toBe(2)
    expect(second.points).toBe(10)
    // 99 points from 2026 must not leak into the 2027 standing.
    expect(second.races).toBe(1)
  })

  it('breaks a tie in favour of more races, never fewer', () => {
    const men = rankingFor(competitors, results, { season: 2027, gender: 'M' })

    // 000001 and 000002 both have 10 points; 000002 ran twice for them.
    expect(first(men).competitor.memberNumber).toBe('000002')
    expect(first(men).position).toBe(1)
    expect(at(men, 1).position).toBe(2)
  })

  it('leaves out anyone who did not race that season', () => {
    expect(rankingFor(competitors, results, { season: 2024, gender: 'M' })).toEqual([])
  })

  it('filters by category', () => {
    const rows = rankingFor(competitors, results, {
      season: 2027,
      gender: 'M',
      // Born in 1960, so in the oldest band in 2027 while the rest are 40-54.
      categoryCode: 'M55+',
    })

    expect(rows.map((row) => row.competitor.memberNumber)).toEqual(['000004'])
  })

  it('settles a tie the whole ladder leaves standing by the member number', () => {
    // Identical in points, kilometres, races and vertical, so nothing in PDL P12
    // separates them until the last rung: the lower member number goes ahead and
    // the places run 1, 2, 3 with nothing skipped and nothing shared.
    const level = [competitor('000005'), competitor('000002'), competitor('000004')]
    const ran = [
      result('000005', '2027-01-01', 10),
      result('000002', '2027-01-01', 10),
      result('000004', '2027-02-01', 5),
    ]

    expect(
      rankingFor(level, ran, { season: 2027, gender: 'M' }).map((row) => [
        row.competitor.memberNumber,
        row.position,
      ]),
    ).toEqual([
      // The smaller member number goes ahead, although 000005 was listed first.
      ['000002', 1],
      ['000005', 2],
      ['000004', 3],
    ])
  })
})

describe('withPlaces', () => {
  type Row = { competitor: Competitor; points: number }

  const row = (memberNumber: string, points: number): Row => ({
    competitor: competitor(memberNumber),
    points,
  })
  const byPoints = (left: Row, right: Row) => right.points - left.points
  const numberOf = (one: Row) => one.competitor.memberNumber

  it('numbers three level rows one, two, three, by member number', () => {
    const rows = [row('000004', 9), row('000002', 9), row('000005', 9), row('000001', 4)]

    expect(withPlaces(rows, byPoints, numberOf).map((one) => [numberOf(one), one.position])).toEqual(
      [
        ['000002', 1],
        ['000004', 2],
        ['000005', 3],
        ['000001', 4],
      ],
    )
  })

  it('leaves the list it was handed in the order it was handed in', () => {
    // The copy inside matters: a caller that draws the same array again would
    // otherwise find it reordered underneath it.
    const rows = [row('000004', 9), row('000002', 9)]

    withPlaces(rows, byPoints, numberOf)

    expect(rows.map(numberOf)).toEqual(['000004', '000002'])
  })

  it('numbers a list nothing ties in one by one', () => {
    const rows = [row('000004', 9), row('000002', 5)]

    expect(withPlaces(rows, byPoints, numberOf).map((one) => one.position)).toEqual([1, 2])
  })

  it('leaves an empty list empty', () => {
    expect(withPlaces<Row>([], byPoints, numberOf)).toEqual([])
  })
})

describe('categoriesOf', () => {
  it('lists the categories of one gender, sorted, and leaves the other gender out', () => {
    /* The member of the other gender is in the same band as one of these, so a
       filter that had stopped working would come back with the same three codes
       and this would still pass. She is `55+` against a man in `55+`, and the
       answer names two codes rather than three. */
    const competitors = [
      competitor('000001', { ...inBand('55+') }),
      competitor('000002', { ...inBand('25-39') }),
      competitor('000004', { ...inBand('25-39') }),
      competitor('000003', { gender: 'F', ...inBand('55+') }),
    ]

    expect(categoriesOf(competitors, [], 'M', 2027)).toEqual(['M25-39', 'M55+'])
  })

  /* **A case that moved a member between bands as the season turned stood here until 13.09.2026**,
     and one that said `categoriesOf` takes no season stood here until 30.10.2026, when the server began
     to answer the category of every season a member stands in (`Competitor.categories`, PDL, owner,
     30.10.2026: „poredak svake sezone prikazuje kategoriju te sezone"). So the season is asked again,
     and the filters of one season name the categories of that season and of no other. */
  it('names the categories of the season asked for, and a member who stands in no table of it names none', () => {
    const competitors = [
      /* 25-39 in 2027 and 40-54 in 2028: the band of each season, not of today. */
      competitor('000001', {
        category: { season: 2028, ageBand: '40-54', beginner: false },
        categories: [
          { season: 2027, ageBand: '25-39', beginner: false },
          { season: 2028, ageBand: '40-54', beginner: false },
        ],
      }),
      /* A beginner in 2027 and in his band in 2028. */
      competitor('000002', {
        category: { season: 2028, ageBand: '55+', beginner: false },
        categories: [
          { season: 2027, ageBand: '55+', beginner: true },
          { season: 2028, ageBand: '55+', beginner: false },
        ],
      }),
      /* Stands in no table of 2027 (a season held without the right to rank, or not held at all). */
      competitor('000004', { category: null, categories: [{ season: 2028, ageBand: '24-', beginner: false }] }),
    ]

    expect(categoriesOf(competitors, [], 'M', 2027)).toEqual(['M R', 'M25-39'])
    expect(categoriesOf(competitors, [], 'M', 2028)).toEqual(['M24-', 'M40-54', 'M55+'])
  })
})

describe('calendar helpers', () => {
  const sixthOfMarch: BtlEvent = {
    id: 1, slug: 'a', name: 'A', date: '2027-03-06', city: 'Beograd', country: 'RS',
    kind: 'race', description: '', link: '', startTime: '', startsAt: '', copiedFrom: null, featured: false, highlighted: false,
  }
  const secondOfMarch: BtlEvent = {
    id: 2, slug: 'b', name: 'B', date: '2027-03-02', city: 'Niš', country: 'RS',
    kind: 'race', description: '', link: '', startTime: '', startsAt: '', copiedFrom: null, featured: false, highlighted: false,
  }
  const tenthOfApril: BtlEvent = {
    id: 3, slug: 'c', name: 'C', date: '2027-04-10', city: 'Niš', country: 'RS',
    kind: 'gathering', description: '', link: '', startTime: '', startsAt: '', copiedFrom: null, featured: false, highlighted: false,
  }

  const events: BtlEvent[] = [sixthOfMarch, secondOfMarch, tenthOfApril]

  /* The two cases that stood here measured `eventsInMonth`, and it is gone since
     22.09.2026: the grid asks `monthDrawing` what each day draws, off the range of an
     event rather than off the day it was entered under (PDL P35), and nothing else in
     the portal ever asked the old question. What the second of them was really for is
     kept, because it is about the data and not about that function: a gathering with
     no race in it is in the month like anything else (owner, 10.08.2026, an event has
     a kind and no state). */
  it('draws what is not a race, because the calendar carries those too', () => {
    expect(monthsWithEvents(events)).toContain('2027-04')
  })

  it('lists the months that hold something, oldest first', () => {
    expect(monthsWithEvents(events)).toEqual(['2027-03', '2027-04'])
  })

  /* The first and the last month are inside, an empty month between two of them is too, and a race can run past the last
     day an event is entered on. */
  it.each([
    ['2027-02', false],
    ['2027-03', true],
    ['2027-04', true],
    ['2027-05', true],
    ['2027-06', true],
    ['2027-07', false],
    ['2026-12', false],
    ['2028-01', false],
  ])('the calendar reaches to %s: %s', (month, within) => {
    expect(isWithinTheCalendar(month, events, [{ date: '2027-06-01' }])).toBe(within)
  })

  it('a calendar with nothing in it reaches nowhere', () => {
    expect(isWithinTheCalendar('2027-03', [], [])).toBe(false)
  })
})

describe('defaultMonth', () => {
  const events: BtlEvent[] = [
    { id: 1, slug: 'a', name: 'A', date: '2026-03-06', city: 'x', country: 'RS', kind: 'race', description: '', link: '', startTime: '', startsAt: '', copiedFrom: null, featured: false, highlighted: false },
    { id: 2, slug: 'b', name: 'B', date: '2027-05-02', city: 'x', country: 'RS', kind: 'race', description: '', link: '', startTime: '', startsAt: '', copiedFrom: null, featured: false, highlighted: false },
  ]

  it('opens on the first month from today onwards that holds something', () => {
    expect(defaultMonth(events, '2026-08-01')).toBe('2027-05')
  })

  it('opens on the current month when that month has events', () => {
    expect(defaultMonth(events, '2026-03-15')).toBe('2026-03')
  })

  it('falls back to the last month there is once everything is past', () => {
    expect(defaultMonth(events, '2030-01-01')).toBe('2027-05')
  })

  it('falls back to today when there are no events at all', () => {
    expect(defaultMonth([], '2030-01-01')).toBe('2030-01')
  })
})

describe('monthGrid', () => {
  it('pads to whole weeks, Monday first', () => {
    // 1 May 2027 is a Saturday, so five blanks come first.
    const may = monthGrid(2027, 5)

    expect(may.slice(0, 6)).toEqual([null, null, null, null, null, 1])
    expect(may.length % 7).toBe(0)
    expect(may.filter((day) => day !== null)).toHaveLength(31)
  })

  it('needs no padding when a month starts on Monday and ends on Sunday', () => {
    // February 2027 starts on a Monday and has 28 days.
    expect(monthGrid(2027, 2)).toHaveLength(28)
  })
})

describe('the seasons a seasonal view offers', () => {
  /* Owner, 16.10.2026: „Prva sezona je 2027, pa su samim tim svi brojači na nuli";
     chosen with it, between the options put to him, that a seasonal view is always
     the running season and an empty one is not swapped for an earlier one. And
     10.10.2026: „Ne postoje obracuni liga" before 2027.

     **The day the screen is read and the days the results were run are two
     different constants in every case**, so an answer read off the results cannot
     pass for one read off the clock, nor the other way round. */
  const history = [
    result('000001', '2019-01-01', 1),
    result('000002', '2019-02-01', 1),
    result('000004', '2019-03-01', 1),
    result('000001', '2026-04-04', 1),
    result('000002', '2026-05-05', 1),
    result('000004', '2026-06-06', 1),
  ]

  it('before 2027 is 2027 alone, with full seasons of history behind it', () => {
    expect(seasonsOnOffer(history, '2026-10-16')).toEqual([2027])
  })

  it('in an empty 2027 is still 2027 alone', () => {
    expect(seasonsOnOffer(history, '2027-03-01')).toEqual([2027])
  })

  it('in 2027 with one member who has raced is 2027', () => {
    /* Three were needed before a season counted as „a field"; that rule is gone. */
    expect(seasonsOnOffer([...history, result('000001', '2027-02-02', 1)], '2027-03-01')).toEqual([
      2027,
    ])
  })

  it('in an empty 2028 is 2028 first, and 2027 after it because it was run', () => {
    const run = [
      ...history,
      result('000001', '2027-02-02', 1),
      result('000002', '2027-04-04', 1),
      result('000004', '2027-06-06', 1),
    ]

    expect(seasonsOnOffer(run, '2028-02-01')).toEqual([2028, 2027])
  })

  it('leaves the career list alone: a profile still reads every season raced', () => {
    /* `seasonsWithResults` is what a profile offers (owner, 16.10.2026: the counters
       on a profile stay career figures). Held here so that the floor above cannot be
       moved into it without this going red. */
    expect(seasonsWithResults(history)).toEqual([2026, 2019])
  })
})

describe('the seasons the table offers', () => {
  /* PDL, owner, 18.10.2026: „2028 ce tek od [11.11] moci da se izabere". The table adds the season that
     has not begun to what `seasonsOnOffer` gives, from the day the window opens; the top boards do not
     (PDL, 17.10.2026: from 1 January 2027 they hold only members with points). The day it is read and
     the day the results were run are two different constants, so the answer cannot be read off either
     for the other. */
  const raced = [result('000001', '2027-05-02', 1)]

  it('is what the boards offer, with 2028 first, from the eleventh of November 2027', () => {
    expect(seasonsOfTheTable(raced, '2027-11-21')).toEqual([2028, 2027])
    expect(seasonsOfTheTable(raced, '2027-12-31')).toEqual([2028, 2027])
    expect(seasonsOnOffer(raced, '2027-11-21')).toEqual([2027])
  })

  it('is the list of the boards before that, and after the year is over', () => {
    expect(seasonsOfTheTable(raced, '2027-11-20')).toEqual(seasonsOnOffer(raced, '2027-11-20'))
    expect(seasonsOfTheTable(raced, '2028-01-01')).toEqual(seasonsOnOffer(raced, '2028-01-01'))
    expect(seasonsOfTheTable(raced, '2028-01-01')).toEqual([2028, 2027])
  })

  it('is 2027 alone through the whole of 2026, with the window open or shut', () => {
    expect(seasonsOfTheTable([], '2026-10-15')).toEqual([2027])
    expect(seasonsOfTheTable([], '2026-11-10')).toEqual([2027])
    expect(seasonsOfTheTable([], '2026-11-11')).toEqual([2027])
    expect(seasonsOfTheTable([], '2026-12-31')).toEqual([2027])
  })

  it('lists a season once when the results already hold it', () => {
    expect(seasonsOfTheTable([...raced, result('000001', '2028-01-05', 1)], '2027-11-21')).toEqual([
      2028,
      2027,
    ])
  })
})

describe('a result that names no member', () => {
  /* IT IS NOT IN ANY FIGURE, and that is the reading side of the owner's own
   * decision (ADL A44, 11.09.2026): a person is a `competitor` from the day they
   * register and a MEMBER when they are given a number, so `/api/results` answers
   * with `null` for a run by somebody who has none. The cost he took with it was
   * „svaki upit koji racuna da broj postoji mora da kaze `member_number is not
   * null`".
   *
   * **Nothing is not a member, so it must not be counted as one.** Every figure
   * below gathers results into a map keyed by the number; with `null` left in,
   * everybody who raced without one is a single „member" holding the sum of all
   * of them.
   *
   * **Two of them, of two different people and on two different days**, because a
   * single unnumbered row proves nothing: one row makes an entry of one whether
   * it is counted as one person or thirty, and the whole fault is what happens
   * when there are two.
   *
   * **Stated as „the same answer as if they were not there"**, rather than as a
   * figure written out here. The rule is that they do not take part, and a
   * written-out figure would also pass on a reading that let them in and happened
   * to land on the same number.
   *
   * **Where the case ends and the compiler starts.** Only two readings change
   * their ANSWER: these two. The rest (`rankingFor`, `tallyOf`, `rankTeams`,
   * `bestSingleRaces`, `leagueTable`) look their map up by a competitor's number,
   * which is never nothing, so the entry filed under nothing was built and never
   * read. There is no case that can fail on those, and saying so is the honest
   * half: what holds them is that nothing in the portal is keyed by a member
   * number that might be nothing any more, so a reading that drops `numbered`
   * does not compile, and the build is in the gate.
   *
   * Invisible until the switch of 21.09.2026: the generated file has nothing missing
   * a number, while on QA all 264 rows of `/api/results` answer with `null`. */
  const anybody = [
    result('000001', '2026-01-01', 10),
    result('000001', '2026-02-01', 20),
    result('000002', '2026-03-01', 30),
  ]

  const nobody = [
    result(null, '2026-04-01', 10, { distanceKm: 4, raceId: 71 }),
    result(null, '2026-05-01', 20, { distanceKm: 6, raceId: 72 }),
  ]

  it('is in nobody`s totals, and does not become a member of its own', () => {
    /* Measured before this line was here: the two rows above came back as one
       entry of `{ races: 2, kilometers: 10, points: 30 }` filed under nothing,
       which is two strangers read as one person. */
    expect([...totalsByMember([...anybody, ...nobody]).entries()]).toEqual([
      ...totalsByMember(anybody).entries(),
    ])
  })

  it('is drawn by a screen that draws runs, and leads to nobody', () => {
    /* The other half of the rule, for a table of runs rather than a table of
       people: the row is still a run that happened, so it is not thrown away, and
       what it has instead of a member is nothing (`EventDetail`).

       Both answers in one case, because either alone is half a statement: a
       reading that always answered nothing would pass on the second line, and one
       that never did would pass on the first. */
    const who = competitor('000001')
    const byNumber = new Map([[who.memberNumber, who]])

    expect(memberOf(byNumber, at(anybody, 0))).toBe(who)
    expect(memberOf(byNumber, at(nobody, 0))).toBeUndefined()
  })
})

describe('the five lengths, in one order', () => {
  it('runs shortest to longest, and nothing else decides it', () => {
    /* The ring on a profile, the legend under the calendar, the turning chart on
       the front page and the row of filter buttons all take their order from
       this one array (owner, 01.08.2026). It read short, long, half, marathon,
       ultra until then, which put the long races between the short ones and the
       half marathons, and nothing in the suite noticed when it was put right,
       which is why this is here. */
    expect(CATEGORIES).toEqual(['short', 'half', 'long', 'marathon', 'ultra'])
  })

  it('names every length exactly once, so nothing can be shown twice or dropped', () => {
    expect(new Set(CATEGORIES).size).toBe(CATEGORIES.length)
  })
})

describe('monthFrom', () => {
  /* `?mesec=2026` has a year and no month. It passed straight through, and
     `Number('')` is 0 rather than NaN, so the calendar drew a thirty-one day
     grid headed January 2026 over the columns of December 2025 with every real
     event missing. Nothing threw. */
  it.each([
    ['2027-05', '2027-05'],
    ['2026', '2026-08'],
    ['2027-13', '2026-08'],
    ['2027-00', '2026-08'],
    ['mesec', '2026-08'],
    ['', '2026-08'],
  ])('reads %s as %s', (asked, expected) => {
    expect(monthFrom(asked, '2026-08')).toBe(expected)
  })

  it('falls back when the address says nothing at all', () => {
    expect(monthFrom(null, '2026-08')).toBe('2026-08')
  })
})

describe('rankTeams', () => {
  /**
   * A team, with its slug and its name kept apart from its id.
   *
   * The last rung of the team ladder is the id, and it is the only one of the
   * three that may ever decide anything: a slug is made out of the name
   * (`admin/entityForms.ts`) and changes when the team is renamed, which is the
   * one thing a last rung must never do.
   *
   * The default is the plainest thing that keeps the three apart as strings. The
   * one test that reaches the last rung needs more than that and says so where
   * it stands: two rows leave only two possible orders, so it hands in a slug
   * and a name of its own, both in the order the id does not give.
   */
  const team = (id: number, sorting: { slug?: string; name?: string } = {}): Team => ({
    id,
    slug: sorting.slug ?? `tim-${id}`,
    crop: { x: 0.5, y: 0.5, size: 1 },
    name: sorting.name ?? `Tim ${id}`,
    city: 'Beograd',
    country: 'RS',
    organizerMemberNumber: '000001',
    bio: '',
    logo: null,
    smallLogo: null,
    alsoInTheTeam: [],
  })

  it('sums every member, without normalising for team size', () => {
    const teams = [team(1), team(2)]
    const competitors = [
      competitor('000001', { teamId: 1, teamSince: 2027 }),
      competitor('000002', { teamId: 2, teamSince: 2027 }),
      competitor('000004', { teamId: 2, teamSince: 2027 }),
    ]
    const results = [
      result('000001', '2027-01-01', 30),
      result('000002', '2027-01-01', 20),
      result('000004', '2027-01-01', 20),
    ]

    // b wins with 40 against 30, although its average per member is lower.
    expect(rankTeams(teams, competitors, results, 2027).map((row) => row.team.id)).toEqual([2, 1])
  })

  /* The ladder from PDL P12 as the owner gave it on 11.08.2026: points, races,
     kilometres, time on the course. The size of the team was the second rung
     until that day, and these three tests are what tells the two apart. */
  it('breaks a tie on points by the races, not by the size of the team', () => {
    const teams = [team(4), team(5)]
    const competitors = [
      competitor('000001', { teamId: 4, teamSince: 2027 }),
      competitor('000002', { teamId: 5, teamSince: 2027 }),
      competitor('000004', { teamId: 5, teamSince: 2027 }),
    ]
    const results = [
      // One member, twenty points, three races.
      result('000001', '2027-01-01', 10),
      result('000001', '2027-02-01', 5),
      result('000001', '2027-03-01', 5),
      // Two members, twenty points between them, two races.
      result('000002', '2027-01-01', 10),
      result('000004', '2027-01-01', 10),
    ]

    const winner = first(rankTeams(teams, competitors, results, 2027))

    // The bigger team held this place until 11.08.2026, on the same numbers.
    expect(winner.team.id).toBe(4)
    expect(winner.members).toBe(1)
  })

  it('puts the races above the kilometres, and not the other way round', () => {
    /* The owner named the four in order on 11.08.2026: „BTL bodovi (što više),
       broj trka (što više), kilometri (što više), vreme na stazi (što više)".
       The two middle rungs were never told apart until this test: every other
       case had the same team ahead on both, so swapping them changed nothing. */
    const teams = [team(6), team(7)]
    const competitors = [
      competitor('000001', { teamId: 6, teamSince: 2027 }),
      competitor('000002', { teamId: 7, teamSince: 2027 }),
    ]
    const results = [
      // Three races, ten points, thirty kilometres in all.
      result('000001', '2027-01-01', 4, { distanceKm: 10 }),
      result('000001', '2027-02-01', 3, { distanceKm: 10 }),
      result('000001', '2027-03-01', 3, { distanceKm: 10 }),
      // One race, the same ten points, and twice the distance.
      result('000002', '2027-01-01', 10, { distanceKm: 60 }),
    ]

    expect(rankTeams(teams, competitors, results, 2027).map((row) => row.team.id)).toEqual([
      6,
      7,
    ])
  })

  it('goes on to the kilometres when the points and the races are level too', () => {
    const teams = [team(8), team(9)]
    const competitors = [
      competitor('000001', { teamId: 8, teamSince: 2027 }),
      competitor('000002', { teamId: 9, teamSince: 2027 }),
    ]
    const results = [
      result('000001', '2027-01-01', 10, { distanceKm: 10 }),
      result('000002', '2027-01-01', 10, { distanceKm: 30 }),
    ]

    expect(rankTeams(teams, competitors, results, 2027).map((row) => row.team.id)).toEqual([
      9,
      8,
    ])
  })

  it('goes on to the time on the course when the kilometres are level too', () => {
    const teams = [team(10), team(11)]
    const competitors = [
      competitor('000001', { teamId: 10, teamSince: 2027 }),
      competitor('000002', { teamId: 11, teamSince: 2027 }),
    ]
    const results = [
      result('000001', '2027-01-01', 10, { distanceKm: 10, seconds: 3000 }),
      result('000002', '2027-01-01', 10, { distanceKm: 10, seconds: 4000 }),
    ]

    // Everything above is level, and the last rung is volume like all the
    // others: more time on the course, not less.
    expect(rankTeams(teams, competitors, results, 2027).map((row) => row.team.id)).toEqual([
      11,
      10,
    ])
  })

  it('settles a tie the whole ladder leaves standing, and shares no place', () => {
    /* Only `a` and `b` reach the last rung: `c` is separated on points before it.
       Two rows leave only two possible orders, so the slug and the name cannot be
       told apart from each other here; what they can be told apart from is the
       id, and that is what the rung is. Both are therefore set to the order the
       id does not give, so a rung moved onto either one is a rung that puts `b`
       first, and the test says so. */
    const teams = [
      team(2, { slug: 'tim-1', name: 'Tim 1' }),
      team(1, { slug: 'tim-2', name: 'Tim 2' }),
      team(3, { slug: 'tim-3', name: 'Tim 3' }),
    ]
    const competitors = [
      competitor('000001', { teamId: 1, teamSince: 2027 }),
      competitor('000002', { teamId: 2, teamSince: 2027 }),
      competitor('000004', { teamId: 3, teamSince: 2027 }),
      /* A second member for `b`, so the three teams differ in size while every
         rung of the ladder leaves them level. Written with one member each, a
         head count put back as a fifth rung would change nothing and no test
         would notice it (PDL P12, 11.08.2026: the size is not a rung). */
      competitor('000005', { teamId: 2, teamSince: 2027 }),
    ]
    const results = [
      result('000001', '2027-01-01', 10),
      result('000002', '2027-01-01', 10),
      result('000004', '2027-01-01', 5),
    ]

    const ranked = rankTeams(teams, competitors, results, 2027)

    // No shared place: the team's own id is the last rung, so two teams the
    // ladder leaves level are still 1 and 2, and the board does not shuffle
    // between two recounts of the same data (PDL P12).
    expect(ranked.map((row) => row.position)).toEqual([1, 2, 3])
    expect(ranked.map((row) => row.team.id)).toEqual([1, 2, 3])
  })

  it('counts the roster of the season being shown, not of today', () => {
    /* A team is a thing of one season, so a standing headed by a year has to be
       that year's team. Somebody who joined in 2021 was not in it in 2020, and
       somebody who joins for 2027 is not in it in 2026 however much they raced. */
    const teams = [team(1)]
    const competitors = [
      competitor('000001', { teamId: 1, teamSince: 2021 }),
      competitor('000002', { teamId: 1, teamSince: 2027 }),
      competitor('000003'),
    ]
    const results = [result('000001', '2020-05-01', 30), result('000002', '2020-05-01', 40)]

    const in2020 = first(rankTeams(teams, competitors, results, 2020))
    expect(in2020.members).toBe(0)
    expect(in2020.totals.points).toBe(0)

    const in2021 = first(rankTeams(teams, competitors, results, 2021))
    expect(in2021.members).toBe(1)
    expect(in2021.totals.points).toBe(30)

    expect(first(rankTeams(teams, competitors, results, 2027)).members).toBe(2)
  })

  it('counts a member his team names in place of his record, from the season it gives with him', () => {
    /* PDL, odeljak 16, [ODLUKA 27.09.2026, owner]: a member who hides his profile has no team
       on his record for a reader who may not read a hidden profile, and „ako je deo tima, njegovo ime se vidi
       u timu i bodovi koje je doneo". The server names him on the team instead
       (`Team.alsoInTheTeam`), so the sum and the head count have to read it.

       Two seasons, because the team gives the season with him and the rule reads it like any
       other: he is in team 1 from 2028, so 2027 is the year that tells „from the season it
       gives" apart from „always". Team 2 stands on 15 points in 2028, between team 1 with him
       (17) and team 1 without him (10), so leaving him out changes the ORDER and not only a
       number. */
    const teams = [{ ...team(1), alsoInTheTeam: [{ memberNumber: '000002', since: 2028 }] }, team(2)]
    const competitors = [
      competitor('000001', { teamId: 1, teamSince: 2027 }),
      competitor('000002', { profileHidden: true }),
      competitor('000003', { teamId: 2, teamSince: 2027 }),
    ]
    const in2027 = [result('000001', '2027-05-01', 10), result('000002', '2027-05-01', 7)]
    const in2028 = [
      result('000001', '2028-05-01', 10),
      result('000002', '2028-05-01', 7),
      result('000003', '2028-05-01', 15),
    ]

    expect(
      rankTeams(teams, competitors, in2028, 2028).map((row) => [row.team.id, row.members, row.totals.points]),
    ).toEqual([
      [1, 2, 17],
      [2, 1, 15],
    ])
    expect(
      rankTeams(teams, competitors, in2027, 2027).map((row) => [row.team.id, row.members, row.totals.points]),
    ).toEqual([
      [1, 1, 10],
      [2, 1, 0],
    ])
  })
})

describe('membersOf', () => {
  /* The one place the two doors a member of a team is named on are put together: his record,
     and - for a member who hides his profile, read by a visitor - the team's own answer. */
  const theTeam = (alsoInTheTeam: Team['alsoInTheTeam'] = []): Team => ({
    id: 7,
    slug: 'tim-7',
    name: 'Tim 7',
    city: 'Beograd',
    country: 'RS',
    bio: '',
    logo: null,
    smallLogo: null,
    crop: null,
    alsoInTheTeam,
  })

  const named = (team: Team, competitors: Competitor[]) =>
    membersOf(team, competitors)
      .map((one) => `${one.competitor.memberNumber} ${String(one.since)}`)
      .sort()

  it('names a member off his record, and one his team names, each with his own season', () => {
    /* 000003 is in ANOTHER team, so a reading that took every record named on any team is a
       third name here; 000002 has nothing on his record, so a reading of the records alone is
       one name short. */
    const competitors = [
      competitor('000001', { teamId: 7, teamSince: 2027 }),
      competitor('000002', { profileHidden: true }),
      competitor('000003', { teamId: 8, teamSince: 2027 }),
    ]

    expect(named(theTeam([{ memberNumber: '000002', since: 2028 }]), competitors)).toEqual([
      '000001 2027',
      '000002 2028',
    ])
  })

  it('counts a member once when both doors name him, and takes his record over the team', () => {
    /* One visit can still hold the list as somebody signed in and the teams as a visitor: a
       screen that is open when the reader changes keeps what it read (`session/theCachesFollowTheReader.ts`
       says where that stops). An answer already on its way no longer lands in the cache after the
       session has dropped it, which this said until PR 618; it reaches only the screen that asked.
       Signing in no longer does it on its own, which is what this said until 02.10.2026. Then the
       same member stands on both doors. The seasons differ here only so the
       case can say WHICH door was believed; on the server they are one membership and one number. */
    const competitors = [competitor('000002', { teamId: 7, teamSince: 2027 })]

    expect(named(theTeam([{ memberNumber: '000002', since: 2028 }]), competitors)).toEqual([
      '000002 2027',
    ])
  })

  it('leaves out a member the team names and the list does not carry', () => {
    /* The list is the members whose fee is standing, so a number it does not carry has no
       name, no category and no row to draw; the record would have said the same by not being
       there. */
    const competitors = [competitor('000001', { teamId: 7, teamSince: 2027 })]

    expect(named(theTeam([{ memberNumber: '000099', since: 2027 }]), competitors)).toEqual([
      '000001 2027',
    ])
  })
})

/* The board of best progress. The measure is the points gained on the season
 * before (PDL P12, 30.07.2026); the rungs under it are derived, and are marked as
 * derived where they are written (BY_PROGRESS in derive.ts). */
describe('topByProgress', () => {
  it('stands empty in 2027, because the season before it is not a season of the league', () => {
    /* PDL P27: „nijedan istorijski rezultat ne ulazi u tabele, rang liste, priznanja ni „all
       time" statistiku. Sezona 2027. počinje od nule za sve." The imported 2026 is history, so
       the gain below is not a gain on anything the league counted. */
    const competitors = [competitor('000001'), competitor('000002')]
    const results = [
      result('000001', '2026-03-03', 10),
      result('000001', '2027-04-04', 40),
      result('000002', '2026-05-05', 10),
      result('000002', '2027-06-06', 20),
    ]

    expect(topByProgress(competitors, results, 2027, 10)).toEqual([])
  })

  it('measures the gain against the season before, and orders by it', () => {
    const competitors = [competitor('000001'), competitor('000002')]
    const results = [
      result('000001', '2027-01-01', 100),
      result('000001', '2028-01-01', 150),
      result('000002', '2027-01-01', 10),
      // Twice the points of the first, and a smaller gain. The board is about
      // the gain, so the smaller total is ahead.
      result('000002', '2028-01-01', 40),
    ]

    const ranked = topByProgress(competitors, results, 2028, 10)

    expect(ranked.map((row) => row.competitor.memberNumber)).toEqual(['000001', '000002'])
    expect(ranked.map((row) => row.gain)).toEqual([50, 30])
    expect(ranked.map((row) => row.previousPoints)).toEqual([100, 10])
  })

  it('leaves out whoever did not race the season before', () => {
    const competitors = [competitor('000001'), competitor('000002'), competitor('000003')]
    const results = [
      result('000001', '2027-01-01', 10),
      result('000001', '2028-01-01', 20),
      // A first season of 500 points is not a gain of 500, it is no gain at all:
      // there is nothing to have gained on.
      result('000002', '2028-01-01', 500),
      // And a member who raced the season before and not this one has no season
      // to be measured.
      result('000003', '2027-01-01', 300),
    ]

    expect(topByProgress(competitors, results, 2028, 10).map((row) => row.competitor.memberNumber))
      .toEqual(['000001'])
  })

  it('leaves out whoever went backwards, and empties the board when nobody gained', () => {
    const competitors = [competitor('000001'), competitor('000002')]
    const results = [
      // Fell from 100 to 40. Not progress by any reading of the word, and a
      // board of best progress that ends in minus figures says the opposite of
      // its own name (owner, 30.07.2026).
      result('000001', '2027-01-01', 100),
      result('000001', '2028-01-01', 40),
      // Exactly level: no gain either.
      result('000002', '2027-01-01', 50),
      result('000002', '2028-01-01', 50),
    ]

    expect(topByProgress(competitors, results, 2028, 10)).toEqual([])
  })

  it('goes on to the points of the season when two gains are level', () => {
    const competitors = [competitor('000001'), competitor('000002')]
    const results = [
      result('000001', '2027-01-01', 10),
      result('000001', '2028-01-01', 30),
      result('000002', '2027-01-01', 100),
      // The same gain of 20, from a season three times the size.
      result('000002', '2028-01-01', 120),
    ]

    expect(topByProgress(competitors, results, 2028, 10).map((row) => row.competitor.memberNumber))
      .toEqual(['000002', '000001'])
  })

  it('goes on to the races when the gain and the season are level too', () => {
    const competitors = [competitor('000001'), competitor('000002')]
    const results = [
      result('000001', '2027-01-01', 10),
      result('000001', '2028-01-01', 30),
      result('000002', '2027-01-01', 10),
      // The same gain and the same points of the season, over two races rather
      // than one. Volume decides, never efficiency (PDL P12).
      result('000002', '2028-01-01', 15),
      result('000002', '2028-02-02', 15),
    ]

    expect(topByProgress(competitors, results, 2028, 10).map((row) => row.competitor.memberNumber))
      .toEqual(['000002', '000001'])
  })

  it('settles a tie the whole ladder leaves standing, and shares no place', () => {
    const competitors = [competitor('000002'), competitor('000001'), competitor('000003')]
    const results = [
      result('000001', '2027-01-01', 10),
      result('000001', '2028-01-01', 30),
      result('000002', '2027-01-01', 10),
      result('000002', '2028-01-01', 30),
      result('000003', '2027-01-01', 10),
      result('000003', '2028-01-01', 20),
    ]

    const ranked = topByProgress(competitors, results, 2028, 10)

    expect(ranked.map((row) => row.position)).toEqual([1, 2, 3])
    expect(ranked.map((row) => row.competitor.memberNumber)).toEqual([
      '000001',
      '000002',
      '000003',
    ])
  })

  it('stops at the places the board has', () => {
    const competitors = [competitor('000001'), competitor('000002')]
    const results = [
      result('000001', '2027-01-01', 10),
      result('000001', '2028-01-01', 40),
      result('000002', '2027-01-01', 10),
      result('000002', '2028-01-01', 20),
    ]

    expect(topByProgress(competitors, results, 2028, 1)).toHaveLength(1)
  })
})

describe('topByCategory', () => {
  const competitors = [competitor('000001'), competitor('000002'), competitor('000004')]
  const results = [
    result('000001', '2027-01-01', 1),
    result('000001', '2027-02-01', 1),
    result('000002', '2027-03-01', 1),
    result('000004', '2026-01-01', 1),
    { ...result('000002', '2027-04-01', 1), category: 'marathon' as const },
  ]

  it('counts one length, in one season, tallest first', () => {
    const columns = topByCategory(competitors, results, 2027, 'short', 10)

    expect(columns.map((one) => one.competitor.memberNumber)).toEqual(['000001', '000002'])
    expect(first(columns).races).toBe(2)
    expect(first(columns).position).toBe(1)
  })

  it('leaves out anyone who ran none of that length', () => {
    // 000004 ran, but in another season, and 000002 ran only one marathon.
    expect(topByCategory(competitors, results, 2027, 'marathon', 10)).toHaveLength(1)
    expect(topByCategory(competitors, results, 2027, 'ultra', 10)).toEqual([])
  })

  it('stops at the limit it is given', () => {
    expect(topByCategory(competitors, results, 2027, 'short', 1)).toHaveLength(1)
  })
})

describe('topByCategory, when the count ties', () => {
  /* Every rung of the ladder from PDL P12, in order: the number of races, then
   * the points, the kilometres and the vertical of exactly those races, then the
   * earlier day, and finally the member number.
   *
   * Everybody here ran two halves, so the count settles nothing on its own. The
   * list is deliberately written in the reverse of the answer: ordering by the
   * count alone leaves the input order standing, which is the fault this covers.
   */
  const competitors = [
    competitor('000011'),
    competitor('000009'),
    competitor('000008'),
    competitor('000007'),
    competitor('000005'),
    competitor('000004'),
    competitor('000002'),
  ]

  const half = (memberNumber: string, date: string, points: number, extra: Partial<Result> = {}) =>
    result(memberNumber, date, points, { category: 'half', distanceKm: 21.1, ...extra })

  const results = [
    // Most points from the two halves.
    half('000002', '2027-01-01', 12),
    half('000002', '2027-04-01', 12),
    // Level on points, and 51.1 km beats 42.2.
    half('000004', '2027-01-01', 5),
    half('000004', '2027-04-01', 5, { distanceKm: 30 }),
    // Level on points and kilometres, so the vertical of those races decides.
    half('000005', '2027-01-01', 5, { ascentM: 300 }),
    half('000005', '2027-04-01', 5),
    // Level down to the vertical; 000007 reached two halves in March, 000008 in
    // May, and the earlier day wins.
    half('000007', '2027-01-01', 5),
    half('000007', '2027-03-01', 5),
    // Written newest first on purpose: the day the count was reached is the last
    // such race of the season, whatever order the results arrive in.
    half('000008', '2027-05-01', 5),
    half('000008', '2027-01-01', 5),
    // A marathon of 500 points in the same season. It must not lift 000008 on
    // the half marathon board: the rungs read those two halves and nothing else.
    result('000008', '2027-06-01', 500, { category: 'marathon', distanceKm: 42.2 }),
    // Level with each other on every rung there is.
    half('000009', '2027-01-01', 1),
    half('000009', '2027-02-01', 1),
    half('000011', '2027-01-01', 1),
    half('000011', '2027-02-01', 1),
  ]

  it('takes the whole ladder in order, and reads it from those races only', () => {
    expect(
      topByCategory(competitors, results, 2027, 'half', 10).map((one) => [
        one.competitor.memberNumber,
        one.position,
      ]),
    ).toEqual([
      ['000002', 1],
      ['000004', 2],
      ['000005', 3],
      ['000007', 4],
      ['000008', 5],
      // Nothing separates these two until the last rung, so the smaller member
      // number takes the sixth place and the other the seventh.
      ['000009', 6],
      ['000011', 7],
    ])
  })

  it('keeps the whole ladder when the board is cut off at the limit', () => {
    // The rung below the count is what decides who the fifth place belongs to,
    // so cutting the board must not hand it to whoever was listed first.
    expect(
      topByCategory(competitors, results, 2027, 'half', 5).map(
        (one) => one.competitor.memberNumber,
      ),
    ).toEqual(['000002', '000004', '000005', '000007', '000008'])
  })
})

describe('topByKilometers', () => {
  /* Every rung of the ladder is exercised here, in order: kilometres, then
   * points, then more races, then vertical, and finally two rows that stay level
   * all the way down.
   *
   * Points moved from the fourth rung to the second on 22.08.2026, in the
   * owner's fourth reading of the article „Izjednačenje". The fixture is unchanged and the order
   * it produces is not, which is the point of leaving it alone: the same six
   * members come out in a different order because the rule changed, not because
   * the data did. */
  const competitors = [
    competitor('000001'),
    competitor('000002'),
    competitor('000004'),
    competitor('000005'),
    competitor('000007'),
    competitor('000008'),
  ]
  const results = [
    result('000001', '2027-01-01', 1, { distanceKm: 30 }),
    result('000002', '2027-01-01', 1, { distanceKm: 20 }),
    result('000008', '2027-01-01', 1, { distanceKm: 20 }),
    result('000004', '2027-01-01', 1, { distanceKm: 10 }),
    result('000004', '2027-02-01', 1, { distanceKm: 10 }),
    result('000005', '2027-01-01', 1, { distanceKm: 20, ascentM: 500 }),
    result('000007', '2027-01-01', 9, { distanceKm: 20 }),
    result('000002', '2026-01-01', 1, { distanceKm: 500 }),
  ]

  it('takes the whole ladder in order, and never rewards the smaller volume', () => {
    const rows = topByKilometers(competitors, results, 2027, 10)

    expect(rows.map((row) => row.competitor.memberNumber)).toEqual([
      // 30 km beats every 20 km.
      '000001',
      // Level on 20 km, and nine points beat every other tally.
      '000007',
      // Two points beat one, before the count of races is ever asked.
      '000004',
      // One point each and one race each, so the vertical decides.
      '000005',
      // Level down to the last rung, which is the member number: the smaller
      // one takes the fifth place and the other the sixth.
      '000002',
      '000008',
    ])
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3, 4, 5, 6])
    expect(first(rows).kilometers).toBe(30)
  })

  it('counts one season and stops at the limit it is given', () => {
    // 000002 ran 500 km in 2026, which the 2027 board knows nothing about.
    expect(topByKilometers(competitors, results, 2027, 2).map((row) => row.kilometers)).toEqual([
      30, 20,
    ])
    expect(topByKilometers(competitors, results, 2025, 10)).toEqual([])
  })

  it('gives the place to whoever got there first, before sharing it', () => {
    /* The rung under all the measures, from PDL P12 and the article „Izjednačenje" of the
       rulebook: two rows level on kilometres, points, races and vertical are
       settled by who reached the count earlier. The board of races by length already had it and this one did
       not, so the two were left in whatever order they came in and shared a place
       they were not level on. */
    const level = [
      result('000002', '2027-06-01', 1, { distanceKm: 20 }),
      result('000008', '2027-03-01', 1, { distanceKm: 20 }),
    ]

    expect(
      topByKilometers([competitor('000002'), competitor('000008')], level, 2027, 10).map((row) => [
        row.competitor.memberNumber,
        row.position,
      ]),
    ).toEqual([
      ['000008', 1],
      ['000002', 2],
    ])
  })
})

describe('rankMembers', () => {
  /* The members of a team, ordered by what each brought to it. The page used to
     number the rows and sort on points alone, so two members level on points were
     given 1 and 2 by the order they happened to be in (PDL P12). */
  const members = [competitor('000002'), competitor('000008'), competitor('000004')]

  it('settles a place nothing separates by member number, and keeps everybody who is in the team', () => {
    const results = [
      result('000002', '2027-01-01', 10),
      result('000008', '2027-01-01', 10),
      result('000004', '2027-01-01', 20),
    ]

    expect(
      rankMembers(members, results).map((row) => [row.competitor.memberNumber, row.position]),
    ).toEqual([
      ['000004', 1],
      ['000002', 2],
      ['000008', 3],
    ])
  })

  it('leaves the member who has not raced yet in the team, at the bottom', () => {
    const rows = rankMembers(members, [result('000002', '2027-01-01', 10)])

    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3])
    expect(first(rows).competitor.memberNumber).toBe('000002')
  })
})

describe('topByTimeOnCourse', () => {
  const competitors = [
    competitor('000001'),
    competitor('000002'),
    competitor('000004'),
    competitor('000005'),
    competitor('000007'),
    competitor('000008'),
  ]
  const results = [
    result('000001', '2027-01-01', 1),
    result('000001', '2027-02-01', 1),
    result('000002', '2027-01-01', 1, { seconds: 5000 }),
    result('000004', '2027-01-01', 1, { seconds: 5000, ascentM: 300 }),
    result('000005', '2027-01-01', 1, { seconds: 5000, distanceKm: 15 }),
    // Level on time with 000005 and short of it on kilometres, and ahead of it
    // anyway: points are the rung directly under the time since 22.08.2026.
    result('000008', '2027-01-01', 9, { seconds: 5000 }),
    // Level with 000002 on every rung this board has.
    result('000007', '2027-01-01', 1, { seconds: 5000 }),
  ]

  it('ranks by time, settles a level time by volume, and the rest by member number', () => {
    const rows = topByTimeOnCourse(competitors, results, 2027, 10)

    expect(rows.map((row) => [row.competitor.memberNumber, row.position])).toEqual([
      // Two races, 6000 seconds in all.
      ['000001', 1],
      /* Level on time, and nine points beat one. This is the whole of the
         owner's fourth reading of the article „Izjednačenje" on this board: before 22.08.2026
         points were not a measure here at all, and 000008 came fourth on the
         member number behind three members it out-scored nine to one. */
      ['000008', 2],
      // Level on time and points, and 15 km beats 10 km.
      ['000005', 3],
      // Level on time, points, kilometres and races, so the vertical decides.
      ['000004', 4],
      // Nothing left but the member number, so the smaller one goes ahead.
      ['000002', 5],
      ['000007', 6],
    ])
  })
})

describe('bestSingleRaces', () => {
  const competitors = [competitor('000001'), competitor('000002'), competitor('000004')]
  const results = [
    result('000001', '2027-01-01', 20),
    result('000002', '2027-01-01', 10, { distanceKm: 15 }),
    result('000004', '2027-01-01', 10),
    result('000001', '2027-02-01', 10),
    result('000001', '2027-03-01', 10),
    result('000002', '2026-01-01', 99),
    /* Nobody by this number: not on the list, and no `runner` to stand him in out of (`theFieldOf`), so
       not a place. A number the list does not carry but a runner names is a member whose fee has lapsed,
       and he IS a place in a season he ran (`data/lapsedInAnEarlierSeason.test.ts`). */
    result('M9999', '2027-01-01', 50, { runner: null }),
  ]

  it('settles two level races by the season behind them, points before kilometres', () => {
    /* The third rung, rewritten by the owner on 22.08.2026 (the article „Izjednačenje"): what a
       member took in the whole season, and only then their kilometres in it. The
       count of races in the season was a rung until that day and is not one now.

       Both members here ran the same race for the same points over the same
       distance, so the board has to reach the season to separate them. 000001
       took four times the points over a ninth of the kilometres: under the rule
       as it stood, 000002 went ahead on 110 km against 11. */
    const twoLevel = [competitor('000001'), competitor('000002')]
    const seasons = [
      result('000001', '2027-01-01', 10),
      result('000001', '2027-02-01', 30, { distanceKm: 1 }),
      result('000002', '2027-01-01', 10),
      result('000002', '2027-02-01', 1, { distanceKm: 100 }),
    ]

    expect(
      bestSingleRaces(twoLevel, seasons, 2027, 10).map((row) => [
        row.competitor.memberNumber,
        row.result.points,
      ]),
    ).toEqual([
      ['000001', 30],
      ['000001', 10],
      ['000002', 10],
      ['000002', 1],
    ])
  })

  it('takes the kilometres of the season under the points of it, and counts no races', () => {
    /* The two rungs under the season's points, and both were unmeasured. Taking
       the kilometres out left the member number to settle a pair the article
       separates, and putting the count of races back — which the article „Izjednačenje" struck on
       22.08.2026 — sent three small races ahead of two large ones. Whole suite
       green either way.

       000001 and 000002 are level on the race and on the season's points, so the
       kilometres decide; 000002 has more races and fewer kilometres, which is
       what tells the two rungs apart. */
    const two = [competitor('000001'), competitor('000002')]
    const seasons = [
      result('000001', '2027-01-01', 10),
      result('000001', '2027-02-01', 20, { distanceKm: 40 }),
      result('000002', '2027-01-01', 10),
      result('000002', '2027-02-01', 10, { distanceKm: 1 }),
      result('000002', '2027-03-01', 10, { distanceKm: 1 }),
    ]

    expect(
      bestSingleRaces(two, seasons, 2027, 10)
        .filter((row) => row.result.points === 10 && row.result.distanceKm === 10)
        .map((row) => row.competitor.memberNumber),
    ).toEqual(['000001', '000002'])

    /* And the kilometres against the member number, which is the only way to see
       that rung at all: level on everything above it, the pair with the rung
       gone falls to the number, and the number happens to agree with the
       kilometres in the pair above. Here it disagrees, so taking the rung out
       reverses the two. */
    const other = [competitor('000003'), competitor('000004')]
    const levelOnPoints = [
      result('000003', '2027-01-01', 10),
      result('000003', '2027-02-01', 20, { distanceKm: 1 }),
      result('000004', '2027-01-01', 10),
      result('000004', '2027-02-01', 20, { distanceKm: 50 }),
    ]

    expect(
      bestSingleRaces(other, levelOnPoints, 2027, 10)
        .filter((row) => row.result.points === 10 && row.result.distanceKm === 10)
        .map((row) => row.competitor.memberNumber),
    ).toEqual(['000004', '000003'])
  })

  it('ranks one result at a time, down the ladder, and only for the season asked for', () => {
    const rows = bestSingleRaces(competitors, results, 2027, 10)

    expect(rows.map((row) => row.result.points)).toEqual([20, 10, 10, 10, 10])
    expect(rows.map((row) => row.competitor.memberNumber)).toEqual([
      '000001',
      // Level on points, and the longer race comes first.
      '000002',
      // Level on points and length; 000001 has the bigger season behind it.
      '000001',
      '000001',
      '000004',
    ])
    // The 99 points 000002 scored in 2026 belong to the 2026 board.
    expect(rows.every((row) => row.result.date.startsWith('2027'))).toBe(true)
  })

  it('stops at the limit it is given', () => {
    expect(bestSingleRaces(competitors, results, 2027, 2)).toHaveLength(2)
  })
})

/* The board of the front page (PDL P14). The places that are won come first, and
 * the rest are held by members who have joined and not yet raced, so the widget
 * is never a row of empty rings in the first weeks of a season. */
/* **Two kinds of day, and never one constant for both.** The day a board is READ decides whether
 * it is topped up (owner, 17.10.2026); the date a result was run on decides which season it is
 * in. A case that gave them the same value would be satisfied by a rule that asked either. */
const THE_DAY_BEFORE = '2026-12-31'
const THE_FIRST_DAY = '2027-01-01'

describe('boardOfTen', () => {
  const twelve = Array.from({ length: 12 }, (_, index) =>
    competitor(String(index + 1).padStart(6, '0')),
  )

  it('puts everybody who has scored first, in order, and marks them as ranked', () => {
    const board = boardOfTen(
      twelve,
      [result('000005', '2027-03-01', 20), result('000009', '2027-03-01', 40)],
      2027,
      'M',
      THE_DAY_BEFORE,
    )

    expect(board.slice(0, 2)).toEqual([
      { competitor: twelve[8], points: 40, ranked: true },
      { competitor: twelve[4], points: 20, ranked: true },
    ])
  })

  it('fills the rest with those who joined earliest, and marks them as waiting', () => {
    const board = boardOfTen(twelve, [result('000009', '2027-03-01', 40)], 2027, 'M', THE_DAY_BEFORE)

    expect(board).toHaveLength(10)
    expect(first(board).competitor.memberNumber).toBe('000009')
    // The order they joined in, and 000009 is not taken twice.
    expect(board.slice(1).map((slot) => slot.competitor.memberNumber)).toEqual([
      '000001',
      '000002',
      '000003',
      '000004',
      '000005',
      '000006',
      '000007',
      '000008',
      '000010',
    ])
    expect(board.slice(1).every((slot) => !slot.ranked && slot.points === 0)).toBe(true)
  })

  it('never goes past ten, however many have scored', () => {
    const results = twelve.map((one) => result(one.memberNumber, '2027-03-01', 5))

    expect(boardOfTen(twelve, results, 2027, 'M', THE_DAY_BEFORE)).toHaveLength(10)
    expect(boardOfTen(twelve, results, 2027, 'M', THE_DAY_BEFORE).every((slot) => slot.ranked)).toBe(true)
  })

  it('holds only the places of its own gender', () => {
    const mixed = [competitor('000001'), competitor('000002', { gender: 'F' })]

    expect(boardOfTen(mixed, [], 2027, 'F', THE_DAY_BEFORE).map((slot) => slot.competitor.memberNumber)).toEqual([
      '000002',
    ])
  })

  /* **From 1 January 2027 the places nobody has won stay empty** (owner, 17.10.2026, against
     the recommendation put to him). Until then P24 holds, and the cases above are read on its
     last day. */
  describe('from 1 January 2027', () => {
    it('holds nobody on a board nobody has scored on, whoever has joined', () => {
      expect(boardOfTen(twelve, [], 2027, 'M', THE_FIRST_DAY)).toEqual([])
      expect(boardOfTen(twelve, [], 2028, 'M', '2028-06-01')).toEqual([])
    })

    it('holds only the two who have scored, and no member behind them', () => {
      const board = boardOfTen(
        twelve,
        [result('000005', '2027-03-01', 20), result('000009', '2027-03-01', 40)],
        2027,
        'M',
        THE_FIRST_DAY,
      )

      expect(board.map((slot) => slot.competitor.memberNumber)).toEqual(['000009', '000005'])
      expect(board.every((slot) => slot.ranked)).toBe(true)
    })

    it('does not count a result of an earlier season as having scored', () => {
      expect(boardOfTen(twelve, [result('000009', '2026-11-01', 40)], 2027, 'M', THE_FIRST_DAY)).toEqual([])
    })
  })

  /* **The boundary is the day of reading and not the date of a result.** Read on the last day
     of 2026 with the clock set back over a result of 2027, the board is still topped up behind
     it; read on 1 January with a result of 2026 only, it is empty. */
  it('keeps topping up on 31 December 2026 even when a result of 2027 exists', () => {
    const board = boardOfTen(twelve, [result('000009', '2027-03-01', 40)], 2027, 'M', THE_DAY_BEFORE)

    expect(board).toHaveLength(10)
    expect(board.filter((slot) => !slot.ranked)).toHaveLength(9)
  })

  it('holds the places of 31 December 2026 for those who have joined, when nobody has scored', () => {
    const board = boardOfTen(twelve, [], 2027, 'M', THE_DAY_BEFORE)

    expect(board.map((slot) => slot.competitor.memberNumber)).toEqual(
      twelve.slice(0, 10).map((one) => one.memberNumber),
    )
    expect(board.every((slot) => !slot.ranked)).toBe(true)
  })
})

/**
 * The lengths run at an event, which is what the coloured dots beside it are.
 *
 * Read off the races themselves since 06.08.2026. It used to be read off a list
 * the event carried, which only the generator ever filled, so an event whose
 * races were entered by hand carried no dots at all and one copied here carried
 * none either (ADL A7). One dot per length actually run, never one per race.
 */
describe('dotsAt', () => {
  const event = (id: number): BtlEvent => ({
    id,
    slug: String(id),
    name: String(id),
    date: '2027-05-08',
    city: 'Niš',
    country: 'RS',
    kind: 'race', description: '', link: '', startTime: '', startsAt: '', copiedFrom: null, featured: false, highlighted: false,
  })

  const race = (id: number, eventId: number, category: RaceCategory): Race => ({
    id,
    eventId,
    name: 'Trka',
    renamed: false,
    kind: 'length',
    startTime: '',
    cutoffSeconds: 0,
    endsAt: '',
    startsAt: '',
    limitSeconds: 0,
    date: '2027-04-03',
    distanceKm: 10,
    ascentM: 0,
    descentM: 0,
    category,
    dots: [category],
  })

  it('draws no length on an unscored race, whatever the served file says it carries', () => {
    /* Owner, 14.11.2026: „Nebodovana trka u kalendaru nema tačku dužine, samo oznaku na pločici". The
       server answers a race of a length with its own category whichever event it stands under
       (`races.json` carries `ultra` on the unscored triathlon), so the exemption is on the EVENT: the same
       races handed to a scored event of the same id draw their dots, and to an unscored one draw none. */
    const races = [race(1, 12, 'marathon'), race(2, 12, 'short')]

    expect(dotsAt({ ...event(12), kind: 'race' }, races)).toEqual(['short', 'marathon'])
    expect(dotsAt({ ...event(12), kind: 'unscored' }, races)).toEqual([])
    /* And not every event that is not a race: a training or a gathering that somehow stands over races
       is not this rule's business, so the exemption is for the one kind and no other. */
    expect(dotsAt({ ...event(12), kind: 'gathering' }, races)).toEqual(['short', 'marathon'])
  })

  it('takes the lengths of that event and of no other', () => {
    const races = [
      race(1, 12, 'short'),
      race(2, 12, 'marathon'),
      /* The other event's, which is the whole of what the join is for: read
         without it, every event on the calendar carried every colour. */
      race(3, 13, 'ultra'),
    ]

    expect(dotsAt(event(12), races)).toEqual(['short', 'marathon'])
    expect(dotsAt(event(13), races)).toEqual(['ultra'])
  })

  it('says one length once, however many races are run at it', () => {
    const races = [
      race(1, 12, 'half'),
      race(2, 12, 'half'),
      race(3, 12, 'half'),
    ]

    expect(dotsAt(event(12), races)).toEqual(['half'])
  })

  it('says nothing for an event whose races nobody has entered', () => {
    expect(dotsAt(event(12), [])).toEqual([])
  })

  it('draws the dots the server says a race carries, not the one its category says', () => {
    /* Which dots a race carries is worked out by the server (`CalendarApi.DOTS`): a
       timed race carries the sixth dot until its results say otherwise, and then exactly
       the lengths they were run at (owner, 12.11.2026 and 16.10.2026). Its category is the category of
       nought, „short", so every race here carries a category that is NOT among its
       dots, and reading the one in place of the other is seen. */
    const timedWithNothingYet: Race = { ...race(1, 12, 'short'), kind: 'time', dots: ['unmeasured'] }
    const timedWithResults: Race = { ...race(2, 13, 'short'), kind: 'time', dots: ['long', 'half'] }
    const free: Race = { ...race(3, 14, 'short'), kind: 'free', dots: ['unmeasured'] }

    expect(dotsAt(event(12), [timedWithNothingYet])).toEqual(['unmeasured'])
    expect(dotsAt(event(13), [timedWithResults])).toEqual(['half', 'long'])
    expect(dotsAt(event(14), [free])).toEqual(['unmeasured'])
  })

  it('puts the dots of every race of the event together, once each and in the order of `DOTS`', () => {
    /* Two timed races of one event and one over a length, so a dot is said once
       however many races bring it and the order is the list's and not the server's. */
    const races: Race[] = [
      { ...race(1, 12, 'short'), kind: 'time', dots: ['ultra', 'half'] },
      { ...race(2, 12, 'short'), kind: 'time', dots: ['half'] },
      race(3, 12, 'marathon'),
    ]

    expect(dotsAt(event(12), races)).toEqual(['half', 'marathon', 'ultra'])
  })

  it('is handed by the served file only dots it can draw, and a race of a length only its own', () => {
    /* The file is what the server answered, kept for the prototype, and a word in it
       that is not one of `DOTS` would be filtered out above without a sound: a race
       on the calendar with no dot at all. And on a race over a length the server
       answers the race's own category and reads no result (`CalendarApi.DOTS`), so a
       file where the two parted would be drawing a rule the server does not have. */
    const served: Race[] = JSON.parse(
      readFileSync(join(process.cwd(), 'src/test/mock/races.json'), 'utf-8'),
    )
    const drawable = new Set<string>(DOTS)

    expect(served.length).toBeGreaterThan(0)
    expect(served.flatMap((one) => one.dots).filter((one) => !drawable.has(one))).toEqual([])
    expect(
      served
        .filter((one) => one.kind === 'length')
        .filter((one) => one.dots.length !== 1 || one.dots[0] !== one.category)
        .map((one) => one.id),
    ).toEqual([])
  })

  it('offers exactly the five lengths and one more', () => {
    /* The two lists live in two files and neither imports the other, so this is what
       holds them together: the dots are the lengths in the same order, with the sixth
       last. Written this way rather than as a spread, because `CATEGORIES` lives with
       the deriving and `DOTS` with the types, and one importing the other would tie
       a data file to a screen concern. */
    expect(DOTS.slice(0, CATEGORIES.length)).toEqual(CATEGORIES)
    expect(DOTS).toHaveLength(CATEGORIES.length + 1)
  })
})

describe('the best of a member`s official seasons', () => {
  /* What decides whether the beginners' category is still open (PDL P7, owner
   * 11.08.2026). Both halves of the rule are the owner's words, so both are
   * measured here rather than left to the screen that asks the question. */

  it('counts nothing run before the league`s first official season', () => {
    /* Verbatim: „gledaju se samo zvanične BTL sezone za pravilo od 12 poena u
       prethodnoj, tako da u prvoj sezoni u teoriji svi mogu da odu u Prvu
       Sezonu." The history imported from 2010 to 2026 is somebody's own record
       of their running (P26) and it disqualifies nobody. */
    const history = [
      result('000001', '2019-05-05', 186.41),
      result('000001', '2024-04-04', 74.2),
      result('000001', '2026-12-31', 40),
    ]

    expect(bestOfficialSeason(history, '000001')).toBe(0)
  })

  it('takes the best single season and never the sum of several', () => {
    /* The rule is that no official season has been finished with twelve or
       more, so four points a season for five years is still a beginner: the
       threshold measures a season, not how long somebody has been about. Twenty
       altogether here, and the best season is eight. */
    const spread = [
      result('000001', '2027-03-01', 5),
      result('000001', '2027-09-01', 3),
      result('000001', '2028-03-01', 8),
      result('000001', '2029-03-01', 4),
    ]

    expect(bestOfficialSeason(spread, '000001')).toBe(8)
  })

  it('adds up the races within one season', () => {
    /* A season is finished with what was taken across it, so two races of seven
       carry that member past the threshold even though neither does alone. */
    const one = [result('000001', '2027-03-01', 7), result('000001', '2027-08-01', 7)]

    expect(bestOfficialSeason(one, '000001')).toBe(14)
  })

  it('reads only the member asked about', () => {
    const two = [result('000001', '2027-03-01', 40), result('000002', '2027-03-01', 3)]

    expect(bestOfficialSeason(two, '000002')).toBe(3)
  })

  it('answers nought for somebody who has run nothing at all', () => {
    expect(bestOfficialSeason([], '000001')).toBe(0)
  })

  it('keeps the half point that decides it, and does not round to the threshold', () => {
    /* Every other figure here is a whole number, and real points never are: one
       member`s season in the seed comes to 49.400000000000006. A review rounded
       the answer and all 1907 tests stayed green, which would take somebody who
       finished a season with 11,60 and shut a category the decision leaves open
       to them. The threshold is measured to the point, on both sides of it. */
    const nearly = [result('000001', '2027-03-01', 7.3), result('000001', '2027-08-01', 4.3)]
    const just = [result('000002', '2027-03-01', 7.3), result('000002', '2027-08-01', 4.7)]

    expect(bestOfficialSeason(nearly, '000001')).toBeCloseTo(11.6, 10)
    expect(firstSeasonAllowed(bestOfficialSeason(nearly, '000001'))).toBe(true)
    expect(firstSeasonAllowed(bestOfficialSeason(just, '000002'))).toBe(false)
  })

  it('counts every season from the first official one, with no end to them', () => {
    /* The year was pinned from below and not from above, so a mutation that
       quietly stopped counting after 2029 passed the whole suite. The league has
       no last season. */
    const late = [result('000001', '2033-06-01', 12)]

    expect(bestOfficialSeason(late, '000001')).toBe(12)
  })
})

describe('the board of best racing pairs', () => {
  /* PDL P12, the owner's own words: „Zajednicka trka za par znaci ista trka, ne samo isti
     dogadjaj. Ako on trci maraton a ona polumaraton na istoj manifestaciji, to nije zajednicka
     trka i ne ulazi u poredak parova." And the ladder, given for the team and the pair together on
     11.08.2026: points, races, kilometres, time on course. */
  const pair = (id: number, one: string, two: string, season = 2027): RacingPair => ({
    id,
    season,
    memberNumbers: [one, two],
  })

  const HE = competitor('000001', { gender: 'M' })
  const SHE = competitor('000002', { gender: 'F' })

  it('counts the races both of them ran, and not the meetings they both turned up to', () => {
    /* The two of them at one meeting, on two different races of it: his marathon and her half.
       Same `eventSlug`, different `raceId`, which is the whole of the owner's sentence. And one
       race they really did run together. */
    const results = [
      result('000001', '2027-05-01', 10, { raceId: 37 }),
      result('000002', '2027-05-01', 20, { raceId: 37 }),
      result('000001', '2027-06-01', 500, { raceId: 38, eventSlug: 'jedan-dogadjaj' }),
      result('000002', '2027-06-01', 400, { raceId: 39, eventSlug: 'jedan-dogadjaj' }),
    ]

    const board = topPairs([pair(14, '000001', '000002')], [HE, SHE], results, 2027, 10)

    expect(board.length).toBe(1)
    /* Thirty, not nine hundred and thirty: the meeting they shared is not a race they shared. */
    expect(at(board, 0).points).toBe(30)
    expect(at(board, 0).races).toBe(1)
  })

  it('puts the one who scored more of the pair points first, not the better season', () => {
    /* **Two sources of one value, kept apart on purpose.** He is far ahead of her over the season,
       and she is ahead of him on the race they ran together. The name at the top of a pair is
       about the pair (owner, 04.08.2026), so it is hers; ordering by the season would say his, and
       the case could not tell the two apart if his season were only his shared race. */
    const results = [
      result('000001', '2027-05-01', 10, { raceId: 37 }),
      result('000002', '2027-05-01', 40, { raceId: 37 }),
      result('000001', '2027-07-01', 900, { raceId: 40 }),
    ]

    const board = topPairs([pair(14, '000001', '000002')], [HE, SHE], results, 2027, 10)

    expect(at(board, 0).competitors.map((one) => one.memberNumber)).toEqual(['000002', '000001'])
  })

  it('ranks two pairs by points, then by the races they ran together', () => {
    const four = [
      competitor('000001', { gender: 'M' }),
      competitor('000002', { gender: 'F' }),
      competitor('000003', { gender: 'M' }),
      competitor('000004', { gender: 'F' }),
    ]
    /* Level on points, **and on kilometres and on time**, and the second pair earned theirs over
       two races instead of one. Only the rung about races can part them, which is the whole point
       of the case: written with two ordinary races the second pair also has twice the distance,
       and the board comes out the same order with the rung deleted (measured 07.09.2026). So the
       second pair runs two half-length races: same twenty kilometres, same hundred minutes. */
    const half = { distanceKm: 5, seconds: 1500 }
    const results = [
      result('000001', '2027-05-01', 30, { raceId: 12 }),
      result('000002', '2027-05-01', 30, { raceId: 12 }),
      result('000003', '2027-05-02', 15, { raceId: 13, ...half }),
      result('000004', '2027-05-02', 15, { raceId: 13, ...half }),
      result('000003', '2027-05-03', 15, { raceId: 41, ...half }),
      result('000004', '2027-05-03', 15, { raceId: 41, ...half }),
    ]

    const board = topPairs(
      [pair(14, '000001', '000002'), pair(15, '000003', '000004')],
      four,
      results,
      2027,
      10,
    )

    expect(board.map((row) => row.pair.id)).toEqual([15, 14])
    expect(board.map((row) => row.position)).toEqual([1, 2])
  })

  it('parts two pairs that are level all the way down by the smaller sum of member numbers', () => {
    /* The last rung, out of the Pravilnik and into PDL P12. Both pairs ran one race and scored the
       same on it, so nothing above this can separate them.

       **The two members are chosen so that the sum and the first number disagree** (measured
       07.09.2026): `000002 + 000003` adds up to five and `000001 + 000009` to ten, while the
       second pair holds the lower first number. Written the other way round, deleting the rung
       altogether gave the same order, because `withPlaces` ends every board on the member number
       and that agreed with the sum. So the rung is the only thing that can put the smaller sum
       first here. */
    const four = [
      competitor('000001', { gender: 'M' }),
      competitor('000002', { gender: 'F' }),
      competitor('000003', { gender: 'M' }),
      competitor('000009', { gender: 'F' }),
    ]
    const results = [
      result('000002', '2027-05-01', 30, { raceId: 12 }),
      result('000003', '2027-05-01', 30, { raceId: 12 }),
      result('000001', '2027-05-02', 30, { raceId: 13 }),
      result('000009', '2027-05-02', 30, { raceId: 13 }),
    ]

    /* Handed in with the larger sum first, so the order that comes back is the rung and not the
       order of the list. */
    const board = topPairs(
      [pair(16, '000001', '000009'), pair(17, '000002', '000003')],
      four,
      results,
      2027,
      10,
    )

    expect(board.map((row) => row.pair.id)).toEqual([17, 16])
  })

  it('parts two pairs whose member numbers even add up the same, by the lower of them', () => {
    /* The rung under the last rung. Two pairs can be level on everything the ladder measures and
       still have the same sum: 000001 with 000004 adds up to what 000002 with 000003 does. The
       ladder ends there, and `withPlaces` then parts them by the member number, which is what it
       does for every board on the portal (PDL P12: there is no shared place). */
    const four = [
      competitor('000001', { gender: 'M' }),
      competitor('000002', { gender: 'F' }),
      competitor('000003', { gender: 'M' }),
      competitor('000004', { gender: 'F' }),
    ]
    const results = [
      result('000001', '2027-05-01', 30, { raceId: 12 }),
      result('000004', '2027-05-01', 30, { raceId: 12 }),
      result('000002', '2027-05-02', 30, { raceId: 13 }),
      result('000003', '2027-05-02', 30, { raceId: 13 }),
    ]

    const board = topPairs(
      [pair(18, '000002', '000003'), pair(19, '000001', '000004')],
      four,
      results,
      2027,
      10,
    )

    expect(board.map((row) => row.pair.id)).toEqual([19, 18])
  })

  it('goes on to the kilometres when the points and the races are level', () => {
    /* The third rung, and it had no case of its own until a review deleted it and watched the whole
       gate stay green (07.09.2026). The board of teams, written out of the same sentence of the
       owner's on 11.08.2026, had one 580 lines up; the precedent was copied without its guard.

       **The two pairs are chosen so that only this rung can order them.** Level on points and on
       races, level on time, and the pair with the longer race holds the **larger** sum of member
       numbers, which is the rung under this one. Deleted, the ladder falls through to that sum and
       hands first place to the other pair. */
    const four = [
      competitor('000001', { gender: 'M' }),
      competitor('000002', { gender: 'F' }),
      competitor('000003', { gender: 'M' }),
      competitor('000009', { gender: 'F' }),
    ]
    const results = [
      result('000001', '2027-05-01', 30, { raceId: 20, distanceKm: 10 }),
      result('000002', '2027-05-01', 30, { raceId: 20, distanceKm: 10 }),
      result('000003', '2027-05-02', 30, { raceId: 11, distanceKm: 30 }),
      result('000009', '2027-05-02', 30, { raceId: 11, distanceKm: 30 }),
    ]

    const board = topPairs(
      [pair(20, '000001', '000002'), pair(11, '000003', '000009')],
      four,
      results,
      2027,
      10,
    )

    expect(board.map((row) => row.pair.id)).toEqual([11, 20])
    expect(board.map((row) => row.kilometers)).toEqual([60, 20])
  })

  it('counts a race once when one of them has two results on it', () => {
    /* **The history the portal reads holds this** (review, 07.09.2026): 165 pairs of results in the
       mocked file share a member and a race, four of them inside one season. Read as one result per
       race, one of his is dropped and hers is added twice, and a race they ran once is reported as
       two.

       Both halves are asked, because the fault had two: the count of races, and the points. */
    const results = [
      result('000001', '2027-05-01', 10, { raceId: 12, id: 42 }),
      result('000001', '2027-05-01', 5, { raceId: 12, id: 43 }),
      result('000002', '2027-05-01', 20, { raceId: 12, id: 27 }),
    ]

    const board = topPairs([pair(14, '000001', '000002')], [HE, SHE], results, 2027, 10)

    expect(at(board, 0).races).toBe(1)
    expect(at(board, 0).points).toBe(35)
  })

  it('counts it once when the second of them is the one with two results', () => {
    /* The mirror, and it is not the same case (review, 07.09.2026). Counted off the second
       member's rows rather than off the races, the first setup gives the right answer anyway,
       because there the doubled rows belong to the first. Written this way round the two answers
       part: her two rows on one race are still one race. */
    const results = [
      result('000001', '2027-05-01', 10, { raceId: 12, id: 26 }),
      result('000002', '2027-05-01', 20, { raceId: 12, id: 44 }),
      result('000002', '2027-05-01', 5, { raceId: 12, id: 45 }),
    ]

    const board = topPairs([pair(14, '000001', '000002')], [HE, SHE], results, 2027, 10)

    expect(at(board, 0).races).toBe(1)
    expect(at(board, 0).points).toBe(35)
  })

  it('keeps the order the pair was written in when the two halves are level', () => {
    /* The other side of „the larger half first". Two halves that scored the same are not a reason
       to reorder anybody, and the pair as written is the answer that does not move from one reading
       to the next.

       **Written with the larger member number first** (review, 07.09.2026): the other way round,
       „the order they were written in" and „the smaller member number" give the same answer and the
       case cannot tell one from the other. */
    const results = [
      result('000001', '2027-05-01', 30, { raceId: 37 }),
      result('000002', '2027-05-01', 30, { raceId: 37 }),
    ]

    const board = topPairs([pair(14, '000002', '000001')], [HE, SHE], results, 2027, 10)

    expect(at(board, 0).competitors.map((one) => one.memberNumber)).toEqual(['000002', '000001'])
  })

  it('leaves off a pair that ran nothing together, and one the portal does not know both of', () => {
    /* Neither is nought points: the board ranks what a pair did, and a pair that did nothing has
       nothing to rank. The second is the state a season of history arrives in, a pair naming a
       member who is not in the field being read. */
    const results = [
      result('000001', '2027-05-01', 10, { raceId: 26 }),
      result('000002', '2027-05-02', 20, { raceId: 27 }),
    ]

    const board = topPairs(
      [
        pair(21, '000001', '000002'),
        pair(22, '000001', '000099'),
        pair(23, '000099', '000002'),
      ],
      [HE, SHE],
      results,
      2027,
      10,
    )

    expect(board).toEqual([])
  })

  it('reads the pairs of the season it is asked about, and cuts the board to the limit', () => {
    const results = [
      result('000001', '2027-05-01', 10, { raceId: 37 }),
      result('000002', '2027-05-01', 20, { raceId: 37 }),
      result('000001', '2026-05-01', 10, { raceId: 19 }),
      result('000002', '2026-05-01', 20, { raceId: 19 }),
    ]
    const both = [pair(24, '000001', '000002'), pair(25, '000001', '000002', 2026)]

    expect(topPairs(both, [HE, SHE], results, 2027, 10).map((row) => row.pair.id)).toEqual([24])
    expect(topPairs(both, [HE, SHE], results, 2026, 10).map((row) => row.pair.id)).toEqual([
      25,
    ])
    expect(topPairs(both, [HE, SHE], results, 2027, 0)).toEqual([])
  })
})

describe('the racing pairs that hold now', () => {
  const pair = (id: number, one: string, two: string, season = 2027): RacingPair => ({
    id,
    season,
    memberNumbers: [one, two],
  })

  it('is what the file says while this visit has changed nothing', () => {
    const file = [pair(1, '000001', '000002'), pair(2, '000003', '000004')]

    expect(pairsNow(file, [], []).map((one) => one.id)).toEqual([1, 2])
  })

  it('drops the one this visit broke, and keeps the rest', () => {
    const file = [pair(1, '000001', '000002'), pair(2, '000003', '000004')]

    expect(pairsNow(file, [], [1]).map((one) => one.id)).toEqual([2])
  })

  it('takes both members out of whatever the file paired them with', () => {
    /* PDL P13: one pair per member. Accepting a new invitation breaks the old one, and the rule is
       written here once rather than at each screen that asks.

       **Both ends are read**, and the case is written so that they differ: the newly made pair
       takes the **second** member of one file pair and the **first** of another, so a version that
       looked at one end only would leave one of the two standing. */
    const file = [pair(26, '000001', '000002'), pair(27, '000003', '000004')]
    const made = [pair(28, '000002', '000003')]

    expect(pairsNow(file, made, []).map((one) => one.id)).toEqual([28])
  })

  it('leaves a season that is over alone, however its members pair up now', () => {
    /* **PDL P13: „Ne brišu se nikad istorijski podaci, oni su zamrznuti."** Read without the season,
       a pair made for 2027 took its two members out of every pair the file had for them, and the
       board of 2019 lost a row that had been there for seven years. Measured by a review on
       07.09.2026 by walking the screens, and the whole gate stayed green.

       One member is in one pair **per season**, which is what the file's two pairs for 2019 are:
       history, and nobody's to change. */
    const file = [pair(29, '000001', '000002', 2019)]
    const made = [pair(28, '000001', '000009', 2027)]

    expect(pairsNow(file, made, []).map((one) => one.id)).toEqual([29, 28])
    /* And the same two members pairing again **for the same season** does take the old one out,
       which is the rule the season was hiding. */
    expect(pairsNow(file, [pair(30, '000001', '000009', 2019)], []).map((one) => one.id))
      .toEqual([30])
  })

  it('drops a pair this visit made and then broke', () => {
    const made = [pair(31, '000001', '000002')]

    expect(pairsNow([], made, [31])).toEqual([])
    expect(pairsNow([], made, []).map((one) => one.id)).toEqual([31])
  })

  it('says every pair that still counts, earliest season first', () => {
    /* **Every one of them, and not the furthest** (review, 07.09.2026). On 2 January a member holds
       two: the season being run, and the one made for the season after. Answered with one, the
       other disappears from their own page and there is no way left to end it, while the person on
       the far side of it goes on being told they are paired.

       **Handed in newest first**, so „the order they arrive in" and „earliest season first" are
       different answers and the case can tell them apart. */
    const now = pair(24, '000001', '000002', 2027)
    const soon = pair(32, '000001', '000009', 2028)
    const old = pair(33, '000001', '000004', 2019)

    expect(pairsFrom([soon, now, old], '000001', 2027).map((one) => one.id)).toEqual([24, 32])
    /* A season that is over is history rather than „who they are paired with". */
    expect(pairsFrom([old], '000001', 2027)).toEqual([])
    expect(pairsFrom([now], '000009', 2027)).toEqual([])
    /* **And the floor is that season and not the one before it** (review, 07.09.2026): with eight
       years between `old` and `from`, `>= from - 1` answers with the same two ids and the boundary
       is not measured at all. So it is asked one year at a time, from both sides. */
    const justOver = pair(34, '000001', '000030', 2026)

    expect(pairsFrom([justOver, now], '000001', 2027).map((one) => one.id)).toEqual([24])
    expect(pairsFrom([justOver, now], '000001', 2026).map((one) => one.id))
      .toEqual([34, 24])
  })

  it('says which pair one member is in, of the season asked about', () => {
    /* The season is a rung of its own: a member paired in 2026 and paired again in 2027 has two
       records, and the profile asks about the season it is drawing. */
    const two = [pair(24, '000001', '000002'), pair(25, '000001', '000009', 2026)]

    expect(pairOf(two, '000001', 2027)?.id).toBe(24)
    expect(pairOf(two, '000001', 2026)?.id).toBe(25)
    /* Read from the second member as well, because a pair is symmetric and the profile of either
       of them asks the same question. */
    expect(pairOf(two, '000002', 2027)?.id).toBe(24)
    expect(pairOf(two, '000009', 2027)).toBe(null)
    expect(pairOf(two, '000004', 2027)).toBe(null)
  })
})

/**
 * The bar a multi-day event draws across its days (PDL P35, 21.09.2026, owner:
 * „napravi skale u Kalendar view koje mogu zauzimati vise dana ako se radi o takvom
 * dogadjaju", and „Raspon se IZVODI, ne upisuje").
 *
 * **Every event here is entered under a day its races are not run on.** Over the
 * served file on 21.09.2026 every one of the 1167 events carries the day of its own
 * first race, so a case built the way the data looks cannot tell „read off the races"
 * from „read off the event": both answers are the same string and the case says
 * nothing at all. The two are pulled apart here on purpose, and the day written on
 * the event is one no race of it is run on, so the wrong source is wrong at both ends.
 */
describe('the span of an event', () => {
  /** An event whose own day is deliberately none of its race days. */
  const spanning = (id: number, date: string): BtlEvent => ({
    id,
    slug: `e${id}`,
    name: `Događaj ${id}`,
    date,
    city: 'Niš',
    country: 'RS',
    kind: 'race',
    description: '',
    link: '',
    startTime: '',
    startsAt: '',
    copiedFrom: null,
    featured: false,
    highlighted: false,
  })

  const on = (id: number, eventId: number, date: string): Race => ({
    id,
    eventId,
    name: 'Trka',
    renamed: false,
    kind: 'length',
    startTime: '',
    cutoffSeconds: 0,
    endsAt: '',
    startsAt: '',
    limitSeconds: 0,
    date,
    distanceKm: 10,
    ascentM: 0,
    descentM: 0,
    category: 'short',
    dots: ['short'],
  })

  it('is the first and the last day a race of it is run on, never the day it was entered under', () => {
    /* The event says the 10th and no race of it is run then. Read off the event this
       answers „10th to 10th"; read off the races it answers „12th to 14th", and the
       two share neither end. */
    const event = spanning(7, '2027-05-10')
    const races = [
      /* Out of order and not first in the list, so „the earliest" cannot be satisfied
         by „whichever one stands in front". */
      on(2, 7, '2027-05-14'),
      on(3, 9, '2027-05-01'),
      on(1, 7, '2027-05-12'),
      on(4, 9, '2027-05-30'),
    ]

    expect(eventSpan(event, races)).toEqual({ from: '2027-05-12', to: '2027-05-14' })
    /* And another event's races are not its own, which is the axis a single event in
       the list cannot measure. */
    expect(eventSpan(spanning(9, '2027-05-20'), races)).toEqual({
      from: '2027-05-01',
      to: '2027-05-30',
    })
  })

  it('is the day it was entered under only where it holds no race at all', () => {
    /* Four of the 1167 events in the served file are like that, and an event with no
       race has no other day to be drawn on. */
    expect(eventSpan(spanning(7, '2027-05-10'), [on(1, 9, '2027-05-12')])).toEqual({
      from: '2027-05-10',
      to: '2027-05-10',
    })
  })

  it('reaches over the days between two races that are not run one after the other', () => {
    /* Rajac trek 2020 is the one in the served file: races on the 27th and on the 30th
       and nothing between. „Najranija i najkasnija trka" is what the owner wrote, so
       the bar covers the 28th and the 29th as well. */
    const races = [on(1, 7, '2020-09-27'), on(2, 7, '2020-09-30')]

    expect(eventSpan(spanning(7, '2020-09-20'), races)).toEqual({
      from: '2020-09-27',
      to: '2020-09-30',
    })
  })

  it('draws a piece on every day it covers, and speaks for itself on exactly one', () => {
    const events = [spanning(7, '2027-05-01'), spanning(9, '2027-05-01')]
    const races = [
      on(1, 7, '2027-05-12'),
      on(2, 7, '2027-05-14'),
      /* A second event, run on one day only, so „a piece per day" cannot pass by
         drawing a piece for everything there is. */
      on(3, 9, '2027-05-20'),
    ]
    const month = monthDrawing(events, races, 2027, 5, 5)
    const pieces = month
      .filter(({ drawn }) => drawn.some((one) => one.at === 'scale'))
      .map(({ day, drawn }) => ({ day, piece: at(drawn, 0) }))

    expect(pieces.map((one) => one.day)).toEqual([12, 13, 14])
    /* Each of the three carries the WHOLE range rather than its own day, because the
       range is what every piece says out loud (`calendar/DayChips.tsx`). */
    expect(
      pieces.every(
        (one) =>
          one.piece.at === 'scale' && one.piece.from === '2027-05-12' && one.piece.to === '2027-05-14',
      ),
    ).toBe(true)
    /* The middle day is the one that measures the ends: it neither opens nor closes,
       and a bar drawn without that reads as three separate tiles. */
    expect(pieces.map((one) => one.piece.at === 'scale' && one.piece.opens)).toEqual([
      true,
      false,
      false,
    ])
    expect(pieces.map((one) => one.piece.at === 'scale' && one.piece.closes)).toEqual([
      false,
      false,
      true,
    ])
    /* The single day is a tile and not a bar: „jednodnevni ostaju kako jesu". */
    expect(at(month, 19).drawn).toEqual([{ at: 'chip', event: at(events, 1) }])
  })

  it('starts the bar again where a row starts, and ends it where a row ends', () => {
    /* 27 September 2020 is a Sunday and the 30th a Wednesday, so this one crosses the
       break between two rows of the grid. It is the only event in the served file that
       does. A piece in the first column of a row cannot reach back into the day before
       it, because the day before it is at the other end of the row above. */
    const events = [spanning(7, '2020-09-20')]
    const races = [on(1, 7, '2020-09-27'), on(2, 7, '2020-09-30')]
    const month = monthDrawing(events, races, 2020, 9, 5)
    const ends = [27, 28, 29, 30].map((day) => {
      const piece = at(at(month, day - 1).drawn, 0)

      return piece.at === 'scale' ? [piece.opens, piece.closes] : null
    })

    /* The Sunday opens the bar and closes the row; the Monday opens the row again and
       runs on; the Wednesday is the end of the event. */
    expect(ends).toEqual([
      [true, true],
      [true, false],
      [false, false],
      [false, true],
    ])
  })

  it('carries a bar into the next month, saying the whole range in each', () => {
    /* Ultra-trail Stara planina ran 31 May to 1 June 2019 and is the one event in the
       served file that crosses a month. June holds no first day of it, so what is held
       here is that June draws it all the same and that what it says is the range of the
       EVENT rather than the part of it June happens to hold. */
    const events = [spanning(7, '2019-05-20')]
    /* Three days in June and not the one the served file has, so BOTH halves of the
       clipping are measured: May's last day closes because the month does, and June's
       first day opens because the month does and then runs on because the event does.
       Stara planina itself ends on the 1st, where „closes at the end of the event" and
       „closes at the end of what is drawn" are the same answer and neither is proved. */
    const races = [on(1, 7, '2019-05-31'), on(2, 7, '2019-06-03')]
    const may = at(monthDrawing(events, races, 2019, 5, 5), 30).drawn
    const june = monthDrawing(events, races, 2019, 6, 5)
    const whole = { event: at(events, 0), from: '2019-05-31', to: '2019-06-03' }

    /* 31 May 2019 is a Friday, so the row does not end there: what ends the bar is the
       month. `across` counts the days of the row the bar still covers, this one in, so
       a day that closes the run carries one and the number never runs past the month
       either: the walk that counts it meets the last day of the month if it meets
       nothing sooner. */
    expect(may).toEqual([{ at: 'scale', ...whole, opens: true, closes: true, across: 1 }])
    /* June's first day opens because the month does, and runs on because the event
       does; and it carries 31 May in its range, which is the half that says the range
       is not clipped to what is drawn. It is a Saturday, so the run it opens is two days
       long and ends on the Sunday, although the event has two more days to run: this is
       the one number here that days-of-the-event would get wrong. */
    expect(at(june, 0).drawn).toEqual([
      { at: 'scale', ...whole, opens: true, closes: false, across: 2 },
    ])
    /* The 2nd is a Sunday, which is where a row ends and the bar with it. */
    expect(at(june, 1).drawn).toEqual([
      { at: 'scale', ...whole, opens: false, closes: true, across: 1 },
    ])
    expect(at(june, 2).drawn).toEqual([
      { at: 'scale', ...whole, opens: true, closes: true, across: 1 },
    ])
  })

  it('puts the longer of two bars that start together in the upper lane', () => {
    /* **The comparator had no case until 22.09.2026 and that is the „two sources, one
       value" class again**: the only setting that reached it gave both events the SAME
       range, so „longest first" and „shortest first" both returned nought and either
       one passed. The spans are different here, so reversing it swaps the two.

       Why the longer one goes up: the bars under it settle into the lanes it leaves,
       and a short bar over a long one would leave a held lane running for days under
       a line that ended on the first of them. */
    const events = [spanning(7, '2027-05-01'), spanning(9, '2027-05-01')]
    const races = [
      /* The SHORTER one first in the list and with the LOWER id, so neither the order
         it arrives in nor its identity can be what puts the other one on top. */
      on(1, 7, '2027-05-12'),
      on(2, 7, '2027-05-13'),
      on(3, 9, '2027-05-12'),
      on(4, 9, '2027-05-16'),
    ]
    const twelfth = at(monthDrawing(events, races, 2027, 5, 5), 11).drawn
    const idOf = (one: Drawn) => (one.at === 'scale' ? one.event.id : null)

    expect(twelfth.map(idOf)).toEqual([9, 7])
    /* And the day after the short one ends, the long one is still in the upper lane
       with nothing held open above it, which is what the order buys. */
    expect(at(monthDrawing(events, races, 2027, 5, 5), 13).drawn.map(idOf)).toEqual([9])
  })

  it('keeps a bar in its own lane on the day the one above it has ended', () => {
    /* Measured over the served file: 2 June 2019 is the one day in seventeen years
       where this matters. Stara planina runs 31 May to 1 June and Palić 1 to 2 June, so
       on the 2nd the upper lane is empty and Palić has to stay where it was on the 1st,
       or its bar climbs a row and breaks in the middle of itself. */
    const events = [spanning(7, '2019-05-20'), spanning(9, '2019-05-20')]
    const races = [
      on(1, 7, '2019-05-31'),
      on(2, 7, '2019-06-01'),
      on(3, 9, '2019-06-01'),
      on(4, 9, '2019-06-02'),
    ]
    const june = monthDrawing(events, races, 2019, 6, 5)

    expect(at(june, 0).drawn.map((one) => one.at)).toEqual(['scale', 'scale'])
    expect(at(june, 1).drawn.map((one) => one.at)).toEqual(['hollow', 'scale'])
    /* And the one still in the lower lane is Palić rather than whatever happened to be
       drawn first. */
    const second = at(at(june, 1).drawn, 1)

    expect(second.at === 'scale' && second.event.id).toBe(9)
  })

  it('holds no lane open under nothing', () => {
    /* A lane is kept only where something below it needs the line. Past the end of
       every bar a day is as short as its own tiles, or a month with one long event in
       it would leave every later day with an empty line at the top. */
    const events = [spanning(7, '2027-05-01'), spanning(9, '2027-05-01')]
    const races = [on(1, 7, '2027-05-12'), on(2, 7, '2027-05-13'), on(3, 9, '2027-05-20')]

    expect(at(monthDrawing(events, races, 2027, 5, 5), 19).drawn).toEqual([
      { at: 'chip', event: at(events, 1) },
    ])
  })

  it('counts the events a day could not draw, and never the lanes', () => {
    /* The cap was chosen for the height of a day (owner, 31.07.2026) and goes on
       measuring that, so it counts lines. What it reports as missing is events,
       because an empty lane is not something the day's own page could show. */
    const events = Array.from({ length: 7 }, (_, index) => spanning(index + 1, '2027-05-01'))
    const races = events.map((event, index) => on(index + 1, event.id, '2027-05-12'))
    const twelfth = at(monthDrawing(events, races, 2027, 5, 5), 11)

    expect(twelfth.drawn).toHaveLength(5)
    expect(twelfth.hidden).toBe(2)
  })

  it('counts a bar it could not draw even where the lanes alone fill the day', () => {
    /* **The question the owner's rule leaves open, asked outright: what happens when
       more bars cross one day than a day has room for.** Measured over the served file
       on 21.09.2026, the deepest stack anywhere in seventeen years is two, so nothing
       in the data comes near this; what is held here is that the answer is the one the
       day already had, which is „the rest are on the day's own page".

       Seven bars all starting on the 12th, each one day longer than the last. On the
       18th only the seventh is still running, so the six lanes over it are held open,
       they fill the cap of five on their own, and the bar itself is cut off the day.

       **This is also the one shape where counting lines and counting events part
       company**, and until it was written the difference between them was a claim with
       nothing behind it: with every held lane inside the cap the two arithmetics give
       the same number, and a swap between them passed the whole series green
       (mutation 8, 21.09.2026). */
    /* Six bars that all end on the 12th and start a day apart, so they overlap there
       and take six lanes in the order they start; then a seventh that starts on the
       12th and runs on to the 20th, which lands it in the seventh lane. On the 13th
       the six are over, their lanes are held open above the one still running, and the
       five the day has room for are all of them empty. */
    const events = Array.from({ length: 7 }, (_, index) => spanning(index + 1, '2027-05-01'))
    const races = events.flatMap((event, index) => [
      on(index * 2 + 1, event.id, `2027-05-${String(6 + index).padStart(2, '0')}`),
      on(index * 2 + 2, event.id, index === 6 ? '2027-05-20' : '2027-05-12'),
    ])
    const month = monthDrawing(events, races, 2027, 5, 5)
    const thirteenth = at(month, 12)

    expect(thirteenth.drawn.map((one) => one.at)).toEqual([
      'hollow',
      'hollow',
      'hollow',
      'hollow',
      'hollow',
      /* and the bar itself, in the seventh lane, is past the cap */
    ])
    /* ONE event did not fit, and not the two the lines alone would say. */
    expect(thirteenth.hidden).toBe(1)
  })

  it('says an event is run on every day of its range, for the page that draws a day alone', () => {
    /* The grid sends a day with more on it than fits to a page of its own, so the two
       have to agree about what is on a day. */
    const events = [spanning(7, '2027-05-10'), spanning(9, '2027-05-10')]
    const races = [on(1, 7, '2027-05-12'), on(2, 7, '2027-05-14'), on(3, 9, '2027-05-13')]

    expect(eventsOnDay(events, races, '2027-05-13').map((one) => one.id)).toEqual([7, 9])
    expect(eventsOnDay(events, races, '2027-05-14').map((one) => one.id)).toEqual([7])
    /* And the day they were ENTERED under holds nothing, which is the whole difference:
       read off `event.date` this would answer with both of them. */
    expect(eventsOnDay(events, races, '2027-05-10')).toEqual([])
  })
})

/**
 * HOW MANY PLACES THE MEMBERS COME FROM, the eighth tile of the front page (PDL, owner, 20.11.2026).
 *
 * **As the member wrote it**: Zemun is not Beograd, a town written twice is one town, and one town name in two
 * countries is two places. Nothing is counted where no town was written. Every case has a different answer
 * from every other, so no reading satisfies one by being another.
 */
describe('citiesOf', () => {
  const at = (city: string, country = 'RS') => competitor(`${city}${country}`, { city, country })

  it('counts a town once however many members live in it', () => {
    expect(citiesOf([at('Beograd'), at('Beograd'), at('Beograd')])).toBe(1)
  })

  it('counts the town as it was written, so Zemun is not Beograd', () => {
    expect(citiesOf([at('Beograd'), at('Zemun'), at('Pančevo')])).toBe(3)
  })

  it('counts one town name in two countries as two places', () => {
    expect(citiesOf([at('Novi Grad', 'BA'), at('Novi Grad', 'RS'), at('Novi Grad', 'RS')])).toBe(2)
  })

  it('counts nothing for a member who wrote no town, and does not take spaces for one', () => {
    expect(citiesOf([at(''), at('   '), at('Niš')])).toBe(1)
  })

  it('does not count a town twice for the spaces round it', () => {
    expect(citiesOf([at('Niš'), at(' Niš ')])).toBe(1)
  })

  it('does not count a town twice for how its capitals were typed, on either side and in our letters', () => {
    expect(citiesOf([at('Beograd'), at('beograd'), at(' BEOGRAD ')])).toBe(1)
    expect(citiesOf([at('niš'), at('NIŠ'), at('Šid'), at('šid')])).toBe(2)
  })

  it('folds nothing but the capitals, and never two countries into one', () => {
    expect(citiesOf([at('Niš'), at('Nis')])).toBe(2)
    expect(citiesOf([at('Novi Grad', 'BA'), at('novi grad', 'RS')])).toBe(2)
  })

  it('is nought for nobody', () => {
    expect(citiesOf([])).toBe(0)
  })
})

/**
 * THE FILTER OF „Priprema, pozor, SAD!" AS THE DATA ANSWERS IT (PDL, owner, 20.11.2026): the runs that hold a
 * race of a length, and for each name the nearest of THOSE.
 */
describe('upcomingSeries by a length', () => {
  const run = (id: number, name: string, date: string): BtlEvent => ({
    id,
    slug: `trka-${String(id)}`,
    name,
    date,
    city: 'Beograd',
    country: 'RS',
    kind: 'race',
    description: '',
    link: '',
    startTime: '',
    startsAt: '',
    copiedFrom: null,
    featured: false,
    highlighted: false,
  })
  const held = (eventId: number, ...dots: Race['dots']): Pick<Race, 'eventId' | 'dots'> => ({ eventId, dots })

  const events = [
    run(1, 'Prva', '2027-05-01'),
    run(2, 'Dvaput', '2027-06-01'),
    run(3, 'Dvaput', '2027-09-01'),
    run(4, 'Treća', '2027-07-01'),
  ]
  const races = [held(1, 'short'), held(2, 'short'), held(3, 'ultra', 'short'), held(4, 'ultra')]

  it('is every run, as before, where no length is asked for', () => {
    expect(upcomingSeries(events, '2027-04-01', 10).map((one) => [one.name, one.next.id])).toEqual([
      ['Prva', 1],
      ['Dvaput', 2],
      ['Treća', 4],
    ])
  })

  it('keeps the names that hold the length, each at its nearest run that holds it', () => {
    expect(
      upcomingSeries(events, '2027-04-01', 10, { length: 'ultra', races }).map((one) => [one.name, one.next.id]),
    ).toEqual([
      ['Treća', 4],
      ['Dvaput', 3],
    ])
  })

  it('takes the nearest run of a length that two runs hold, and not the later one', () => {
    expect(
      upcomingSeries(events, '2027-04-01', 10, { length: 'short', races }).map((one) => [one.name, one.next.id]),
    ).toEqual([
      ['Prva', 1],
      ['Dvaput', 2],
    ])
  })

  it('is nothing for a length no run ahead holds', () => {
    expect(upcomingSeries(events, '2027-04-01', 10, { length: 'half', races })).toEqual([])
  })

  it('does not look at a run that is behind', () => {
    expect(upcomingSeries(events, '2027-08-01', 10, { length: 'ultra', races }).map((one) => one.next.id)).toEqual([3])
  })

  it('still stops at the limit', () => {
    expect(upcomingSeries(events, '2027-04-01', 1, { length: 'ultra', races }).map((one) => one.next.id)).toEqual([4])
  })
})
