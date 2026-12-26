import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter } from 'react-router'
import type { BtlEvent, Result } from '../../data/types'
import { useResults } from '../../data/useResource'
import { SessionProvider } from '../../session/SessionProvider'
import { useSession } from '../../session/useSession'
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

describe('a limit he has run to before', () => {
  const LIMIT = aRace({ id: 70, eventId: 94, date: '2025-06-07', kind: 'time', distanceKm: 0, limitSeconds: 86400 })
  const covered = (memberNumber: string) =>
    aRun({ id: 70, raceId: 70, date: '2025-06-07', distanceKm: 100, seconds: 86400, memberNumber })
  const slider = () => within(plan()).getByRole<HTMLInputElement>('slider')
  const openWith = (memberNumber: string) =>
    open({ races: [...THIS_YEAR, LIMIT, ...ALL.map((one) => one.race)], results: [covered(memberNumber), ...ALL.map((one) => one.run)] })

  it('stands on the line beside what is expected of him, on which the circle still opens', async () => {
    await openWith(HIM)
    await waitFor(() => expect(said()).toBe('26:39:00'))
    await choose(/Dan i noć/)

    /* 171 expected and 100 covered: 71 apart, round 135,6. */
    expect([slider().min, slider().max]).toEqual(['64', '207'])
    expect(said()).toBe('171 km')
    expect(ends().at(0)).toBe('64 km')
    expect(ends().at(-1)).toBe('207 km')
  })

  it('is not the line of somebody who has not run to it himself', async () => {
    await openWith(HER)
    await waitFor(() => expect(said()).toBe('26:39:00'))
    await choose(/Dan i noć/)

    expect([slider().min, slider().max]).toEqual(['128', '223'])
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

describe('a circle already dragged', () => {
  const slider = () => within(plan()).getByRole<HTMLInputElement>('slider')
  const circle = () => plan().querySelector<HTMLElement>('.event-plan__axis')?.style.getPropertyValue('--at')
  const toTheBestEnd = () => fireEvent.change(slider(), { target: { value: slider().max } })

  function Leaves() {
    const { signOut } = useSession()

    return (
      <button type="button" onClick={signOut}>
        odlazim
      </button>
    )
  }

  /** Mounts another reader of the results, which asks for them again where they could not be read. */
  function AsksAgain() {
    const [asks, setAsks] = useState(false)

    return (
      <>
        <button type="button" onClick={() => setAsks(true)}>
          ponovo
        </button>
        {asks && <Reads />}
      </>
    )
  }
  function Reads() {
    useResults()

    return null
  }

  const page = () =>
    renderWithI18n(
      <SessionProvider initialMemberNumber={HIM}>
        <Leaves />
        <AsksAgain />
        <MemoryRouter>
          <RacesAhead event={event} races={[...THIS_YEAR, ...ALL.map((one) => one.race)]} today="2026-12-26" going={null}>
            <p />
          </RacesAhead>
        </MemoryRouter>
      </SessionProvider>,
    )

  let stop = () => {}
  let fails = false

  beforeEach(() => {
    stop = serverThat((path) => {
      if (path !== '/api/results') {
        return null
      }

      return fails ? new Response(null, { status: 500 }) : Response.json(ALL.map((one) => one.run))
    }).stop
  })
  afterEach(() => {
    fails = false
    stop()
  })

  it('is not carried to whoever reads after him: the page is then as it opens for that reader', async () => {
    const user = setupUser()

    page()
    await waitFor(() => expect(said()).toBe('26:39:00'))
    toTheBestEnd()
    expect(said()).toBe('19:59:00')

    await user.click(screen.getByRole('button', { name: 'odlazim' }))

    /* Where a course nobody ran opens, which is what this case's route of the runnings leaves. */
    await waitFor(() => expect(said()).toBe('13:38:00'))
  })

  it('stays on the line when results that could not be read are read at last, and keeps the keyboard', async () => {
    fails = true
    page()
    await waitFor(() => expect(said()).toBe('13:38:00'))
    toTheBestEnd()
    const dragged = said()
    const held = slider()

    held.focus()
    fails = false
    /* Pressed without the pointer, so the keyboard stays where it is. */
    fireEvent.click(screen.getByRole('button', { name: 'ponovo' }))

    /* His own line begins at 19:59:00, and what was dragged is faster than that. */
    await waitFor(() => expect(said()).toBe('19:59:00'))
    expect(dragged).not.toBe(said())
    expect(circle()).toBe('100.00%')
    expect(slider()).toHaveAttribute('aria-valuetext', expect.stringMatching(/^19:59:00, /))
    expect(document.activeElement).toBe(held)
  })
})

describe('a circle dragged to the slow end of the usual line', () => {
  let stop = () => {}
  let fails = true

  beforeEach(() => {
    fails = true
    stop = serverThat((path) => {
      if (path !== '/api/results') {
        return null
      }

      return fails ? new Response(null, { status: 500 }) : Response.json([hers.run])
    }).stop
  })
  afterEach(() => {
    stop()
  })

  function Reads() {
    useResults()

    return null
  }

  /* A member so fast that the whole of her line stands on the fast side of where the usual one ends. */
  const FAST = '000011'
  const hers = over(52, 5, '2016-04-23', 107.41, 4269, 40000, FAST)
  it('is held to the slow end of the line of somebody faster, once her results are read', async () => {
    function AsksAgain() {
      const [asks, setAsks] = useState(false)

      return (
        <>
          <button type="button" onClick={() => setAsks(true)}>
            ponovo
          </button>
          {asks && <Reads />}
        </>
      )
    }

    renderWithI18n(
      <SessionProvider initialMemberNumber={FAST}>
        <AsksAgain />
        <MemoryRouter>
          <RacesAhead event={event} races={[...THIS_YEAR, ...ALL.map((one) => one.race)]} today="2026-12-26" going={null}>
            <p />
          </RacesAhead>
        </MemoryRouter>
      </SessionProvider>,
    )

    await waitFor(() => expect(said()).toBe('13:38:00'))
    const slider = within(plan()).getByRole<HTMLInputElement>('slider')

    fireEvent.change(slider, { target: { value: slider.min } })
    const dragged = said()

    fails = false
    fireEvent.click(screen.getByRole('button', { name: 'ponovo' }))

    await waitFor(() => expect(said()).not.toBe(dragged))
    expect(plan().querySelector<HTMLElement>('.event-plan__axis')?.style.getPropertyValue('--at')).toBe('0.00%')
    expect(said()).toBe('14:25:00')
  })
})

describe('a race so short that less than one stop is expected of him', () => {
  it('opens on the first stop of its line, with points that are a number', async () => {
    const short = aRace({ id: 1, name: 'Sprint', date: DAY, distanceKm: 0.05, category: 'short' })

    await open({ races: [short, ...ALL.map((one) => one.race)] })

    await waitFor(() => expect(said()).toBe('00:10'))
    expect(plan().querySelector('.event-plan__points')?.textContent).toMatch(/^\d+,\d\d$/)
  })
})

describe('the figures under the line of a limit', () => {
  it('say of an end what the circle on it says, by a tenth where the line goes by a tenth', async () => {
    const hour = aRace({ id: 1, name: 'Sat', date: DAY, kind: 'time', distanceKm: 0, limitSeconds: 3600 })

    await open({ races: [hour, ...ALL.map((one) => one.race)] })
    const slider = await screen.findByRole<HTMLInputElement>('slider')

    await waitFor(() => expect(said()).toMatch(/,\d km$/))
    fireEvent.change(slider, { target: { value: slider.max } })
    expect(ends().at(-1)).toBe(said())
    fireEvent.change(slider, { target: { value: slider.min } })
    expect(ends().at(0)).toBe(said())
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
