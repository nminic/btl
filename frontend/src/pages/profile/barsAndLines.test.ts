import { must } from '../../test/at'
import type { SeasonStanding } from '../../data/hisStanding'
import type { Result } from '../../data/types'
import { linesOf, monthsOf, yearsOf } from './barsAndLines'

/* WHAT THE CARDS OF A PROFILE DRAW, asked of the arithmetic alone.

   THE AXES. The two standings carry different places in every month that is asked about, so one line drawn from
   the other's places is another picture; the first month is not January, so a dot placed by its number in the list
   and not by its month stands elsewhere; and the runs of a month include one of its last day and one of the first
   day of the next. */

const season = (months: [month: number, overall: number, category: number][]): SeasonStanding => ({
  season: 2027,
  frozen: false,
  category: 'M40-54',
  overallOf: 61,
  categoryOf: 20,
  months: months.map(([month, overall, category]) => ({ month, overall, category })),
})

const dot = (lines: ReturnType<typeof linesOf>, line: 'overall' | 'category', month: number) =>
  must(
    lines.dots.find((one) => one.line === line && one.month === month),
    `the dot of ${line} in month ${String(month)}`,
  )

describe('the two lines of a season', () => {
  const lines = linesOf(season([[2, 9, 3], [3, 5, 2], [4, 1, 1]]))

  it('put the first place on top, the lowest at the foot, and a month in the middle of its own twelfth', () => {
    expect(lines.dots.map((one) => [one.line, one.month, one.place, Number(one.x.toFixed(2)), one.y])).toEqual([
      ['overall', 2, 9, 12.5, 100],
      ['overall', 3, 5, 20.83, 50],
      ['overall', 4, 1, 29.17, 0],
      ['category', 2, 3, 12.5, 25],
      ['category', 3, 2, 20.83, 12.5],
      ['category', 4, 1, 29.17, 0],
    ])
    expect(lines.overall).toBe('M12.50 100.00L20.83 50.00L29.17 0.00')
    expect(lines.category).toBe('M12.50 25.00L20.83 12.50L29.17 0.00')
  })

  it('say which dot is the last, which are shared and which may go without their number', () => {
    expect(lines.dots.map((one) => [one.last, one.shared, one.other])).toEqual([
      [false, false, false],
      [false, false, true],
      [true, true, false],
      [false, false, false],
      [false, false, true],
      [true, true, false],
    ])
  })

  it('never reach less far down than the fifth place, so a leader does not fill the height', () => {
    expect(linesOf(season([[1, 2, 1]])).dots.map((one) => one.y)).toEqual([25, 0])
  })

  it('stand a number aside from a line that leaves its dot towards it, and the last one a little further', () => {
    /* The number of the general standing is under its dot, so a line going DOWN runs through it; that of the category
       is over its dot, so a line going UP does. */
    const falling = linesOf(season([[1, 1, 9], [2, 9, 1]]))

    expect(dot(falling, 'overall', 1).aside, 'the line leaves downwards to the right').toBe(-5)
    expect(dot(falling, 'category', 1).aside, 'the line leaves upwards to the right').toBe(-5)
    expect(dot(falling, 'overall', 2).aside, 'the line comes from above, away from the number').toBe(3)

    const rising = linesOf(season([[1, 9, 1], [2, 1, 9], [3, 9, 1]]))

    expect(dot(rising, 'overall', 2).aside, 'on both sides alike, so neither side is better').toBe(0)
    expect(linesOf(season([[1, 9, 1], [2, 1, 9]])).dots.map((one) => one.aside), 'the line comes from under it').toEqual([
      0, 8, 0, 8,
    ])
    expect(linesOf(season([[1, 4, 2]])).dots.map((one) => one.aside), 'a single dot has no line').toEqual([0, 0])
    expect(
      linesOf(season([[1, 100, 1], [2, 99, 1]])).dots.map((one) => one.aside),
      'a line that hardly leaves its height runs through no number',
    ).toEqual([0, 3, 0, 3])
  })

  it('draw about four lines across, the first place always and none that would touch it', () => {
    const across = (lowest: number) => linesOf(season([[1, lowest, 1]])).ticks.map((one) => one.place)

    expect(across(3)).toEqual([1, 2, 4])
    expect(across(9)).toEqual([1, 5])
    expect(across(20)).toEqual([1, 5, 10, 15, 20])
    expect(across(61)).toEqual([1, 20, 40, 60])
    expect(across(5000)).toEqual([1, 1000, 2000, 3000, 4000, 5000])
    expect(linesOf(season([[1, 9, 1]])).ticks).toEqual([{ place: 1, y: 0 }, { place: 5, y: 50 }])
    expect(linesOf(season([[1, 99, 1]])).hundreds).toBe(false)
    expect(linesOf(season([[1, 100, 1]])).hundreds).toBe(true)
  })
})

describe('the bars', () => {
  const run = (date: string, points: number, distanceKm: number): Result => ({
    id: 1,
    memberNumber: '000002',
    raceId: 1,
    date,
    raceName: 'Proba',
    eventName: 'Proba',
    eventSlug: 'proba',
    category: 'short',
    distanceKm,
    ascentM: 0,
    descentM: 0,
    seconds: 3000,
    points,
    inItsSeason: true,
    inItsStanding: true,
    runner: null,
  })

  const runs = [run('2027-03-31', 10, 5), run('2027-03-01', 4, 7), run('2027-04-01', 1, 3), run('2025-03-15', 50, 40)]

  it('of the months sum what was run in each month of that year, and say which have not come', () => {
    const months = monthsOf(runs, 2027, '2027-04-01')

    expect(months.map((one) => one.of)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(months[2]).toEqual({ of: 3, races: 2, points: 14, kilometers: 12, ahead: false })
    expect(months[3]).toEqual({ of: 4, races: 1, points: 1, kilometers: 3, ahead: false })
    expect(months.filter((one) => one.ahead).map((one) => one.of)).toEqual([5, 6, 7, 8, 9, 10, 11, 12])
    expect(monthsOf(runs, 2025, '2027-04-01').some((one) => one.ahead)).toBe(false)
  })

  it('of the years run from the first he ran in to the one that is running, the empty ones among them', () => {
    expect(yearsOf(runs, [2027, 2025], '2029-01-01').map((one) => [one.of, one.races, one.points])).toEqual([
      [2025, 1, 50],
      [2026, 0, 0],
      [2027, 3, 15],
      [2028, 0, 0],
      [2029, 0, 0],
    ])
  })
})
