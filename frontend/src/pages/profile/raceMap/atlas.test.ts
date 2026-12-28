import { describe, expect, it } from 'vitest'
import { anAtlas, goingTo, mapOf, runsOf, TOWNS, type Ran } from '../../../test/aMap'
import { must } from '../../../test/at'
import { atlasOf } from './atlas'

/* THE AXES: the key of a run against the key of its race and its place in the list; the order of the days against the
   order the server gives them; the country of the row against the country of the place; the place against its country in
   the count; a scored run against an unscored one of the same day; a run against a planned race at the same town. */

const RAN: Ran[] = [
  ['2025-06-01', 'zagreb', 'half'],
  ['2023-03-05', 'beograd', 'marathon'],
  ['2025-06-08', 'beograd'],
  ['2023-09-01', 'nis', 'ultra'],
]

describe('the map of one member', () => {
  it('joins every run to its place by the key of the result, oldest first', () => {
    const { runs } = anAtlas(RAN)

    expect(runs.map(({ key, date, name, slug, kind, country, place }) => [key, date, name, slug, kind, country, place?.name])).toEqual([
      ['r499', '2023-03-05', 'Trka 1', 'trka-1', 'marathon', 'RS', 'Beograd'],
      ['r497', '2023-09-01', 'Trka 3', 'trka-3', 'ultra', 'RS', 'Niš'],
      ['r500', '2025-06-01', 'Trka 0', 'trka-0', 'half', 'HR', 'Zagreb'],
      ['r498', '2025-06-08', 'Trka 2', 'trka-2', 'short', 'RS', 'Beograd'],
    ])
  })

  it('counts the countries and the places apart, most runs first', () => {
    const { countries, lit, ahead } = anAtlas(RAN)

    expect(countries.map((one) => [one.code, one.name, one.runs.length, one.places.map((place) => place.name)])).toEqual([
      ['RS', 'država RS', 3, ['Beograd', 'Niš']],
      ['HR', 'država HR', 1, ['Zagreb']],
    ])
    expect(lit.map((one) => [one.name, one.runs.map((run) => run.date)])).toEqual([
      ['Beograd', ['2023-03-05', '2025-06-08']],
      ['Niš', ['2023-09-01']],
      ['Zagreb', ['2025-06-01']],
    ])
    expect(ahead).toEqual([])
  })

  it('draws a run the league does not score in the colour of those, whatever its length', () => {
    const { runs } = anAtlas([['2025-01-02', 'nis', 'half']], { unscored: [['2025-01-02', 'nis', 'half']] })

    expect(runs.map((one) => [one.name, one.kind])).toEqual([
      ['Trka 0', 'half'],
      ['Van lige 0', 'unscored'],
    ])
  })

  it('lights the country alone where the server knows no place', () => {
    const { countries, lit, runs } = anAtlas([
      ['2025-01-02', 'nis'],
      ['2025-02-02', 'SK'],
    ])

    expect(lit.map((one) => one.name)).toEqual(['Niš'])
    expect(countries.map((one) => [one.code, one.runs.length, one.places.length])).toEqual([
      ['RS', 1, 1],
      ['SK', 1, 0],
    ])
    expect(runs.map((one) => one.place?.name ?? null)).toEqual(['Niš', null])
  })

  it('keeps a planned race apart from the runs, at a town he ran in and at one he did not', () => {
    const { runs, lit, ahead, countries } = anAtlas([['2025-01-02', 'nis']], {
      going: [
        [7, 'nis'],
        [8, 'bec'],
        [9, 'HR'],
        [99, 'zagreb'],
      ],
      planned: [goingTo(8, 'Bečki maraton', '2027-10-17'), goingTo(7, 'Niški maraton', '2027-10-10'), goingTo(9, 'Negde', '2027-11-11')],
    })

    expect(runs).toHaveLength(1)
    expect(lit.map((one) => [one.name, one.runs.length, one.planned])).toEqual([
      ['Niš', 1, [{ key: 'p7', date: '2027-10-10', name: 'Niški maraton', slug: 'plan-7' }]],
    ])
    expect(ahead.map((one) => [one.name, one.planned.map((race) => race.name)])).toEqual([['Beč', ['Bečki maraton']]])
    expect(countries.map((one) => [one.code, one.runs.length, one.planned.length, one.places.length])).toEqual([
      ['RS', 1, 1, 1],
      ['AT', 0, 1, 1],
      ['HR', 0, 1, 0],
    ])
  })

  it('leaves those of as many runs where they stood as the planned races come, and orders by them only where he has not run', () => {
    const ran: Ran[] = [
      ['2025-01-02', 'nis'],
      ['2025-01-03', 'bec'],
    ]
    const before = anAtlas(ran)
    const after = anAtlas(ran, {
      going: [
        [7, 'bec'],
        [8, 'SK'],
        [9, 'HR'],
        [10, 'HR'],
      ],
      planned: [7, 8, 9, 10].map((id) => goingTo(id, `Trka ${String(id)}`, '2027-10-10')),
    })

    expect(before.countries.map((one) => one.code)).toEqual(['RS', 'AT'])
    expect(after.countries.map((one) => one.code)).toEqual(['RS', 'AT', 'HR', 'SK'])
    expect(after.lit.map((one) => one.name)).toEqual(before.lit.map((one) => one.name))
    expect(after.countries[1]?.planned).toHaveLength(1)
  })

  it('writes the towns in the language of the page, and in Serbian where there is no English name', () => {
    const ran: Ran[] = [
      ['2025-01-02', 'bec'],
      ['2025-01-03', 'nis'],
    ]

    expect(anAtlas(ran).lit.map((one) => one.name)).toEqual(['Niš', 'Beč'])
    expect(anAtlas(ran, { english: true }).lit.map((one) => one.name)).toEqual(['Niš', 'Vienna'])
  })

  it('leaves out a row without its pair and a place the answer does not name, and draws nothing for no run at all', () => {
    const made = (map: ReturnType<typeof mapOf>, ran: Ran[]) =>
      atlasOf({ map, scored: runsOf(ran), unscored: [], planned: [], english: false, countryName: (code) => code })
    const two = mapOf([
      ['2025-01-02', 'nis'],
      ['2025-01-03', 'zagreb'],
    ])

    expect(made(two, [['2025-01-02', 'nis']])?.runs).toHaveLength(1)
    expect(made({ ...two, places: [] }, [['2025-01-02', 'nis']])?.runs[0]?.place).toBeNull()
    expect(made(two, [])).toBeNull()
    expect(made(mapOf([]), [['2025-01-02', 'nis']])).toBeNull()
  })
})

describe('the clock of the years', () => {
  it('lights every run in its own year, in the order they were run, and gives a fuller year longer', () => {
    const { runs, years, takes } = anAtlas(RAN)

    expect(years.map((one) => one.year)).toEqual([2023, 2024, 2025])

    const [first, empty, last] = [must(years[0], 'years 0'), must(years[1], 'years 1'), must(years[2], 'years 2')]

    expect(first.from).toBe(0)
    expect(empty.from).toBeCloseTo(first.takes)
    expect(last.from + last.takes).toBeCloseTo(takes)
    expect(first.takes).toBeGreaterThan(empty.takes * 3)
    expect(runs.map((one) => one.at)).toEqual([...runs.map((one) => one.at)].sort((left, right) => left - right))
    expect(must(runs[0], 'runs 0').at).toBeLessThan(empty.from)
    expect(must(runs[0], 'runs 0').at / first.takes).toBeCloseTo(63 / 366)
    expect(must(runs[2], 'runs 2').at).toBeGreaterThan(last.from)
    expect(must(runs[3], 'runs 3').at).toBeLessThan(takes)
  })

  it('takes between five and fifteen seconds', () => {
    const many = Array.from({ length: 200 }, (_, at): Ran => [`20${10 + (at % 17)}-05-01`, 'nis'])

    expect(anAtlas([['2025-01-02', 'nis']]).takes).toBe(5)
    expect(anAtlas(many).takes).toBe(15)
    expect(anAtlas(many.slice(0, 40)).takes).toBeCloseTo(17 * 0.8)
  })
})

describe('the journeys far from everything else', () => {
  const home: Ran[] = Array.from({ length: 30 }, (_, at) => [`2024-05-${String((at % 28) + 1).padStart(2, '0')}`, (['beograd', 'nis', 'sombor', 'zagreb'] as const)[at % 4] ?? 'nis'])
  const names = (ran: Ran[]) => [...anAtlas(ran).far].map((one) => one.name)

  it('sets one apart where without it the picture is far narrower', () => {
    expect(names([...home, ['2025-01-02', 'losAngeles']])).toEqual(['Los Angeles'])
    expect(TOWNS.losAngeles.longitude).toBeLessThan(0)
  })

  it('sets none apart near home, among too few places, for a place he often ran in, or for two of them', () => {
    expect(names(home)).toEqual([])
    expect(names([...home, ['2025-01-02', 'bec']])).toEqual([])
    expect(names([...home.slice(0, 3), ['2025-01-02', 'losAngeles']])).toEqual([])
    expect(names([...home, ['2025-01-02', 'losAngeles'], ['2025-01-03', 'losAngeles'], ['2025-01-04', 'losAngeles']])).toEqual([])
    expect(names([...home, ['2025-01-02', 'losAngeles'], ['2025-01-03', 'tokio']])).toEqual([])
    expect(names([['2025-01-02', 'SK']])).toEqual([])
  })
})
