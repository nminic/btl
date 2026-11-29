import { goingTo, membersGoingByEvent, plannedBy } from './going'
import type { Attending, Race } from './types'

/**
 * WHAT THE PORTAL WORKS OUT OF WHO SAID THEY ARE GOING (owner, 28.11.2026, PDL P6), asked of the three answers
 * apart from any screen, so each of them is held where it is decided.
 */

function race(id: number, eventId: number, date: string): Race {
  return {
    id,
    eventId,
    name: `Trka ${String(id)}`,
    renamed: false,
    date,
    kind: 'length',
    limitSeconds: 0,
    distanceKm: 10,
    ascentM: 0,
    descentM: 0,
    category: 'short',
    dots: [],
  }
}

/* Two events: the first of two races on two mornings, the second of one. Never the only one of its kind: two
   members on the first race, and one of them on both races of the first event. */
const RACES = [race(11, 1, '2027-05-01'), race(12, 1, '2027-05-02'), race(21, 2, '2027-04-10')]

const ROWS: Attending[] = [
  { raceId: 12, memberNumber: '000002' },
  { raceId: 11, memberNumber: '000002' },
  { raceId: 11, memberNumber: '000005' },
  { raceId: 21, memberNumber: '000005' },
  /* A race this reader is not served, of an event nobody can draw. */
  { raceId: 99, memberNumber: '000009' },
]

describe('who is going', () => {
  it('to one race is the members of that race, in the order the server answered, and of no other race', () => {
    expect(goingTo(ROWS, 11)).toEqual(['000002', '000005'])
    expect(goingTo(ROWS, 12)).toEqual(['000002'])
    expect(goingTo(ROWS, 13)).toEqual([])
  })

  it('to an event counts the DIFFERENT members on any of its races, and gives an event nobody goes to nothing', () => {
    /* Owner, 28.11.2026: „broji različite članove najavljene na bilo koju trku događaja". Three rows on the first
       event and two members; a count of rows says 3. */
    const counted = membersGoingByEvent(ROWS, RACES)

    expect(counted.get(1)).toBe(2)
    expect(counted.get(2)).toBe(1)
    /* A race the calendar does not serve counts for no event, and no event of nobody is entered at all. */
    expect([...counted.keys()].sort()).toEqual([1, 2])
  })

  it('by one member is his races still ahead, nearest first, a race run today included', () => {
    expect(plannedBy(ROWS, RACES, '000005', '2027-01-01').map((one) => one.id)).toEqual([21, 11])
    expect(plannedBy(ROWS, RACES, '000002', '2027-01-01').map((one) => one.id)).toEqual([11, 12])
    /* The day of the first race of the event: it is still ahead, the day after it is not. */
    expect(plannedBy(ROWS, RACES, '000002', '2027-05-01').map((one) => one.id)).toEqual([11, 12])
    expect(plannedBy(ROWS, RACES, '000002', '2027-05-02').map((one) => one.id)).toEqual([12])
    expect(plannedBy(ROWS, RACES, '000009', '2027-01-01')).toEqual([])
  })
})
