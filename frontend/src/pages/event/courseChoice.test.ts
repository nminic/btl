import type { Race } from '../../data/types'
import { aRace } from '../../test/aRace'
import { coursesAhead, coursesToShow, openingCourse } from './courseChoice'

const TODAY = '2027-04-18'

const courses = (races: Race[], locale = 'sr') => coursesAhead(races, TODAY, locale)

describe('the courses a reader can choose among', () => {
  it('are those of the races still ahead, today among them, in the order of the races and with none that has no measure', () => {
    const said = courses([
      aRace({ id: 1, distanceKm: 5, category: 'short', name: 'Pet' }),
      aRace({ id: 2, distanceKm: 42.2, category: 'marathon', name: 'Maraton' }),
      aRace({ id: 3, distanceKm: 10, category: 'short', name: 'Jučerašnja', date: '2027-04-17' }),
      aRace({ id: 4, kind: 'free', distanceKm: 0, name: 'Slobodna' }),
      aRace({ id: 5, kind: 'time', distanceKm: 0, limitSeconds: 6 * 3600, name: 'Šest sati' }),
    ])

    expect(said.map((one) => one.short)).toEqual(['42,2\u00a0km', '5\u00a0km', '6\u00a0h'])
    expect(said.map((one) => one.measure)).toEqual(['42,2 km', '5 km', '6 h'])
    expect(said.map((one) => one.name)).toEqual(['Maraton', 'Pet', 'Šest sati'])
  })

  it('are one course where a length and its climb are the same, which then carries no name of one race', () => {
    const [half, ...rest] = courses([
      aRace({ id: 1, name: 'Polumaraton' }),
      aRace({ id: 2, name: 'Polumaraton u paru' }),
      aRace({ id: 3, name: 'Polumaraton u troje' }),
    ])

    expect(rest).toEqual([])
    expect(half?.races.map((one) => one.id).toSorted()).toEqual([1, 2, 3])
    expect(half?.name).toBe('')
    expect(half?.label).toBe('21,1 km')
  })

  it('are told apart by the climb and the fall where two lengths are the same', () => {
    expect(
      courses([
        aRace({ id: 1, name: 'Ravna', ascentM: 20, descentM: 20 }),
        aRace({ id: 2, name: 'Brdska', ascentM: 1200, descentM: 900 }),
        aRace({ id: 3, name: 'Pet', distanceKm: 5, category: 'short' }),
      ])
        .map((one) => one.short)
        .toSorted(),
    ).toEqual(['21,1\u00a0km · +1.200/−900\u00a0m', '21,1\u00a0km · +20/−20\u00a0m', '5\u00a0km'])
  })

  it('are two where a length and a climb are the same and the fall is not', () => {
    expect(
      courses([
        aRace({ id: 1, name: 'Ravna', ascentM: 20, descentM: 20 }),
        aRace({ id: 2, name: 'Nizbrdo', ascentM: 20, descentM: 600 }),
      ]).map((one) => one.short),
    ).toHaveLength(2)
  })

  it('part a limit from a length and one limit from another', () => {
    expect(
      courses([
        aRace({ id: 1, kind: 'time', distanceKm: 0, limitSeconds: 6 * 3600 }),
        aRace({ id: 2, kind: 'time', distanceKm: 0, limitSeconds: 12 * 3600 }),
      ]).map((one) => one.short),
    ).toEqual(['12\u00a0h', '6\u00a0h'])
  })

  it('say a limit of no whole hour in its minutes, and never a figure alone', () => {
    expect(
      courses([
        aRace({ id: 1, kind: 'time', distanceKm: 0, limitSeconds: 5400 }),
        aRace({ id: 2, kind: 'time', distanceKm: 0, limitSeconds: 2700 }),
        aRace({ id: 3, distanceKm: 7.03, category: 'short' }),
      ]).map((one) => one.short),
    ).toEqual(['7,03\u00a0km', "1\u00a0h\u00a030'", "45'"])
  })
})

describe('the courses of one length of which only one has a map', () => {
  const three = [
    aRace({ id: 1, name: 'Polumaraton' }),
    aRace({ id: 2, name: 'Parovi' }),
    aRace({ id: 3, name: 'Trojke' }),
  ]
  const shownWithAMapOn = (mapped: number, locale = 'sr') =>
    coursesToShow(three, TODAY, locale, (race) => (race.id === mapped ? 'put' : undefined))

  it.each([
    [1, ['Parovi i Trojke', 'Polumaraton']],
    [2, ['Parovi', 'Polumaraton i Trojke']],
    [3, ['Parovi i Polumaraton', 'Trojke']],
  ])('name every race each choice covers, with the map on race %i', (mapped, names) => {
    const said = shownWithAMapOn(mapped)

    expect(said.map((one) => one.name)).toEqual(names)
    expect(said.map((one) => one.short)).toEqual(names.map((name) => `21,1\u00a0km · ${name}`))
    expect(said.map((one) => one.label)).toEqual(names.map((name) => `21,1 km, ${name}`))
  })

  it('join the names in the language of the reader', () => {
    expect(shownWithAMapOn(1, 'en')[0]?.name).toBe('Parovi and Trojke')
  })

  it('name a name said twice only once', () => {
    const said = coursesToShow(
      [aRace({ id: 1, name: 'Polumaraton' }), aRace({ id: 2, name: 'Parovi' }), aRace({ id: 3, name: 'Parovi' })],
      TODAY,
      'sr',
      (race) => (race.id === 1 ? 'put' : undefined),
    )

    expect(said.map((one) => one.name)).toEqual(['Parovi', 'Polumaraton'])
  })
})

describe('the course the page opens on', () => {
  const all = courses([
    aRace({ id: 1, distanceKm: 42.2, category: 'marathon' }),
    aRace({ id: 2 }),
    aRace({ id: 3, distanceKm: 5, category: 'short' }),
    /* The same course as the last, under a race of its own. */
    aRace({ id: 4, distanceKm: 5, category: 'short' }),
  ])

  it('is the one the reader is going to, whichever race of it that is', () => {
    expect(openingCourse(all, (race) => race.id === 4, (race) => race.distanceKm > 30)?.measure).toBe('5 km')
  })

  it('is, of several he is going to, the one of the earliest day, and the longest among those of one day', () => {
    const over = courses([
      aRace({ id: 1, distanceKm: 5, category: 'short', date: '2027-04-19' }),
      aRace({ id: 2, distanceKm: 42.2, category: 'marathon', date: '2027-04-20' }),
      aRace({ id: 3, distanceKm: 10, category: 'short', date: '2027-04-19' }),
      aRace({ id: 4, kind: 'time', distanceKm: 0, limitSeconds: 24 * 3600, date: '2027-04-19' }),
      /* The half marathon is run twice, and he is going to the earlier of the two days. */
      aRace({ id: 5, date: '2027-04-21' }),
      aRace({ id: 6, date: TODAY }),
    ])
    const openedOn = (...ids: number[]) =>
      openingCourse(over, (race) => ids.includes(race.id), () => false)?.measure

    expect(openedOn(2, 1)).toBe('5 km')
    expect(openedOn(1, 3, 4)).toBe('10 km')
    expect(openedOn(4, 2)).toBe('24 h')
    expect(openedOn(5, 2)).toBe('42,2 km')
    expect(openedOn(5, 6, 1)).toBe('21,1 km')
  })

  it('is one he ran before where he is going nowhere', () => {
    expect(openingCourse(all, () => false, (race) => race.distanceKm > 30)?.measure).toBe('42,2 km')
  })

  it('is the half marathon where he is going nowhere and ran nothing, and the first where there is no half marathon', () => {
    expect(openingCourse(all, () => false, () => false)?.measure).toBe('21,1 km')
    expect(openingCourse(all.filter((one) => one.measure !== '21,1 km'), () => false, () => false)?.measure).toBe('42,2 km')
    expect(openingCourse([], () => true, () => true)).toBeUndefined()
  })
})
