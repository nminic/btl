import { aRace } from '../test/aRace'
import { daysOf, momentOf, ranOnTheLastDay } from './eventDays'

/* The days of an event and the moment it is read in. Another event's race stands on a day outside every event here, so an
   answer read off all the races of the portal is a different answer. */
const EVENT = { id: 10, date: '2027-12-10' }
const ANOTHERS = [aRace({ id: 90, eventId: 11, date: '2020-01-01' }), aRace({ id: 91, eventId: 11, date: '2030-01-01' })]

describe('the days of an event', () => {
  it('are the first and the last day of its own races, in whatever order they are served', () => {
    const races = [
      ...ANOTHERS,
      aRace({ id: 1, date: '2027-12-12' }),
      aRace({ id: 2, date: '2027-12-11' }),
      aRace({ id: 3, date: '2027-12-13' }),
    ]

    expect(daysOf(EVENT, races)).toEqual({ first: '2027-12-11', last: '2027-12-13' })
  })

  it('are one day where every race is on it, and the day of the event where it has no race', () => {
    expect(daysOf(EVENT, [...ANOTHERS, aRace({ date: '2027-12-12' })])).toEqual({ first: '2027-12-12', last: '2027-12-12' })
    expect(daysOf(EVENT, ANOTHERS)).toEqual({ first: '2027-12-10', last: '2027-12-10' })
  })
})

describe('the moment an event is read in', () => {
  const days = { first: '2027-12-11', last: '2027-12-13' }

  it.each([
    ['2027-12-10', 'before', 'before'],
    ['2027-12-11', 'during', 'during'],
    ['2027-12-12', 'during', 'during'],
    ['2027-12-13', 'during', 'after'],
    ['2027-12-14', 'after', 'after'],
  ])('on %s is %s, and %s once a run of the last day is in', (today, without, withOne) => {
    expect(momentOf(days, today, false)).toBe(without)
    expect(momentOf(days, today, true)).toBe(withOne)
  })
})

describe('a run of the last day', () => {
  const days = { first: '2027-12-11', last: '2027-12-13' }
  /* The first day, the last one, and a race of another event run on the same day as the last one. */
  const races = [
    aRace({ id: 1, date: '2027-12-11' }),
    aRace({ id: 2, date: '2027-12-13' }),
    aRace({ id: 90, eventId: 11, date: '2027-12-13' }),
  ]

  it.each([
    ['a race of the last day', [2], true],
    ['one of two, the other of an earlier day', [1, 2], true],
    ['a race of the first day alone', [1], false],
    ['a race of another event on the same day', [90], false],
    ['no run at all', [], false],
  ])('is told for %s', (_what, raceIds, ran) => {
    expect(
      ranOnTheLastDay(
        EVENT,
        days,
        races,
        raceIds.map((raceId) => ({ raceId })),
      ),
    ).toBe(ran)
  })
})
