import { describe, expect, it } from 'vitest'
import { aRace, aResult, anEvent, aRunning } from '../../test/raceHistory'
import { groupOf, groupsIn, lengthColour, runningsOf, runsOf, runsOfMember, sameMeasure } from './runs'

const before = anEvent(1, '2025-05-10')
const now = anEvent(2, '2026-05-09', { copiedFrom: 1 })
const halfBefore = aRace(11, before)
const half = aRace(21, now)
const was = aResult(101, halfBefore, before, '000002')
const mine = aResult(201, half, now, '000002')
const his = aResult(202, half, now, '000005')

describe('the runnings a page of an event draws', () => {
  it('takes this running from what the page holds and every other from the server', () => {
    /* The server still has a run the reader has just deleted here. */
    const served = [aRunning(before, [halfBefore], [was]), aRunning(now, [half], [mine, his])]

    const drawn = runningsOf(served, now, [halfBefore, half], [was, his])

    expect(drawn.map((one) => one.results.map((run) => run.id))).toEqual([[101], [202]])
    expect(drawn[1]?.races).toEqual([{ ...half, scored: true }])
  })

  it('stands alone where the others could not be read, and says an unscored one is unscored', () => {
    const swim = anEvent(3, '2026-06-01', { kind: 'unscored' })
    const race = aRace(31, swim)

    expect(runningsOf([], swim, [half, race], [mine])).toEqual([
      { ...aRunning(swim, [race], []), races: [{ ...race, scored: false }] },
    ])
  })

  it('leaves out a run whose race the running does not name', () => {
    expect(runsOf(aRunning(now, [], [mine]))).toEqual([])
    expect(runsOf(aRunning(now, [half], [mine])).map((run) => run.race.id)).toEqual([21])
  })

  it('reads one member off all of them', () => {
    const all = [aRunning(before, [halfBefore], [was]), aRunning(now, [half], [his, mine])]

    expect(runsOfMember(all, '000002').map((run) => run.result.id)).toEqual([101, 201])
  })
})

describe('what two races measure', () => {
  const race = (kind: string, distanceKm: number, limitSeconds = 0) =>
    aRace(1, now, { kind: kind === 'time' ? 'time' : kind === 'free' ? 'free' : 'length', distanceKm, limitSeconds })

  it.each([
    ['the same length', race('length', 21.1), race('length', 21.1), true],
    ['a length written to the metre', race('length', 21.1), race('length', 21.0975), true],
    ['another length', race('length', 21.1), race('length', 21.2), false],
    ['the same limit', race('time', 0, 21600), race('time', 0, 21600), true],
    ['another limit', race('time', 0, 21600), race('time', 0, 43200), false],
    ['a limit against a length', race('time', 0, 21600), race('length', 0), false],
    ['two free races', race('free', 0), race('free', 0), false],
  ])('%s', (_, one, other, same) => {
    expect(sameMeasure(one, other)).toBe(same)
    expect(sameMeasure(other, one)).toBe(same)
  })
})

describe('the group of a run', () => {
  it('is its length, and one of its own where the race fixes none', () => {
    const timed = aRace(1, now, { kind: 'time', category: 'short' })
    const free = aRace(2, now, { kind: 'free', category: 'short' })

    expect([half, timed, free].map(groupOf)).toEqual(['half', 'timed', 'free'])
    expect(['half', 'timed', 'free'].map((one) => lengthColour(one === 'half' ? 'half' : one === 'timed' ? 'timed' : 'free'))).toEqual([
      'var(--length-half)',
      'var(--length-unmeasured)',
      'var(--length-unmeasured)',
    ])
  })

  it('stands in the key in the order of the lengths, once', () => {
    const marathon = aRace(3, now, { category: 'marathon' })
    const runs = runsOf(
      aRunning(now, [marathon, half], [aResult(1, marathon, now, '000001'), mine, his]),
    )

    expect(groupsIn(runs)).toEqual(['half', 'marathon'])
  })
})
