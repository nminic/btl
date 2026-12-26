import { aRace } from '../../test/aRace'
import { aRun } from '../../test/aRun'
import { expectedOn, hisRunsBefore, lastOnLimit } from './expected'

/**
 * WHAT A MEMBER WILL PROBABLY DO, OUT OF ALL OF HIS RUNS (owner, 26.12.2026). The figures are of an independent working in
 * Python, for a member who does not exist: two old runs of the very hill the first race is over, one of a hill nearer to
 * now, and three on the road, the newest of them the shortest.
 */
const DAY = '2027-04-24'
const ran = (date: string, distanceKm: number, climb: number, seconds: number) =>
  aRun({ date, distanceKm, ascentM: climb, descentM: climb, seconds })
const HIS = [
  ran('2013-04-27', 107.41, 4269, 84600),
  ran('2016-04-23', 107.41, 4269, 88200),
  ran('2024-10-06', 42.2, 188, 14400),
  ran('2025-05-11', 21.1, 139, 6900),
  ran('2026-09-20', 59.3, 2150, 46000),
  ran('2026-11-15', 10, 0, 3000),
]
const over = (distanceKm: number, climb: number) =>
  aRace({ date: DAY, distanceKm, ascentM: climb, descentM: climb })

describe('what he will do', () => {
  it.each([
    ['the hill he ran twice, long ago', over(108.2, 4120), 95931.1],
    ['another hill', over(59.6, 2140), 46169.0],
    ['a flat half marathon', over(21.1, 0), 6600.5],
    /* The course of his third run, which is no hill of its own and weighs as any other. */
    ['a marathon on the road', over(42.2, 188), 14727.1],
  ])('on %s is worked out from every one of his runs', (_, race, seconds) => {
    expect(expectedOn(race, HIS)).toBeCloseTo(seconds, 0)
  })

  it('on a limit is a length, the one whose reference time is the limit against his form', () => {
    expect(expectedOn(aRace({ date: DAY, kind: 'time', distanceKm: 0, limitSeconds: 86400 }), HIS)).toBeCloseTo(171.25, 1)
  })

  it('is told by a single run, however far from this race, and by none not at all', () => {
    expect(expectedOn(aRace({ date: DAY }), [aRun({ date: '2020-01-01', distanceKm: 5, seconds: 1500 })])).toBeCloseTo(6754.3, 0)
    expect(expectedOn(over(108.2, 4120), [aRun({ date: '1990-01-01', distanceKm: 5, seconds: 1500 })])).toBeCloseTo(64118.5, 0)
    expect(expectedOn(aRace({ date: DAY }), [])).toBeNull()
  })

  it('is his own time where his one run was over the very same course', () => {
    expect(expectedOn(aRace({ date: DAY }), [aRun({ seconds: 7000 })])).toBeCloseTo(7000, 6)
  })
})

describe('the runs it is worked out from', () => {
  const RACES = [aRace({ id: 1 }), aRace({ id: 2, kind: 'time', limitSeconds: 21600 }), aRace({ id: 3, kind: 'free' }), aRace({ id: 4 })]

  it('are his alone, of a length, on any event, and before the day of the race', () => {
    const runs = [
      aRun({ id: 1, raceId: 1 }),
      aRun({ id: 2, raceId: 4, eventSlug: 'druga-trka', date: '2027-04-23' }),
      aRun({ id: 3, raceId: 1, memberNumber: '000008' }),
      aRun({ id: 4, raceId: 1, memberNumber: null }),
      aRun({ id: 5, raceId: 2 }),
      aRun({ id: 6, raceId: 3 }),
      aRun({ id: 7, raceId: 1, date: DAY }),
      aRun({ id: 8, raceId: 1, date: '2027-05-01' }),
      aRun({ id: 9, raceId: 99 }),
    ]

    expect(hisRunsBefore(runs, RACES, '000007', DAY).map((one) => one.id)).toEqual([1, 2])
  })
})

describe('what he covered the last time he ran to this limit', () => {
  const limit = (id: number, hours: number) => aRace({ id, kind: 'time', distanceKm: 0, limitSeconds: hours * 3600 })
  const races = [limit(1, 12), limit(2, 12), limit(3, 24), aRace({ id: 4 }), limit(5, 12)]
  const covered = (raceId: number, date: string, distanceKm: number, memberNumber = '000007') =>
    aRun({ raceId, date, distanceKm, memberNumber })
  const race = aRace({ id: 9, date: DAY, kind: 'time', distanceKm: 0, limitSeconds: 12 * 3600 })
  const of = (...runs: ReturnType<typeof covered>[]) => lastOnLimit(runs, races, '000007', race)

  it('is the newest of them and not the best, on whatever event', () => {
    expect(of(covered(1, '2024-05-01', 90), covered(2, '2026-05-01', 50), covered(5, '2025-05-01', 70))).toBe(50)
    expect(of(covered(2, '2026-05-01', 50), covered(1, '2024-05-01', 90))).toBe(50)
  })

  it.each([
    ['to another limit', covered(3, '2026-09-01', 120)],
    ['over a length', covered(4, '2026-09-01', 21.1)],
    ['of another member', covered(1, '2026-09-01', 120, '000009')],
    ['of the day of this race', covered(1, DAY, 120)],
    ['of a later day', covered(1, '2027-05-01', 120)],
  ])('counts no run %s', (_, other) => {
    expect(of(covered(1, '2024-05-01', 60), other)).toBe(60)
    expect(of(other)).toBeNull()
  })

  it('counts a run of the day before', () => {
    expect(of(covered(1, '2027-04-23', 55))).toBe(55)
  })

  it('is nothing on a race of a length', () => {
    expect(lastOnLimit([covered(4, '2026-09-01', 21.1)], races, '000007', aRace({ date: DAY }))).toBeNull()
  })
})
