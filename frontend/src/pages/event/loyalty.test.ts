import { describe, expect, it } from 'vitest'
import { aRace, aResult, anEvent, aRunner, aRunning } from '../../test/raceHistory'
import { columnsOf, hasAPast, runningsShown, takesTheWholePage, theClub } from './loyalty'

/** Runnings of a race from 2020 on, each with the runs handed in. */
const runnings = (...on: [member: string | null, points: number, km?: number][][]) =>
  on.map((runs, at) => {
    const event = anEvent(at + 1, `${String(2020 + at)}-05-10`)
    const race = aRace(at + 1, event)

    return aRunning(
      event,
      [race],
      runs.map(([member, points, km], n) =>
        aResult(at * 100 + n, race, event, member, { points, distanceKm: km ?? 21.1 }),
      ),
    )
  })

describe('the club of loyalty', () => {
  it('is everybody who ever came, by the runnings and then by the last of them and then by the name', () => {
    const all = runnings([['000001', 5], ['000002', 5], ['000004', 5]], [['000001', 5]], [['000002', 5], ['000003', 5]], [])

    expect(theClub(all).map((one) => [one.memberNumber, one.runs.size])).toEqual([
      ['000002', 2],
      ['000001', 2],
      ['000003', 1],
      ['000004', 1],
    ])
  })

  it('names two who are level by the Serbian order of letters', () => {
    const event = anEvent(1, '2020-05-10')
    const race = aRace(1, event)
    const results = ['Zoran', 'Čedomir', 'Cvetko'].map((name, at) =>
      aResult(at, race, event, `00000${String(at)}`, { runner: aRunner(name) }),
    )

    expect(theClub([aRunning(event, [race], results)]).map((one) => one.runner.firstName)).toEqual(['Cvetko', 'Čedomir', 'Zoran'])
  })

  it('counts two runs on one running once, and keeps the better, or the longer where neither has points', () => {
    const kept = (...runs: [string, number, number][]) =>
      [...(theClub(runnings(runs))[0]?.runs.values() ?? [])].map((run) => [run.result.points, run.result.distanceKm])

    expect(kept(['000001', 5, 10], ['000001', 9, 5])).toEqual([[9, 5]])
    expect(kept(['000001', 9, 5], ['000001', 5, 10])).toEqual([[9, 5]])
    expect(kept(['000001', 0, 5], ['000001', 0, 10])).toEqual([[0, 10]])
    expect(kept(['000001', 0, 10], ['000001', 0, 5])).toEqual([[0, 10]])
  })

  it('has no row for a run nobody can be named by', () => {
    expect(theClub(runnings([[null, 5], ['000001', 5]])).map((one) => one.memberNumber)).toEqual(['000001'])
  })
})

describe('the runnings a card has room for', () => {
  const some = (count: number) => runnings(...Array.from({ length: count }, (): [string, number][] => [['000001', 5]]))

  it('are the ones somebody came to and this one', () => {
    const all = runnings([['000001', 5]], [], [], [['000001', 5]])

    expect(runningsShown(all, 3).map((one) => one.id)).toEqual([1, 3, 4])
  })

  it('have a past once there are two of them', () => {
    expect(hasAPast(runnings([['000001', 5]], []))).toBe(false)
    expect(hasAPast(runnings([['000001', 5]], [['000001', 5]]))).toBe(true)
  })

  it.each([
    ['desk', 7, false],
    ['desk', 8, true],
    ['tablet', 5, false],
    ['tablet', 6, true],
    ['phone', 20, false],
  ] as const)('on a %s %i of them take the whole page: %s', (band, count, whole) => {
    expect(takesTheWholePage(count, band)).toBe(whole)
  })

  it('are the last four on a telephone, the rest counted together, and all of them where there are five', () => {
    const cut = (count: number, band: 'phone' | 'tablet') => {
      const { before, columns } = columnsOf(some(count), band)

      return [before.map((one) => one.id), columns.map((one) => one.id)]
    }

    expect(cut(5, 'phone')).toEqual([[], [1, 2, 3, 4, 5]])
    expect(cut(6, 'phone')).toEqual([[1, 2], [3, 4, 5, 6]])
    expect(cut(6, 'tablet')).toEqual([[], [1, 2, 3, 4, 5, 6]])
  })
})
