import { screen, waitFor, within } from '@testing-library/react'
import type { Race, Result } from '../../data/types'
import en from '../../i18n/en.json'
import sr from '../../i18n/sr.json'
import { afterTheRace, EVENT, FULL, HALF, RUNS } from '../../test/afterARace'
import { must } from '../../test/at'
import { onA } from '../../test/band'
import { aRace, aResult } from '../../test/raceHistory'
import { listed, readersOf, renderBox } from '../../test/renderBox'
import { setupUser } from '../../test/user'
import type { Band } from './loyalty'
import { ResultsTable } from './ResultsTable'

/**
 * „REZULTATI ČLANOVA" (owner, 26.12.2026): the same runs on three widths, the choice of one length, and the pencil and the x
 * for whoever has them. The runs are handed in by points; the order itself is `pageOrder`'s and the page's
 * (`unscoredEventPage.test.tsx`).
 *
 * The climb of a run differs from the climb of its race, and the ascent from the descent, so a figure read from the wrong
 * one shows.
 */
const HOURS = aRace(3, EVENT, { name: 'Šest sati', kind: 'time', distanceKm: 0, limitSeconds: 21_600 })
const RUN = [
  aResult(21, FULL, EVENT, '000001', { seconds: 14_400, points: 1018.5, ascentM: 1200, descentM: 35 }),
  aResult(22, HALF, EVENT, '000002', { seconds: 6000, points: 15.25, ascentM: 0, descentM: 0 }),
  aResult(23, HOURS, EVENT, '000003', { seconds: 21_600, points: 12, distanceKm: 61.07, ascentM: 0, descentM: 9 }),
]
const asked = { said: '', setSaid: vi.fn(), refused: null,
      saidAt: 'rows' as const, remove: vi.fn(), forget: vi.fn(), revision: 0 }
const draw = ({
  results = RUN,
  races = [FULL, HALF, HOURS],
  band = 'desk',
  scored = true,
  me = null,
  locale = 'sr',
}: {
  results?: Result[]
  races?: Race[]
  band?: Band
  scored?: boolean
  me?: string | null
  locale?: 'sr' | 'en'
} = {}) =>
  renderBox(
    <ResultsTable
      results={results}
      races={races}
      slug={EVENT.slug}
      scored={scored}
      readers={readersOf([listed('000001'), listed('000002')], me)}
      band={band}
      deletion={asked}
    />,
    { locale },
  )
const table = () => screen.getByRole('table')
const heads = () => within(table()).getAllByRole('columnheader').map((one) => one.textContent)
const words = (of: Element) => (of.textContent ?? '').replace(/\s+/g, ' ').trim()
const bodyRows = () => within(table()).getAllByRole('row').slice(1)
const cells = (row: number) => [...must(bodyRows()[row], 'a row').children].map(words)
const choices = () => within(screen.getByRole('group')).getAllByRole('button').map(words)

describe('the results of the members', () => {
  it('on a computer have a column for every figure, each from the run and not from its race', () => {
    draw()

    expect(heads()).toEqual(['Takmičar', 'Trka', 'Dužina (km)', 'Uspon (m)', 'Spust (m)', 'Vreme', 'Bodovi'])
    expect(cells(0).slice(1)).toEqual(['Bokeški maraton', '42,20', '1.200', '35', '4:00:00', '1.018,50'])
    expect(cells(2).slice(1)).toEqual(['Šest sati', '61,07', '0', '9', '6:00:00', '12,00'])
  })

  it('on a tablet carry the length and the climb under the race, in signs and in words', () => {
    draw({ band: 'tablet' })

    expect(heads()).toEqual(['Takmičar', 'Trka', 'Vreme', 'Bodovi'])
    expect(cells(0)[1]).toBe('Bokeški maraton42,20 km · +1.200 / −35 m, uspon 1.200 m, spust 35 m')
    expect(cells(1)[1]).toBe('Bokeški polumaraton21,10 km')
    expect(cells(2)[1]).toBe('Šest sati61,07 km · +0 / −9 m, uspon 0 m, spust 9 m')
  })

  it.each([
    ['sr', ['Takmičar', 'Vreme i bodovi'], '4:00:001.018,50 bod.', 'Ime000003 PetrovićŠest sati, 61,07 km'],
    ['en', ['Competitor', 'Time and points'], '4:00:001,018.50 pts', 'Ime000003 PetrovićŠest sati, 61.07 km'],
  ] as const)('on a telephone are two columns, the points under the time, in %s', (locale, columns, figures, name) => {
    draw({ band: 'phone', locale })

    expect(heads()).toEqual(columns)
    expect(cells(0)[1]).toBe(figures)
    expect(cells(0)[0]).toMatch(/Bokeški maraton$/)
    expect(cells(2)[0]).toContain(name)
  })

  it('has no word for points beside the dash of a run that is not scored', () => {
    draw({ band: 'phone', scored: false })

    expect(cells(0)[1]).toBe(`4:00:00–${sr.profile.noPoints}`)
  })

  it('names everybody by his run, with a way to a profile there is, and the reader by his row', () => {
    draw({ me: '000002', results: [...RUN, aResult(24, HALF, EVENT, null)] })

    expect(within(table()).getAllByRole('link').map(words).filter((one) => one.startsWith('Ime'))).toEqual([
      'Ime000001 Petrović',
      'Ime000002 Petrović',
    ])
    expect(cells(1)[0]).toContain(`Ime000002 Petrović ${sr.rankings.myRow}`)
    expect(bodyRows().filter((one) => words(one).includes(sr.rankings.myRow))).toHaveLength(1)
    expect(bodyRows().filter((one) => one.className !== '')).toEqual([bodyRows()[1]])
    expect(cells(3)[0]).toContain('Član lige')
  })
})

describe('the choice of a length', () => {
  it('is of the races somebody ran, by their measure, and keeps only its own runs with their number', async () => {
    const user = setupUser()

    draw({ results: RUN.slice(0, 2) })
    expect(choices()).toEqual(['Sve', '42,2 km', '21,1 km'])
    expect(screen.getByRole('heading')).toHaveTextContent('Rezultati članova 2')

    await user.click(screen.getByRole('button', { name: '21,1 km' }))
    expect(bodyRows()).toHaveLength(1)
    expect(cells(0)[0]).toContain('Ime000002')
    expect(screen.getByRole('heading')).toHaveTextContent('Rezultati članova 1')

    await user.click(screen.getByRole('button', { name: 'Sve' }))
    expect(bodyRows()).toHaveLength(2)
  })

  it('is not there for one race', () => {
    draw({ results: RUN.slice(0, 1) })

    expect(screen.queryByRole('group')).toBeNull()
  })

  it('tells two races of one length, and one of none, by their names', () => {
    const twin = aRace(4, EVENT, { name: 'Noćni polumaraton' })
    const free = aRace(5, EVENT, { name: 'Slobodna', kind: 'free', distanceKm: 0 })

    draw({
      races: [HALF, twin, HOURS, free],
      results: [HALF, twin, HOURS, free].map((race, at) => aResult(at, race, EVENT, String(at))),
    })

    expect(choices()).toEqual(['Sve', 'Bokeški polumaraton', 'Noćni polumaraton', '6 h', 'Slobodna'])
  })

  it('opens on twelve rows and shows the rest where they are, and begins again with another length', async () => {
    const user = setupUser()
    const halves = Array.from({ length: 13 }, (_, at) => aResult(100 + at, HALF, EVENT, String(100 + at)))
    const fulls = Array.from({ length: 14 }, (_, at) => aResult(200 + at, FULL, EVENT, String(200 + at)))

    draw({ results: [...halves, ...fulls], races: [FULL, HALF] })
    expect(bodyRows()).toHaveLength(12)
    await user.click(screen.getByRole('button', { name: 'Prikaži svih 27' }))
    expect(bodyRows()).toHaveLength(27)
    await user.click(screen.getByRole('button', { name: '21,1 km' }))
    expect(bodyRows()).toHaveLength(12)
    expect(screen.getByRole('button', { name: 'Prikaži svih 13' })).toBeVisible()
  })

  it('has nothing to open at twelve', () => {
    draw({ results: Array.from({ length: 12 }, (_, at) => aResult(at, HALF, EVENT, String(at))) })

    expect(screen.queryByRole('button')).toBeNull()
  })

  it('is in the words of the language read', () => {
    draw({ locale: 'en', results: RUN.slice(0, 2) })

    expect(choices()).toEqual([en.event.after.all, '42.2 km', '21.1 km'])
  })
})

describe('the pencil and the x', () => {
  const tools = () => screen.queryAllByRole('button', { name: /^Obriši: (Ime|Istekla)/ }).map((one) => one.getAttribute('aria-label') ?? words(one))
  const pencils = () => screen.queryAllByRole('link', { name: /^Izmeni rezultat: / })
  const ready = () => screen.findByRole('table', { name: 'Rezultati članova' })

  it.each(['desk', 'phone'] as const)('are nobody’s for a visitor and a member without a run, on a %s', async (band) => {
    onA(band)
    await afterTheRace({ as: 'competitor', me: '000003', runs: RUNS.filter((one) => one.memberNumber !== '000003') })
    await ready()

    expect(tools()).toEqual([])
    expect(pencils()).toEqual([])
    expect(screen.queryByRole('columnheader', { name: 'Opcije' })).toBeNull()
  })

  it('are on his own row for a member, and lead to his own form', async () => {
    onA('desk')
    await afterTheRace({ as: 'competitor', me: '000002' })
    await ready()

    await waitFor(() => expect(pencils()).toHaveLength(1))
    expect(must(pencils()[0], 'a pencil').closest('tr')).toHaveTextContent('Ime000002')
    expect(pencils()[0]).toHaveAttribute('href', '/sr/rezultat/novi?ispravka=22')
    expect(tools()).toHaveLength(1)
    expect(screen.getByRole('columnheader', { name: 'Opcije' })).toBeInTheDocument()
  })

  it.each([
    [22, 0],
    [21, 1],
  ])('while a correction of %i waits, give him %i pencils and leave him the x', async (amendsResultId, count) => {
    await afterTheRace({
      as: 'competitor',
      me: '000002',
      answers: (path) =>
        path === '/api/me/result-submissions'
          ? new Response(JSON.stringify([{ id: 1, state: 'waiting', amendsResultId }]), { status: 200 })
          : null,
    })
    await ready()
    await screen.findByText('Istorijska poseta')

    await waitFor(() => expect(pencils()).toHaveLength(count))
    expect(tools()).toHaveLength(1)
  })

  it('go with his row when another length is chosen, the column with them', async () => {
    const user = setupUser()

    onA('desk')
    await afterTheRace({ as: 'competitor', me: '000002' })
    await ready()
    await user.click(within(screen.getByRole('region', { name: /^Rezultati članova/ })).getByRole('button', { name: '42,2 km' }))

    expect(tools()).toEqual([])
    expect(screen.queryByRole('columnheader', { name: 'Opcije' })).toBeNull()
  })

  it('are on every row for whoever checks results, his own among them, and lead to the form of the race', async () => {
    await afterTheRace({ as: 'superadmin', me: '000002' })
    await ready()

    expect(pencils().map((one) => one.getAttribute('href'))).toEqual([
      '/sr/kalendar/trka-10/rezultati?trka=1&rezultat=21',
      '/sr/kalendar/trka-10/rezultati?trka=1&rezultat=22',
      '/sr/kalendar/trka-10/rezultati?trka=2&rezultat=23',
      '/sr/kalendar/trka-10/rezultati?trka=1&rezultat=24',
    ])
    expect(tools()).toHaveLength(4)
  })

  it('call a run of somebody with no number that of a member', async () => {
    await afterTheRace({ as: 'superadmin', runs: [...RUNS, aResult(30, HALF, EVENT, null, { points: 1 })] })
    await ready()

    expect(screen.getByRole('button', { name: 'Obriši: Član lige' })).toBeInTheDocument()
  })
})
