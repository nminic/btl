import { aRace } from '../../test/aRace'
import { measuredAgain, sameCourse } from './sameCourse'

/** WHICH RACE OF THIS YEAR AN EARLIER ONE WAS A RUNNING OF. Every case has the other races of the event beside it. */
const race = (distanceKm: number, ascentM = 0) => aRace({ distanceKm, ascentM })
const runnings = (one: ReturnType<typeof race>, thisYear: ReturnType<typeof race>[]) =>
  thisYear.filter((other) => sameCourse(one, other, thisYear)).map((other) => [other.distanceKm, other.ascentM])

/* The lengths of a mountain race of this year, three of them within a tenth of one another. */
const MOUNTAIN = [race(134.3, 5720), race(108.2, 4120), race(33.1, 1186), race(32.2, 1313), race(31, 1458)]

describe('the same course from year to year', () => {
  it('is a length measured again, with about the same climb', () => {
    expect(runnings(race(107.41, 4269), MOUNTAIN)).toEqual([[108.2, 4120]])
    expect(runnings(race(133.61, 5954), MOUNTAIN)).toEqual([[134.3, 5720]])
  })

  it('is no length over two hundredths away, nor one whose climb is another', () => {
    const THIS = [race(100, 1000)]

    expect(runnings(race(98, 1000), THIS)).toHaveLength(1)
    expect(runnings(race(97.9, 1000), THIS)).toEqual([])
    expect(runnings(race(99, 1150), THIS)).toHaveLength(1)
    expect(runnings(race(99, 1151), THIS)).toEqual([])
    /* Of little climb by metres: fifteen hundredths of a hundred would be fifteen. */
    expect(runnings(race(99, 150), [race(100, 100)])).toHaveLength(1)
    expect(runnings(race(99, 151), [race(100, 100)])).toEqual([])
  })

  it('is the same length whatever its climb says, and a length measured again where one of the two has none entered', () => {
    expect(runnings(race(21.1, 134), [race(42.2), race(21.1)])).toEqual([[21.1, 0]])
    expect(runnings(race(21.15, 85), [race(42.2, 40), race(21.1, 20)])).toEqual([[21.1, 20]])
    expect(runnings(race(21.3, 134), [race(21.1)])).toHaveLength(1)
    expect(runnings(race(21.3), [race(21.1, 134)])).toHaveLength(1)
  })

  it('is the nearest of several and never two of them', () => {
    expect(runnings(race(32.7, 1250), MOUNTAIN)).toEqual([[33.1, 1186]])
    expect(runnings(race(32.5, 1290), MOUNTAIN)).toEqual([[32.2, 1313]])
    expect(runnings(race(31.4, 1420), MOUNTAIN)).toEqual([[31, 1458]])
  })

  it('is told by the climb where two are of one length, and is both where nothing tells them apart', () => {
    expect(runnings(race(25, 880), [race(25, 500), race(25, 900)])).toEqual([[25, 900]])
    expect(runnings(race(25, 520), [race(25, 500), race(25, 900)])).toEqual([[25, 500]])
    expect(runnings(race(25, 500), [race(25, 500), race(25, 500)])).toHaveLength(2)
  })

  it('is the same limit, and never a limit and a length', () => {
    const limit = (limitSeconds: number) => aRace({ kind: 'time', distanceKm: 0, limitSeconds })
    const THIS = [limit(21600), limit(43200), race(21.1)]

    expect(THIS.map((one) => sameCourse(limit(21600), one, THIS))).toEqual([true, false, false])
    expect(THIS.map((one) => sameCourse(race(21.1), one, THIS))).toEqual([false, false, true])
    expect(THIS.map((one) => sameCourse(aRace({ kind: 'free', distanceKm: 21.1 }), one, THIS))).toEqual([false, false, false])
  })

  it('as a length measured again asks both, whatever is entered', () => {
    expect(measuredAgain(race(107.41, 4269), race(108.2, 4120))).toBe(true)
    expect(measuredAgain(race(108.2, 0), race(108.2, 4120))).toBe(false)
    expect(measuredAgain(race(100, 4120), race(108.2, 4120))).toBe(false)
  })
})
