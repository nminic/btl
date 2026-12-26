import { pointsOf } from '../../data/scoring'
import { aRace } from '../../test/aRace'
import { openingPlan, pointsOfPlan, reachOf, toStep } from './planned'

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
