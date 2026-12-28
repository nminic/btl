import { act, configure, screen } from '@testing-library/react'
import type { BtlEvent, Race } from '../../data/types'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'

/* Every wait is half of the case's own clock (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

/* THE HOUR IT IS READ AT: noon in Belgrade, standing still, on whichever day a case says. The seconds themselves are
   `clock/useSecondsTo.test.tsx`. */
/* A case that moves the day of a page left open writes it here, and the hour with it. */
const clock = vi.hoisted(() => ({ now: '2026-09-30T10:00:00Z' }))

vi.mock('../../clock/context', async (whatItReallyIs) => ({
  ...(await whatItReallyIs<typeof import('../../clock/context')>()),
  realNow: () => Date.parse(clock.now),
  realToday: () => clock.now.slice(0, 10),
}))

afterEach(() => {
  clock.now = '2026-09-30T10:00:00Z'
})

/**
 * HOW LONG THERE IS TO THE START (owner, 27.12.2026): „d hh:mm:ss" over „do starta", to the first start of the event.
 */
const figure = () => must(document.querySelector('.event-head .event-count:not(.event-count--room)'), 'the figure')
/** What is seen of it, and what is heard of it. */
const seen = () => [...figure().querySelectorAll(':scope > [aria-hidden="true"]')].map((one) => one.textContent)
const heard = () => [...figure().children].filter((one) => one.getAttribute('aria-hidden') !== 'true').map((one) => one.textContent)

const SATURDAY = '2027-04-17'
const SUNDAY = '2027-04-18'
const WEEKEND: Race[] = [
  aRace({ id: 1, name: 'Subota', date: SATURDAY, startsAt: `${SATURDAY}T08:30:00Z` }),
  aRace({ id: 2, name: 'Nedelja', date: SUNDAY, startsAt: `${SUNDAY}T07:00:00Z` }),
]
const open = (today: string, over: Partial<BtlEvent> = {}, races = [aRace({ date: SUNDAY })], locale: 'sr' | 'en' = 'sr') =>
  openEvent({ event: anEvent({ startsAt: `${SUNDAY}T07:30:05Z`, ...over }), races, today, locale })

describe('the countdown in the head of an event', () => {
  it('says the days and the clock, and to whoever hears it the days alone', async () => {
    await open('2027-01-01')

    /* Noon in January to half past nine in April, over the night the clocks go forward. */
    expect(seen()).toEqual(['106d20:30:05', 'do starta'])
    expect(heard()).toEqual(['107 dana do starta'])
  })

  it('is said in English with the same figures', async () => {
    await open('2027-01-01', {}, undefined, 'en')

    expect(seen()).toEqual(['106d20:30:05', 'to the start'])
    expect(heard()).toEqual(['107 days to the start'])
  })

  it('has no days in the last of them', async () => {
    await open('2027-04-17')

    expect(seen()).toEqual(['21:30:05', 'do starta'])
    expect(heard()).toEqual(['1 dan do starta'])
  })

  it('has one place for every figure and for every mark between them', async () => {
    await open('2027-04-08')

    expect([...must(figure().querySelector('.countdown__figure'), 'it').querySelectorAll('span, i')]
      .filter((one) => one.childElementCount === 0)
      .map((one) => [one.className, one.textContent])).toEqual([
      ['countdown__digit', '9'],
      ['countdown__letter', 'd'],
      ...['2', '1'].map((one) => ['countdown__digit', one]),
      ['countdown__colon', ':'],
      ...['3', '0'].map((one) => ['countdown__digit', one]),
      ['countdown__colon', ':'],
      ...['0', '5'].map((one) => ['countdown__digit', one]),
    ])
  })

  it('goes on through the morning of the race, which is said to be today', async () => {
    await open(SUNDAY, { startsAt: `${SUNDAY}T16:00:00Z` })
    await screen.findByText('Danas je dan trke')

    expect(seen()).toEqual(['06:00:00', 'do starta'])
    expect(heard()).toEqual(['Danas je dan trke'])
  })

  it('gives its place to the day of the race once the start has come, and says no nought', async () => {
    await open(SUNDAY, { startsAt: `${SUNDAY}T10:00:00Z` })
    await screen.findByText('je dan trke')

    expect(figure().textContent).toBe('Danas je dan trke')
    expect(document.querySelector('.event-head .countdown')).toBeNull()
  })

  it.each([
    ['training', SATURDAY, 'do treninga', '1 dan do treninga'],
    ['training', SUNDAY, 'do treninga', 'Danas je trening'],
    ['gathering', SATURDAY, 'do skupa', '1 dan do skupa'],
    ['gathering', SUNDAY, 'do skupa', 'Danas je skup'],
  ] as const)('counts to a %s, read on %s, by its own words', async (kind, today, to, said) => {
    await open(today, { kind, startTime: '18:00', startsAt: `${SUNDAY}T16:00:00Z` }, [])

    expect(seen()[1]).toBe(to)
    expect(heard()).toEqual([said])
  })

  it('stays with the days where the server knows no moment', async () => {
    await open('2027-04-16', { startsAt: '' }, [aRace({ date: SUNDAY, startTime: '09:00' })])

    expect(figure().textContent).toBe('2 dana do starta')
    expect(document.querySelector('.event-head .countdown')).toBeNull()
  })
})

describe('the countdown to an event of two mornings', () => {
  const event = { date: SATURDAY, startsAt: `${SATURDAY}T08:30:00Z` }

  it('is to the first of them', async () => {
    await open('2027-04-16', event, WEEKEND)

    expect(seen()).toEqual(['22:30:00', 'do starta'])
  })

  it('is over once that one has started, though the other is still to be run', async () => {
    await open(SATURDAY, event, WEEKEND)
    await screen.findByText('prvi dan')
    expect(figure().textContent).toBe('Danas prvi dan')
  })

  it('and on the morning of the other it is the second day', async () => {
    await open(SUNDAY, event, [must(WEEKEND[0], 'it'), { ...must(WEEKEND[1], 'it'), startsAt: `${SUNDAY}T16:00:00Z` }])
    await screen.findByText('drugi dan')
    expect(figure().textContent).toBe('Danas drugi dan')
  })
})

/* Seven on Sunday morning in Auckland is nine on Saturday evening here; these two started an hour ago. */
describe('a race that started while it is still the day before in Belgrade', () => {
  it('is run today, and no day is left to it', async () => {
    await open(SATURDAY, { country: 'NZ', startsAt: `${SATURDAY}T09:00:00Z` })

    expect(figure().textContent).toBe('Danas je dan trke')
  })

  it('and is the first day of an event of two', async () => {
    await open('2027-04-16', { country: 'NZ', date: SATURDAY, startsAt: '2027-04-16T09:00:00Z' }, WEEKEND)
    await screen.findByText('prvi dan')

    expect(figure().textContent).toBe('Danas prvi dan')
  })
})

/* Eight on Sunday evening in Boston is one in the night of Monday here, and noon on Monday is read an hour before it
   would be had it been run a day later. */
describe('a race that starts after midnight in Belgrade', () => {
  const evening = { startsAt: `${SUNDAY}T23:00:00Z` }
  const MONDAY = '2027-04-19'

  it('is still counted to, on the page of its day', async () => {
    await open(SUNDAY, evening)
    await screen.findByText('Danas je dan trke')

    expect(seen()).toEqual(['13:00:00', 'do starta'])
  })

  it('is counted to after that midnight too, on the same page', async () => {
    /* Noon on Monday by the clock of the machine, and the start is that evening. */
    await open(MONDAY, { startsAt: `${MONDAY}T23:00:00Z` })
    await screen.findByText('Danas je dan trke')

    expect(seen()).toEqual(['13:00:00', 'do starta'])
    expect(heard()).toEqual(['Danas je dan trke'])
  })

  it('leaves what stands under the head on the day of the race with it, the boxes of the course and of the plan', async () => {
    await open(MONDAY, { startsAt: `${MONDAY}T23:00:00Z` })

    expect(await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Staza' })).toBeInTheDocument()
  })

  it('is over once it has started, and the day of the race with it', async () => {
    await open(MONDAY, evening)
    await screen.findByRole('heading', { level: 1 })

    expect(document.querySelector('.event-head .countdown')).toBeNull()
    expect(document.body).not.toHaveTextContent('Danas je dan trke')
  })
})

/* The tab is left open: the portal's own day moves under it, as it does for whoever comes back to it. */
describe('a page opened before the start and left open', () => {
  async function leftOpen(startsAt: string) {
    clock.now = `${SUNDAY}T05:00:00Z`
    await openEvent({ event: anEvent({ startsAt }), races: [aRace({ date: SUNDAY })], today: null })
    await screen.findByText('Danas je dan trke')
  }

  function comeBackAtNoonOn(day: string) {
    clock.now = `${day}T10:00:00Z`
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }

  const theDayOfTheRace = () => (document.body.textContent ?? '').includes('Danas je dan trke')

  /* Half past nine in Belgrade, and eight in the evening in Los Angeles, which is Monday here. */
  it.each([
    ['in Belgrade, a day later', `${SUNDAY}T07:30:00Z`, '2027-04-19', false],
    ['in Belgrade, ten days later', `${SUNDAY}T07:30:00Z`, '2027-04-28', false],
    ['in Los Angeles, on the day of its start in Belgrade', '2027-04-19T03:00:00Z', '2027-04-19', true],
    ['in Los Angeles, a day after that', '2027-04-19T03:00:00Z', '2027-04-20', false],
    ['in Los Angeles, ten days later', '2027-04-19T03:00:00Z', '2027-04-28', false],
  ])('%s', async (_where, startsAt, day, still) => {
    await leftOpen(startsAt)

    comeBackAtNoonOn(day)

    expect(theDayOfTheRace()).toBe(still)
  })
})

describe('the countdown while the page of the day is waited for', () => {
  const rooms = () => [...document.querySelectorAll('.event-count-room > .countdown.event-count--room')].map((one) => one.textContent)

  /** The page of the day, whose runs come when they are let. */
  async function waited(startsAt: string) {
    let come = () => {}
    const until = new Promise<void>((resolve) => {
      come = resolve
    })

    await openEvent({ event: anEvent({ startsAt }), races: [aRace({ date: SUNDAY })], today: SUNDAY, held: { path: '/api/results', until } })
    await vi.waitFor(() => expect(document.querySelector('.event-head')).toHaveClass('event-head--held'))

    return async () => {
      await act(async () => {
        come()
        await until
      })
      await vi.waitFor(() => expect(document.querySelector('.event-head')).not.toHaveClass('event-head--held'))
    }
  }

  it('keeps its room, before the runs are in and after', async () => {
    const come = await waited(`${SUNDAY}T16:00:00Z`)

    expect(rooms()).toEqual(['00:00:01do starta'])
    await come()
    expect(rooms()).toEqual(['00:00:01do starta'])
    expect(seen()).toEqual(['06:00:00', 'do starta'])
  })

  /* A training is never waited for, and neither is a page whose runs were read before it was drawn. */
  it('keeps its own room and no other where nothing is waited for', async () => {
    await open(SUNDAY, { kind: 'training', startTime: '18:00', startsAt: `${SUNDAY}T16:00:00Z` }, [])

    expect(rooms()).toEqual(['00:00:01do treninga'])
    expect(document.querySelectorAll('.event-count--room')).toHaveLength(1)
  })

  it.each([
    ['the start has come', `${SUNDAY}T07:00:00Z`],
    ['there is no moment', ''],
  ])('keeps none where %s', async (_what, startsAt) => {
    await waited(startsAt)

    expect(document.querySelector('.event-count-room')).not.toBeNull()
    expect(rooms()).toEqual([])
  })
})
