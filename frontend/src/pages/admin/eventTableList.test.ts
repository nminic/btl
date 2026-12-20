import { describe, expect, it } from 'vitest'
import type { BtlEvent, Race, Result, Runner } from '../../data/types'
import { at } from '../../test/at'
import {
  addressWith,
  clockOf,
  eventsShown,
  everyResult,
  membersMatching,
  folded,
  inPeriod,
  onePage,
  periodIn,
  periodOf,
  resultsAt,
  resultsOf,
  search,
  secondsIn,
  yearIn,
  yearsOf,
} from './eventTableList'

/**
 * THE RULES OF THE LIST OF THE SCREEN „DOGAĐAJI”, PHASE 1 (`eventTableList.ts`), each held against a sample in which the
 * wrong rule gives another answer: two events on one day, an event of today, events of three years on both sides of
 * today, a member who ran one race of an event with two, and another member of the same name.
 */

const event = (id: number, date: string, name: string, more: Partial<BtlEvent> = {}): BtlEvent => ({
  id,
  slug: `e-${String(id)}`,
  name,
  date,
  city: 'Beograd',
  country: 'RS',
  kind: 'race',
  featured: false,
  highlighted: false,
  description: '',
  link: '',
  copiedFrom: null,
  ...more,
})

const race = (id: number, eventId: number, name: string): Race => ({
  id,
  eventId,
  name,
  renamed: false,
  date: '2026-01-01',
  kind: 'length',
  limitSeconds: 0,
  distanceKm: 10,
  ascentM: 0,
  descentM: 0,
  category: 'short',
  dots: [],
})

const result = (id: number, raceId: number, memberNumber: string, seconds: number, points: number): Result => ({
  id,
  memberNumber,
  raceId,
  raceName: '',
  eventName: '',
  eventSlug: '',
  date: '2026-01-01',
  distanceKm: 10,
  ascentM: 0,
  descentM: 0,
  seconds,
  points,
  category: 'short',
  inItsSeason: false,
  inItsStanding: false,
  runner: null,
})

const TODAY = '2026-12-20'

const EVENTS = [
  event(1, '2025-05-01', 'Beogradski maraton'),
  event(2, '2026-12-20', 'Novogodišnja trka', { city: 'Niš' }),
  event(3, '2026-12-21', 'Zimska trka'),
  event(4, '2026-06-01', 'Đurđevdanska trka'),
  event(5, '2026-06-01', 'Avalski trail'),
  event(6, '2027-02-01', 'Mrazaton'),
  event(7, '2026-03-01', 'BTL sredom', { kind: 'training' }),
  event(8, '2026-03-02', 'Skup lige', { kind: 'gathering' }),
  event(9, '2026-03-03', 'Plivanje', { kind: 'unscored' }),
]

const RACES = [race(11, 1, 'Maraton'), race(12, 1, 'Polumaraton'), race(41, 4, 'Đurđevdanska 10K'), race(51, 5, 'Avala')]

const RESULTS = [
  result(101, 11, '000007', 11000, 50),
  result(102, 12, '000008', 5000, 70),
  result(103, 12, '000009', 4800, 80),
  result(104, 41, '000008', 2500, 40),
]

const RUNNERS: Runner[] = [
  { memberNumber: '000007', firstName: 'Ana', lastName: 'Stojković' },
  { memberNumber: '000008', firstName: 'Đorđe', lastName: 'Ilić' },
  { memberNumber: '000009', firstName: 'Ana', lastName: 'Stanić' },
]

describe('the period an event is in', () => {
  it('puts an event of today in Prošli and the next day in Predstojeći', () => {
    expect(periodOf(at(EVENTS, 1), TODAY)).toBe('past')
    expect(periodOf(at(EVENTS, 2), TODAY)).toBe('upcoming')
  })

  it('draws neither a training nor a gathering, and draws an unscored race', () => {
    expect(eventsShown(EVENTS).map((one) => one.id)).toEqual([1, 2, 3, 4, 5, 6, 9])
  })

  it('orders Prošli from the newest and Predstojeći from the nearest, never both', () => {
    const shown = eventsShown(EVENTS)

    /* Two events of one day stand by their name, so the page does not shuffle. */
    expect(inPeriod(shown, 'past', null, TODAY).map((one) => one.id)).toEqual([2, 5, 4, 9, 1])
    expect(inPeriod(shown, 'upcoming', null, TODAY).map((one) => one.id)).toEqual([3, 6])
  })

  it('narrows to one year, the day of the column still whole', () => {
    const shown = eventsShown(EVENTS)

    expect(inPeriod(shown, 'past', 2025, TODAY).map((one) => one.id)).toEqual([1])
    expect(inPeriod(shown, 'upcoming', 2026, TODAY).map((one) => one.id)).toEqual([3])
    expect(yearsOf(shown)).toEqual([2027, 2026, 2025])
  })

  it('reads the period and the year off the address, and starts a choice on the first page', () => {
    const asked = new URLSearchParams('period=predstojeci&godina=2026&strana=3&pretraga=x')

    expect(periodIn(asked)).toBe('upcoming')
    expect(yearIn(asked)).toBe(2026)
    expect(periodIn(new URLSearchParams(''))).toBe('past')
    expect(yearIn(new URLSearchParams('godina=sve'))).toBeNull()

    const next = addressWith(asked, 'past', null)

    expect(next.toString()).toBe('pretraga=x')
    expect(addressWith(next, 'upcoming', 2027).toString()).toBe('pretraga=x&period=predstojeci&godina=2027')
  })

  it('cuts fifty to a page', () => {
    const many = Array.from({ length: 120 }, (_, index) => index)

    expect(onePage(many, 1)).toHaveLength(50)
    expect(onePage(many, 3)).toEqual(many.slice(100))
  })
})

describe('the search', () => {
  it('finds an event by its name and by its town, and unfolds nothing', () => {
    const byName = search(EVENTS, RACES, RESULTS, RUNNERS, 'avalski')
    const byTown = search(EVENTS, RACES, RESULTS, RUNNERS, 'niš')

    expect([...(byName?.events ?? [])]).toEqual([5])
    expect(byName?.unfold.size).toBe(0)
    expect([...(byTown?.events ?? [])]).toEqual([2])
  })

  it('finds a member by his number and unfolds only the races he ran', () => {
    const found = search(EVENTS, RACES, RESULTS, RUNNERS, '000008')

    expect([...(found?.events ?? [])].sort()).toEqual([1, 4])
    /* Of event 1 the half marathon, which he ran, and not the marathon, which somebody else did. */
    expect([...(found?.unfold.get(1) ?? [])]).toEqual([12])
    expect([...(found?.unfold.get(4) ?? [])]).toEqual([41])
  })

  it('finds a member by his name, the marks of the letters folded both ways', () => {
    expect([...(search(EVENTS, RACES, RESULTS, RUNNERS, 'djordje ilic')?.events ?? [])].sort()).toEqual([1, 4])
    expect(folded('Đorđe Ilić')).toBe('djordje ilic')
  })

  it('finds every member of a name, each unfolding his own race', () => {
    const found = search(EVENTS, RACES, RESULTS, RUNNERS, 'Ana')

    expect([...(found?.unfold.get(1) ?? [])].sort()).toEqual([11, 12])
  })

  it('answers nothing to an empty box, so the list is not narrowed', () => {
    expect(search(EVENTS, RACES, RESULTS, RUNNERS, '  ')).toBeNull()
  })
})

describe('the results of an event', () => {
  it('counts the results at the races of the event and nowhere else', () => {
    expect(resultsAt(RESULTS, RACES.filter((one) => one.eventId === 1))).toBe(3)
    expect(resultsAt(RESULTS, RACES.filter((one) => one.eventId === 5))).toBe(0)
  })

  it('orders a scored race by points and an unscored one by time, the best first', () => {
    expect(resultsOf(RESULTS, 12, true).map((one) => one.id)).toEqual([103, 102])
    expect(resultsOf(RESULTS, 12, false).map((one) => one.id)).toEqual([103, 102])
    expect(resultsOf([result(1, 5, 'a', 100, 10), result(2, 5, 'b', 200, 20)], 5, true).map((one) => one.id)).toEqual([2, 1])
    expect(resultsOf([result(1, 5, 'a', 100, 10), result(2, 5, 'b', 200, 20)], 5, false).map((one) => one.id)).toEqual([1, 2])
  })
})

describe('a time typed into a row', () => {
  it('takes h:mm:ss with all three parts', () => {
    expect(secondsIn('0:14:05')).toBe(845)
    expect(secondsIn(' 1:14:05 ')).toBe(4445)
    expect(secondsIn('26:00:01')).toBe(93601)
  })

  it('refuses a time of two parts, of one-digit minutes, past sixty, or of nought, rather than guessing', () => {
    for (const typed of ['14:05', '1:4:05', '1:14:5', '1:60:00', '1:00:60', '0:00:00', '1:14:05,5', 'abc', '']) {
      expect(secondsIn(typed), typed).toBeNull()
    }
  })

  it('writes seconds back in the shape it takes', () => {
    expect(clockOf(845)).toBe('0:14:05')
    expect(clockOf(93601)).toBe('26:00:01')
    expect(secondsIn(clockOf(4445))).toBe(4445)
  })
})

describe('two of one kind', () => {
  it('keeps two events of one day and one name in the order of their keys', () => {
    const twins = [event(21, '2026-06-01', 'Avala'), event(20, '2026-06-01', 'Avala')]

    expect(inPeriod(twins, 'past', null, TODAY).map((one) => one.id)).toEqual([20, 21])
  })

  it('keeps two runs of one time on an unscored race, and of one score on a scored one, in the order of their keys', () => {
    const tied = [result(2, 5, 'a', 100, 10), result(1, 5, 'b', 100, 10)]

    expect(resultsOf(tied, 5, false).map((one) => one.id)).toEqual([1, 2])
    expect(resultsOf(tied, 5, true).map((one) => one.id)).toEqual([1, 2])
  })

  it('finds no member for an empty box', () => {
    expect(membersMatching(RUNNERS, ' ').size).toBe(0)
  })
})

describe('every result', () => {
  const ready = (data: Result[]) => ({ status: 'ready' as const, data })

  it('is both lists once both are here, and nothing while either is not', () => {
    const one = result(1, 5, 'a', 100, 10)
    const two = result(2, 6, 'b', 100, 0)

    expect(everyResult(ready([one]), ready([two]))).toEqual([one, two])
    expect(everyResult(ready([one]), { status: 'loading' })).toBeNull()
    expect(everyResult({ status: 'loading' }, ready([two]))).toBeNull()
  })
})
