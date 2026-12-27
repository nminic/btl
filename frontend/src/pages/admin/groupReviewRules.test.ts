import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BtlEvent, PendingItem, Race, Result, WaitingRun } from '../../data/types'
import type { Answer } from '../account/askTheServer'
import { taskOfRun, type CommentTask, type RunTask } from './eventWork'
import {
  ALREADY_DECIDED,
  approvalOf,
  approvedOf,
  barredOf,
  CHANGED_MEANWHILE,
  countedWords,
  groupsOf,
  layOut,
  nonEmpty,
  outcomeOf,
  prepared,
  readyIn,
  saysItIsStale,
  scopeOf,
  sendAll,
  standing,
  whatBecameOf,
  type GroupTask,
  type Mark,
  type Outcome,
} from './groupReviewRules'

/**
 * THE RULES OF THE GROUP REVIEW OF „DOGAĐAJI” (`groupReviewRules.ts`), each held against a sample in which the wrong rule
 * gives another answer: the oldest task of the sample is NOT of the first kind, so an order by age alone is caught; the
 * item a server refuses is never the first sent; the picture that fails is the second of two, and so on.
 */

const event = (id: number): BtlEvent => ({
  id,
  slug: `e-${String(id)}`,
  name: `Događaj ${String(id)}`,
  date: '2026-01-01',
  city: 'Beograd',
  country: 'RS',
  kind: 'race',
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

const result = (id: number, raceId: number, memberNumber: string): Result => ({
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
  seconds: 3600,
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

const task = (run: WaitingRun): RunTask => {
  const made = taskOfRun(run)

  if (made === null) {
    throw new Error('not a run')
  }

  return made
}

const E1 = event(1)
const RACES = [race(11, 1), race(12, 2)]
/* Member 000001 ran at E1; member 000002 ran only at E2. */
const RESULTS = [result(1, 11, '000001'), result(2, 12, '000002')]

const commentOf = (id: string, date: string, memberNumber: string, on: BtlEvent): CommentTask => ({
  kind: 'comment',
  item: item(id, date, { memberNumber, subjectId: String(on.id) }),
  event: on,
})

/* The oldest of all is a comment, then a correction, then the reports; the review must still go reports first. */
const COMMENT = commentOf('c1', '2026-01-01', '000001', E1)
const LOST = commentOf('c2', '2026-01-02', '000002', E1)
const CORRECTION = task(runOf('k1', '2026-01-03', { kind: 'correction', memberNumber: '000001' }))
const UNCOUNTED = task(runOf('k2', '2026-01-04', { kind: 'correction', memberNumber: '000009' }))
const NEWER = task(runOf('r2', '2026-01-09'))
const OLDER = task(runOf('r1', '2026-01-05'))
const NEW_RACE = task(runOf('n1', '2026-01-02', { raceId: null }))

describe('what may go into a group', () => {
  it('bars a new race, a comment whose author has no result at the event, and what cannot be read whole', () => {
    expect(barredOf(NEW_RACE, RACES, RESULTS)).toBe('newRace')
    expect(barredOf(LOST, RACES, RESULTS)).toBe('authorLost')
    expect(barredOf(COMMENT, RACES, RESULTS)).toBeNull()
    /* Not known is not „has none": the warning might be owed, so the comment stays out. */
    expect(barredOf(COMMENT, RACES, null)).toBe('authorUnknown')
    expect(barredOf(CORRECTION, RACES, RESULTS)).toBeNull()
    /* A correction whose counted result is not among those read, and one while no result is known. */
    expect(barredOf(UNCOUNTED, RACES, RESULTS)).toBe('countedUnknown')
    expect(barredOf(CORRECTION, RACES, null)).toBe('countedUnknown')
    expect(barredOf(OLDER, RACES, null)).toBeNull()
  })

  it('orders the scope kind by kind and the oldest first within a kind, and sets the barred apart in the same order', () => {
    const scope = scopeOf([COMMENT, NEWER, LOST, CORRECTION, NEW_RACE, OLDER, UNCOUNTED], RACES, RESULTS)

    expect(scope.fit.map((one) => one.item.id)).toEqual(['r1', 'r2', 'k1', 'c1'])
    expect(scope.barred.map((one) => [one.task.item.id, one.why])).toEqual([
      ['k2', 'countedUnknown'],
      ['n1', 'newRace'],
      ['c2', 'authorLost'],
    ])
  })
})

describe('groups of whole items', () => {
  const tall = (height: number) => height

  it('puts as many whole items as the room holds, never cuts one, and stands one taller than the room alone', () => {
    expect(groupsOf([100, 100, 100], tall, 250)).toEqual([[100, 100], [100]])
    /* Exactly the room fits. */
    expect(groupsOf([100, 150, 10], tall, 250)).toEqual([[100, 150], [10]])
    expect(groupsOf([100, 400, 100], tall, 250)).toEqual([[100], [400], [100]])
    expect(groupsOf([400], tall, 250)).toEqual([[400]])
  })

  it('lays a review out kind by kind, never two kinds in a group, and counts each kind\'s groups', () => {
    /* The second report would fit beside the correction by height: the kind keeps it out. */
    const fit: [GroupTask, ...GroupTask[]] = [OLDER, NEWER, CORRECTION, COMMENT]
    const heights: Record<string, number> = { r1: 100, r2: 100, k1: 40, c1: 40 }
    const groups = layOut(fit, (id) => heights[id] ?? 0, 150)

    expect(groups).toEqual([
      { kind: 'report', ids: ['r1'], nth: 1, of: 2 },
      { kind: 'report', ids: ['r2'], nth: 2, of: 2 },
      { kind: 'correction', ids: ['k1'], nth: 1, of: 1 },
      { kind: 'comment', ids: ['c1'], nth: 1, of: 1 },
    ])
  })

  it('stands on the group that holds the item kept on the screen, on the first where none is kept, with its neighbours', () => {
    const groups = layOut([OLDER, NEWER, CORRECTION], () => 100, 150)

    expect(standing(groups, null)).toMatchObject({ at: 0, before: null, after: { ids: ['r2'] } })
    expect(standing(groups, 'r2')).toMatchObject({ at: 1, group: { ids: ['r2'] }, before: { ids: ['r1'] }, after: { ids: ['k1'] } })
    expect(standing(groups, 'k1')).toMatchObject({ at: 2, after: null })
    /* A new measuring that puts both reports in one group keeps the one kept on the screen. */
    expect(standing(layOut([OLDER, NEWER, CORRECTION], () => 10, 150), 'r2')).toMatchObject({ at: 0, group: { ids: ['r1', 'r2'] } })
  })

  it('knows a list that holds one at least', () => {
    expect(nonEmpty([])).toBe(false)
    expect(nonEmpty([1])).toBe(true)
  })

  it('says what a correction replaces, his own counted result and not another member\'s, or that it is not read', () => {
    const his = runOf('k9', '2026-01-03', { kind: 'correction', memberNumber: '000002', raceId: 12 })

    expect(countedWords(his, [result(3, 12, '000009'), { ...result(2, 12, '000002'), seconds: 2700 }], 'sr', 'nije učitano')).toBe('45:00')
    expect(countedWords(his, [result(3, 12, '000009')], 'sr', 'nije učitano')).toBe('nije učitano')
    expect(countedWords(his, null, 'sr', 'nije učitano')).toBe('nije učitano')
  })
})

describe('the one press that changes a status', () => {
  const all = (): boolean => true

  it('makes ready every item of the group but the skipped ones, and those of other groups not at all', () => {
    const marks = new Map<string, Mark>([['b', 'skipped']])
    const next = prepared(['a', 'b', 'c'], marks, all)

    expect([...next]).toEqual([
      ['b', 'skipped'],
      ['a', 'prepared'],
      ['c', 'prepared'],
    ])
    expect(readyIn(['a', 'b', 'c'], marks, all)).toBe(2)
    expect(prepared(['a'], new Map(), all).has('z')).toBe(false)
  })

  it('leaves an item whose picture had not arrived unprepared and uncounted, and unprepares one that was made ready before', () => {
    const seen = (id: string): boolean => id !== 'b'

    expect(readyIn(['a', 'b'], new Map(), seen)).toBe(1)
    expect([...prepared(['a', 'b'], new Map<string, Mark>([['b', 'prepared']]), seen)]).toEqual([['a', 'prepared']])
  })
})

describe('what an answer makes of an item', () => {
  it('tells an approval, an item decided elsewhere, one that is gone, a refusal and a broken way apart', () => {
    expect(outcomeOf({ got: 'done', body: undefined })).toEqual({ got: 'approved' })
    expect(outcomeOf({ got: 'refused', reason: ALREADY_DECIDED })).toEqual({ got: 'decided' })
    const other: Answer = { got: 'refused', reason: 'Član već ima rezultat na toj trci, pa prijava ne može da se odobri.' }

    expect(outcomeOf(other)).toEqual({ got: 'refused', answer: other })
    expect(outcomeOf({ got: 'wrong', status: 404 })).toEqual({ got: 'gone' })
    expect(outcomeOf({ got: 'wrong', status: 400 })).toEqual({ got: 'refused', answer: { got: 'wrong', status: 400 } })
    expect(outcomeOf({ got: 'rejected' })).toEqual({ got: 'refused', answer: { got: 'rejected' } })
    expect(outcomeOf({ got: 'nothing' })).toEqual({ got: 'notSent', picture: false })
    expect(outcomeOf({ got: 'locked' })).toEqual({ got: 'notSent', picture: false })
    expect(outcomeOf({ got: 'wrong', status: 401 })).toEqual({ got: 'notSent', picture: false })
  })

  it('says a 5xx is not sent (owner, 22.12.2026, (d)), from the first of them to the last, and the number under it is a refusal', () => {
    for (const status of [500, 502, 503, 504, 599]) {
      expect(outcomeOf({ got: 'wrong', status })).toEqual({ got: 'notSent', picture: false })
    }

    expect(outcomeOf({ got: 'wrong', status: 499 })).toEqual({ got: 'refused', answer: { got: 'wrong', status: 499 } })
  })

  it('reads the sentence of an item decided elsewhere off the server, word for word', () => {
    const java = readFileSync(join(__dirname, '../../../../backend/src/main/java/com/btl/portal/web/VerificationWriteApi.java'), 'utf8')
    const said = /SOMEBODY_ANSWERED_IT_ALREADY\s*=\s*"([^"]+)"/.exec(java)

    expect(said?.[1]).toBe(ALREADY_DECIDED)
  })
})

describe('the sending', () => {
  const PICTURED = task(runOf('p1', '2026-01-06', { photoId: 77, crop: { x: 0.25, y: 0.75, size: 0.5 } }))

  it('approves a run naming the picture it was seen with, and a comment naming nothing', () => {
    expect(approvalOf(PICTURED)).toEqual({ approved: true, reason: '', seenPhotoId: 77, seenCrop: { x: 0.25, y: 0.75, size: 0.5 } })
    expect(approvalOf(OLDER)).toEqual({ approved: true, reason: '' })
    expect(approvalOf(COMMENT)).toEqual({ approved: true, reason: '' })
  })

  /* The member may have changed the run since: the group names it by its moment, the picture beside it or not. */
  it('names the moment of the run it was seen with, with a picture and without one', () => {
    const AT = '2027-01-06T10:20:30.123456Z'

    expect(approvalOf(task(runOf('p2', '2026-01-06', { runSentAt: AT })))).toEqual({
      approved: true,
      reason: '',
      seenRunSentAt: AT,
    })
    expect(
      approvalOf(task(runOf('p3', '2026-01-06', { runSentAt: AT, photoId: 7, crop: { x: 0, y: 0, size: 1 } }))),
    ).toEqual({ approved: true, reason: '', seenPhotoId: 7, seenCrop: { x: 0, y: 0, size: 1 }, seenRunSentAt: AT })
  })

  it('sends one by one in the order given, each to its own address, and goes on past a refusal', async () => {
    const asked: string[] = []
    const answers: Record<string, Answer> = {
      '/api/verification/r2/decision': { got: 'refused', reason: ALREADY_DECIDED },
      '/api/verification/k1/decision': { got: 'wrong', status: 404 },
    }
    const told: string[] = []
    const progress: number[] = []
    const sent = await sendAll([OLDER, NEWER, CORRECTION, COMMENT], {
      approval: approvalOf,
      ask: (path) => {
        asked.push(path)

        return Promise.resolve(answers[path] ?? { got: 'done', body: undefined })
      },
      failed: () => false,
      onProgress: (at) => progress.push(at),
      onAnswer: (one, outcome) => told.push(`${one.item.id}:${outcome.got}`),
    })

    expect(asked).toEqual([
      '/api/verification/r1/decision',
      '/api/verification/r2/decision',
      '/api/verification/k1/decision',
      '/api/verification/c1/decision',
    ])
    expect(progress).toEqual([1, 2, 3, 4])
    expect(told).toEqual(['r1:approved', 'r2:decided', 'k1:gone', 'c1:approved'])
    expect(sent.broke).toBeNull()
  })

  it('stops where the way breaks: that item and every one after it are not sent, and the answer is handed back', async () => {
    const asked: string[] = []
    const sent = await sendAll([OLDER, NEWER, CORRECTION], {
      approval: approvalOf,
      ask: (path) => {
        asked.push(path)

        return Promise.resolve<Answer>(path.includes('r2') ? { got: 'nothing' } : { got: 'done', body: undefined })
      },
      failed: () => false,
      onProgress: () => undefined,
      onAnswer: () => undefined,
    })

    expect(asked).toEqual(['/api/verification/r1/decision', '/api/verification/r2/decision'])
    expect([...sent.outcomes]).toEqual([
      ['r1', { got: 'approved' }],
      ['r2', { got: 'notSent', picture: false }],
      ['k1', { got: 'notSent', picture: false }],
    ])
    expect(sent.broke).toEqual({ got: 'nothing' })
  })

  it('goes on past a 5xx: that item alone is not sent, the way is not taken for broken, and the rest are sent', async () => {
    const asked: string[] = []
    const sent = await sendAll([OLDER, NEWER, CORRECTION], {
      approval: approvalOf,
      ask: (path) => {
        asked.push(path)

        return Promise.resolve<Answer>(path.includes('r2') ? { got: 'wrong', status: 502 } : { got: 'done', body: undefined })
      },
      failed: () => false,
      onProgress: () => undefined,
      onAnswer: () => undefined,
    })

    expect(asked).toEqual(['/api/verification/r1/decision', '/api/verification/r2/decision', '/api/verification/k1/decision'])
    expect([...sent.outcomes]).toEqual([
      ['r1', { got: 'approved' }],
      ['r2', { got: 'notSent', picture: false }],
      ['k1', { got: 'approved' }],
    ])
    expect(sent.broke).toBeNull()
  })

  it('does not send an item whose picture has failed, says it was the picture, and sends the rest', async () => {
    const asked: string[] = []
    const items: GroupTask[] = [OLDER, PICTURED, NEWER]
    const sent = await sendAll(items, {
      approval: approvalOf,
      ask: (path) => {
        asked.push(path)

        return Promise.resolve<Answer>({ got: 'done', body: undefined })
      },
      failed: (one) => one.item.id === 'p1',
      onProgress: () => undefined,
      onAnswer: () => undefined,
    })

    expect(asked).toEqual(['/api/verification/r1/decision', '/api/verification/r2/decision'])
    expect(sent.outcomes.get('p1')).toEqual({ got: 'notSent', picture: true })
    expect(sent.broke).toBeNull()
  })
})

describe('an item that was changed after the review opened', () => {
  it('is „Promenjeno” with the sentence of the server, for each of its sentences and for no other', () => {
    for (const said of CHANGED_MEANWHILE) {
      expect(outcomeOf({ got: 'refused', reason: said })).toEqual({ got: 'changed', said })
    }

    expect(outcomeOf({ got: 'refused', reason: 'Tim sa tim nazivom već postoji.' })).toEqual({
      got: 'refused',
      answer: { got: 'refused', reason: 'Tim sa tim nazivom već postoji.' },
    })
  })

  it('reads the sentences the server says, held against its constants', () => {
    const java = readFileSync(join(process.cwd(), '../backend/src/main/java/com/btl/portal/web/VerificationWriteApi.java'), 'utf-8')
    const said = (name: string) => new RegExp(`${name}\\s*=\\s*"([^"]+)"`).exec(java)?.[1]

    expect(CHANGED_MEANWHILE).toEqual([said('THE_CHANGE_OF_THE_TEAM_WAS_CHANGED'), said('THE_PICTURE_WAS_CHANGED'), said('THE_TEXT_WAS_CHANGED'), said('THE_RUN_WAS_CHANGED')])
  })
})

describe('what a screen reads of a sending', () => {
  const both = (one: Outcome, other: Outcome) => whatBecameOf([OLDER, NEWER], new Map([['r2', other], ['r1', one]]))
  const refused: Outcome = { got: 'refused', answer: { got: 'refused', reason: 'Ne.' } }

  it('is every item with its outcome in the order of the review, and none nothing is known of', () => {
    expect(both({ got: 'gone' }, { got: 'approved' }).map((one) => [one.task.item.id, one.outcome.got])).toEqual([
      ['r1', 'gone'],
      ['r2', 'approved'],
    ])
    expect(whatBecameOf([OLDER, NEWER], new Map([['r2', { got: 'approved' }]]))).toEqual([{ task: NEWER, outcome: { got: 'approved' } }])
  })

  it('is approved for what was, and stale for every answer about the item but an approval', () => {
    expect(approvedOf(both(refused, { got: 'approved' }))).toEqual([NEWER])
    expect(saysItIsStale(both({ got: 'approved' }, { got: 'notSent', picture: false }))).toBe(false)

    for (const one of [refused, { got: 'gone' }, { got: 'decided' }, { got: 'changed', said: 'S' }] satisfies Outcome[]) {
      expect(saysItIsStale(both({ got: 'approved' }, one)), one.got).toBe(true)
    }
  })
})
