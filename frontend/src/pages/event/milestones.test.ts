import { describe, expect, it } from 'vitest'
import type { Result } from '../../data/types'
import { aRace, aResult, anEvent, aRunning, theRun } from '../../test/raceHistory'
import { milestoneOf, weightOf } from './milestones'

/**
 * THE AXES. The member against another member who ran better; a run before this one against a run after it; the same
 * length against another length; the running last year against a running still to come; a scored race against one the
 * league does not score; and the past of the race read against not read. Each stands in the case beside its
 * opposite, so a sentence taken from the wrong one is a different sentence.
 */
const first = anEvent(1, '2023-05-10')
const second = anEvent(2, '2025-05-10', { copiedFrom: 1 })
const now = anEvent(3, '2026-05-09', { copiedFrom: 2 })
const later = anEvent(4, '2027-05-08', { copiedFrom: 3 })
const elsewhere = anEvent(9, '2026-03-01')

const races = {
  first: aRace(11, first),
  second: aRace(21, second),
  now: aRace(31, now),
  later: aRace(41, later),
  long: aRace(32, now, { distanceKm: 30, category: 'long' }),
  elsewhere: aRace(91, elsewhere),
}
const byId = new Map(Object.values(races).map((race) => [race.id, race]))

const run = (id: number, race: keyof typeof races, member: string, more: Partial<Result> = {}) => {
  const event = { first, second, now, later, long: now, elsewhere }[race]

  return aResult(id, races[race], event, member, more)
}

/** What is said of run 300, given the rest of the league. */
function said(of: Result, others: Result[], { history = true, scored = true } = {}) {
  const all = [...others, of]
  const running = (event: typeof now, ...on: (keyof typeof races)[]) =>
    aRunning(
      event,
      on.map((one) => races[one]),
      all.filter((one) => one.eventSlug === event.slug),
    )
  const editions = [running(first, 'first'), running(second, 'second'), running(now, 'now', 'long'), running(later, 'later')]
  const here = theRun(running(now, 'now', 'long'), of.id)

  return milestoneOf(here, history ? editions : null, scored ? all : others, byId)
}

describe('what is worth remembering of a run', () => {
  it('is a personal record before anything else, by how much it beat the one before it', () => {
    expect(
      said(run(300, 'now', '000002', { seconds: 5600, points: 30 }), [
        run(1, 'elsewhere', '000002', { seconds: 6000, points: 10 }),
        run(2, 'first', '000002', { seconds: 6100, points: 9 }),
        /* Another member who was faster, and he himself faster a year later: neither is the record it beat. */
        run(3, 'elsewhere', '000005', { seconds: 5000, points: 40 }),
        run(4, 'later', '000002', { seconds: 5000, points: 40 }),
      ]),
    ).toEqual({ what: 'record', faster: 400 })
  })

  it('is no record where the time only equals the best one he had', () => {
    expect(
      said(run(300, 'now', '000002', { seconds: 5600, points: 5 }), [
        run(1, 'elsewhere', '000002', { seconds: 5600, points: 10 }),
      ]),
    ).toEqual({ what: 'visit', nth: 1 })
  })

  it('is no record on a length records are not kept for, nor on a race against the clock', () => {
    const before = run(1, 'elsewhere', '000002', { distanceKm: 30, seconds: 9999, points: 99, category: 'long' })

    expect(said(run(300, 'long', '000002', { seconds: 9000 }), [before])).toEqual({ what: 'visit', nth: 1 })

    const timed = aRace(92, elsewhere, { kind: 'time' })

    byId.set(92, timed)
    expect(
      said(run(300, 'now', '000002', { seconds: 5000 }), [
        aResult(1, timed, elsewhere, '000002', { seconds: 21600, distanceKm: 21.1, points: 99 }),
      ]),
    ).toEqual({ what: 'visit', nth: 1 })
  })

  it('is the first of its length in the league, a half and a marathon alike', () => {
    expect(
      said(run(300, 'now', '000002'), [
        run(1, 'elsewhere', '000005'),
        run(2, 'elsewhere', '000002', { category: 'marathon', distanceKm: 42.2, points: 99 }),
        run(3, 'later', '000002'),
      ]),
    ).toEqual({ what: 'firstHalf' })
    expect(
      said(run(300, 'now', '000002', { category: 'marathon', distanceKm: 42.2 }), [run(1, 'elsewhere', '000002')]),
    ).toEqual({ what: 'firstMarathon' })
  })

  it('is the most points he had ever had, and only once he had any to have more than', () => {
    const before = run(1, 'elsewhere', '000002', { points: 20, seconds: 5000 })

    expect(said(run(300, 'now', '000002', { points: 21 }), [before])).toEqual({ what: 'mostPoints' })
    expect(said(run(300, 'now', '000002', { points: 20 }), [before])).toEqual({ what: 'visit', nth: 1 })
    expect(said(run(300, 'long', '000002', { points: 21 }), [])).toEqual({ what: 'visit', nth: 1 })
  })

  it('is faster than the last time he ran the same length here', () => {
    const best = run(5, 'elsewhere', '000002', { seconds: 4000, points: 99 })

    expect(
      said(run(300, 'now', '000002', { seconds: 5600 }), [
        best,
        run(1, 'first', '000002', { seconds: 9000 }),
        run(2, 'second', '000002', { seconds: 6180 }),
        run(3, 'second', '000005', { seconds: 5700 }),
        run(4, 'later', '000002', { seconds: 5900 }),
      ]),
    ).toEqual({ what: 'fasterHere', faster: 580, year: '2025' })

    /* Slower than last time, and another length than last time: neither is a comparison. */
    expect(
      said(run(300, 'now', '000002', { seconds: 6180 }), [best, run(2, 'second', '000002', { seconds: 6180 })]),
    ).toEqual({ what: 'visit', nth: 2 })
    expect(
      said(run(300, 'long', '000002', { seconds: 100 }), [best, run(2, 'second', '000002', { seconds: 6180 })]),
    ).toEqual({ what: 'visit', nth: 2 })
  })

  it('is farther than last time where the race is against the clock', () => {
    const clock = { kind: 'time', limitSeconds: 21600, distanceKm: 0 } as const
    const [was, is] = [aRace(21, second, clock), aRace(31, now, clock)]
    const editions = (before: number, today: number) => [
      aRunning(second, [was], [aResult(1, was, second, '000002', { distanceKm: before, points: 50 })]),
      aRunning(now, [is], [aResult(300, is, now, '000002', { distanceKm: today })]),
    ]
    const said = (before: number, today: number) => {
      const all = editions(before, today)
      const here = all[1]

      return here === undefined ? null : milestoneOf(theRun(here, 300), all, [], new Map())
    }

    expect(said(50, 62.5)).toEqual({ what: 'fartherHere', farther: 12.5, year: '2025' })
    expect(said(62.5, 50)).toEqual({ what: 'visit', nth: 2 })
  })

  it('is the most points of its year, against the runs after it too', () => {
    const best = run(1, 'first', '000002', { points: 90, seconds: 4000 })
    const inTheYear = (points: number) => run(2, 'elsewhere', '000002', { points })

    expect(said(run(300, 'long', '000002', { points: 40 }), [best, inTheYear(39)])).toEqual({
      what: 'mostPointsOfYear',
      year: '2026',
    })
    expect(said(run(300, 'long', '000002', { points: 40 }), [best, inTheYear(41)])).toEqual({ what: 'visit', nth: 2 })
    /* The only run of his year is not the best of anything. */
    expect(said(run(300, 'long', '000002', { points: 40 }), [best])).toEqual({ what: 'visit', nth: 2 })
  })

  it('is which time he is here, counted by runnings and not by runs, and not by the ones to come', () => {
    const best = run(9, 'elsewhere', '000002', { points: 90, seconds: 4000 })
    const twice = [run(1, 'second', '000002', { seconds: 10 }), run(2, 'second', '000002', { seconds: 11 })]

    expect(said(run(300, 'now', '000002'), [best, ...twice, run(3, 'later', '000002')])).toEqual({ what: 'visit', nth: 2 })
  })

  it('says nothing of the race where its past could not be read, and nothing of the league for a run it did not score', () => {
    const others = [run(1, 'second', '000002', { seconds: 9000, points: 99 })]

    expect(said(run(300, 'long', '000002'), others, { history: false })).toBeNull()
    expect(said(run(300, 'now', '000002', { seconds: 5000 }), [], { scored: false })).toEqual({ what: 'visit', nth: 1 })
  })

  it('stands on the card by how rare it is', () => {
    const weights = [
      weightOf({ what: 'record', faster: 1 }),
      weightOf({ what: 'firstMarathon' }),
      weightOf({ what: 'fasterHere', faster: 1, year: '2025' }),
      weightOf({ what: 'mostPoints' }),
      weightOf({ what: 'visit', nth: 14 }),
      weightOf({ what: 'visit', nth: 9 }),
      weightOf({ what: 'visit', nth: 2 }),
      weightOf({ what: 'visit', nth: 1 }),
    ]

    expect(weights).toEqual(weights.toSorted((left, right) => left - right))
    expect(new Set(weights).size).toBe(weights.length)
    expect(weightOf({ what: 'firstHalf' })).toBe(weightOf({ what: 'firstMarathon' }))
    expect(weightOf({ what: 'fartherHere', farther: 1, year: '2025' })).toBe(weightOf({ what: 'fasterHere', faster: 1, year: '2025' }))
    expect(weightOf({ what: 'mostPointsOfYear', year: '2026' })).toBe(weightOf({ what: 'mostPoints' }))
  })
})
