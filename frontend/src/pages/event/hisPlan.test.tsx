import { configure, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { BtlEvent, Result } from '../../data/types'
import { SessionProvider } from '../../session/SessionProvider'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { aRun } from '../../test/aRun'
import { renderWithI18n } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { RacesAhead } from './RacesAhead'

/* Every wait is half of the case's own clock (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

/**
 * THE PLAN OF A MEMBER, OUT OF HIS OWN RUNS (owner, 26.12.2026: „Kad clan koji je prijavljen otvori ovo, skala i njegova
 * pozicija treba da budu u skladu sa nekim njegovim prethodnim rezultatima. Ja imam vremena na ovoj stazi koja nisu ni u
 * rangu skale"). Nobody here exists, and neither does any run. The arithmetic is `expected.test.ts`'s; here it is whose
 * runs the page takes, for which race, and what it draws of them.
 */
const HIM = '000007'
const HER = '000009'
const DAY = '2027-04-24'

const events: BtlEvent[] = [
  anEvent({ id: 4, slug: 'nasa-trka-2013', date: '2013-04-27' }),
  anEvent({ id: 5, slug: 'nasa-trka-2016', date: '2016-04-23', copiedFrom: 4 }),
]
const event = anEvent({ date: DAY, copiedFrom: 5 })
const over = (id: number, eventId: number, date: string, distanceKm: number, climb: number, seconds: number, who = HIM) => ({
  race: aRace({ id, eventId, date, distanceKm, ascentM: climb, descentM: climb }),
  run: aRun({
    id,
    raceId: id,
    date,
    distanceKm,
    ascentM: climb,
    descentM: climb,
    seconds,
    memberNumber: who,
    eventSlug: events.find((one) => one.id === eventId)?.slug ?? 'negde-drugde',
    runner: { firstName: `Ime${who}`, lastName: 'Primer', gender: 'F', ageBand: null, beginner: null },
  }),
})

/* The same six runs as in `expected.test.ts`: two of this very hill, the slower of them the newer, and four elsewhere. */
const HIS = [
  over(41, 4, '2013-04-27', 107.41, 4269, 84600),
  over(51, 5, '2016-04-23', 107.41, 4269, 88200),
  over(61, 90, '2024-10-06', 42.2, 188, 14400),
  over(62, 91, '2025-05-11', 21.1, 139, 6900),
  over(63, 92, '2026-09-20', 59.3, 2150, 46000),
  over(64, 93, '2026-11-15', 10, 0, 3000),
]
/* She ran the same hill far faster, and is not on his line. */
const HERS = [over(52, 5, '2016-04-23', 107.41, 4269, 55200, HER)]

const THIS_YEAR = [
  aRace({ id: 1, name: 'Sto osam', date: DAY, distanceKm: 108.2, ascentM: 4120, descentM: 4120 }),
  aRace({ id: 2, name: 'Šezdeset', date: DAY, distanceKm: 59.6, ascentM: 2140, descentM: 2140 }),
  aRace({ id: 3, name: 'Dan i noć', date: DAY, kind: 'time', distanceKm: 0, limitSeconds: 86400 }),
]
const ALL = [...HIS, ...HERS]
const open = (over: Partial<Parameters<typeof openEvent>[0]> = {}) =>
  openEvent({
    event,
    events,
    races: [...THIS_YEAR, ...ALL.map((one) => one.race)],
    results: ALL.map((one) => one.run),
    competitors: [],
    as: 'competitor',
    member: HIM,
    today: '2026-12-26',
    ...over,
  })

const plan = () => screen.getByRole('region', { name: 'Koliko bodova očekuješ?' })
const said = () => plan().querySelector('.event-plan__out > b')?.textContent
const ends = () => [...plan().querySelectorAll('.event-plan__tick')].map((one) => one.textContent)
const line = () => {
  const { min, max } = within(plan()).getByRole<HTMLInputElement>('slider')

  return Number(max) - Number(min)
}
const others = () => within(plan()).queryAllByRole('listitem').map((one) => one.textContent)
const choose = (name: RegExp) => setupUser().click(within(plan()).getByRole('button', { name }))

describe('the plan of a member who has runs', () => {
  it('stands where his runs say he will arrive, on a line round that, which holds what he ran here', async () => {
    await open()
    await waitFor(() => expect(said()).toBe('26:39:00'))

    expect(ends().at(0)).toBe('19:59')
    expect(ends().at(-1)).toBe('34:39')
    /* From 71 940 to 124 740 seconds, so both 84 600 and 88 200 are on it. */
    expect(line()).toBe(52_800)
    /* His own latest run of it is over the line, and hers is off it. */
    expect(others()).toEqual(['IPIme000007 P. 24:30:00'])
  })

  it('is told by all of his runs on a course he never ran', async () => {
    await open()
    await waitFor(() => expect(said()).toBe('26:39:00'))
    await choose(/Šezdeset/)

    expect(said()).toBe('12:49:30')
  })

  it('is in kilometres on a limit', async () => {
    await open()
    await waitFor(() => expect(said()).toBe('26:39:00'))
    await choose(/Dan i noć/)

    expect(said()).toBe('171 km')
    expect(line()).toBe(223 - 128)
  })

  it('is of his runs before that day, whatever this year brought', async () => {
    const later = aRun({ id: 900, raceId: 1, memberNumber: HIM, date: DAY, seconds: 60000, distanceKm: 108.2, ascentM: 4120, descentM: 4120 })

    await open({ results: [later, ...ALL.map((one) => one.run)] })
    await waitFor(() => expect(said()).toBe('26:39:00'))
  })

  /* A plan is of the day of its race and not of the day it is read: what he ran the day before counts. */
  it('is told by what he ran the day before too, read on that very day', async () => {
    const eve = over(65, 94, '2027-04-23', 50, 2000, 60000)

    await open({
      today: '2027-04-23',
      races: [...THIS_YEAR, eve.race, ...ALL.map((one) => one.race)],
      results: [eve.run, ...ALL.map((one) => one.run)],
    })
    await waitFor(() => expect(said()).toBe('32:40:00'))
  })
})

describe('three lengths of one year near one another', () => {
  /* The run was over 32,7 km, which is within two hundredths of two of them and nearest the first. */
  const NEAR = [
    aRace({ id: 1, name: 'Trideset tri', date: DAY, distanceKm: 33.1, ascentM: 1186, descentM: 1186 }),
    aRace({ id: 2, name: 'Trideset dva', date: DAY, distanceKm: 32.2, ascentM: 1186, descentM: 1186 }),
    aRace({ id: 3, name: 'Trideset jedan', date: DAY, distanceKm: 31, ascentM: 1186, descentM: 1186 }),
  ]
  const hers = over(53, 5, '2016-04-23', 32.7, 1186, 36000, HER)
  /* Of five hours, which is on the usual line of all three. */
  const his = over(53, 5, '2016-04-23', 32.7, 1186, 18000)

  it('have the runs and the line made longer for them on the nearest alone', async () => {
    await open({ as: 'visitor', member: null, races: [...NEAR, hers.race], results: [hers.run, { ...his.run, id: 54 }] })
    await choose(/Trideset tri/)
    await waitFor(() => expect(others()).toEqual(['IPIme000009 P. 10:00:00', 'IPIme000007 P. 5:00:00']))
    /* Her ten hours and a twentieth. */
    expect(ends()).toContain('10:30')

    for (const name of [/Trideset dva/, /Trideset jedan/]) {
      await choose(name)
      expect(others()).toEqual([])
      expect(ends()).not.toContain('10:30')
      expect(ends()).not.toContain('9:59')
    }
  })
})

describe('the plan of anybody else', () => {
  /* The usual line of this course, from its own arithmetic, and hers is the only run on it. */
  const USUAL = { said: '15:20:00', slowest: '25:43' }

  it('is the usual one for a member with no run at all, and for a visitor', async () => {
    await open({ member: '000011' })
    await waitFor(() => expect(said()).toBe(USUAL.said))
    expect(ends()).toContain(USUAL.slowest)
    expect(others()).toHaveLength(2)
  })

  it('is the usual one for a visitor', async () => {
    await open({ as: 'visitor', member: null })
    await waitFor(() => expect(said()).toBe(USUAL.said))
    expect(ends()).toContain(USUAL.slowest)
  })
})

describe('the results a plan is worked out from', () => {
  const page = (kind: BtlEvent['kind'] = 'race') =>
    renderWithI18n(
      <SessionProvider initialMemberNumber={HIM}>
        <MemoryRouter>
          <RacesAhead event={{ ...event, kind }} races={[...THIS_YEAR, ...ALL.map((one) => one.race)]} today="2026-12-26" going={null}>
            <p />
          </RacesAhead>
        </MemoryRouter>
      </SessionProvider>,
    )
  const hidden = () =>
    screen.getByRole('region', { name: 'Staza' }).parentElement?.classList.contains('event-page__pair--waiting')

  let stop = () => {}
  let answer: (runs: Result[] | null) => void = () => {}

  beforeEach(() => {
    const held = new Promise<Response>((give) => {
      answer = (runs) => give(runs === null ? new Response(null, { status: 500 }) : Response.json(runs))
    })

    stop = serverThat((path) => (path === '/api/results' ? held.then((one) => one.clone()) : null)).stop
  })
  afterEach(() => {
    stop()
  })

  it('keep the two boxes unseen until they are in, so that his circle is never in one place and then another', async () => {
    page()
    await screen.findByRole('region', { name: 'Staza' })
    expect(hidden()).toBe(true)

    answer(ALL.map((one) => one.run))
    await waitFor(() => expect(hidden()).toBe(false))
    expect(said()).toBe('26:39:00')
  })

  it('leave the usual plan where they cannot be read', async () => {
    page()
    await screen.findByRole('region', { name: 'Staza' })

    answer(null)
    await waitFor(() => expect(hidden()).toBe(false))
    /* Where a course nobody ran opens: this case has no runnings. */
    expect(said()).toBe('13:38:00')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('are not waited for on an event with no points to plan', async () => {
    page('unscored')
    await screen.findByRole('region', { name: 'Staza' })

    expect(hidden()).toBe(false)
    expect(screen.queryByRole('region', { name: 'Koliko bodova očekuješ?' })).toBeNull()
  })
})
