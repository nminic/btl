import { describe, expect, it } from 'vitest'
import type { VisitDay, VisitPost } from './visitsRead'
import {
  averageOf,
  averagesByPost,
  blocksOf,
  bucketsOf,
  countedFrom,
  movedBy,
  pageRows,
  periodOf,
  placeInItsDay,
  scaleOf,
  seasonNamed,
  shareOf,
  wholeDaysOf,
} from './visitsReckoned'

/** A day whose five numbers are five different ones, so a bar that takes one for another is seen. */
const aDay = (day: string, visits: number, facebook = 0, signedIn = 0): VisitDay => ({
  day,
  visits,
  facebook,
  signedIn: { visits: signedIn, opened: signedIn * 3 },
  signedOut: { visits: visits - signedIn, opened: (visits - signedIn) * 2 },
})

const aPost = (post: string, day: string): VisitPost => ({ post, day, name: null, visits: 1, registrations: 0 })

describe('the days the screen asks for', () => {
  it('count today as the last of seven and of thirty, over the end of a month and of a year', () => {
    expect(periodOf('week', '2027-03-03')).toEqual({ from: '2027-02-25', to: '2027-03-03' })
    expect(periodOf('month', '2027-01-15')).toEqual({ from: '2026-12-17', to: '2027-01-15' })
  })

  it('begin a season on the first of January of the year of today', () => {
    expect(periodOf('season', '2028-02-29')).toEqual({ from: '2028-01-01', to: '2028-02-29' })
  })

  it('name a season only where the league had one and only for the span of a season', () => {
    expect(seasonNamed('season', '2027-01-01')).toBe(2027)
    expect(seasonNamed('season', '2026-12-31')).toBeNull()
    expect(seasonNamed('month', '2027-01-01')).toBeNull()
  })

  it('begin no sooner than the day the counting did', () => {
    expect(countedFrom({ from: '2027-03-01', since: '2027-03-05' })).toBe('2027-03-05')
    expect(countedFrom({ from: '2027-03-01', since: '2027-03-01' })).toBe('2027-03-01')
    expect(countedFrom({ from: '2027-03-01', since: '2027-01-20' })).toBe('2027-03-01')
    expect(countedFrom({ from: '2027-03-01', since: null })).toBe('2027-03-01')
  })
})

describe('the days that are averaged', () => {
  const days = ['15', '16', '17'].map((day) => aDay(`2027-03-${day}`, 1))
  const averaged = (since: string | null) => wholeDaysOf({ days, since, to: '2027-03-17' }).map((one) => one.day)

  it('are the whole ones: not today, and not the day the counting was switched on', () => {
    expect(averaged('2027-01-20')).toEqual(['2027-03-15', '2027-03-16'])
    expect(averaged('2027-03-15')).toEqual(['2027-03-16'])
    expect(averaged('2027-03-17')).toEqual([])
    expect(averaged(null)).toEqual([])
  })
})

describe('the shares', () => {
  it('are of the whole, and nothing where there is no whole', () => {
    expect(shareOf(3, 4)).toBe(75)
    expect(shareOf(0, 4)).toBe(0)
    expect(shareOf(0, 0)).toBeNull()
  })

  it('say how much a number moved against the one before it, both ways, and nothing against none', () => {
    expect(movedBy(412, 350)).toBe(18)
    expect(movedBy(350, 412)).toBe(-15)
    expect(movedBy(5, 5)).toBe(0)
    expect(movedBy(5, 0)).toBeNull()
  })
})

describe('the bars', () => {
  /* Friday to the Tuesday after the next Sunday: a week begun before the period, a whole one, and one not over. */
  const days = [
    aDay('2027-03-12', 10, 1, 4),
    aDay('2027-03-13', 20, 2, 5),
    aDay('2027-03-14', 30, 3, 6),
    ...['15', '16', '17', '18', '19', '20', '21'].map((day) => aDay(`2027-03-${day}`, 1, 1, 0)),
    aDay('2027-03-22', 7, 0, 7),
    aDay('2027-03-23', 8, 5, 1),
  ]
  const posts = [aPost('270313', '2027-03-13'), aPost('270322', '2027-03-22'), aPost('270201', '2027-02-01')]

  it('are the days themselves, with the posts of each', () => {
    const bars = bucketsOf(days, posts, false)

    expect(bars).toHaveLength(12)
    expect(bars.at(1)).toEqual({
      from: '2027-03-13',
      to: '2027-03-13',
      visits: 20,
      facebook: 2,
      signedIn: 5,
      signedOut: 15,
      posts: [aPost('270313', '2027-03-13')],
    })
    expect(bars.at(2)?.posts).toEqual([])
  })

  it('are weeks from Monday to Sunday, the first and the last as short as the period leaves them', () => {
    expect(bucketsOf(days, posts, true).map(({ posts: its, ...bar }) => ({ ...bar, posts: its.map((one) => one.post) }))).toEqual([
      { from: '2027-03-12', to: '2027-03-14', visits: 60, facebook: 6, signedIn: 15, signedOut: 45, posts: ['270313'] },
      { from: '2027-03-15', to: '2027-03-21', visits: 7, facebook: 7, signedIn: 0, signedOut: 7, posts: [] },
      { from: '2027-03-22', to: '2027-03-23', visits: 15, facebook: 5, signedIn: 8, signedOut: 7, posts: ['270322'] },
    ])
  })

  it('leave no week over where the period ends on a Sunday', () => {
    expect(bucketsOf(days.slice(0, 3), [], true)).toHaveLength(1)
  })

  it('are averaged apart for the days of a post and the others, and not at all where one of the two is missing', () => {
    expect(averagesByPost(days.slice(0, 3), posts)).toEqual({ posted: 20, others: 20 })
    expect(averagesByPost(days.slice(1, 4), posts)).toEqual({ posted: 20, others: 16 })
    expect(averagesByPost(days.slice(1, 2), posts)).toBeNull()
    expect(averagesByPost(days.slice(2, 5), posts)).toBeNull()
    expect(averageOf(days.slice(10, 12))).toBe(8)
  })
})

it('reads off the mark of a post which one of its day it is', () => {
  expect(['270314', '270314b', '270314c'].map(placeInItsDay)).toEqual([1, 2, 3])
})

describe('the rows of the pages', () => {
  const page = (name: string, opened: number, started = 1, left = 1) => ({ page: name, opened, started, left })

  it('stand by how much each was opened, with every kind the table does not name in one row at the end', () => {
    expect(pageRows([page('event', 5), page('privacy', 90, 2, 3), page('home', 50), page('messages', 10, 4, 5)])).toEqual([
      page('home', 50),
      page('event', 5),
      page('others', 100, 6, 8),
    ])
  })

  it('have no such row where nothing else was opened, and have it where a visit only began there', () => {
    expect(pageRows([page('home', 50)])).toEqual([page('home', 50)])
    expect(pageRows([page('home', 50), page('privacy', 0, 1, 0)]).at(-1)).toEqual(page('others', 0, 1, 0))
  })
})

it('averages the hours over how many of that weekday the period had, three hours to a square', () => {
  const week = blocksOf({
    daysOfTheWeek: [2, 1, 1, 1, 1, 1, 0],
    hours: [
      { weekday: 1, hour: 6, visits: 3 },
      { weekday: 1, hour: 8, visits: 4 },
      { weekday: 1, hour: 9, visits: 8 },
      { weekday: 6, hour: 23, visits: 5 },
    ],
  })

  expect(week).toHaveLength(7)
  expect(week.at(0)).toEqual([0, 0, 3.5, 4, 0, 0, 0, 0])
  expect(week.at(5)).toEqual([0, 0, 0, 0, 0, 0, 0, 5])
  /* The period had no such day, which is not a day nobody came on. */
  expect(week.at(6)).toEqual([null, null, null, null, null, null, null, null])
  expect(week.at(1)).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
})

it('draws at most five lines over the ground, on whole numbers a reader counts in, and none lower than the highest bar', () => {
  expect(scaleOf(0)).toEqual({ step: 1, top: 1 })
  expect(scaleOf(3)).toEqual({ step: 1, top: 3 })
  expect(scaleOf(9)).toEqual({ step: 5, top: 10 })
  expect(scaleOf(45)).toEqual({ step: 20, top: 60 })
  expect(scaleOf(121)).toEqual({ step: 50, top: 150 })

  for (let highest = 1; highest < 3000; highest += 1) {
    const { step, top } = scaleOf(highest)

    expect(top / step, String(highest)).toBeLessThanOrEqual(5)
    expect(top, String(highest)).toBeGreaterThanOrEqual(highest)
    expect(Number.isInteger(top / step), String(highest)).toBe(true)
  }
})
