import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { formatPoints } from '../../i18n/format'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'
import { AsksTheServerWhoIAm, renderWithI18n } from '../../test/render'
import { setupUser } from '../../test/user'
import { serverThat } from '../../test/serverAnswers'
import { useState } from 'react'
import { pointsOf } from '../../data/scoring'
import { RoleProvider } from '../../roles/RoleProvider'
import { SessionProvider } from '../../session/SessionProvider'
import { useSession } from '../../session/useSession'
import { RacesAhead } from './RacesAhead'
import type { Going } from './GoingToEvent'

/**
 * „STAZA" AND „KOLIKO BODOVA OČEKUJEŠ?" (owner, 25.12.2026, the approved draft; 26.12.2026, each with its own choice of
 * course): what each says of its course, what both open on, and the circle that is dragged.
 *
 * Every length has a climb of its own, and the race a case is about is neither the first nor the half marathon unless
 * the case is about that.
 */
const RACES = [
  aRace({ id: 1, name: 'Pet', distanceKm: 5, category: 'short' }),
  aRace({ id: 2, name: 'Maraton', distanceKm: 42.2, category: 'marathon', ascentM: 105, descentM: 105 }),
  aRace({ id: 3, name: 'Polumaraton', ascentM: 14, descentM: 14 }),
  aRace({ id: 4, name: 'Šest sati', kind: 'time', distanceKm: 0, limitSeconds: 6 * 3600 }),
  aRace({ id: 5, name: 'Slobodna', kind: 'free', distanceKm: 0 }),
  /* Nine more marathons elsewhere: with this one, ten to set its climb against, and it climbs more than four of them. */
  ...Array.from({ length: 9 }, (_, at) =>
    aRace({ id: 100 + at, eventId: 9, distanceKm: 42.2, category: 'marathon', ascentM: 85 + at * 5 + (at > 3 ? 1 : 0) }),
  ),
]
/* Every wait is half of the case's own clock (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

const BEFORE = '2027-01-01'
const MEMBER = '000007'

const course = () => screen.getByRole('region', { name: 'Staza' })
const plan = () => screen.getByRole('region', { name: 'Koliko bodova očekuješ?' })
const slider = () => within(plan()).getByRole<HTMLInputElement>('slider')
/* The switches of „Idem" are drawn from the answer the two boxes open by, in the same render. */
const told = () => screen.findAllByRole('button', { name: /^Idem na trku/ })
const words = () => course().querySelector('.event-course__words')?.textContent
const choose = (name: string) => within(course()).getByRole('button', { name: new RegExp(name) })
const planned = (name: string) => within(plan()).getByRole('button', { name: new RegExp(name) })
const chosenOf = (box: () => HTMLElement) =>
  within(box())
    .getByRole('button', { pressed: true })
    .querySelector('[aria-hidden]')?.textContent

describe('what stands beside the two boxes', () => {
  it.each([
    ['with them', RACES],
    ['without them, where no race has a course to speak of', RACES.filter((one) => one.kind === 'free')],
  ])('is drawn %s', async (_, races) => {
    renderWithI18n(
      <RoleProvider>
        <SessionProvider>
          <AsksTheServerWhoIAm />
          <MemoryRouter>
            <RacesAhead event={anEvent()} races={races} today={BEFORE} going={null}>
              <p>Ranija izdanja</p>
            </RacesAhead>
          </MemoryRouter>
        </SessionProvider>
      </RoleProvider>,
    )

    expect(screen.getByText('Ranija izdanja').parentElement).toHaveClass('event-page__pair')
    /* The boxes are not shown until the server has said who reads, which here is nobody. */
    await waitFor(() => expect(document.querySelector('.event-page__pair--waiting')).toBeNull())
    expect(screen.queryAllByRole('region', { name: 'Staza' })).toHaveLength(races === RACES ? 1 : 0)
  }, SLOW)
})

describe('the course', () => {
  it('opens both boxes on the half marathon, and each follows the length chosen in it and in it alone', async () => {
    const user = setupUser()

    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })

    /* Each says its measure with the unit, in both boxes, and is heard with it once. */
    for (const box of [course, plan]) {
      const buttons = within(box()).getAllByRole('button')

      expect(buttons.map((one) => one.querySelector('[aria-hidden]')?.textContent)).toEqual([
        '42,2\u00a0km',
        '21,1\u00a0km',
        '5\u00a0km',
        '6\u00a0h',
      ])
      expect(buttons[1]).toHaveAccessibleName('Polumaraton 2027. (21,1 km)')
      expect(buttons[3]).toHaveAccessibleName('Šest sati 2027. (6 h)')
    }

    expect(choose('Polumaraton')).toHaveAttribute('aria-pressed', 'true')
    expect(course().querySelector('.event-course__what')).toHaveTextContent('21,1 km Polumaraton')
    expect(plan()).toHaveTextContent('21,1 km')

    expect(within(course()).getByRole('group', { name: 'Trka' })).toBeVisible()
    expect(within(plan()).getByRole('group', { name: 'Dužina za bodove' })).toBeVisible()

    await user.click(choose('Maraton'))

    expect(choose('Maraton')).toHaveAttribute('aria-pressed', 'true')
    expect(choose('Polumaraton')).toHaveAttribute('aria-pressed', 'false')
    expect(course().querySelector('.event-course__what')).toHaveTextContent('42,2 km Maraton')
    expect(chosenOf(plan)).toBe('21,1\u00a0km')
    expect(slider()).toHaveAccessibleName(/Polumaraton/)

    await user.click(planned('Pet'))

    expect(slider()).toHaveAccessibleName(/Pet/)
    expect(chosenOf(plan)).toBe('5\u00a0km')
    expect(chosenOf(course)).toBe('42,2\u00a0km')
    expect(course().querySelector('.event-course__what')).toHaveTextContent('42,2 km Maraton')
  }, SLOW)

  /* How they break is `components/evenRows.test.tsx`'s; here it is that both of them ask for it. */
  it('breaks the choice of both boxes evenly where a row does not hold it', async () => {
    /* Nothing has a width in jsdom, so a room narrower than nothing is one that holds not even that. */
    const room = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0.5)

    try {
      await openEvent({ races: RACES, today: BEFORE })
      await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

      for (const box of [course, plan]) {
        expect(within(box()).getByRole('group')).toHaveClass('seg--even')
      }
    } finally {
      room.mockRestore()
    }
  }, SLOW)

  it('opens on the race the reader is going to', async () => {
    await openEvent({
      races: RACES,
      going: [
        { raceId: 2, memberNumber: '000001', resultEntered: false },
        { raceId: 1, memberNumber: MEMBER, resultEntered: false },
      ],
      as: 'competitor',
      member: MEMBER,
      today: BEFORE,
    })

    await told()
    expect(choose('Pet')).toHaveAttribute('aria-pressed', 'true')
    expect(planned('Pet')).toHaveAttribute('aria-pressed', 'true')
  }, SLOW)

  it.each([
    ['another member is going to it', [{ raceId: 1, memberNumber: '000001', resultEntered: false }]],
    ['his race there is one of another event', [{ raceId: 100, memberNumber: MEMBER, resultEntered: false }]],
    ['his race has no course to speak of', [{ raceId: 5, memberNumber: MEMBER, resultEntered: false }]],
  ])('opens on the half marathon where %s', async (_, going) => {
    await openEvent({ races: RACES, going, as: 'competitor', member: MEMBER, today: BEFORE })
    await told()

    expect(chosenOf(course)).toBe('21,1\u00a0km')
    expect(chosenOf(plan)).toBe('21,1\u00a0km')
  }, SLOW)

  it('is told in floors with its place among the others of its length, without a word of how many climb more', async () => {
    const user = setupUser()

    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })
    await user.click(choose('Maraton'))

    expect(words()).toBe('Uspon je 105 m, kao 35 spratova uz stepenice.')
    expect(within(course()).getByRole('img', { name: 'Na skali od ravnije do brdovitije: 50 odsto' })).toBeVisible()
    expect(course()).not.toHaveTextContent(/većim usponom/)
    expect(course().querySelector('svg')).toBeNull()
  }, SLOW)

  it('is told in laps of a track where no climb worth the name was entered, and in hours where it is a limit', async () => {
    const user = setupUser()

    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })

    expect(words()).toBe('To je kao 53 kruga na atletskoj stazi.')
    expect(within(course()).queryByRole('img')).toBeNull()
    expect(course().querySelector('svg')).not.toBeNull()

    await user.click(choose('Pet'))
    expect(words()).toBe('To je kao 12,5 krugova na atletskoj stazi.')

    await user.click(choose('Šest sati'))
    expect(words()).toBe('Trčiš koliko možeš za 6 sati, a broje se kilometri.')
  }, SLOW)

  it('says a limit that is no whole number of hours as it is written everywhere else', async () => {
    await openEvent({ races: [aRace({ kind: 'time', distanceKm: 0, limitSeconds: 5400 })], today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })

    expect(words()).toMatch(/^Trčiš koliko možeš za .*1.*30.*, a broje se kilometri\.$/)
  }, SLOW)

  it('draws no scale where there are too few of its length to set it against', async () => {
    await openEvent({ races: RACES.filter((one) => one.id !== 100 && one.id !== 1 && one.id !== 3), today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })

    expect(words()).toMatch(/^Uspon je 105 m/)
    expect(within(course()).queryByRole('img')).toBeNull()
  }, SLOW)

  it('is offered no choice where there is one, and is of the races still ahead', async () => {
    await openEvent({
      races: RACES.map((one) => (one.id === 2 ? one : { ...one, date: '2027-04-17' })),
      today: '2027-04-18',
    })
    await screen.findByRole('region', { name: 'Staza' })

    expect(within(course()).queryByRole('group')).toBeNull()
    expect(course()).toHaveTextContent('42,2 km')
    /* The plan has no choice either, only the length it is of. */
    expect(within(plan()).queryByRole('group')).toBeNull()
    expect(plan().querySelector('.event-page__box-head b')).toHaveTextContent('42,2 km')
  }, SLOW)

  it('is gone with the plan once every race has been run, and where the only one has no measure', async () => {
    await openEvent({ races: RACES, today: '2027-04-19' })
    await screen.findByRole('region', { name: 'Trke' })
    expect(screen.queryByRole('region', { name: 'Staza' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Koliko bodova očekuješ?' })).toBeNull()
  }, SLOW)

  it('is not drawn where the only race has no measure', async () => {
    await openEvent({ races: RACES.filter((one) => one.id === 5), today: BEFORE })
    await screen.findByRole('region', { name: 'Na startu' })
    expect(screen.queryByRole('region', { name: 'Staza' })).toBeNull()
  }, SLOW)
})

describe('while the server has not said who reads', () => {
  const boxes = () => document.querySelector('.event-page__pair--waiting')
  /** An answer the case keeps back until it says so. */
  const kept = () => {
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })

    return { until, release: () => release() }
  }

  it('keeps the two boxes unseen until it has, and until who is going is in, so that they are never taken back', async () => {
    const me = kept()
    const going = kept()
    const stop = serverThat((path) =>
      path === '/api/me'
        ? me.until.then(() =>
            Response.json({ role: 'competitor', account: 7, member: { memberNumber: MEMBER, feeStands: true } }),
          )
        : null,
    ).stop

    try {
      await openEvent({
        races: RACES,
        going: [{ raceId: 1, memberNumber: MEMBER, resultEntered: false }],
        held: { path: '/api/attendance', until: going.until },
        as: 'competitor',
        today: BEFORE,
      })
      await waitFor(() => expect(document.querySelector('.event-course')).not.toBeNull())
      expect(boxes()).not.toBeNull()

      await act(async () => {
        me.release()
        await new Promise((done) => setTimeout(done, 100))
      })
      expect(boxes()).not.toBeNull()

      going.release()
      await waitFor(() => expect(boxes()).toBeNull())
      expect(choose('Pet')).toHaveAttribute('aria-pressed', 'true')
    } finally {
      stop()
    }
  }, SLOW)

  it('shows them to a visitor as soon as it has said he is nobody', async () => {
    const me = kept()
    const stop = serverThat((path) =>
      path === '/api/me' ? me.until.then(() => new Response(null, { status: 401 })) : null,
    ).stop

    try {
      await openEvent({ races: RACES, today: BEFORE })
      await waitFor(() => expect(document.querySelector('.event-course')).not.toBeNull())
      expect(boxes()).not.toBeNull()

      me.release()
      await waitFor(() => expect(boxes()).toBeNull())
    } finally {
      stop()
    }
  }, SLOW)
})

describe('what it would bring', () => {
  const said = () => [...plan().querySelectorAll('.event-plan__out > b')].map((one) => one.textContent)
  const bringing = (seconds: number) => formatPoints(pointsOf(5, 0, 0, seconds, 'length'), 'sr')

  it('is a time on a length: to the right it is faster and brings more, by ten seconds, and it says so in words', async () => {
    await openEvent({ races: RACES.slice(0, 1), today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    expect(slider()).toHaveAccessibleName(/^Vreme na trci Pet /)
    expect(slider()).toHaveAccessibleDescription('Strelica desno: brže vreme i više bodova.')
    expect(plan()).toHaveTextContent('Prevuci svoj kružić do vremena koje planiraš.')
    expect(said()).toEqual(['26:20', bringing(1580)])
    expect(slider()).toHaveAttribute('aria-valuetext', `26:20, ${bringing(1580)} bodova`)

    fireEvent.change(slider(), { target: { value: String(Number(slider().value) + 10) } })

    expect(said()).toEqual(['26:10', bringing(1570)])
    expect(pointsOf(5, 0, 0, 1570, 'length')).toBeGreaterThan(pointsOf(5, 0, 0, 1580, 'length'))

    /* The right end is the best time and the left one the slowest. */
    fireEvent.change(slider(), { target: { value: slider().max } })
    expect(said()[0]).toBe('14:40')
    fireEvent.change(slider(), { target: { value: slider().min } })
    expect(said()[0]).toBe('42:30')
  }, SLOW)

  /* Owner, 27.12.2026: the noun agrees with the two decimals, on the line a reader sees and in what a screen reader
     is told. Each time is found by what it brings, and the three are moved to one after another, so no form can be
     that of the plan the box opened on or of the one before. */
  it.each([
    ['boda', /(?<!1)[234]$/],
    ['bod', /(?<!1)1$/],
    ['bodova', /[05-9]$/],
  ] as const)('writes „%s” where what the plan brings asks for it', async (word, ending) => {
    await openEvent({ races: RACES.slice(0, 1), today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    const [low, high] = [Number(slider().min), Number(slider().max)]
    const seconds = must(
      Array.from({ length: (high - low) / 10 + 1 }, (_, at) => low + at * 10).find((one) => ending.test(bringing(one))),
      `a time that brings points ending as ${String(ending)}`,
    )

    fireEvent.change(slider(), { target: { value: String(low + high - seconds) } })

    expect(plan().querySelector('.event-plan__out')).toHaveTextContent(new RegExp(`donosi ${bringing(seconds)} ${word}$`))
    expect(slider().getAttribute('aria-valuetext')).toMatch(new RegExp(`, ${bringing(seconds)} ${word}$`))
  }, SLOW)

  it('is kilometres on a limit, by a whole one, and to the right they are more', async () => {
    await openEvent({ races: RACES.filter((one) => one.id === 4), today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    expect(slider()).toHaveAccessibleName(/^Kilometri na trci Šest sati /)
    expect(slider()).toHaveAccessibleDescription('Strelica desno: više kilometara i više bodova.')
    expect(said()).toEqual(['43 km', formatPoints(pointsOf(43, 0, 0, 6 * 3600, 'time'), 'sr')])

    fireEvent.change(slider(), { target: { value: slider().max } })
    expect(said()).toEqual(['79 km', formatPoints(pointsOf(79, 0, 0, 6 * 3600, 'time'), 'sr')])
    expect([...plan().querySelectorAll('.event-plan__tick')].map((one) => one.textContent)).toEqual([
      '17 km',
      '33 km',
      '48 km',
      '64 km',
      '79 km',
    ])
  }, SLOW)

  it('says every other figure of the line where the letters leave no room for five', async () => {
    /* A line of ten letters. */
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(160)

    try {
      await openEvent({ races: RACES.filter((one) => one.id === 4), today: BEFORE })
      await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

      expect([...plan().querySelectorAll('.event-plan__tick')].map((one) => one.textContent)).toEqual([
        '17 km',
        '48 km',
        '79 km',
      ])
    } finally {
      width.mockRestore()
    }
  }, SLOW)

  it.each<[string, number, string[]]>([
    ['just over the room of three', 93, ['17 km', '48 km', '79 km']],
    ['just under it', 91, ['17 km', '79 km']],
  ])('keeps the figures of a limit apart on a line %s', async (_, pixels, figures) => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(pixels)

    try {
      await openEvent({ races: RACES.filter((one) => one.id === 4), today: BEFORE })
      await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

      expect([...plan().querySelectorAll('.event-plan__tick')].map((one) => one.textContent)).toEqual(figures)
    } finally {
      width.mockRestore()
    }
  }, SLOW)

  it('leaves the three times of a length on a line that narrow, being narrower than kilometres', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(91)

    try {
      await openEvent({ races: [aRace({})], today: BEFORE })
      await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

      expect(plan().querySelectorAll('.event-plan__tick')).toHaveLength(3)
    } finally {
      width.mockRestore()
    }
  }, SLOW)

  /* A time with its hours and its seconds is as wide as kilometres with a tenth. */
  it.each([10, 15])('keeps only the ends on such a line where the times of %i km are written with their hours', async (distanceKm) => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(91)

    try {
      await openEvent({ races: [aRace({ distanceKm, category: 'short' })], today: BEFORE })
      await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

      const figures = [...plan().querySelectorAll('.event-plan__tick')].map((one) => one.textContent)

      expect(figures).toHaveLength(2)
      expect(figures.some((one) => (one ?? '').length > 5)).toBe(true)
    } finally {
      width.mockRestore()
    }
  }, SLOW)

  it('is by a tenth of a kilometre on a limit of an hour', async () => {
    await openEvent({ races: [aRace({ kind: 'time', distanceKm: 0, limitSeconds: 3600 })], today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    expect(said()[0]).toBe('9,5 km')
  }, SLOW)

  it('begins again at the middle of another course', async () => {
    const user = setupUser()

    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })
    await user.click(planned('Pet'))
    fireEvent.change(slider(), { target: { value: slider().max } })
    await user.click(planned('Maraton'))
    await user.click(planned('Pet'))

    expect(said()[0]).toBe('26:20')
  }, SLOW)

  /* The page with a switch of „Idem" that the case presses, for the member it is opened by. */
  function withASwitch() {
    const nowhere: Going = { state: { status: 'ready', data: [[], []] }, changed: () => undefined }
    const onTheFive: Going = {
      state: { status: 'ready', data: [[{ memberNumber: MEMBER, raceId: 1, resultEntered: false }], []] },
      changed: () => undefined,
    }

    function Changing() {
      const [on, setOn] = useState(false)

      return (
        <>
          <button type="button" onClick={() => setOn(!on)}>
            later
          </button>
          <RacesAhead event={anEvent()} races={RACES} today={BEFORE} going={on ? onTheFive : nowhere}>
            <p />
          </RacesAhead>
        </>
      )
    }

    renderWithI18n(
      <SessionProvider initialMemberNumber={MEMBER}>
        <MemoryRouter>
          <Changing />
        </MemoryRouter>
      </SessionProvider>,
    )
  }

  const later = () => screen.getByRole('button', { name: 'later' })

  it('moves both boxes to the race the reader says he is going to, and back when he takes it off', async () => {
    const user = setupUser()

    withASwitch()
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })
    expect(chosenOf(course)).toBe('21,1\u00a0km')

    await user.click(later())
    expect(chosenOf(course)).toBe('5\u00a0km')
    expect(chosenOf(plan)).toBe('5\u00a0km')

    await user.click(later())
    expect(chosenOf(course)).toBe('21,1\u00a0km')
    expect(chosenOf(plan)).toBe('21,1\u00a0km')
  }, SLOW)

  it('leaves the box the reader chose in alone, and moves the other', async () => {
    const user = setupUser()

    withASwitch()
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })
    await user.click(choose('Maraton'))
    await user.click(later())

    expect(chosenOf(course)).toBe('42,2\u00a0km')
    expect(chosenOf(plan)).toBe('5\u00a0km')
  }, SLOW)

  it('leaves the plan the reader chose in alone, and moves the course', async () => {
    const user = setupUser()

    withASwitch()
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })
    await user.click(planned('Maraton'))
    await user.click(later())

    expect(chosenOf(course)).toBe('5\u00a0km')
    expect(chosenOf(plan)).toBe('42,2\u00a0km')
  }, SLOW)

  it('forgets what a member chose in both boxes once he is gone from the page', async () => {
    const user = setupUser()

    function Leaves() {
      const { signOut } = useSession()

      return (
        <button type="button" onClick={signOut}>
          leaves
        </button>
      )
    }

    renderWithI18n(
      <SessionProvider initialMemberNumber={MEMBER}>
        <Leaves />
        <MemoryRouter>
          <RacesAhead event={anEvent()} races={RACES} today={BEFORE} going={null}>
            <p />
          </RacesAhead>
        </MemoryRouter>
      </SessionProvider>,
    )
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })
    await user.click(choose('Maraton'))
    await user.click(planned('Pet'))
    expect([chosenOf(course), chosenOf(plan)]).toEqual(['42,2\u00a0km', '5\u00a0km'])

    await user.click(screen.getByRole('button', { name: 'leaves' }))

    expect([chosenOf(course), chosenOf(plan)]).toEqual(['21,1\u00a0km', '21,1\u00a0km'])
  }, SLOW)

  it('keeps what was chosen before the server said who reads, however late it says it', async () => {
    const user = setupUser()
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })
    const stop = serverThat((path) =>
      path === '/api/me'
        ? until.then(() =>
            Response.json({ role: 'competitor', account: 7, member: { memberNumber: MEMBER, feeStands: true } }),
          )
        : null,
    ).stop

    function Who() {
      return <output>{useSession().memberNumber}</output>
    }

    try {
      renderWithI18n(
        <RoleProvider>
          <SessionProvider>
            <AsksTheServerWhoIAm />
            <Who />
            <MemoryRouter>
              <RacesAhead event={anEvent()} races={RACES} today={BEFORE} going={null}>
                <p />
              </RacesAhead>
            </MemoryRouter>
          </SessionProvider>
        </RoleProvider>,
      )
      await screen.findByRole('region', { name: 'Staza' })
      await user.click(choose('Maraton'))
      await user.click(planned('Pet'))

      release()
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(MEMBER))

      expect([chosenOf(course), chosenOf(plan)]).toEqual(['42,2\u00a0km', '5\u00a0km'])
    } finally {
      stop()
    }
  }, SLOW)

  it('keeps the course and the time of a dragged circle when what opens the page changes under him', async () => {
    const user = setupUser()

    withASwitch()
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    fireEvent.change(slider(), { target: { value: slider().max } })
    const dragged = plan().querySelector('.event-plan__out > b')?.textContent

    await user.click(later())

    expect(chosenOf(course)).toBe('5\u00a0km')
    expect(chosenOf(plan)).toBe('21,1\u00a0km')
    expect(plan().querySelector('.event-plan__out > b')?.textContent).toBe(dragged)
  }, SLOW)

  it.each<[string, Going['state'], boolean]>([
    ['is on its way', { status: 'loading' }, true],
    ['cannot be read', { status: 'error', error: new Error('no'), reading: false, readAgain: () => undefined }, false],
    ['has arrived', { status: 'ready', data: [[], []] }, false],
  ])('does not show a member the two boxes while who is going %s', async (_, state, waits) => {
    renderWithI18n(
      <SessionProvider initialMemberNumber={MEMBER}>
        <MemoryRouter>
          <RacesAhead
            event={anEvent()}
            races={RACES}
            today={BEFORE}
            going={{ state, changed: () => undefined }}
          >
            <p />
          </RacesAhead>
        </MemoryRouter>
      </SessionProvider>,
    )
    const box = await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    /* The results a plan is worked out from are asked for here too, and are on their way for a moment. */
    await waitFor(() => expect(box.parentElement?.classList.contains('event-page__pair--waiting')).toBe(waits))
    /* The sheet hides the two by these names (`eventPageStyle.test.ts`). */
    expect(box).toHaveClass('event-plan')
    expect(screen.getByRole('region', { name: 'Staza' })).toHaveClass('event-course')
    expect(screen.getByRole('region', { name: 'Staza' }).parentElement).toBe(box.parentElement)
  }, SLOW)

  it("stands under the reader's own circle, his picture or his initials, and never „Ti”", async () => {
    await openEvent({ races: RACES, as: 'competitor', member: '000007', today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    const circle = must(plan().querySelector('.event-plan__me'), 'the circle')

    await waitFor(() => expect(circle.querySelector('svg')).toBeNull())
    expect(circle).toHaveTextContent('SV')
    expect(circle.textContent).not.toMatch(/ti/i)
  }, SLOW)

  it('is a person with no name for a visitor', async () => {
    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bodova očekuješ?' })

    expect(plan().querySelector('.event-plan__me svg')).not.toBeNull()
    expect(plan().querySelector('.event-plan__me')?.textContent).toBe('')
  }, SLOW)

  it('is not asked of an event the league does not score, whose course is told all the same and set against nothing', async () => {
    await openEvent({
      event: anEvent({ kind: 'unscored' }),
      races: RACES.filter((one) => one.id === 2 || one.eventId === 9),
      today: BEFORE,
    })
    await screen.findByRole('region', { name: 'Staza' })

    expect(words()).toMatch(/^Uspon je 105 m/)
    expect(within(course()).queryByRole('img')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Koliko bodova očekuješ?' })).toBeNull()
  }, SLOW)
})
