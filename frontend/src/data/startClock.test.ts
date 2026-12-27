import { aRace, anEvent } from '../test/monthRecords'
import { startClock } from './startClock'

/* THE HOUR ON A TILE. Two sources of one value (the event and its races) and two days, so every case below gives each of them
   another hour. */

const event = anEvent(1, 'Vikend', '2027-07-17', { startTime: '06:30' })

describe('the hour an event starts at on one of its days', () => {
  it('is the earliest start of that day, whichever race is written first and whatever the other days hold', () => {
    const races = [
      aRace(1, 1, '2027-07-17', '18:00'),
      aRace(2, 1, '2027-07-17', '09:00'),
      aRace(3, 1, '2027-07-17'),
      aRace(5, 1, '2027-07-17', '12:00'),
      aRace(4, 1, '2027-07-18', '07:00'),
    ]

    expect(startClock(event, races, '2027-07-17')).toBe('09:00')
    expect(startClock(event, races, '2027-07-18')).toBe('07:00')
  })

  it('is the event’s own where no race of it has one, on the day it begins and no other', () => {
    expect(startClock(event, [], '2027-07-17')).toBe('06:30')
    expect(startClock(event, [aRace(1, 1, '2027-07-17')], '2027-07-17')).toBe('06:30')
    expect(startClock(event, [], '2027-07-18')).toBe('')
  })
})
