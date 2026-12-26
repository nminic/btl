import { screen, within } from '@testing-library/react'
import { must } from '../../test/at'
import { aRace, aResult, anEvent, aRunner } from '../../test/raceHistory'
import { listed, readersOf, renderBox } from '../../test/renderBox'
import { FinishCard } from './FinishCard'

/**
 * „ULAZAK U CILJ" (owner, 26.12.2026), as it is drawn and as it is heard: who stands on which line, what stands under a
 * circle, and what a screen reader is given instead of the picture. Where a circle stands is `finishLine.test.ts`'s.
 *
 * The runs are handed in by points, which is not the order they came in; the slowest is the first of the list.
 */
const EVENT = anEvent(10, '2026-12-12')
const HALF = aRace(1, EVENT)
const FULL = aRace(2, EVENT, { name: 'Bokeški maraton', date: '2026-12-13', distanceKm: 42.2, category: 'marathon', ascentM: 1105, descentM: 90 })
const HOURS = aRace(3, EVENT, { name: 'Šest sati', kind: 'time', distanceKm: 0, limitSeconds: 21_600, ascentM: 0, descentM: 0 })
const FREE = aRace(4, EVENT, { name: 'Slobodna', kind: 'free', distanceKm: 0, ascentM: 0, descentM: 0 })
const RUNS = [
  aResult(1, HALF, EVENT, '000001', { seconds: 7200 }),
  aResult(2, HALF, EVENT, '000002', { seconds: 5400 }),
  aResult(3, HALF, EVENT, '000003', { seconds: 6300 }),
]
const lineOf = (name: string | RegExp) => within(screen.getByRole('list', { name })).getAllByRole('listitem')
const heard = (one: HTMLElement) => must(one.querySelector('.visually-hidden:not(small *)'), 'words').textContent

const draw = (
  results = RUNS,
  { races = [HALF], me = null, band = 'desk', several = false, locale = 'sr', people = [listed('000001'), listed('000002')] }: {
    races?: (typeof HALF)[]
    me?: string | null
    band?: 'desk' | 'tablet' | 'phone'
    several?: boolean
    locale?: 'sr' | 'en'
    people?: ReturnType<typeof listed>[]
  } = {},
) =>
  renderBox(<FinishCard races={races} results={results} readers={readersOf(people, me)} band={band} several={several} />, { locale })

describe('the finish of a race', () => {
  it('lists everybody in the order they came in, by the whole name and the time', () => {
    draw()

    expect(screen.getByRole('heading', { level: 2, name: 'Ulazak u cilj' })).toBeVisible()
    expect(lineOf('Bokeški polumaraton, 21,1 km').map(heard)).toEqual([
      'Ime000002 Petrović, 1:30:00',
      'Ime000003 Petrović, 1:45:00',
      'Ime000001 Petrović, 2:00:00',
    ])
  })

  it('puts the best nearest to the tape and everybody else to the left of him', () => {
    draw()

    const places = lineOf(/polumaraton/).map((one) => parseFloat(one.style.getPropertyValue('--left')))

    expect(places).toEqual([...places].sort((left, right) => right - left))
    expect(new Set(places).size).toBe(3)
  })

  it('leads from a circle to the profile of a listed member, and from nobody else', () => {
    draw()

    const [best, second] = lineOf(/polumaraton/)

    expect(within(must(best, 'the best')).getByRole('link')).toHaveAttribute('href', '/sr/takmicar/000002-ime000002-petrovic')
    /* 000003 is on no list: his fee has run out, and he is his name and no link. */
    expect(within(must(second, 'the second')).queryByRole('link')).toBeNull()
  })

  it('writes the first name, the first letter and the time under the circle, and for the reader the same', () => {
    draw(RUNS, { me: '000001' })

    const mine = must(lineOf(/polumaraton/)[2], 'his own')

    expect(mine.querySelector('.finish__said')).toHaveTextContent('Ime000001 P.2:00:00')
    expect(mine.querySelector('.finish__said')).toHaveAttribute('aria-hidden', 'true')
    expect(mine.querySelector('.ran-face--me')).not.toBeNull()
    expect(document.querySelectorAll('.ran-face--me')).toHaveLength(1)
    expect(screen.queryByText(/\bTi\b/)).toBeNull()
  })

  it('writes them under the only circle there is as well', () => {
    draw(RUNS.slice(0, 1))

    expect(document.querySelector('.finish__track--axis')).toBeNull()
    expect(lineOf(/polumaraton/)[0]?.querySelector('.finish__said')).toHaveTextContent('Ime000001 P.2:00:00')
  })

  it.each([
    ['desk', 14, 15, 5],
    ['tablet', 8, 9, 5],
    ['phone', 5, 6, 3],
  ] as const)('on a %s keeps the names of %i and draws an axis for %i', (band, named, over, ticks) => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, at) => aResult(at + 1, HALF, EVENT, `0001${String(at).padStart(2, '0')}`, { seconds: 5400 + at * 60 }))
    const first = draw(many(named), { band })

    expect(document.querySelector('.finish__track--axis')).toBeNull()
    expect(document.querySelectorAll('.finish__tick')).toHaveLength(0)
    first.unmount()

    draw(many(over), { band })
    expect(document.querySelector('.finish__track--axis')).not.toBeNull()
    expect([...document.querySelectorAll('.finish__tick')].map((one) => one.textContent)).toHaveLength(ticks)
    /* Nobody is lost to the eye that does not see the picture. */
    expect(lineOf(/polumaraton/)).toHaveLength(over)
  })

  it('draws forty on a telephone in the small circles, everybody in the list', () => {
    draw(
      Array.from({ length: 40 }, (_, at) => aResult(at + 1, HALF, EVENT, `0001${String(at).padStart(2, '0')}`, { seconds: 5400 + at * 45 })),
      { band: 'phone' },
    )

    expect(document.querySelector('.finish__track--small')).not.toBeNull()
    expect(lineOf(/polumaraton/)).toHaveLength(40)
    expect(document.querySelectorAll('.finish__tick')[0]).toHaveTextContent('1:30:00')
  })

  it('says a race against the clock in kilometres, the longest way first', () => {
    draw(
      [
        aResult(1, HOURS, EVENT, '000001', { seconds: 21_600, distanceKm: 40.25 }),
        aResult(2, HOURS, EVENT, '000002', { seconds: 21_600, distanceKm: 61.07 }),
      ],
      { races: [HOURS] },
    )

    expect(lineOf('Šest sati, 6 h').map(heard)).toEqual(['Ime000002 Petrović, 61,07 km', 'Ime000001 Petrović, 40,25 km'])
    expect(document.querySelector('.finish__said')).toHaveTextContent('Ime000002 P.61,1 km')
    expect(document.querySelector('.finish__race')).toHaveStyle({ '--tone': 'var(--length-unmeasured)' })
  })

  it('writes the axis of a race against the clock in whole kilometres', () => {
    draw(
      Array.from({ length: 15 }, (_, at) => aResult(at + 1, HOURS, EVENT, `0001${String(at).padStart(2, '0')}`, { seconds: 21_600, distanceKm: 60 - at })),
      { races: [HOURS] },
    )

    expect([...document.querySelectorAll('.finish__tick')].map((one) => one.textContent)).toEqual(['60 km', '54 km', '48 km', '42 km', '36 km'])
  })

  it('says the climb and the fall in signs to the eye and in words to the ear, the day only on an event of more, and the length on a telephone', () => {
    const run = [aResult(1, FULL, EVENT, '000001', { seconds: 12_600 })]
    const about = () => [...must(document.querySelector('.finish__name small'), 'a line').children].map((one) => one.textContent)

    draw(run, { races: [FULL], several: true }).unmount()
    const one = draw(run, { races: [FULL], several: true })

    expect(about()).toEqual(['+1.105 / −90 m · ned 13.', 'uspon 1.105 m, spust 90 m, ned 13.'])
    expect(document.querySelector('.finish__end')).toHaveTextContent('42,2 km')
    one.unmount()

    draw(run, { races: [FULL], band: 'phone', locale: 'en' })
    expect(about()).toEqual(['42.2 km · +1,105 / −90 m', '42.2 km, 1,105 m up, 90 m down'])
    expect(document.querySelector('.finish__end')).toBeNull()
  })

  it('says nothing under the name of a flat race on an event of one day', () => {
    draw([aResult(1, HOURS, EVENT, '000001')], { races: [HOURS] })

    expect(document.querySelector('.finish__name small')).toBeNull()
  })

  it.each([
    [{ ascentM: 12, descentM: 0 }, '+12 / −0 m'],
    [{ ascentM: 0, descentM: 15 }, '+0 / −15 m'],
  ])('says both where either was entered: %o', (climb, said) => {
    draw([aResult(1, HALF, EVENT, '000001')], { races: [aRace(1, EVENT, climb)] })

    expect(screen.getByText(said)).toBeInTheDocument()
  })

  it('names under the lines the races none of ours ran, each with its measure', () => {
    draw(RUNS, { races: [FULL, HALF, HOURS, FREE] })

    expect(screen.getByText('Bez naših rezultata za sada: Bokeški maraton (42,2 km), Šest sati (6 h), Slobodna (slobodno).')).toBeVisible()
    expect(document.querySelectorAll('.finish__race')).toHaveLength(1)
  })

  it('says none of that where every race has a run', () => {
    draw()

    expect(screen.queryByText(/Bez naših rezultata/)).toBeNull()
  })

  it('draws a run of somebody with no number as a member it cannot name', () => {
    draw([aResult(1, HALF, EVENT, null)])

    expect(lineOf(/polumaraton/).map(heard)).toEqual(['Član lige, 1:40:00'])
    expect(document.querySelector('.finish__said')).toHaveTextContent('Član lige1:40:00')
    expect(document.querySelector('.portrait--empty')).not.toBeNull()
  })

  it('gives a member his picture, and a hidden profile his initials whoever reads', () => {
    const picture = { photo: '/api/photos/aa', smallPhoto: '/api/photos/aa/small', crop: { x: 0, y: 0, size: 1 } }

    draw([...RUNS.slice(0, 2), aResult(4, HALF, EVENT, '000004', { runner: aRunner('Skriveni', 'Član'), seconds: 9000 })], {
      people: [listed('000001', picture), listed('000002'), listed('000004', { ...picture, firstName: 'Skriveni', lastName: 'Član', profileHidden: true })],
      me: '000004',
    })

    const [initials, shown, hidden] = lineOf(/polumaraton/)

    expect(shown?.querySelector('img')).toHaveAttribute('src', '/api/photos/aa/small')
    expect(initials?.querySelector('.portrait')).toHaveTextContent('IP')
    expect(hidden?.querySelector('img')).toBeNull()
    expect(hidden?.querySelector('.portrait')).toHaveTextContent('SČ')
  })
})
