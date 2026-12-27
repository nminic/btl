import { screen, within } from '@testing-library/react'
import { clearResourceCache } from '../data/client'
import { aDayOfStarts, FROM_THE_FIRST, THE_DAY, theRacesOf } from '../test/aDayOfStarts'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'

/**
 * WHAT THE READER SEES OF THE ORDER OF THE STARTS (owner, 27.12.2026; the rule itself is `data/startOrder.test.ts`), in both
 * languages, since a name is put in order and a language could have an order of its own.
 */

const servers: (() => void)[] = []

afterEach(() => {
  servers.splice(0).forEach((stop) => stop())
})

function opened(path: string) {
  const events = aDayOfStarts()
  const answers: Record<string, unknown[]> = { '/api/events': events, '/api/races': theRacesOf(events) }

  clearResourceCache()
  servers.push(serverThat((asked) => (Object.hasOwn(answers, asked) ? Response.json(answers[asked]) : null)).stop)

  return renderAt(path, 'visitor', null, undefined, '2027-05-01')
}

/** The names of the day in the order they are met in, out of the links that lead to its events. */
const met = (inside: HTMLElement) =>
  within(inside)
    .getAllByRole('link')
    .flatMap((one) => FROM_THE_FIRST.filter((name) => one.textContent.includes(name)))

describe.each(['sr', 'en'])('in %s, a day goes from the first start to the last', (locale) => {
  it('on its own page', async () => {
    opened(`/${locale}/kalendar/dan/${THE_DAY}`)

    await screen.findByRole('link', { name: /Bizon/ })
    expect(met(screen.getByRole('main'))).toEqual(FROM_THE_FIRST)
  }, SLOW)

  it('in the month, which holds five of the six', async () => {
    opened(`/${locale}/kalendar?mesec=${THE_DAY.slice(0, 7)}`)

    await screen.findByRole('link', { name: /Bizon/ })
    expect(met(screen.getByRole('main'))).toEqual(FROM_THE_FIRST.slice(0, 5))
  }, SLOW)

  it('on the front page', async () => {
    opened(`/${locale}`)

    const card = await screen.findByRole('region', { name: /SAD!|GO!|Ready/i })

    await within(card).findByRole('link', { name: /Bizon/ })
    expect(met(card)).toEqual(FROM_THE_FIRST)
  }, SLOW)
})
