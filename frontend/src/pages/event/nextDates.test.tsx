import { screen, within } from '@testing-library/react'
import type { BtlEvent } from '../../data/types'
import { anEvent, openEvent } from '../../test/anEventPage'
import { SLOW } from '../../test/slow'

/* The dates of a training that repeats. The series is a chain of copies, each off the one before it, and the one opened is
   in the middle of it: dates behind it and dates ahead of it are both there, and so is a training of another series. */
const training = (id: number, date: string, copiedFrom: number | null): BtlEvent =>
  anEvent({ id, slug: `trening-${String(id)}`, name: 'Trening', kind: 'training', date, copiedFrom })
const SERIES = [
  training(21, '2027-03-03', null),
  training(22, '2027-03-10', 21),
  training(23, '2027-03-17', 22),
  training(24, '2027-03-24', 23),
  training(25, '2027-03-31', 24),
  training(26, '2027-04-07', 25),
  training(27, '2027-04-14', 26),
  training(28, '2027-04-21', 27),
  training(29, '2027-04-28', 28),
]
const ANOTHER = training(40, '2027-03-18', null)

const opened = (id: number) => ({
  event: SERIES.find((one) => one.id === id) ?? ANOTHER,
  events: [...SERIES.filter((one) => one.id !== id), ANOTHER].filter((one) => one.id !== id),
  races: [],
})
const dates = () =>
  within(screen.getByRole('region', { name: 'Sledeći termini' }))
    .getAllByRole('listitem')
    .map((one) => one.querySelector('.visually-hidden')?.textContent)

describe('the next dates of a training', () => {
  it('are this one, marked, and those of its own series after it, six in all', async () => {
    await openEvent({ ...opened(23), today: '2027-03-12' })
    await screen.findByRole('region', { name: 'Sledeći termini' })

    expect(dates()).toEqual([
      '17. marta 2027.',
      '24. marta 2027.',
      '31. marta 2027.',
      '7. aprila 2027.',
      '14. aprila 2027.',
      '21. aprila 2027.',
    ])
    expect(
      within(screen.getByRole('region', { name: 'Sledeći termini' }))
        .getAllByRole('listitem')
        .map((one) => one.getAttribute('aria-current')),
    ).toEqual(['date', null, null, null, null, null])
  }, SLOW)

  it('are those still ahead once this one is behind, and none of them is marked', async () => {
    await openEvent({ ...opened(23), today: '2027-04-07' })
    await screen.findByRole('region', { name: 'Sledeći termini' })

    expect(dates()).toEqual(['7. aprila 2027.', '14. aprila 2027.', '21. aprila 2027.', '28. aprila 2027.'])
    expect(document.querySelector('[aria-current="date"]')).toBeNull()
  }, SLOW)

  it('start at the running of the page, whatever of the series is still to be run before it', async () => {
    await openEvent({ ...opened(25), today: '2027-03-12' })
    await screen.findByRole('region', { name: 'Sledeći termini' })

    expect(dates()).toEqual(['31. marta 2027.', '7. aprila 2027.', '14. aprila 2027.', '21. aprila 2027.', '28. aprila 2027.'])
  }, SLOW)

  it('go by the hour inside one day, and the one opened is marked where it stands', async () => {
    /* The evening one has the smaller number and is the one the other was copied from. */
    const evening = { ...training(51, '2027-04-10', null), startsAt: '2027-04-10T16:00:00Z' }
    const morning = { ...training(52, '2027-04-10', 51), startsAt: '2027-04-10T07:00:00Z' }

    await openEvent({ event: evening, events: [morning], races: [], today: '2027-04-01' })

    expect(
      within(await screen.findByRole('region', { name: 'Sledeći termini' }))
        .getAllByRole('listitem')
        .map((one) => one.getAttribute('aria-current')),
    ).toEqual([null, 'date'])
  }, SLOW)

  it('are not drawn for the last of a series, for one that does not repeat, or under a race', async () => {
    await openEvent({ ...opened(29), today: '2027-04-20' })
    expect(screen.queryByRole('region', { name: 'Sledeći termini' })).toBeNull()
  }, SLOW)

  it('are not drawn for a training that does not repeat', async () => {
    await openEvent({ ...opened(40), today: '2027-03-12' })
    expect(screen.queryByRole('region', { name: 'Sledeći termini' })).toBeNull()
  }, SLOW)

  it('are not drawn under a race, whose next running is not a date of the same week', async () => {
    const [event, ...events] = [10, 11].map((id) =>
      anEvent({ id, slug: `trka-${String(id)}`, date: `20${String(id + 17)}-04-18`, copiedFrom: id === 11 ? 10 : null }),
    )

    await openEvent({ event, events, races: [], today: '2027-01-01' })
    expect(screen.queryByRole('region', { name: 'Sledeći termini' })).toBeNull()
  }, SLOW)
})
