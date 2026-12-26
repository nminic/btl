import { configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import type { Edition } from '../../data/servedEditions'
import type { Result } from '../../data/types'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'
import { aCompetitor, aCompetitorWithNoPortrait } from '../../test/theAnswer'
import { setupUser } from '../../test/user'
import {
  earlierRunnersOf,
  onTheLine,
  placedOver,
  planAfter,
  slowestBefore,
  type EarlierRunner,
} from './earlierRunners'

/* Every wait is half of the case's own clock, so that one which never comes fails on what it asked for and not on the
   clock of the case (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

it('gives a wait half of the clock of a case', () => {
  expect(getConfig().asyncUtilTimeout).toBe(SLOW / 2)
})

/**
 * WHO RAN THIS COURSE BEFORE, over the line of „Koliko bodova očekuješ?" (the approved draft, 26.12.2026), and where the
 * circle of the reader opens because of them.
 *
 * Every member of a case ran in more than one year or beside somebody who did, and every year has a second course, so
 * „his run" is never the only one it could be.
 */
const MEMBER = '000007'

function ran(memberNumber: string | null, raceId: number, seconds: number, over: Partial<Result> = {}): Result {
  return {
    id: raceId * 100 + seconds,
    memberNumber,
    raceId,
    raceName: 'Trka',
    eventName: 'Naša trka',
    eventSlug: 'nasa-trka-2026',
    date: '2026-04-19',
    distanceKm: 21.1,
    ascentM: 0,
    descentM: 0,
    seconds,
    points: 10,
    category: 'half',
    inItsSeason: false,
    inItsStanding: false,
    runner:
      memberNumber === null
        ? null
        : { firstName: `Ime${memberNumber}`, lastName: `Prezime${memberNumber}`, gender: 'F', ageBand: '40-54', beginner: false },
    ...over,
  }
}

const running = (year: number, races: Edition['races'], results: Result[]): Edition => ({
  ...anEvent({ id: year, slug: `nasa-trka-${String(year)}`, date: `${String(year)}-04-18` }),
  races,
  results,
})
const scored = (over: Parameters<typeof aRace>[0]) => ({ ...aRace(over), scored: true })

const EDITIONS = [
  running(
    2025,
    [scored({ id: 251, distanceKm: 21.1 }), scored({ id: 252, distanceKm: 5 })],
    [ran('000001', 251, 7000), ran('000002', 251, 7100), ran('000003', 252, 1500)],
  ),
  running(
    2026,
    [
      scored({ id: 261, distanceKm: 21.14 }),
      scored({ id: 262, distanceKm: 21.3 }),
      scored({ id: 263, kind: 'time', limitSeconds: 21600, distanceKm: 0 }),
      scored({ id: 264, kind: 'time', limitSeconds: 43200, distanceKm: 0 }),
    ],
    [
      ran('000001', 261, 6500),
      ran('000004', 262, 6600),
      ran(null, 261, 6700),
      ran('000005', 263, 21600, { distanceKm: 44 }),
      ran('000006', 264, 43200, { distanceKm: 90 }),
    ],
  ),
  /* The running the page is about, and the one after it. */
  running(2027, [scored({ id: 271 })], [ran('000008', 271, 6000)]),
  running(2028, [scored({ id: 281 })], [ran('000009', 281, 5900)]),
]
const THIS_YEAR = { date: '2027-04-18' }
const THE_RACES = [aRace({ id: 271 }), aRace({ id: 272, distanceKm: 10, category: 'short' })]
const said = (them: EarlierRunner[]) => them.map((one) => [one.memberNumber, one.value])

describe('who ran the course before', () => {
  it('is everybody with a number who ran its length in an earlier year, each with his latest run of it', () => {
    expect(said(earlierRunnersOf(EDITIONS, THIS_YEAR, aRace({ id: 271 }), THE_RACES, []))).toEqual([
      ['000001', 6500],
      ['000002', 7100],
    ])
  })

  it('is by kilometres on a limit, and by the same limit', () => {
    expect(
      said(earlierRunnersOf(EDITIONS, THIS_YEAR, aRace({ kind: 'time', limitSeconds: 21600, distanceKm: 0 }), THE_RACES, [])),
    ).toEqual([['000005', 44]])
  })

  it('names him as the list of members does, and as his result does where the list has him no more', () => {
    const [first, second] = earlierRunnersOf(EDITIONS, THIS_YEAR, aRace({ id: 271 }), THE_RACES, [
      { ...aCompetitor, memberNumber: '000099' },
      { ...aCompetitor, memberNumber: '000001', firstName: 'Vera', lastName: 'Nova' },
    ])

    expect([first?.firstName, first?.lastName, first?.member?.memberNumber]).toEqual(['Vera', 'Nova', '000001'])
    expect([second?.firstName, second?.lastName, second?.member]).toEqual(['Ime000002', 'Prezime000002', undefined])
  })
})

describe('the slowest run of the course before', () => {
  /* The slowest of each course is an older run of a member who ran it again faster, so it is nobody's latest; every
     other course, this year and the next one have slower ones still. */
  const SLOWER = [
    running(
      2024,
      [
        scored({ id: 241, distanceKm: 21.1 }),
        scored({ id: 242, distanceKm: 5 }),
        scored({ id: 243, kind: 'time', limitSeconds: 21600, distanceKm: 0 }),
        scored({ id: 244, kind: 'time', limitSeconds: 43200, distanceKm: 0 }),
      ],
      [
        ran('000001', 241, 9000),
        ran('000001', 242, 30000),
        ran('000005', 243, 21600, { distanceKm: 20 }),
        ran('000006', 244, 43200, { distanceKm: 3 }),
      ],
    ),
    ...EDITIONS,
    running(2029, [scored({ id: 291 })], [ran('000002', 291, 20000)]),
  ]
  const timed = aRace({ kind: 'time', limitSeconds: 21600, distanceKm: 0 })

  it('is the most seconds on its length and the fewest kilometres on its limit, over every run of the earlier years', () => {
    expect(slowestBefore(SLOWER, THIS_YEAR, aRace({ id: 271 }), THE_RACES)).toBe(9000)
    expect(slowestBefore(SLOWER, THIS_YEAR, timed, THE_RACES)).toBe(20)
    expect(earlierRunnersOf(SLOWER, THIS_YEAR, aRace({ id: 271 }), THE_RACES, []).map((one) => one.value)).not.toContain(9000)
  })

  it('counts a run that carries no name, and is nothing where nobody ran the course', () => {
    expect(slowestBefore(EDITIONS, THIS_YEAR, aRace({ id: 271 }), THE_RACES)).toBe(7100)
    expect(
      slowestBefore([running(2026, [scored({ id: 261 })], [ran(null, 261, 8000)])], THIS_YEAR, aRace({ id: 271 }), THE_RACES),
    ).toBe(8000)
    expect(slowestBefore(EDITIONS, THIS_YEAR, aRace({ distanceKm: 10 }), THE_RACES)).toBeNull()
  })
})

const REACH = { low: 1000, high: 2000, step: 10 }
const aRunner = (memberNumber: string, value: number): EarlierRunner => ({
  memberNumber,
  firstName: 'Ana',
  lastName: 'Primer',
  member: undefined,
  value,
})

describe('where the circle opens', () => {
  it("is the reader's own last run, held to the ends of the line", () => {
    expect(planAfter([aRunner('000001', 1200), aRunner(MEMBER, 1514)], MEMBER, REACH, REACH)).toBe(1510)
    expect(planAfter([aRunner(MEMBER, 900)], MEMBER, REACH, REACH)).toBe(1000)
    expect(planAfter([aRunner(MEMBER, 2900)], MEMBER, REACH, REACH)).toBe(2000)
  })

  it('is the mean of those on the line where he did not run it, and where nobody ran a course opens', () => {
    const them = [aRunner('000001', 1200), aRunner('000002', 1303), aRunner('000003', 5000)]

    expect(planAfter(them, MEMBER, REACH, REACH)).toBe(1250)
    expect(planAfter(them, null, REACH, REACH)).toBe(1250)
    expect(planAfter([aRunner('000003', 5000)], MEMBER, REACH, REACH)).toBe(1420)
    expect(onTheLine(them, REACH).map((one) => one.memberNumber)).toEqual(['000001', '000002'])
    expect(onTheLine([aRunner('1', 1000), aRunner('2', 2000)], REACH)).toHaveLength(2)
  })

  /* The line made longer for a slow run of ours: what stands past the usual end is drawn and is not counted. */
  it('counts only what stood on the line before it was made longer, unless the slow run is the reader\'s own', () => {
    const longer = { ...REACH, high: 3000 }
    const them = [aRunner('000001', 1200), aRunner('000002', 1303), aRunner('000003', 2500)]

    expect(planAfter(them, null, longer, REACH)).toBe(1250)
    expect(planAfter([aRunner('000003', 2500), aRunner('000004', 2900)], MEMBER, longer, REACH)).toBe(1420)
    expect(planAfter([...them, aRunner(MEMBER, 2700)], MEMBER, longer, REACH)).toBe(2700)
  })

  it('and on a limit, where the line is made longer at its low end', () => {
    const usual = { low: 17, high: 79, step: 1 }
    const longer = { ...usual, low: 9 }

    expect(planAfter([aRunner('000001', 10), aRunner('000002', 40)], null, longer, usual)).toBe(40)
    expect(planAfter([aRunner('000001', 10)], null, longer, usual)).toBe(43)
    expect(planAfter([aRunner(MEMBER, 10)], MEMBER, longer, usual)).toBe(10)
  })
})

describe('where each of them stands', () => {
  const at = (...places: number[]) => places.map((place, one) => aRunner(`00000${String(one)}`, place))
  const rows = (them: EarlierRunner[], line: number) =>
    placedOver(them, (value) => value, line).map((one) => [one.runner.memberNumber, one.row])

  it('is in the first row free at his place, from the left', () => {
    /* A line of 20 letters: a face with its name takes 0.27 of it. */
    expect(rows(at(0.6, 0.1, 0.2, 0.37), 20)).toEqual([
      ['000001', 0],
      ['000002', 1],
      ['000003', 0],
      ['000000', 1],
    ])
  })

  it('is given to the seven latest on a wide line and to the four on a narrow one', () => {
    const them = at(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8)

    expect(rows(them, 26).map(([who]) => who)).toEqual(them.slice(0, 7).map((one) => one.memberNumber))
    expect(rows(them, 25.9)).toHaveLength(4)
  })
})

describe('the page of an event run before', () => {
  const EARLIER = anEvent({ id: 5, slug: 'nasa-trka-2026', name: 'Prošla trka', date: '2026-04-19' })
  const RACES = [
    aRace({ id: 1, name: 'Polumaraton' }),
    aRace({ id: 2, name: 'Pet', distanceKm: 5, category: 'short' }),
    aRace({ id: 3, name: 'Šest sati', kind: 'time', distanceKm: 0, limitSeconds: 21600 }),
    aRace({ id: 51, eventId: 5, date: '2026-04-19' }),
    aRace({ id: 52, eventId: 5, date: '2026-04-19', distanceKm: 5, category: 'short' }),
    aRace({ id: 53, eventId: 5, date: '2026-04-19', kind: 'time', distanceKm: 0, limitSeconds: 21600 }),
  ]
  const RESULTS = [
    ran('000001', 51, 6000),
    ran('000404', 51, 7000, {
      runner: { firstName: 'Đorđe', lastName: 'Žarković', gender: 'M', ageBand: null, beginner: null },
    }),
    ran('000009', 52, 1600),
    ran('000001', 53, 21600, { distanceKm: 50 }),
  ]
  const event = anEvent({ copiedFrom: 5 })
  const competitors = [
    aCompetitor,
    aCompetitorWithNoPortrait,
    { ...aCompetitorWithNoPortrait, memberNumber: MEMBER, firstName: 'Sanja', lastName: 'Vuković' },
  ]
  const all = { event, events: [EARLIER], races: RACES, results: RESULTS, competitors, today: '2027-01-01' }
  const plan = () => screen.getByRole('region', { name: 'Koliko bodova očekuješ?' })
  const them = () => within(plan()).queryAllByRole('listitem').map((one) => one.textContent)
  const time = () => plan().querySelector('.event-plan__out > b')?.textContent

  it('draws them over the line with a face, a short name and the time for whoever hears it, and opens on their mean', async () => {
    await openEvent(all)
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    /* From the slower to the faster, as the line goes. */
    expect(them()).toEqual(['ĐŽĐorđe Ž. 1:56:40', 'Vladan Đ. 1:40:00'])
    expect(time()).toBe('1:48:30')
    expect(plan()).toHaveTextContent('Bledi kružići su naši članovi sa prethodnih izdanja, tamo gde im je stalo vreme.')
    expect(within(plan()).getAllByRole('listitem')[1]?.querySelector('img')).not.toBeNull()

    /* What the reader does wins from then on. */
    const slider = within(plan()).getByRole<HTMLInputElement>('slider')

    fireEvent.change(slider, { target: { value: slider.max } })
    expect(time()).not.toBe('1:48:30')
  }, SLOW)

  /* Off the line is a run better than its faster end: a slower one the line reaches. */
  it('draws nobody whose time is off the line', async () => {
    await openEvent({ ...all, results: [...RESULTS, ran('000404', 52, 100)], races: RACES.filter((one) => one.distanceKm === 5 || one.eventId === 5) })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    expect(them()).toEqual(['SVStrahinja V. 26:40'])
  }, SLOW)

  it.each(['competitor', 'superadmin'] as const)('never shows a %s the picture of a member who hides his profile', async (role) => {
    await openEvent({ ...all, as: role, member: MEMBER, competitors: [{ ...aCompetitor, profileHidden: true }, ...competitors.slice(1)] })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    const his = must(within(plan()).getAllByRole('listitem')[1], 'his pale circle')

    expect(his).toHaveTextContent('Vladan Đ.')
    expect(his.querySelector('img')).toBeNull()
  }, SLOW)

  it('reaches the slowest run of an earlier year, so that it is drawn and the reader opens on his own', async () => {
    /* 11 000 s is past 10 770, where the line of this course ends by itself, and a twentieth more is 11 550. The run of
       50 000 s is on another course and moves nothing. */
    const results = [ran('000001', 51, 11_000), ...RESULTS.slice(1), ran('000404', 52, 50_000)]

    await openEvent({ ...all, results, races: RACES.filter((one) => one.id !== 2 && one.id !== 3), as: 'competitor', member: '000001' })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    const slider = within(plan()).getByRole<HTMLInputElement>('slider')

    await waitFor(() => expect(time()).toBe('3:03:30'))
    expect(them()).toEqual(['Vladan Đ. 3:03:20', 'ĐŽĐorđe Ž. 1:56:40'])
    expect(Number(slider.max) - Number(slider.min)).toBe(11_550 - 3960)
    expect(slider).toHaveAttribute('aria-valuetext', expect.stringMatching(/^3:03:30, /))
    expect([...plan().querySelectorAll('.event-plan__tick')].at(-1)).toHaveTextContent('3:12')

    fireEvent.change(slider, { target: { value: slider.min } })
    expect(time()).toBe('3:12:30')
  }, SLOW)

  it('reaches down to the fewest kilometres anybody covered in that limit', async () => {
    await openEvent({
      ...all,
      results: [...RESULTS.slice(0, 3), ran('000001', 53, 21600, { distanceKm: 10 })],
      races: RACES.filter((one) => one.id === 3 || one.id === 53),
    })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    expect(them()).toEqual(['Vladan Đ. 10 km'])
    /* 10 km is under the 17 where the line ended by itself, so it opens as where nobody ran the course. */
    expect(time()).toBe('43 km')
    expect(within(plan()).getByRole('slider')).toHaveAttribute('min', '9')
  }, SLOW)

  it('opens a reader who has not run it on the mean without the slowest run, which it still draws', async () => {
    await openEvent({
      ...all,
      as: 'competitor',
      member: MEMBER,
      results: [ran('000001', 51, 11_000), ...RESULTS.slice(1, 2)],
      races: RACES.filter((one) => one.id === 1 || one.id === 51),
    })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    expect(them()).toEqual(['Vladan Đ. 3:03:20', 'ĐŽĐorđe Ž. 1:56:40'])
    expect(time()).toBe('1:56:30')
  }, SLOW)

  it('opens where nobody ran the course when every run of it is slower than the line was', async () => {
    await openEvent({ ...all, results: [ran('000001', 51, 11_000)], races: RACES.filter((one) => one.id === 1 || one.id === 51) })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    expect(them()).toEqual(['Vladan Đ. 3:03:20'])
    expect(time()).toBe('1:53:30')
    expect(Number(within(plan()).getByRole<HTMLInputElement>('slider').max)).toBeGreaterThan(10_770)
  }, SLOW)

  it('counts on a limit only the kilometres the line reached before', async () => {
    await openEvent({
      ...all,
      results: [ran('000001', 53, 21600, { distanceKm: 10 }), ran('000404', 53, 21600, { distanceKm: 50 })],
      races: RACES.filter((one) => one.id === 3 || one.id === 53),
    })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    expect(them()).toHaveLength(2)
    expect(time()).toBe('50 km')
  }, SLOW)

  it('reaches the slowest run of the course chosen in the plan, and not of the one the page opened on', async () => {
    const user = setupUser()
    const results = [...RESULTS, ran('000404', 52, 5000)]

    await openEvent({ ...all, results, races: RACES.filter((one) => one.kind !== 'time') })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })
    await user.click(within(plan()).getByRole('button', { name: /Pet/ }))
    fireEvent.change(within(plan()).getByRole('slider'), { target: { value: within(plan()).getByRole<HTMLInputElement>('slider').min } })

    /* 5000 s and a twentieth more. */
    expect(time()).toBe('1:27:30')
    /* And the circles over the line are of the same course. */
    expect(them()).toContain('SVStrahinja V. 26:40')
  }, SLOW)

  it('says kilometres of a limit', async () => {
    await openEvent({ ...all, races: RACES.filter((one) => one.id === 3 || one.id === 53) })
    await screen.findByRole('list', { name: 'Naši članovi na prethodnim izdanjima' })

    expect(them()).toEqual(['Vladan Đ. 50 km'])
    expect(time()).toBe('50 km')
    expect(plan()).toHaveTextContent('Bledi kružići su naši članovi sa prethodnih izdanja, tamo gde im je stao broj kilometara.')
  }, SLOW)

  it('opens on the course the reader ran before, at his own time', async () => {
    await openEvent({ ...all, as: 'competitor', member: '000009' })

    await waitFor(() =>
      expect(within(screen.getByRole('region', { name: 'Staza' })).getByRole('button', { name: /Pet/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
    await waitFor(() => expect(time()).toBe('26:40'))
    expect(must(plan().querySelector('.event-plan__me'), 'his circle')).toHaveTextContent('SV')
  }, SLOW)

  it('stands whole without them where the runnings cannot be read, and says nothing of them on the plan', async () => {
    let asked = 0

    await openEvent({
      ...all,
      editions: () => {
        asked += 1

        return new Response(null, { status: 404 })
      },
    })
    await waitFor(() => expect(asked).toBeGreaterThan(0))
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    expect(them()).toEqual([])
    expect(plan()).not.toHaveTextContent(/Bledi/)
    expect(time()).toBe('1:53:30')
    /* What says it, once, is the place of the boxes about the years behind (`EarlierRunnings.tsx`). */
    expect(within(plan()).queryByRole('alert')).toBeNull()
  }, SLOW)
})
