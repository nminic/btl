import { configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import type { Edition } from '../../data/servedEditions'
import type { Result } from '../../data/types'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'
import { aCompetitor, aCompetitorWithNoPortrait } from '../../test/theAnswer'
import { earlierRunnersOf, onTheLine, placedOver, planAfter, type EarlierRunner } from './earlierRunners'

/* Every wait is half of the case's own clock, so that one which never comes fails on what it asked for and not on the
   clock of the case (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

it('gives a wait half of the clock of a case', () => {
  expect(getConfig().asyncUtilTimeout).toBe(SLOW / 2)
})

/**
 * WHO RAN THIS COURSE BEFORE, over the line of „Koliko bi ti donela?" (the approved draft, 26.12.2026), and where the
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
const said = (them: EarlierRunner[]) => them.map((one) => [one.memberNumber, one.value])

describe('who ran the course before', () => {
  it('is everybody with a number who ran its length in an earlier year, each with his latest run of it', () => {
    expect(said(earlierRunnersOf(EDITIONS, THIS_YEAR, aRace({ id: 271 }), []))).toEqual([
      ['000001', 6500],
      ['000002', 7100],
    ])
  })

  it('is by kilometres on a limit, and by the same limit', () => {
    expect(
      said(earlierRunnersOf(EDITIONS, THIS_YEAR, aRace({ kind: 'time', limitSeconds: 21600, distanceKm: 0 }), [])),
    ).toEqual([['000005', 44]])
  })

  it('names him as the list of members does, and as his result does where the list has him no more', () => {
    const [first, second] = earlierRunnersOf(EDITIONS, THIS_YEAR, aRace({ id: 271 }), [
      { ...aCompetitor, memberNumber: '000099' },
      { ...aCompetitor, memberNumber: '000001', firstName: 'Vera', lastName: 'Nova' },
    ])

    expect([first?.firstName, first?.lastName, first?.member?.memberNumber]).toEqual(['Vera', 'Nova', '000001'])
    expect([second?.firstName, second?.lastName, second?.member]).toEqual(['Ime000002', 'Prezime000002', undefined])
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
    expect(planAfter([aRunner('000001', 1200), aRunner(MEMBER, 1514)], MEMBER, REACH)).toBe(1510)
    expect(planAfter([aRunner(MEMBER, 900)], MEMBER, REACH)).toBe(1000)
    expect(planAfter([aRunner(MEMBER, 2900)], MEMBER, REACH)).toBe(2000)
  })

  it('is the mean of those on the line where he did not run it, and where nobody ran a course opens', () => {
    const them = [aRunner('000001', 1200), aRunner('000002', 1303), aRunner('000003', 5000)]

    expect(planAfter(them, MEMBER, REACH)).toBe(1250)
    expect(planAfter(them, null, REACH)).toBe(1250)
    expect(planAfter([aRunner('000003', 5000)], MEMBER, REACH)).toBe(1420)
    expect(onTheLine(them, REACH).map((one) => one.memberNumber)).toEqual(['000001', '000002'])
    expect(onTheLine([aRunner('1', 1000), aRunner('2', 2000)], REACH)).toHaveLength(2)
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
  const plan = () => screen.getByRole('region', { name: 'Koliko bi ti donela?' })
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

  it('draws nobody whose time is off the line', async () => {
    await openEvent({ ...all, results: [...RESULTS, ran('000404', 52, 90_000)], races: RACES.filter((one) => one.distanceKm === 5 || one.eventId === 5) })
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
    await screen.findByRole('region', { name: 'Koliko bi ti donela?' })

    expect(them()).toEqual([])
    expect(plan()).not.toHaveTextContent(/Bledi/)
    expect(time()).toBe('1:53:30')
    /* What says it, once, is the place of the boxes about the years behind (`EarlierRunnings.tsx`). */
    expect(within(plan()).queryByRole('alert')).toBeNull()
  }, SLOW)
})
