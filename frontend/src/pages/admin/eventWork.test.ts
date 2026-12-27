import { describe, expect, it } from 'vitest'
import type { BtlEvent, EventComment, PendingItem, Race, Result, WaitingRun } from '../../data/types'
import {
  addressWithView,
  authorHasAResult,
  byAge,
  correctionsOfResult,
  countedFor,
  countsOf,
  dayUnderItsEvent,
  everyTask,
  figureOf,
  linesOfAction,
  linesOfPeriod,
  measureOfANewRace,
  nameOfANewRace,
  reportsAtRace,
  seasonSentenceOf,
  taskOfRun,
  theFreezeIsComing,
  viewInAddress,
  whatGoesWithAnEvent,
  workOf,
  workOrder,
  type RunTask,
} from './eventWork'

/**
 * THE RULES OF THE WORK LIST OF „DOGAĐAJI”, PHASE 2 (`eventWork.ts`), each held against a sample in which the wrong rule
 * gives another answer, and with the states the schema forbids where the type still admits them, so every guard is read.
 */

const event = (id: number, date: string, kind: BtlEvent['kind'] = 'race'): BtlEvent => ({
  id,
  slug: `e-${String(id)}`,
  name: `Događaj ${String(id)}`,
  date,
  city: 'Beograd',
  country: 'RS',
  kind,
  featured: false,
  highlighted: false,
  description: '',
  link: '',
  startTime: '',
  startsAt: '',
  copiedFrom: null,
})

const race = (id: number, eventId: number): Race => ({
  id,
  eventId,
  name: `Trka ${String(id)}`,
  renamed: false,
  date: '2026-01-01',
  kind: 'length',
  startTime: '',
  cutoffSeconds: 0,
  endsAt: '',
  startsAt: '',
  limitSeconds: 0,
  distanceKm: 10,
  ascentM: 0,
  descentM: 0,
  category: 'short',
  dots: [],
})

const result = (id: number, raceId: number, memberNumber: string | null, seconds = 3600): Result => ({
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
  points: 1,
  category: 'short',
  inItsSeason: false,
  inItsStanding: false,
  runner: null,
})

const item = (id: string, date: string, more: Partial<PendingItem> = {}): PendingItem => ({
  id,
  queue: 'comments',
  kind: '',
  date,
  memberNumber: '000001',
  who: 'Ana',
  subject: 'S',
  subjectId: '',
  body: '',
  picture: '',
  crop: { x: 0.5, y: 0.5, size: 1 },
  photoId: null,
  currentDate: '',
  proposedDate: '',
  rating: { organisation: 0, value: 0, ambience: 0 },
  email: '',
  city: '',
  country: '',
  ...more,
})

const runOf = (id: string, date: string, more: Partial<WaitingRun> = {}): WaitingRun => ({
  ...item(id, date, { queue: 'results' }),
  raceId: 11,
  raceDate: '2026-01-01',
  raceKind: 'length',
  distanceKm: 10,
  ascentM: 5,
  descentM: 5,
  seconds: 3600,
  link: '',
  eventId: null,
  eventName: null,
  eventKind: 'race',
  runSentAt: null,
  ...more,
})

const comment = (id: number, eventId: number): EventComment => ({
  id,
  eventId,
  memberNumber: '000009',
  who: 'X',
  date: '2026-01-01',
  rating: { organisation: 0, value: 0, ambience: 0 },
  body: '',
})

const task = (run: WaitingRun): RunTask => {
  const made = taskOfRun(run)

  if (made === null) {
    throw new Error('not a run')
  }

  return made
}

const E1 = event(1, '2026-01-01')
const E2 = event(2, '2026-02-01')
const GATHERING = event(3, '2026-03-01', 'gathering')
const RACES = [race(11, 1), race(12, 1), race(21, 2)]

describe('which task a run is', () => {
  it('is a correction by the server’s word, a new race by the old queue’s predicate, and a report otherwise', () => {
    expect(taskOfRun(runOf('1', '2026-01-01', { kind: 'correction' }))?.kind).toBe('correction')
    expect(taskOfRun(runOf('2', '2026-01-01', { raceId: null }))?.kind).toBe('newRace')
    expect(taskOfRun(runOf('3', '2026-01-01'))?.kind).toBe('report')
  })

  it('is nothing without its figures, and nothing without the day it was run', () => {
    expect(taskOfRun(runOf('1', '2026-01-01', { seconds: null }))).toBeNull()
    expect(taskOfRun(runOf('2', '2026-01-01', { raceDate: null }))).toBeNull()
  })

  it('carries the day it was run and never the day it was sent', () => {
    expect(task(runOf('1', '2026-05-05', { raceDate: '2026-04-04' })).day).toBe('2026-04-04')
  })
})

describe('where the tasks stand', () => {
  const runs = [
    runOf('1', '2026-01-05', { raceId: 11 }),
    runOf('2', '2026-01-03', { raceId: 21 }),
    /* A correction the schema would refuse, naming no race: it stands nowhere. */
    runOf('3', '2026-01-01', { kind: 'correction', raceId: null }),
    /* A report at a race the list does not hold. */
    runOf('4', '2026-01-01', { raceId: 99 }),
    runOf('5', '2026-01-02', { raceId: null, eventId: 2 }),
    runOf('6', '2026-01-04', { raceId: null, eventId: 3 }),
    runOf('7', '2026-01-06', { raceId: null }),
  ]
  const comments = [
    item('8', '2026-01-07', { subjectId: '1' }),
    item('9', '2026-01-07', { subjectId: '3' }),
    item('10', '2026-01-07', { subjectId: '' }),
  ]
  const work = workOf([E1, E2], RACES, runs, comments)

  it('puts a run under the event of its race, a new race under the event chosen, a comment under its event', () => {
    expect(work.byEvent.get(1)?.map((one) => one.item.id)).toEqual(['1', '8'])
    expect(work.byEvent.get(2)?.map((one) => one.item.id)).toEqual(['2', '5'])
  })

  it('stands a new race on its own where its event is not drawn or not named, and counts nothing it cannot draw', () => {
    expect(work.loose.map((one) => one.item.id)).toEqual(['6', '7'])
    expect(countsOf(work)).toEqual({ action: 6, kinds: { report: 2, correction: 0, newRace: 3, comment: 1 } })
    expect(everyTask(work)).toHaveLength(6)
  })

  it('orders the lines by the oldest task of a kind chosen, and the window by those lines', () => {
    const lines = linesOfAction([E1, E2, GATHERING], work, new Set(['report', 'newRace', 'comment', 'correction']))

    expect(lines.map((one) => (one.sort === 'event' ? `e${String(one.event.id)}` : one.task.item.id))).toEqual(['e2', '6', 'e1', '7'])
    expect(workOrder(lines).map((one) => one.item.id)).toEqual(['5', '2', '6', '1', '8', '7'])
    /* Comments alone: only the first event. */
    expect(linesOfAction([E1, E2], work, new Set(['comment'])).map((one) => one.sort)).toEqual(['event'])
  })

  it('keeps two tasks of one day in a fixed order by their key, as numbers', () => {
    expect([item('10', '2026-01-01'), item('9', '2026-01-01')].map((one) => ({ item: one })).toSorted(byAge).map((one) => one.item.id)).toEqual(['9', '10'])
  })

  it('stands a new race in „Prošli” on its own day, among the events, by period and year', () => {
    const lines = linesOfPeriod([E2, E1], work, 'past', null, '2026-12-31')

    expect(lines.map((one) => (one.sort === 'event' ? `e${String(one.event.id)}` : one.task.item.id))).toEqual(['e2', 'e1', '6', '7'])
    expect(linesOfPeriod([], work, 'upcoming', null, '2025-12-31').map((one) => one.sort)).toEqual(['newRace', 'newRace'])
    expect(linesOfPeriod([], work, 'past', 2025, '2026-12-31')).toEqual([])
  })
})

describe('what a correction and a comment are read against', () => {
  it('finds the counted result by the member and the race, never by the race alone', () => {
    const results = [result(1, 11, '000002'), result(2, 11, '000001')]

    expect(countedFor(runOf('1', '2026-01-01', { raceId: 11 }), results)?.id).toBe(2)
  })

  it('says an author has a result at this event only where he does, and nothing while the results are not known', () => {
    const results = [result(1, 21, '000001'), result(2, 12, '000002')]

    expect(authorHasAResult(item('1', '2026-01-01'), 1, RACES, results)).toBe(false)
    expect(authorHasAResult(item('1', '2026-01-01', { memberNumber: '000002' }), 1, RACES, results)).toBe(true)
    expect(authorHasAResult(item('1', '2026-01-01'), 1, RACES, null)).toBeNull()
  })
})

describe('what goes with a deletion', () => {
  const runs = [
    runOf('1', '2026-01-01', { raceId: 11 }),
    runOf('2', '2026-01-01', { raceId: 21 }),
    runOf('3', '2026-01-01', { raceId: null, eventId: 1 }),
    runOf('4', '2026-01-01', { raceId: 12, kind: 'correction', memberNumber: '000005' }),
  ]

  it('takes the runs at its races and its own comments, not a new race that chose it nor an edition before', () => {
    expect(
      whatGoesWithAnEvent(1, RACES, { runs, comments: [item('9', '2026-01-01', { subjectId: '1' })] }, [comment(1, 1), comment(2, 7)]),
    ).toEqual({ reports: 2, comments: 2 })
  })

  it('knows nothing it was not told', () => {
    expect(whatGoesWithAnEvent(1, RACES, null, [])).toEqual({ reports: null, comments: null })
    expect(whatGoesWithAnEvent(1, RACES, { runs, comments: [] }, null)).toEqual({ reports: 2, comments: null })
    expect(reportsAtRace(11, null)).toBeNull()
    expect(correctionsOfResult(result(1, 12, '000005'), null)).toBeNull()
  })

  it('takes from a race its own runs, and from a result its member’s correction', () => {
    expect(reportsAtRace(11, runs)).toBe(1)
    expect(correctionsOfResult(result(1, 12, '000005'), runs)).toBe(1)
    expect(correctionsOfResult(result(1, 12, '000006'), runs)).toBe(0)
  })
})

describe('the season', () => {
  it('is before the league before 2027, frozen only where the record says so, and nothing while it is not known', () => {
    expect(seasonSentenceOf('2026-05-05', [2026])).toEqual({ said: 'before' })
    expect(seasonSentenceOf('2027-05-05', [2027])).toEqual({ said: 'frozen', season: 2027 })
    expect(seasonSentenceOf('2027-05-05', [])).toBeNull()
    expect(seasonSentenceOf('2027-05-05', null)).toBeNull()
  })

  it('says what 1 January books only on that day, for a season of the league the freeze has not written down', () => {
    expect(theFreezeIsComing('2028-01-01', [])).toBe(true)
    expect(theFreezeIsComing('2028-01-01', [2027])).toBe(false)
    expect(theFreezeIsComing('2028-01-02', [])).toBe(false)
    expect(theFreezeIsComing('2027-01-01', [])).toBe(false)
    expect(theFreezeIsComing('2028-01-01', null)).toBe(false)
  })
})

describe('the address', () => {
  it('reads the view and the kinds, every kind where it names none', () => {
    expect(viewInAddress(new URLSearchParams('prikaz=akcija&vrsta=prijave,komentari'))).toEqual({
      view: 'action',
      kinds: new Set(['report', 'comment']),
    })
    expect(viewInAddress(new URLSearchParams('prikaz=dogadjaji')).view).toBe('events')
    expect(viewInAddress(new URLSearchParams('prikaz=nesto')).view).toBeNull()
    expect(viewInAddress(new URLSearchParams('')).kinds.size).toBe(4)
  })

  it('writes every kind as no kind at all', () => {
    expect(addressWithView(new URLSearchParams('vrsta=prijave'), 'action', new Set(['report', 'correction', 'newRace', 'comment'])).toString()).toBe(
      'prikaz=akcija',
    )
    expect(addressWithView(new URLSearchParams(''), 'events', new Set(['newRace'])).toString()).toBe('prikaz=dogadjaji&vrsta=nove-trke')
  })
})

describe('the words of a run', () => {
  it('says the time, or the distance run on a race to a time limit', () => {
    expect(figureOf('length', { distanceKm: 10, seconds: 3600 }, 'sr')).toBe('1:00:00')
    expect(figureOf('time', { distanceKm: 168.42, seconds: 86400 }, 'sr')).toBe('168,420 km')
  })

  it('measures a new race by its length, and not one to a time limit', () => {
    expect(measureOfANewRace(task(runOf('1', '2026-01-01', { raceId: null })), 'sr')).toBe('10 km')
    expect(measureOfANewRace(task(runOf('1', '2026-01-01', { raceId: null, raceKind: 'time' })), 'sr')).toBe('')
  })

  it('says the day of a new race under its event only where it is not the event’s own', () => {
    expect(dayUnderItsEvent(task(runOf('1', '2026-01-01', { raceId: null, raceDate: '2026-01-01' })), E1)).toBe('')
    expect(dayUnderItsEvent(task(runOf('1', '2026-01-01', { raceId: null, raceDate: '2026-01-02' })), E1)).toBe('02.01.2026.')
  })

  it('names a new race by the event its member named, or by the race where he named none', () => {
    expect(nameOfANewRace(task(runOf('1', '2026-01-01', { raceId: null, eventName: 'Zimska' })))).toBe('Zimska')
    expect(nameOfANewRace(task(runOf('1', '2026-01-01', { raceId: null, subject: 'Trka' })))).toBe('Trka')
  })
})
