import { aRace } from '../test/aRace'
import { daysOf, momentOf } from './eventDays'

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
    ['2027-12-10', 'before'],
    ['2027-12-11', 'during'],
    ['2027-12-12', 'during'],
    ['2027-12-13', 'during'],
    ['2027-12-14', 'after'],
  ])('on %s is %s', (today, moment) => {
    expect(momentOf(days, today)).toBe(moment)
  })
})
