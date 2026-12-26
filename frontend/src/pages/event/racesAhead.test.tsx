import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { formatPoints } from '../../i18n/format'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { SLOW } from '../../test/slow'
import { renderWithI18n } from '../../test/render'
import { setupUser } from '../../test/user'
import { useState } from 'react'
import { pointsOf } from '../../data/scoring'
import { SessionProvider } from '../../session/SessionProvider'
import { RacesAhead } from './RacesAhead'
import type { Going } from './GoingToEvent'

/**
 * „STAZA" AND „KOLIKO BI TI DONELA?" (owner, 25.12.2026, the approved draft), which speak of one course chosen in the
 * first: what each says of it, what it opens on, and the circle that is dragged.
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
const BEFORE = '2027-01-01'
const MEMBER = '000007'

const course = () => screen.getByRole('region', { name: 'Staza' })
const plan = () => screen.getByRole('region', { name: 'Koliko bi ti donela?' })
const slider = () => within(plan()).getByRole<HTMLInputElement>('slider')
const words = () => course().querySelector('.event-course__words')?.textContent
const choose = (name: string) => within(course()).getByRole('button', { name: new RegExp(name) })

describe('what stands beside the two boxes', () => {
  it.each([
    ['with them', RACES],
    ['without them, where no race has a course to speak of', RACES.filter((one) => one.kind === 'free')],
  ])('is drawn %s', (_, races) => {
    renderWithI18n(
      <SessionProvider>
        <MemoryRouter>
          <RacesAhead event={anEvent()} races={races} today={BEFORE} going={null}>
            <p>Ranija izdanja</p>
          </RacesAhead>
        </MemoryRouter>
      </SessionProvider>,
    )

    expect(screen.getByText('Ranija izdanja').parentElement).toHaveClass('event-page__pair')
    expect(screen.queryAllByRole('region', { name: 'Staza' })).toHaveLength(races === RACES ? 1 : 0)
  }, SLOW)
})

describe('the course', () => {
  it('opens on the half marathon, and both boxes follow another length when it is chosen', async () => {
    const user = setupUser()

    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })

    expect(within(course()).getAllByRole('button').map((one) => one.querySelector('[aria-hidden]')?.textContent)).toEqual([
      '42,2',
      '21,1',
      '5',
      '6 h',
    ])
    expect(choose('Polumaraton')).toHaveAttribute('aria-pressed', 'true')
    expect(course().querySelector('.event-course__what')).toHaveTextContent('21,1 km Polumaraton')
    expect(plan()).toHaveTextContent('21,1 km')

    await user.click(choose('Maraton'))

    expect(choose('Maraton')).toHaveAttribute('aria-pressed', 'true')
    expect(choose('Polumaraton')).toHaveAttribute('aria-pressed', 'false')
    expect(course().querySelector('.event-course__what')).toHaveTextContent('42,2 km Maraton')
    expect(plan()).toHaveTextContent('42,2 km')
    expect(slider()).toHaveAccessibleName(/Maraton/)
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

    await waitFor(() => expect(choose('Pet')).toHaveAttribute('aria-pressed', 'true'))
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
    /* The one length is said once: it is not repeated in the head of the plan. */
    expect(plan().querySelector('.event-page__box-head b')).toBeNull()
  }, SLOW)

  it('is gone with the plan once every race has been run, and where the only one has no measure', async () => {
    await openEvent({ races: RACES, today: '2027-04-19' })
    await screen.findByRole('region', { name: 'Trke' })
    expect(screen.queryByRole('region', { name: 'Staza' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Koliko bi ti donela?' })).toBeNull()
  }, SLOW)

  it('is not drawn where the only race has no measure', async () => {
    await openEvent({ races: RACES.filter((one) => one.id === 5), today: BEFORE })
    await screen.findByRole('region', { name: 'Na startu' })
    expect(screen.queryByRole('region', { name: 'Staza' })).toBeNull()
  }, SLOW)
})

describe('what it would bring', () => {
  const said = () => [...plan().querySelectorAll('.event-plan__out > b')].map((one) => one.textContent)
  const bringing = (seconds: number) => formatPoints(pointsOf(5, 0, 0, seconds, 'length'), 'sr')

  it('is a time on a length: to the right it is faster and brings more, by ten seconds, and it says so in words', async () => {
    await openEvent({ races: RACES.slice(0, 1), today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bi ti donela?' })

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

  it('is kilometres on a limit, by a whole one, and to the right they are more', async () => {
    await openEvent({ races: RACES.filter((one) => one.id === 4), today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bi ti donela?' })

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
      await screen.findByRole('region', { name: 'Koliko bi ti donela?' })

      expect([...plan().querySelectorAll('.event-plan__tick')].map((one) => one.textContent)).toEqual([
        '17 km',
        '48 km',
        '79 km',
      ])
    } finally {
      width.mockRestore()
    }
  }, SLOW)

  it('is by a tenth of a kilometre on a limit of an hour', async () => {
    await openEvent({ races: [aRace({ kind: 'time', distanceKm: 0, limitSeconds: 3600 })], today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bi ti donela?' })

    expect(said()[0]).toBe('9,5 km')
  }, SLOW)

  it('begins again at the middle of another course', async () => {
    const user = setupUser()

    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Staza' })
    await user.click(choose('Pet'))
    fireEvent.change(slider(), { target: { value: slider().max } })
    await user.click(choose('Maraton'))
    await user.click(choose('Pet'))

    expect(said()[0]).toBe('26:20')
  }, SLOW)

  it('keeps the course and the time of a dragged circle when what opens the page changes under him', async () => {
    /* What an answer that comes late brings: the reader is going to the five kilometres, which the page would open on. */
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
          <RacesAhead
            event={anEvent()}
            races={RACES}
            today={BEFORE}
            going={on ? onTheFive : null}
          >
            <p />
          </RacesAhead>
        </>
      )
    }

    const user = setupUser()

    renderWithI18n(
      <SessionProvider initialMemberNumber={MEMBER}>
        <MemoryRouter>
          <Changing />
        </MemoryRouter>
      </SessionProvider>,
    )
    await screen.findByRole('region', { name: 'Koliko bi ti donela?' })
    expect(choose('Polumaraton')).toHaveAttribute('aria-pressed', 'true')

    /* The control: with nothing dragged and nothing chosen the answer does move the page to the five kilometres. */
    await user.click(screen.getByRole('button', { name: 'later' }))
    expect(choose('Pet')).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'later' }))
    expect(choose('Polumaraton')).toHaveAttribute('aria-pressed', 'true')

    fireEvent.change(slider(), { target: { value: slider().max } })
    const dragged = plan().querySelector('.event-plan__out > b')?.textContent

    await user.click(screen.getByRole('button', { name: 'later' }))

    expect(choose('Polumaraton')).toHaveAttribute('aria-pressed', 'true')
    expect(plan().querySelector('.event-plan__out > b')?.textContent).toBe(dragged)
  }, SLOW)

  it("stands under the reader's own circle, his picture or his initials, and never „Ti”", async () => {
    await openEvent({ races: RACES, as: 'competitor', member: '000007', today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bi ti donela?' })

    const circle = must(plan().querySelector('.event-plan__me'), 'the circle')

    await waitFor(() => expect(circle.querySelector('svg')).toBeNull())
    expect(circle).toHaveTextContent('SV')
    expect(circle.textContent).not.toMatch(/ti/i)
  }, SLOW)

  it('is a person with no name for a visitor', async () => {
    await openEvent({ races: RACES, today: BEFORE })
    await screen.findByRole('region', { name: 'Koliko bi ti donela?' })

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
    expect(screen.queryByRole('region', { name: 'Koliko bi ti donela?' })).toBeNull()
  }, SLOW)
})
