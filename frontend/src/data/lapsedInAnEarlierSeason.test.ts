import {
  bestSingleRaces,
  boardOfTen,
  categoriesOf,
  rankingFor,
  rankingWithEverybody,
  theFieldOf,
  topByCategory,
  topByKilometers,
  topByProgress,
  topByTimeOnCourse,
} from './derive'
import { WARM_UP } from './season'
import { awardsOf } from '../pages/profile/awards'
import { leagueTable } from '../pages/league/leagueTable'
import { reachable } from '../pages/profile/visible'
import type { AgeBand } from './categories'
import type { BtlEvent, Competitor, League, Race, Result, WhoRanIt } from './types'

/**
 * A MEMBER WHOSE FEE HAS LAPSED, IN THE LIVE TABLES OF A SEASON HE RAN.
 *
 * PDL P11, the owner's choice of 03.10.2026 between offered outcomes: „Ime ide uz stari rezultat člana kome
 * je istekla članarina.” - plain text with no link to the profile, and the list of current competitors stays
 * as it is. And 10.10.2026: „Uz stari rezultat stoji uzrasni pojas koji je član imao u sezoni tog rezultata.”
 * And 11.12.2026, chosen between offered outcomes: on the warm-up his old result „NE stoji”.
 *
 * The list (`/api/competitors`) does not carry him (owner, 13.09.2026), and every result of his still names him
 * (`runner`, `ResultApi.Runner`), so `theFieldOf` stands him in out of it. Each value a case reads here can
 * come from a second place, and the fixture keeps the two apart:
 *
 * - **the name**: Ana's runner is NOT her record (`Runner Anina`), so a table that drew the list's members out
 *   of their results would be seen; Lazar has no record, so his name can only be his runner's;
 * - **the season of the band**: Lazar is 25-39 in 2027 and 40-54 in 2028, so a band read off a run of the
 *   wrong season is seen, in the table of either;
 * - **identity**: two members whose fee lapsed in one season (Lazar and Luka), and the first result of the
 *   file is Ana's, so neither is „the first one”;
 * - **the right to rank**: Nina's run of 2027 was in a season she held without it, and one run names no
 *   member at all; neither is anybody's row;
 * - **the day**: the seasons are 2027 and 2028 and the warm-up is 2026, three different years.
 */

const ANA = '000001'
const LAZAR = '000005'
const LUKA = '000007'
const NINA = '000009'

const listed = (memberNumber: string, over: Partial<Competitor> = {}): Competitor => ({
  memberNumber,
  firstName: 'Ana',
  lastName: 'Zapisić',
  gender: 'M',
  city: 'Beograd',
  country: 'RS',
  category: { season: 2028, ageBand: '25-39', beginner: false },
  categories: [
    { season: 2027, ageBand: '25-39', beginner: false },
    { season: 2028, ageBand: '25-39', beginner: false },
  ],
  firstSeason: 2027,
  teamId: null,
  teamSince: null,
  profileHidden: false,
  birthdayShown: 'none',
  birthday: null,
  photo: null,
  smallPhoto: null,
  crop: null,
  bio: '',
  ...over,
})

const runner = (firstName: string, lastName: string, ageBand: AgeBand | null): WhoRanIt => ({
  firstName,
  lastName,
  gender: 'M',
  ageBand,
  beginner: ageBand === null ? null : false,
})

let made = 0

const run = (
  memberNumber: string | null,
  date: string,
  points: number,
  who: WhoRanIt | null,
  over: Partial<Result> = {},
): Result => ({
  id: (made += 1),
  memberNumber,
  raceId: 1,
  raceName: 'Trka',
  eventName: 'Trka',
  eventSlug: 'trka',
  date,
  distanceKm: 10,
  ascentM: 100,
  descentM: 100,
  seconds: 3000,
  points,
  category: 'long',
  inItsSeason: date >= '2027',
  inItsStanding: date >= '2027',
  runner: who,
  ...over,
})

const ANA_RECORD = listed(ANA)
const COMPETITORS = [ANA_RECORD]

const ANA_RAN = runner('Runner', 'Anina', '25-39')
const LAZAR_2027 = runner('Lazar', 'Isteklić', '25-39')
const LAZAR_2028 = runner('Lazar', 'Isteklić', '40-54')
const LUKA_RAN = runner('Luka', 'Bivši', '25-39')

const RESULTS = [
  run(ANA, '2027-04-01', 30, ANA_RAN),
  run(LAZAR, '2027-04-01', 50, LAZAR_2027),
  run(LUKA, '2027-05-01', 10, LUKA_RAN),
  run(LAZAR, '2028-04-01', 70, LAZAR_2028, { distanceKm: 42, seconds: 15000 }),
  run(ANA, '2028-05-01', 20, ANA_RAN),
  /* Held 2027 without the right to rank: the server answers no band of that season (PDL, 30.10.2026). */
  run(NINA, '2027-06-01', 99, runner('Nina', 'Bezprava', null), { inItsStanding: false }),
  /* No member number, so no runner (`ResultApi`). */
  run(null, '2027-06-01', 98, null),
  /* The warm-up: a run before the league, of a member the list does not carry and of one it does. */
  run(LAZAR, '2026-06-01', 40, LAZAR_2027),
  run(ANA, '2026-06-01', 5, ANA_RAN),
]

const numbers = (rows: { competitor: Competitor }[]) => rows.map((row) => row.competitor.memberNumber)
const names = (rows: { competitor: Competitor }[]) =>
  rows.map((row) => `${row.competitor.firstName} ${row.competitor.lastName}`)

describe('the table of an earlier season drawn live', () => {
  it('names the member whose fee lapsed by his result, in his place, and the listed one by her record', () => {
    const rows = rankingFor(COMPETITORS, RESULTS, { season: 2027, gender: 'M' })

    expect(numbers(rows)).toEqual([LAZAR, ANA, LUKA])
    expect(names(rows)).toEqual(['Lazar Isteklić', 'Ana Zapisić', 'Luka Bivši'])
    expect(rows.map((row) => row.position)).toEqual([1, 2, 3])
  })

  it('files him under the band of the season of the table, not of another season he ran', () => {
    expect(numbers(rankingFor(COMPETITORS, RESULTS, { season: 2027, gender: 'M', categoryCode: 'M25-39' }))).toEqual([
      LAZAR,
      ANA,
      LUKA,
    ])
    expect(numbers(rankingFor(COMPETITORS, RESULTS, { season: 2027, gender: 'M', categoryCode: 'M40-54' }))).toEqual(
      [],
    )
    expect(numbers(rankingFor(COMPETITORS, RESULTS, { season: 2028, gender: 'M', categoryCode: 'M40-54' }))).toEqual([
      LAZAR,
    ])
    expect(categoriesOf(COMPETITORS, RESULTS, 'M', 2027)).toEqual(['M25-39'])
    expect(categoriesOf(COMPETITORS, RESULTS, 'M', 2028)).toEqual(['M25-39', 'M40-54'])
  })

  it('stands in nobody for a run without the right to rank, or a run with no number', () => {
    const field = theFieldOf(COMPETITORS, RESULTS, 2027)

    expect(field.map((one) => one.memberNumber)).toEqual([ANA, LAZAR, LUKA])
  })

  it('stands in nobody for a run of a year its runner was no member of, though the server names his band', () => {
    /* `inItsSeason: false` and `inItsStanding: false` BESIDE a band: the server answers the band of a year he
       held no membership in (there is no row of it to withhold the band by), so the band is no sign that a
       season counts the run. What does is `standingSeasonOf`, and not the year the run was made in
       (`yearOf`), which says 2027 here as well. */
    const noMemberThatYear = run('000015', '2027-06-01', 77, runner('Nikad', 'Član', '25-39'), {
      inItsSeason: false,
      inItsStanding: false,
    })
    const results = [...RESULTS, noMemberThatYear]

    expect(theFieldOf(COMPETITORS, results, 2027).map((one) => one.memberNumber)).toEqual([ANA, LAZAR, LUKA])
    expect(numbers(rankingFor(COMPETITORS, results, { season: 2027, gender: 'M' }))).toEqual([LAZAR, ANA, LUKA])
    expect(categoriesOf(COMPETITORS, results, 'M', 2027)).toEqual(['M25-39'])
    expect(
      categoriesOf(COMPETITORS, [...results, { ...noMemberThatYear, runner: runner('Nikad', 'Član', '40-54') }], 'M', 2027),
    ).toEqual(['M25-39'])
  })

  it('never draws a listed member out of his result, and never twice', () => {
    const field = theFieldOf(COMPETITORS, RESULTS, 2028)

    expect(field.map((one) => one.memberNumber)).toEqual([ANA, LAZAR])
    expect(field[0]).toBe(ANA_RECORD)
  })

  it('carries nothing of a profile, and the name leads to no profile for any reader', () => {
    const lazar = theFieldOf(COMPETITORS, RESULTS, 2028).find((one) => one.memberNumber === LAZAR)

    expect(lazar).toMatchObject({ city: '', country: '', photo: null, bio: null, teamId: null, onlyAsARunner: true })
    /* For the reader who may read a hidden profile too: `profileHidden` alone would lead him there. */
    expect(reachable(lazar ?? ANA_RECORD, true)).toBe(false)
    expect(reachable(lazar ?? ANA_RECORD, false)).toBe(false)
    expect(reachable(listed(ANA, { profileHidden: true }), true)).toBe(true)
  })

  it('is not in the table of the season running, which serves none of his runs', () => {
    /* A run of 2029 of Lazar, as the server answers it for a member whose fee has lapsed and who holds no
       membership of the season running (`ResultApi`): `inItsSeason: false` beside the band of that year.
       Without it the table is empty because nothing was run, and the case measures nothing. */
    const lazarOfTheSeasonRunning = run(LAZAR, '2029-02-01', 60, LAZAR_2028, {
      inItsSeason: false,
      inItsStanding: false,
    })
    const rows = rankingWithEverybody(
      COMPETITORS,
      [...RESULTS, lazarOfTheSeasonRunning],
      { season: 2029, gender: 'M' },
      '2029-03-01',
    )

    expect(numbers(rows)).toEqual([])
    expect(theFieldOf(COMPETITORS, [...RESULTS, lazarOfTheSeasonRunning], 2029)).toBe(COMPETITORS)
    expect(numbers(rankingWithEverybody(
      [listed(ANA, { categories: [{ season: 2029, ageBand: '25-39', beginner: false }] })],
      RESULTS,
      { season: 2029, gender: 'M' },
      '2029-03-01',
    ))).toEqual([ANA])
  })

  it('moves the awards of the season to where the places stand', () => {
    const overall = awardsOf(ANA_RECORD, COMPETITORS, RESULTS).filter(
      (one) => one.kind === 'overall' && one.season === 2027,
    )

    expect(overall.map((one) => one.position)).toEqual([2])
  })

  it('places him on the top boards of that season', () => {
    expect(numbers(topByCategory(COMPETITORS, RESULTS, 2027, 'long', 10))).toEqual([LAZAR, ANA, LUKA])
    expect(numbers(topByKilometers(COMPETITORS, RESULTS, 2028, 10))).toEqual([LAZAR, ANA])
    expect(numbers(topByTimeOnCourse(COMPETITORS, RESULTS, 2028, 10))).toEqual([LAZAR, ANA])
    expect(numbers(bestSingleRaces(COMPETITORS, RESULTS, 2027, 10))).toEqual([LAZAR, ANA, LUKA])
    expect(numbers(boardOfTen(COMPETITORS, RESULTS, 2027, 'M', '2028-01-01'))).toEqual([LAZAR, ANA, LUKA])
    /* Grew from 50 to 70, and Ana fell from 30 to 20. */
    expect(numbers(topByProgress(COMPETITORS, RESULTS, 2028, 10))).toEqual([LAZAR])
  })

  it('is not on any board of the warm-up, which is no season of membership', () => {
    expect(theFieldOf(COMPETITORS, RESULTS, WARM_UP)).toBe(COMPETITORS)
    expect(numbers(topByCategory(COMPETITORS, RESULTS, WARM_UP, 'long', 10))).toEqual([ANA])
    expect(numbers(bestSingleRaces(COMPETITORS, RESULTS, WARM_UP, 10))).toEqual([ANA])
  })
})

describe('the member whose fee lapsed carries his gender and his beginner mark of the result', () => {
  /* Every stand-in of the fixture above is a man and none is a beginner, so a table that took the gender
     from nowhere (a constant) or the mark from nowhere would read the same. These two are the other states
     of those two facts, kept in their own arrays so the tables above are not moved. */
  const MIRA = '000011'
  const RADE = '000013'

  const mira = runner('Mira', 'Isteklić', '25-39')
  const rade = runner('Rade', 'Početnik', '25-39')
  const results = [
    run(MIRA, '2027-04-01', 40, { ...mira, gender: 'F' }),
    run(RADE, '2027-04-02', 30, { ...rade, beginner: true }),
    run(ANA, '2027-04-03', 20, ANA_RAN),
  ]

  it('puts a woman in the table of the women and not in the table of the men', () => {
    expect(numbers(rankingFor(COMPETITORS, results, { season: 2027, gender: 'F' }))).toEqual([MIRA])
    expect(numbers(rankingFor(COMPETITORS, results, { season: 2027, gender: 'M' }))).toEqual([RADE, ANA])
    expect(theFieldOf(COMPETITORS, results, 2027).find((one) => one.memberNumber === MIRA)?.gender).toBe('F')
    expect(categoriesOf(COMPETITORS, results, 'F', 2027)).toEqual(['Ž25-39'])
  })

  it('files a beginner under the beginners, and offers that filter', () => {
    expect(categoriesOf(COMPETITORS, results, 'M', 2027)).toEqual(['M R', 'M25-39'])
    expect(numbers(rankingFor(COMPETITORS, results, { season: 2027, gender: 'M', categoryCode: 'M R' }))).toEqual([
      RADE,
    ])
    expect(numbers(rankingFor(COMPETITORS, results, { season: 2027, gender: 'M', categoryCode: 'M25-39' }))).toEqual([
      ANA,
    ])
  })
})

describe('the grid of a competition of an earlier season drawn live', () => {
  const league: League = {
    id: 1,
    slug: 'liga',
    name: 'Liga',
    season: 2028,
    raceIds: [1],
    eventIds: [1],
    rules: '',
    prizes: '',
    logo: null,
    crop: null,
    smallLogo: null,
    highlightsEvents: false,
    frozen: false,
  }
  const event: BtlEvent = {
    id: 1,
    slug: 'trka',
    name: 'Trka',
    date: '2028-04-01',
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
  }
  const race: Race = {
    id: 1,
    eventId: 1,
    name: 'Trka',
    renamed: false,
    kind: 'length',
    startTime: '',
    cutoffSeconds: 0,
    endsAt: '',
    startsAt: '',
    limitSeconds: 0,
    date: '2028-04-01',
    distanceKm: 10,
    ascentM: 0,
    descentM: 0,
    category: 'short',
    dots: ['short'],
  }

  it('has his row, under the band of that season', () => {
    const rows = leagueTable(league, [event], [race], RESULTS, COMPETITORS).rows

    expect(names(rows)).toEqual(['Lazar Isteklić', 'Ana Zapisić'])
    expect(rows[0]?.competitor.categories).toEqual([{ season: 2028, ageBand: '40-54', beginner: false }])
  })
})
