import { must } from '../test/at'
import { aRace, anEvent } from '../test/monthRecords'
import { monthWeeks } from './monthWeeks'
import type { Week } from './monthWeeks'

/* THE MONTH AS ITS WEEKS (owner, 27.12.2026). What a day holds and what does not fit is `monthDrawing`'s and is measured in
   `derive.test.ts`; here is what this adds: the weeks, the one bar a week draws for an event, and how much of a day lies
   under the bars. July 2027 begins on a Thursday. */

const dayOf = (weeks: Week[], day: number) => must(weeks.flatMap((week) => week.days).find((one) => one.day === day), `day ${day}`)

const bars = (weeks: Week[], day: number) =>
  dayOf(weeks, day).bars.map(({ event, from, to, lane, across }) => [event.name, from, to, lane, across])

describe('the weeks of a month', () => {
  it('hold the days of the month alone, each in its own column', () => {
    const weeks = monthWeeks([], [], 2027, 7, 5)

    expect(weeks.map((week) => week.days.map((one) => one.day))).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8, 9, 10, 11],
      [12, 13, 14, 15, 16, 17, 18],
      [19, 20, 21, 22, 23, 24, 25],
      [26, 27, 28, 29, 30, 31],
    ])
    expect(dayOf(weeks, 1)).toMatchObject({ column: 4, date: '2027-07-01', weekend: false })
    expect(dayOf(weeks, 5).column).toBe(1)
    expect(weeks.flatMap((week) => week.days).filter((one) => one.weekend).map((one) => one.day)).toEqual([
      3, 4, 10, 11, 17, 18, 24, 25, 31,
    ])
    expect(weeks.map((week) => week.lanes)).toEqual([0, 0, 0, 0, 0])
  })

  it('draw an event of several days once in each week it is run in, with its whole range', () => {
    /* From Saturday to Tuesday: two days of one week and two of the next. */
    const weeks = monthWeeks(
      [anEvent(1, 'Preko nedelje', '2027-07-01')],
      [aRace(1, 1, '2027-07-17'), aRace(2, 1, '2027-07-20')],
      2027,
      7,
      5,
    )

    expect(bars(weeks, 17)).toEqual([['Preko nedelje', '2027-07-17', '2027-07-20', 0, 2]])
    expect(bars(weeks, 18)).toEqual([])
    expect(bars(weeks, 19)).toEqual([['Preko nedelje', '2027-07-17', '2027-07-20', 0, 2]])
    expect(bars(weeks, 20)).toEqual([])
    expect(weeks.map((week) => week.lanes)).toEqual([0, 0, 1, 1, 0])
  })

  it('carry a bar on from another month, for the days that are this month’s', () => {
    const weeks = monthWeeks(
      [anEvent(1, 'Iz juna', '2027-06-01')],
      [aRace(1, 1, '2027-06-29'), aRace(2, 1, '2027-07-02')],
      2027,
      7,
      5,
    )

    expect(bars(weeks, 1)).toEqual([['Iz juna', '2027-06-29', '2027-07-02', 0, 2]])
  })

  it('count a line held empty over a bar, and put the events of one day under all of them', () => {
    /* The upper one ends on the 17th and the lower runs on to the 18th in the second line, so on the 18th a line is held. */
    const events = [
      anEvent(1, 'Gornja', '2027-07-01'),
      anEvent(2, 'Donja', '2027-07-01'),
      anEvent(3, 'Nedeljna', '2027-07-18'),
    ]
    const weeks = monthWeeks(
      events,
      [aRace(1, 1, '2027-07-16'), aRace(2, 1, '2027-07-17'), aRace(3, 2, '2027-07-17'), aRace(4, 2, '2027-07-18')],
      2027,
      7,
      5,
    )

    expect(bars(weeks, 17)).toEqual([['Donja', '2027-07-17', '2027-07-18', 1, 2]])
    expect(dayOf(weeks, 18)).toMatchObject({ over: 2, singles: [events[2]], hidden: 0 })
    expect(must(weeks[2], 'the third week').lanes).toBe(2)
  })

  it('say how many of a day did not fit', () => {
    const events = [1, 2, 3, 4, 5, 6].map((id) => anEvent(id, `Trka ${id}`, '2027-07-24'))
    const weeks = monthWeeks(events, [], 2027, 7, 5)

    expect(dayOf(weeks, 24).singles).toHaveLength(5)
    expect(dayOf(weeks, 24).hidden).toBe(1)
  })
})
