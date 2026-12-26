import { pointsOf } from '../../data/scoring'
import { aRace } from '../../test/aRace'
import { openingPlan, pointsOfPlan, reachOf, reachRound, toStep } from './planned'

const SIX_HOURS = aRace({ kind: 'time', distanceKm: 0, limitSeconds: 6 * 3600 })

describe('between what and what the circle is dragged', () => {
  it('is a little over the reference of the league to a slow pace, on the step of the length', () => {
    const half = reachOf(aRace())

    expect(half.step).toBe(30)
    expect(half.low % 30).toBe(0)
    expect(half.high % 30).toBe(0)
    /* 21.1 km at 8:30 a kilometre is 2:59:21. */
    expect(half.high).toBe(10770)
    /* The reference of a flat half marathon is 3438 seconds, and fifteen hundredths more is an hour and six. */
    expect(half.low).toBe(3960)

    expect(reachOf(aRace({ distanceKm: 5 })).step).toBe(10)
    expect(reachOf(aRace({ distanceKm: 15 })).step).toBe(10)
    expect(reachOf(aRace({ distanceKm: 15.1 })).step).toBe(30)
  })

  it('goes slower over thirty kilometres, and two seconds more for every metre of climb', () => {
    expect(reachOf(aRace({ distanceKm: 30 })).high).toBe(30 * 510)
    expect(reachOf(aRace({ distanceKm: 40 })).high).toBe(40 * 525)
    expect(reachOf(aRace({ distanceKm: 30, ascentM: 300 })).high).toBe(30 * 510 + 600)
    /* The climb makes the best end later as well. */
    expect(reachOf(aRace({ ascentM: 600, descentM: 600 })).low).toBeGreaterThan(reachOf(aRace()).low)
  })

  it('is kilometres on a race to a limit, by a tenth of one up to three hours and by a whole one after', () => {
    expect(reachOf(SIX_HOURS)).toEqual({ low: 17, high: 79, step: 1 })
    expect(reachOf({ ...SIX_HOURS, limitSeconds: 3600 })).toEqual({ low: 4, high: 17, step: 0.1 })
    expect(reachOf({ ...SIX_HOURS, limitSeconds: 3 * 3600 }).step).toBe(0.1)
  })
})

describe('how far the line goes for a slow run of ours', () => {
  it('reaches a little past it on a length, on the step, and never comes nearer for a faster one', () => {
    /* 10 770 is where the line of a flat half marathon ends by itself, and 18 000 and a twentieth is 18 900. */
    expect(reachOf(aRace(), 18000)).toEqual({ ...reachOf(aRace()), high: 18900 })
    /* 17 601 and a twentieth is 18 481.05, which the next stop after it holds and the nearest one does not. */
    expect(reachOf(aRace(), 17601).high).toBe(18510)
    expect(reachOf(aRace(), 10500).high).toBe(11040)
    expect(reachOf(aRace(), 9000)).toEqual(reachOf(aRace()))
    expect(reachOf(aRace(), null)).toEqual(reachOf(aRace()))
  })

  it('is past the slowest even where the nearest stop to a twentieth more would be that run itself', () => {
    const race = aRace({ distanceKm: 0.1 })

    expect(reachOf(race, 90).high).toBe(100)
  })

  it('reaches down to fewer kilometres on a limit, where the slower run is the shorter one, and leaves the other end', () => {
    expect(reachOf(SIX_HOURS, 10)).toEqual({ low: 9, high: 79, step: 1 })
    expect(reachOf(SIX_HOURS, 60)).toEqual(reachOf(SIX_HOURS))
    expect(reachOf({ ...SIX_HOURS, limitSeconds: 3600 }, 3)).toEqual({ low: 2.8, high: 17, step: 0.1 })
    /* Nought kilometres is no stop of the line. */
    expect(reachOf(SIX_HOURS, 0.5).low).toBe(1)
  })
})

describe('the line round what a member will do', () => {
  it('goes from three quarters of it to a third more, outwards to the step, whatever the usual ends are', () => {
    const race = aRace({ distanceKm: 108.2, ascentM: 4120, descentM: 4120 })

    /* 71 948,3 and 124 710,4, by half a minute. */
    expect(reachRound(race, 95931.1)).toEqual({ low: 71940, high: 124740, step: 30 })
    /* A member faster than the usual line begins: 1,15 of the reference is 3960. */
    expect(reachRound(aRace(), 3600)).toEqual({ low: 2700, high: 4680, step: 30 })
    expect(reachRound(aRace({ distanceKm: 5 }), 1501)).toEqual({ low: 1120, high: 1960, step: 10 })
  })

  it('is kilometres on a limit', () => {
    expect(reachRound({ ...SIX_HOURS, limitSeconds: 86400 }, 171.25)).toEqual({ low: 128, high: 223, step: 1 })
    expect(reachRound({ ...SIX_HOURS, limitSeconds: 3600 }, 11.04)).toEqual({ low: 8.2, high: 14.4, step: 0.1 })
  })

  const DAY_AND_NIGHT = { ...SIX_HOURS, limitSeconds: 86400 }

  it.each([
    /* The owner's own example: his last a quarter from the start, what is expected a quarter from the end. */
    ['weaker than what is expected', 76, 50, { low: 37, high: 89 }],
    /* And the other way about: what is expected a quarter from the start. */
    ['better than what is expected', 50, 76, { low: 37, high: 89 }],
    /* 57 to 99 is the line of 76, so of 42 kilometres, and it stands round 75. */
    ['so near that twice what parts them would be a narrow line', 76, 74, { low: 54, high: 96 }],
    ['the very figure expected', 76, 76, { low: 55, high: 97 }],
    /* Round 54 with 92 to each side: the start would be under nought. */
    ['so far off that the line would begin before the first stop', 100, 8, { low: 1, high: 146 }],
  ])('on a limit holds his last run beside what is expected, the last %s', (_, expected, last, line) => {
    expect(reachRound(DAY_AND_NIGHT, expected, last)).toEqual({ ...line, step: 1 })
  })

  it('on a limit of an hour holds them by a tenth, with no stop lost in the division', () => {
    /* 5 and 3,2: the line of 5 is from 3,7 to 6,5, and round 4,1 one of that width begins at 2,7; twice what parts them is
       wider, from 2,3, which the division gives as a hair under 23 tenths. */
    expect(reachRound({ ...SIX_HOURS, limitSeconds: 3600 }, 5, 3.2)).toEqual({ low: 2.3, high: 5.9, step: 0.1 })
  })

  it('is never narrower for the last run than without it, though the start is held to the first stop', () => {
    /* 1 to 3 is the line of 2 kilometres, and round 1,75 a line of that width would begin under it. */
    expect(reachRound(DAY_AND_NIGHT, 2, 1.5)).toEqual({ low: 1, high: 3, step: 1 })
  })

  it('never begins at nought and is never less than a stop wide', () => {
    expect(reachRound(aRace({ distanceKm: 0.1 }), 7)).toEqual({ low: 10, high: 20, step: 10 })
  })
})

describe('the plan the page opens on', () => {
  it('stands on a stop, nearer the low end', () => {
    expect(openingPlan({ low: 4020, high: 10770, step: 30 })).toBe(6870)
    expect(openingPlan({ low: 4, high: 17, step: 0.1 })).toBe(9.5)
  })

  it('is on the nearest stop, with no tail', () => {
    expect(toStep(6869, 30)).toBe(6870)
    expect(toStep(0.1 * 93, 0.1)).toBe(9.3)
  })
})

describe('what a plan would bring', () => {
  it('is what the formula says of that time over that length and that climb', () => {
    const race = aRace({ ascentM: 250, descentM: 100 })

    expect(pointsOfPlan(race, 6300)).toBe(pointsOf(21.1, 250, 100, 6300, 'length'))
    expect(pointsOfPlan(race, 6300)).toBeGreaterThan(pointsOfPlan(aRace(), 6300))
  })

  it('and of those kilometres in that limit', () => {
    expect(pointsOfPlan(SIX_HOURS, 60)).toBe(pointsOf(60, 0, 0, 6 * 3600, 'time'))
    expect(pointsOfPlan(SIX_HOURS, 60)).toBeGreaterThan(pointsOfPlan(SIX_HOURS, 50))
  })
})

describe('a race of a hundred metres', () => {
  it('never runs the line to a time of nought, which would bring points without end', () => {
    const race = aRace({ distanceKm: 0.1 })
    const reach = reachOf(race)

    expect(reach.low).toBeGreaterThan(0)
    expect(reach.high).toBeGreaterThanOrEqual(reach.low)
  })
})
