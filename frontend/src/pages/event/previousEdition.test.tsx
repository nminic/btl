import { configure, screen, waitFor, within } from '@testing-library/react'
import type { BtlEvent, Race, Result } from '../../data/types'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace, aResult } from '../../test/raceHistory'
import { SLOW } from '../../test/slow'

/* A wait that gets stuck falls on its own claim and not on the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 4 })

/**
 * THE WAY BACK TO THE ONE RUNNING OUR MEMBERS CAME TO, on the page of a race still ahead that has no „Klub lojalnosti" whose
 * years would lead there (owner, 01.01.2027: „Kreni sa vezama između trka").
 *
 * The chain behind the event of the page is 2023, 2025 and 2026, so neither the oldest of them, nor the last, nor the one it
 * was copied from is the one with a result by itself: that is what each case says.
 */
const BEHIND = [2023, 2025, 2026].map((year, at) =>
  anEvent({
    id: year,
    slug: `nasa-trka-${String(year)}`,
    date: `${String(year)}-04-1${String(at + 2)}`,
    copiedFrom: [null, 2023, 2025][at] ?? null,
  }),
)
const THIS = anEvent({ copiedFrom: 2026 })
const EVERY = [...BEHIND, THIS]
const RACES: Race[] = EVERY.map((one) => aRace(one.id * 10, one))
const BEFORE = '2027-02-01'

const runOn = (event: BtlEvent): Result => aResult(event.id, aRace(event.id * 10, event), event, '000009')
const ranIn = (...years: number[]) => EVERY.filter((one) => years.includes(Number(one.date.slice(0, 4)))).map(runOn)

const open = (results: Result[], more: Partial<Parameters<typeof openEvent>[0]> = {}) =>
  openEvent({ event: THIS, events: BEHIND, races: RACES, results, today: BEFORE, ...more })

const lines = () => screen.queryAllByText(/^(Prethodno izdanje|Previous edition):/)

describe('the line about the running before', () => {
  it.each([
    ['sr', 2023, 'Prethodno izdanje: 12. april 2023.', '12. april 2023.'],
    ['sr', 2025, 'Prethodno izdanje: 13. april 2025.', '13. april 2025.'],
    ['en', 2026, 'Previous edition: 14 April 2026', '14 April 2026'],
  ] as const)('in %s leads to the one with a result, of %i, once', async (locale, year, said, day) => {
    await open(ranIn(year), { locale })
    await waitFor(() => expect(lines()).toHaveLength(1))

    expect(lines()[0]).toHaveTextContent(said)
    expect(within(screen.getByRole('main')).getByRole('link', { name: day })).toHaveAttribute(
      'href',
      `/${locale}/kalendar/nasa-trka-${String(year)}`,
    )
  }, SLOW)

  it('is there on the day of the race as well', async () => {
    await open(ranIn(2025), { today: THIS.date })

    await waitFor(() => expect(lines()).toHaveLength(1))
  }, SLOW)

  it('is not there where two have results, and the club is', async () => {
    await open(ranIn(2023, 2025))

    expect(await screen.findByRole('table', { name: 'Klub lojalnosti' })).toBeVisible()
    expect(lines()).toEqual([])
  }, SLOW)

  it('is not there where none has a result', async () => {
    await open([])
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    expect(lines()).toEqual([])
  }, SLOW)

  it('is not there where the runnings cannot be read, which is said once', async () => {
    await open(ranIn(2025), { editions: () => new Response(null, { status: 404 }) })

    expect(await screen.findByText('Ranija izdanja se ne mogu učitati.')).toBeVisible()
    expect(lines()).toEqual([])
  }, SLOW)

  it('is not there once the race has been run', async () => {
    await open(ranIn(2025), { today: '2027-05-01' })
    await screen.findByText('Sa ovog događaja nema unetih rezultata.')

    expect(lines()).toEqual([])
  }, SLOW)
})
