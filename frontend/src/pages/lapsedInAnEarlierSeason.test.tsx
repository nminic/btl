import { configure, getConfig, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearResourceCache } from '../data/client'
import type { Competitor, Result } from '../data/types'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'

/**
 * THE TABLE OF AN EARLIER SEASON, READ LIVE BETWEEN 16:00 ON 1 JANUARY AND THE FREEZE, AND AS THE FREEZE WROTE
 * IT AFTERWARDS.
 *
 * PDL P11, the owner's choice of 03.10.2026: „Ime ide uz stari rezultat člana kome je istekla članarina.” -
 * plain text, with no link to the profile. The server puts the member out at 16:00:00 (owner, 06.11.2026), and a
 * screen reads a season from its snapshot only once the record says it is frozen, so for that window the table
 * is drawn live and he is not on the list (`theFieldOf`).
 *
 * **Two readers, because the link is the half that tells them apart.** A visitor is refused every hidden
 * profile, so a name that is words to him proves nothing of this rule; the reader who may read a hidden profile
 * is the one a stand-in record (`profileHidden: true`) would lead to a page nobody serves. Kept apart by Hana,
 * who IS on the list and hides her profile: a link to that reader and words to the visitor, so the case knows
 * which reader it has.
 *
 * **And two answers of `/api/frozen-seasons`**, so that what stands him in on the live table is seen not to
 * reach the table the freeze wrote (PDL, 31.07.2026, „Zamrznuta sezona je materijalizovan zapis, ne izračun").
 */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 2 })

const record = (memberNumber: string, firstName: string, lastName: string, profileHidden: boolean): Competitor => ({
  memberNumber,
  firstName,
  lastName,
  gender: 'M',
  city: 'Beograd',
  country: 'RS',
  category: { season: 2028, ageBand: '25-39', beginner: false },
  categories: [
    { season: 2027, ageBand: '25-39', beginner: false },
    { season: 2028, ageBand: '25-39', beginner: false },
  ],
  firstSeason: 2027,
  teamId: null,
  teamSince: null,
  profileHidden,
  birthdayShown: 'none',
  birthday: null,
  photo: null,
  smallPhoto: null,
  crop: null,
  bio: '',
})

let made = 0

const run = (memberNumber: string, points: number, firstName: string, lastName: string): Result => ({
  id: (made += 1),
  memberNumber,
  raceId: 1,
  raceName: 'Trka',
  eventName: 'Trka',
  eventSlug: 'trka',
  date: '2027-04-01',
  distanceKm: 10,
  ascentM: 0,
  descentM: 0,
  seconds: 3000,
  points,
  category: 'short',
  inItsSeason: true,
  inItsStanding: true,
  runner: { firstName, lastName, gender: 'M', ageBand: '25-39', beginner: false },
})

const COMPETITORS = [record('000001', 'Ana', 'Zapisić', false), record('000003', 'Hana', 'Skrivena', true)]
const RESULTS = [
  run('000001', 30, 'Ana', 'Zapisić'),
  run('000003', 20, 'Hana', 'Skrivena'),
  run('000005', 50, 'Lazar', 'Isteklić'),
]

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

let server: ReturnType<typeof serverThat>

function answer(frozen: number[]) {
  server = serverThat((path) =>
    path === '/api/competitors'
      ? json(COMPETITORS)
      : path === '/api/results'
        ? json(RESULTS)
        : path === '/api/frozen-seasons'
          ? json(frozen.map((season) => ({ season })))
          : null,
  )
}

beforeEach(() => {
  clearResourceCache()
})

afterEach(() => {
  server.stop()
})

/** The day after the season, past 16:00 is not a day but an hour, so it is the record that decides. */
const THE_DAY_AFTER = '2028-01-01'

describe('the live table of an earlier season', () => {
  it('names him by his result, in his place, and as words to a visitor', async () => {
    answer([])
    renderAt('/sr/tabela?sezona=2027', 'visitor', null, undefined, THE_DAY_AFTER)

    const table = await screen.findByRole('table')

    expect(await within(table).findByText('Lazar Isteklić')).toBeInTheDocument()
    expect(within(table).queryByRole('link', { name: /Lazar Isteklić/ })).toBeNull()
    /* The visitor is refused Hana's hidden profile as well, which is why the next case exists. */
    expect(within(table).queryByRole('link', { name: /Hana Skrivena/ })).toBeNull()
    expect(within(table).getAllByRole('link', { name: /Ana Zapisić/ }).length).toBeGreaterThan(0)
  })

  it('and as words to a reader who may read a hidden profile', async () => {
    answer([])
    renderAt('/sr/tabela?sezona=2027', 'superadmin', null, undefined, THE_DAY_AFTER)

    const table = await screen.findByRole('table')

    /* This reader is led to Hana's hidden profile, so a stand-in read as merely hidden would lead too. */
    expect((await within(table).findAllByRole('link', { name: /Hana Skrivena/ })).length).toBeGreaterThan(0)
    expect(within(table).getByText('Lazar Isteklić')).toBeInTheDocument()
    expect(within(table).queryByRole('link', { name: /Lazar Isteklić/ })).toBeNull()
  })
})

describe('the table of the same season once the freeze has written it', () => {
  it('is the snapshot, and nobody is stood in for out of the results', async () => {
    answer([2027])
    renderAt('/sr/tabela?sezona=2027', 'superadmin', null, undefined, THE_DAY_AFTER)

    const table = await screen.findByRole('table')

    expect(await within(table).findByText(/Vladan Đurišić/)).toBeInTheDocument()
    expect(within(table).queryByText('Lazar Isteklić')).toBeNull()
    expect(server.asked.map((one) => one.path)).toContain('/api/frozen-tables/2027')
  })
})

describe('the clocks of this file', () => {
  it('wait half of the time a case has, so that a wait that fails fails by its own words', () => {
    expect(getConfig().asyncUtilTimeout * 2).toBe(SLOW)
  })
})
