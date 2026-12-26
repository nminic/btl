import { aRace } from '../../test/aRace'
import { floorsOf, hasAClimb, hillinessOf, lapsOf, stairsOf } from './courseFigures'

describe('what a course is told by', () => {
  it('is stairs from fifteen metres of climb up, on a length only', () => {
    expect(hasAClimb(aRace({ ascentM: 14 }))).toBe(false)
    expect(hasAClimb(aRace({ ascentM: 15 }))).toBe(true)
    /* The climb and not the fall beside it. */
    expect(hasAClimb(aRace({ ascentM: 0, descentM: 400 }))).toBe(false)
    expect(hasAClimb(aRace({ kind: 'time', ascentM: 400 }))).toBe(false)
  })

  it('is a floor for every three metres', () => {
    expect(floorsOf(aRace({ ascentM: 105, descentM: 900 }))).toBe(35)
    expect(floorsOf(aRace({ ascentM: 20 }))).toBe(7)
  })

  it('is a stair for every three floors, never fewer than six nor more than twenty four, from the lowest to the whole height', () => {
    expect(stairsOf(7)).toHaveLength(6)
    expect(stairsOf(35)).toHaveLength(12)
    expect(stairsOf(700)).toHaveLength(24)
    expect(stairsOf(35)[0]).toBe(8)
    expect(stairsOf(35).at(-1)).toBe(100)
    /* Every stair higher than the one before it, so no two are drawn as one. */
    expect(new Set(stairsOf(700)).size).toBe(24)
    expect(stairsOf(700)).toEqual(stairsOf(700).toSorted((left, right) => left - right))
  })

  it('is laps of four hundred metres, to the half of one under twenty of them and never none', () => {
    expect(lapsOf(aRace({ distanceKm: 5 }))).toBe(12.5)
    expect(lapsOf(aRace({ distanceKm: 1.6 }))).toBe(4)
    expect(lapsOf(aRace({ distanceKm: 0.1 }))).toBe(0.5)
    /* 52.75 laps, which the half would have as 53 and a whole number as well: 21.3 km is 53.25. */
    expect(lapsOf(aRace({ distanceKm: 21.3 }))).toBe(53)
    expect(lapsOf(aRace({ distanceKm: 100 }))).toBe(250)
  })
})

describe('where a course stands among the others of its length', () => {
  /* Ten half marathons that climb 10 to 100 metres, and beside them everything that must not be counted: another length, a
     race to a limit, and half marathons nobody entered a climb for. */
  const ten = Array.from({ length: 10 }, (_, at) => aRace({ id: at + 1, ascentM: (at + 1) * 10 }))
  const others = [
    ...Array.from({ length: 30 }, (_, at) => aRace({ id: 100 + at, distanceKm: 42.2, ascentM: 900 })),
    ...Array.from({ length: 30 }, (_, at) => aRace({ id: 200 + at, kind: 'time', distanceKm: 21.1, ascentM: 900 })),
    ...Array.from({ length: 30 }, (_, at) => aRace({ id: 300 + at, ascentM: 0 })),
  ]

  it('is the share of them that do not climb more', () => {
    expect(hillinessOf(aRace({ ascentM: 40 }), [...ten, ...others])).toBe(40)
    expect(hillinessOf(aRace({ ascentM: 100 }), [...ten, ...others])).toBe(100)
    /* The length to sixty metres: 21.0975 and 21.1 are one length and 21 and 21.1 are not. */
    expect(hillinessOf(aRace({ ascentM: 40, distanceKm: 21.0975 }), [...ten, ...others])).toBe(40)
    expect(hillinessOf(aRace({ ascentM: 40, distanceKm: 21 }), [...ten, ...others])).toBeNull()
  })

  it('is not said where there are fewer than ten to set it against', () => {
    expect(hillinessOf(aRace({ ascentM: 40 }), [...ten.slice(1), ...others])).toBeNull()
  })
})
