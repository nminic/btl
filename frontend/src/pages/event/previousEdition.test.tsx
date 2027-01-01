import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { loadResource, ONE_EVENTS_DOOR } from '../../data/client'
import type { BtlEvent, Race, Result } from '../../data/types'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace, aResult } from '../../test/raceHistory'
import { SLOW } from '../../test/slow'

/* A wait that gets stuck falls on its own claim and not on the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 4 })

/**
 * THE WAY BACK TO THE RUNNING BEFORE, on the page of a race still ahead that has no „Klub lojalnosti" whose years would lead
 * there (owner, 01.01.2027: „Kreni sa vezama između trka"). Only to the one running with results, and only while no running
 * without them stands between it and this one (owner, 01.01.2027: „Kreni").
 *
 * The chain behind the event of the page is 2023, 2025 and 2026.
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

/** A further running of the chain, which nobody of ours ran. */
const another = (id: number, date: string) => anEvent({ id, slug: `nasa-trka-${String(id)}`, date, copiedFrom: 2026 })

/* A line that is not there is asked only once what it is drawn from is in hand. */
const read = () =>
  act(() => Promise.all([loadResource(ONE_EVENTS_DOOR, undefined, THIS.slug), loadResource('competitors')]))

describe('the line about the running before', () => {
  it.each([
    ['sr', 'Prethodno izdanje: 14. april 2026.', '14. april 2026.'],
    ['en', 'Previous edition: 14 April 2026', '14 April 2026'],
  ] as const)('in %s leads to the last running where that is the one with a result, once', async (locale, said, day) => {
    await open(ranIn(2026), { locale })
    await waitFor(() => expect(lines()).toHaveLength(1))

    expect(lines()[0]).toHaveTextContent(said)
    expect(within(screen.getByRole('main')).getByRole('link', { name: day })).toHaveAttribute(
      'href',
      `/${locale}/kalendar/nasa-trka-2026`,
    )
  }, SLOW)

  it.each([
    ['a running already past without results stands after it', ranIn(2025), []],
    ['two runnings without results stand after it', ranIn(2023), []],
    ['a running still ahead of the day without results stands after it', ranIn(2026), [another(30, '2027-03-07')]],
    ['another running on the day of this race has no results', ranIn(2026), [another(30, THIS.date)]],
  ])('is not there where %s', async (_, results, more) => {
    await open(results, { events: [...BEHIND, ...more] })
    await read()

    expect(lines()).toEqual([])
  }, SLOW)

  it.each([
    ['a running after this race', another(30, '2027-09-05')],
    /* Not a newer one, and the server puts it after the one with the result, by its key. */
    ['a second running on the day of the one with a result', another(30, '2026-04-14')],
  ])('stays beside %s, without results', async (_, more) => {
    await open(ranIn(2026), { events: [...BEHIND, more] })

    await waitFor(() => expect(lines()).toHaveLength(1))
    expect(lines()[0]).toHaveTextContent('14. april 2026.')
  }, SLOW)

  it('does not name the race itself on its second day, when only its first has results', async () => {
    const dayTwo = aRace(101, THIS, { date: '2027-04-19' })

    await open([runOn(THIS)], { races: [...RACES, dayTwo], today: dayTwo.date })
    await read()

    expect(screen.getByRole('region', { name: 'Koliko bodova očekuješ?' })).toBeVisible()
    expect(lines()).toEqual([])
  }, SLOW)

  it('is there on the day of the race as well', async () => {
    await open(ranIn(2026), { today: THIS.date })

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
    await open(ranIn(2026), { editions: () => new Response(null, { status: 404 }) })

    expect(await screen.findByText('Ranija izdanja se ne mogu učitati.')).toBeVisible()
    expect(lines()).toEqual([])
  }, SLOW)

  it('is not there once the race has been run', async () => {
    await open(ranIn(2026), { today: '2027-05-01' })
    await screen.findByText('Sa ovog događaja nema unetih rezultata.')

    expect(lines()).toEqual([])
  }, SLOW)
})
