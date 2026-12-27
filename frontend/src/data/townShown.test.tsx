import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { configure, screen, waitFor } from '@testing-library/react'
import { anEvent, openEvent } from '../test/anEventPage'
import { aRace } from '../test/aRace'
import { must } from '../test/at'
import { setupUser } from '../test/user'
import { monthOf } from '../test/monthRecords'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'
import foreignTowns from './foreignTowns.json'
import { placesLike, type Place } from './places'
import { townShown } from './townShown'

configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

const disc = (name: string) => JSON.parse(readFileSync(join(__dirname, `../test/mock/${name}.json`), 'utf8'))
const CODEBOOK: Place[] = disc('places')

describe('the foreign towns the Serbian portal calls by their Serbian names (owner, 27.12.2026)', () => {
  it('holds every one of the forty four under both names in the codebook', () => {
    expect(foreignTowns).toHaveLength(44)

    for (const { mark, country, serbian, english } of foreignTowns) {
      expect(CODEBOOK.filter((place) => place[0] === mark)).toEqual([[mark, serbian, country, english]])
    }
  })

  it('is found by the Serbian name, without its marks and by the English one', () => {
    for (const { mark, serbian, english } of foreignTowns) {
      const bare = serbian.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj')

      for (const typed of [serbian, bare.toLowerCase(), english]) {
        expect(placesLike(CODEBOOK, typed).map((place) => place[0]), typed).toContain(mark)
      }
    }
  })

  it('writes the name of the language, whichever of the two the town arrived under', () => {
    for (const { country, serbian, english } of foreignTowns) {
      expect(townShown(serbian, country, 'sr')).toBe(serbian)
      expect(townShown(english, country, 'sr')).toBe(serbian)
      expect(townShown(serbian, country, 'en')).toBe(english)
      expect(townShown(english, country, 'en')).toBe(english)
    }
  })

  it('leaves a town of the same name in another country, and every town off the list, as it arrived', () => {
    expect(townShown('Valencia', 'VE', 'sr')).toBe('Valencia')
    expect(townShown('Paris', 'US', 'sr')).toBe('Paris')
    expect(townShown('Beograd', 'RS', 'en')).toBe('Beograd')
  })
})

/** Every row the server answers with a town in it, as if it stood in Vienna. */
function everybodyInVienna(city: string): () => void {
  const real = globalThis.fetch
  const moved = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(moved)
    }

    if (typeof value !== 'object' || value === null) {
      return value
    }

    const row = Object.fromEntries(Object.entries(value).map(([key, held]) => [key, moved(held)]))

    return 'city' in row && 'country' in row ? { ...row, city, country: 'AT' } : row
  }

  const { stop } = serverThat((path, init) => {
    const name = /^\/api\/(competitors|teams)(\?lang=[a-z]+)?$/.exec(path)?.[1]

    return name === undefined
      ? null
      : real(path, init)
          .then((answer) => answer.json())
          .then((rows: unknown) => Response.json(moved(rows)))
  })

  return stop
}

describe('the public screens write a town by the language of the page', () => {
  const competitor = String(disc('competitors')[0].memberNumber)
  const team = String(disc('teams')[0].slug)

  const screens: [string, string][] = [
    ['the list of competitors', 'takmicari'],
    ['the profile of a competitor', `takmicar/${competitor}`],
    ['the list of teams', 'timovi'],
    ['the page of a team', `tim/${team}`],
  ]

  describe.each(screens)('%s', (_, address) => {
    it.each([
      ['sr', 'Vienna', 'Beč'],
      ['en', 'Beč', 'Vienna'],
    ])('in %s writes %s as %s', async (locale, served, written) => {
      const stop = everybodyInVienna(served)

      try {
        renderAt(`/${locale}/${address}`)

        await waitFor(() => {
          expect(document.body.textContent).toContain(written)
        })
        expect(document.body.textContent).not.toContain(served)
      } finally {
        stop()
      }
    })
  })

  it.each([
    ['sr', 'Vienna', 'Beč'],
    ['en', 'Beč', 'Vienna'],
  ])('the calendar, in %s, writes %s as %s on the tile and in the box over it', async (locale, served, written) => {
    const event = anEvent({ date: '2027-04-18', city: served, country: 'AT' })
    const { stop } = monthOf([event], [aRace({ id: 1, eventId: event.id, date: event.date })])

    try {
      renderAt(`/${locale}/kalendar?mesec=2027-04`, 'visitor', null, undefined, '2027-04-01')

      await waitFor(() => {
        expect(document.querySelector('.tile__place')?.textContent).toContain(written)
      })
      await setupUser().hover(must(document.querySelector('.tile'), 'the tile'))
      await waitFor(() => {
        expect(document.querySelector('.timetable__name')?.parentElement?.textContent).toContain(written)
      })
      expect(document.body.textContent).not.toContain(served)
    } finally {
      stop()
    }
  })

  it('finds a competitor by the name of his town in either language', async () => {
    const stop = everybodyInVienna('Beč')

    try {
      for (const typed of ['Beč', 'Vienna']) {
        const page = renderAt(`/en/takmicari?q=${encodeURIComponent(typed)}`)

        await screen.findAllByText('Vienna')
        page.unmount()
      }
    } finally {
      stop()
    }
  })

  it.each([
    ['sr', 'Vienna', 'Beč'],
    ['en', 'Beč', 'Vienna'],
  ] as const)('the head of an event and the next running of it, in %s, write %s as %s', async (locale, served, written) => {
    const races = [aRace({ id: 1, date: '2027-04-18' })]
    const next = anEvent({ id: 11, slug: 'nasa-trka-2028', date: '2028-04-18', city: served, country: 'AT', copiedFrom: 10 })

    await openEvent({
      event: anEvent({ city: served, country: 'AT' }),
      events: [next],
      races: [...races, aRace({ id: 2, eventId: 11, date: '2028-04-18' })],
      today: '2027-06-01',
      locale,
    })

    await waitFor(() => {
      expect(document.querySelector('.again__place')?.textContent).toContain(written)
    })
    expect(document.querySelector('.event-head__meta')?.textContent).toContain(written)
    expect(document.body.textContent).not.toContain(served)
  })
})
