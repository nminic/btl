import { screen, within } from '@testing-library/react'
import { clearResourceCache } from '../data/client'
import { anEvent } from '../test/anEventPage'
import { theRacesOf } from '../test/aDayOfStarts'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'

/**
 * WHERE BOSTON STANDS IN A LIST THAT GOES BY THE START (owner, 27.12.2026), now that the server knows the clock of the town
 * (`ZoneOfAPlace`, `ARaceStartsByTheClockOfItsTownTest`): half past nine there is after three in the afternoon here, and
 * before four. Without a moment it stood at the end of its day, after the one of four.
 */
const THE_DAY = '2027-04-19'
const EVENTS = [
  anEvent({ id: 1, slug: 'boston', name: 'Boston marathon', date: THE_DAY, country: 'US', city: 'Boston', startsAt: `${THE_DAY}T13:30:00Z` }),
  anEvent({ id: 2, slug: 'cetiri', name: 'Četiri popodne', date: THE_DAY, startsAt: `${THE_DAY}T14:00:00Z` }),
  anEvent({ id: 3, slug: 'tri', name: 'Tri popodne', date: THE_DAY, startsAt: `${THE_DAY}T13:00:00Z` }),
]
const IN_ORDER = ['Tri popodne', 'Boston marathon', 'Četiri popodne']

let stop = () => {}

afterEach(() => stop())

it.each([
  ['the page of the day', `/sr/kalendar/dan/${THE_DAY}`, () => screen.findByRole('main')],
  ['the month', '/sr/kalendar?mesec=2027-04', () => screen.findByRole('main')],
  ['„Priprema, pozor, SAD!"', '/sr', () => screen.findByRole('region', { name: /SAD!/ })],
])('on %s it is between three and four in the afternoon', async (_where, path, inside) => {
  const answers: Record<string, unknown[]> = { '/api/events': EVENTS, '/api/races': theRacesOf(EVENTS) }

  clearResourceCache()
  stop = serverThat((asked) => (Object.hasOwn(answers, asked) ? Response.json(answers[asked]) : null)).stop
  renderAt(path, 'visitor', null, undefined, '2027-04-10')

  const box = within(await inside())

  await box.findByRole('link', { name: /Boston/ })
  expect(box.getAllByRole('link').flatMap((one) => IN_ORDER.filter((name) => one.textContent.includes(name)))).toEqual(IN_ORDER)
}, SLOW)
