import { act, configure, getConfig, screen, within } from '@testing-library/react'
import type { BtlEvent, Race, Result } from '../../data/types'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { anEvent, openEvent } from '../../test/anEventPage'
import { aRace } from '../../test/aRace'
import { HOW_LONG_THE_DOOR_WAITS } from '../../session/useTheServersSession'
import { SLOW } from '../../test/slow'

/* Every wait is half of the case's own clock, so that one which never comes fails on what it asked for and not on the
   clock of the case (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

it('gives a wait half of the clock of a case', () => {
  expect(getConfig().asyncUtilTimeout).toBe(SLOW / 2)
})

/**
 * THE HEAD OF AN EVENT in its three moments (owner, 26.12.2026): the leaf, the town with the country and the day of the
 * week, the organiser's page, and the one figure of the moment.
 */
const head = () => must(screen.getByRole('heading', { level: 1 }).closest('header'), 'the head')
const figure = () => head().querySelector('.event-count')?.textContent ?? null
const leaf = () => [...must(head().querySelector('.event-leaf'), 'a leaf').children].map((one) => one.textContent)
const line = () => must(head().querySelector('.event-head__meta'), 'the line').textContent

const on = (...dates: string[]): Race[] => dates.map((date, at) => aRace({ id: at + 1, name: `Trka ${String(at)}`, date }))

function run(id: number, over: Partial<Result>): Result {
  return {
    id,
    memberNumber: '000007',
    raceId: 1,
    raceName: 'Trka 0',
    eventName: 'Naša trka',
    eventSlug: 'nasa-trka-2027',
    date: '2027-04-18',
    distanceKm: 21.1,
    ascentM: 0,
    descentM: 0,
    seconds: 6000,
    points: 10,
    category: 'half',
    inItsSeason: true,
    inItsStanding: true,
    runner: { firstName: 'Ana', lastName: 'Primer', gender: 'F', ageBand: '40-54', beginner: false },
    ...over,
  }
}

describe('the head of an event', () => {
  it('says where it is and on which day of the week, with the date on the leaf and in words for whoever hears it', async () => {
    await openEvent({ races: on('2027-04-18'), today: '2027-01-01' })

    expect(leaf()).toEqual(['apr 2027', '18'])
    expect(head().querySelector('.event-leaf')).toHaveAttribute('aria-hidden', 'true')
    expect(line()).toBe('Beograd, Srbija · 18. aprila 2027., nedelja')
    expect(within(head()).queryByRole('link', { name: sr.event.organiserPage })).toBeNull()
  }, SLOW)

  it('stands on the day of the event itself while its races cannot be read, which their own box says', async () => {
    await openEvent({
      event: anEvent({ date: '2027-04-18' }),
      races: on('2027-04-17', '2027-04-18'),
      failing: '/api/races',
      today: '2027-01-01',
    })

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(leaf()).toEqual(['apr 2027', '18'])
    expect(figure()).toBe('107 dana do starta')
    expect(screen.queryByRole('region', { name: 'Staza' })).toBeNull()
  }, SLOW)

  it("leads to the organiser's page in a window of its own, in his words and not his address", async () => {
    await openEvent({
      event: anEvent({ link: 'https://primer.rs/trka' }),
      races: on('2027-04-18'),
      today: '2027-01-01',
    })

    const link = within(head()).getByRole('link', { name: sr.event.organiserPage })

    expect(link).toHaveAttribute('href', 'https://primer.rs/trka')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noreferrer noopener')
    expect(line()).not.toContain('primer.rs')
  }, SLOW)

  it.each<[string, string[], string[], string]>([
    ['two days', ['2027-04-18', '2027-04-17'], ['apr 2027', '17–18'], '17. aprila 2027. i 18. aprila 2027., subota i nedelja'],
    [
      'three days',
      ['2027-04-16', '2027-04-18', '2027-04-17'],
      ['apr 2027', '16–18'],
      'od 16. aprila 2027. do 18. aprila 2027., petak – nedelja',
    ],
    ['a turn of the month', ['2027-04-30', '2027-05-01'], ['apr 2027', '30–1'], '30. aprila 2027. i 1. maja 2027., petak i subota'],
  ])('says all of them for %s, off the races and not off the event', async (_what, dates, days, said) => {
    await openEvent({ races: on(...dates), today: '2027-01-01' })

    /* The dates of the races are read after the event is, so the head is asked until it says them. */
    await screen.findByText(days[1] ?? '')
    expect(leaf()).toEqual(days)
    expect(line()).toBe(`Beograd, Srbija · ${said}`)
  }, SLOW)
})

describe('the figure of the head', () => {
  it.each<[string, BtlEvent['kind'], string]>([
    ['2027-04-17', 'race', '1 dan do starta'],
    ['2027-04-16', 'race', '2 dana do starta'],
    ['2027-03-28', 'unscored', '21 dan do starta'],
    ['2027-04-17', 'training', '1 dan do treninga'],
    ['2027-04-13', 'training', '5 dana do treninga'],
    ['2027-04-17', 'gathering', '1 dan do skupa'],
    ['2027-04-18', 'race', 'Danas je dan trke'],
    ['2027-04-18', 'training', 'Danas je trening'],
    ['2027-04-18', 'gathering', 'Danas je skup'],
  ])('on %s of a %s of 18 April says „%s"', async (today, kind, said) => {
    await openEvent({
      event: anEvent({ kind }),
      races: kind === 'race' || kind === 'unscored' ? on('2027-04-18') : [],
      today,
    })

    expect(figure()).toBe(said)
  }, SLOW)

  it.each([
    [['2027-04-17', '2027-04-18'], '2027-04-16', '1 dan do starta'],
    [['2027-04-17', '2027-04-18'], '2027-04-17', 'Danas prvi dan'],
    [['2027-04-17', '2027-04-18'], '2027-04-18', 'Danas drugi dan'],
    [['2027-04-16', '2027-04-19'], '2027-04-16', 'Danas prvi dan'],
    /* A day of the weekend with no race on it is a day of it all the same. */
    [['2027-04-16', '2027-04-19'], '2027-04-18', 'Danas 3. dan'],
    [['2027-04-16', '2027-04-19'], '2027-04-19', 'Danas poslednji dan'],
  ])('of an event of %j read on %s says „%s"', async (dates, today, said) => {
    await openEvent({ races: on(...dates), today })

    await screen.findByText(must(said.split(/ (.*)/)[1], 'the words'))
    expect(figure()).toBe(said)
  }, SLOW)

  it('counts the members who ran once it has been run, each once, and nobody of another event or without a number', async () => {
    await openEvent({
      races: on('2027-04-18'),
      results: [
        run(1, {}),
        run(2, { raceId: 2 }),
        run(3, { memberNumber: '000032' }),
        run(4, { memberNumber: null, runner: null }),
        run(5, { memberNumber: '000001', eventSlug: 'druga-trka-2026' }),
      ],
      today: '2027-04-19',
    })

    await screen.findByText('naša člana su trčala')
    expect(figure()).toBe('2 naša člana su trčala')
  }, SLOW)

  it('says that they took part in an event the league does not score', async () => {
    await openEvent({
      event: anEvent({ kind: 'unscored' }),
      races: on('2027-04-18'),
      unscoredResults: [run(1, { points: 0 })],
      today: '2027-04-19',
    })

    await screen.findByText('naš član je učestvovao')
    expect(figure()).toBe('1 naš član je učestvovao')
  }, SLOW)

  it('is not there after an event nobody of ours ran, rather than a nought', async () => {
    await openEvent({
      races: on('2027-04-18'),
      results: [run(5, { eventSlug: 'druga-trka-2026' })],
      today: '2027-04-19',
    })

    await screen.findByText(sr.event.noResults)
    /* Where its room was given out before the runs were in, the room is left and nothing in it is seen or heard. */
    expect(head().querySelector('.event-count:not([aria-hidden])')).toBeNull()
  }, SLOW)
})

/** A read the case lets through when it says so. */
function kept() {
  let release = () => {}
  const until = new Promise<void>((resolve) => {
    release = resolve
  })

  return { until, release: () => release() }
}

const aMoment = () => act(() => new Promise<void>((done) => setTimeout(done, 50)))
const leafWaits = () => head().querySelector('.event-leaf--awaited') !== null

describe('the head while what it says is not all read', () => {
  const superadmin = { as: 'superadmin', member: '000001' } as const

  /* The deletion takes the races with it, so the buttons are not offered against races that are not in, whether or not
     the runs are. */
  it('keeps the buttons of an event still ahead unoffered while its races are late, though the runs are in', async () => {
    const races = kept()

    await openEvent({ races: on('2027-04-18'), today: '2027-01-01', held: { path: '/api/races', until: races.until }, ...superadmin })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()
    expect(head()).toHaveClass('event-head--awaiting')

    await act(async () => {
      races.release()
      await races.until
    })
    await aMoment()
    expect(head()).not.toHaveClass('event-head--awaiting')
  }, SLOW)

  it('says the day of a training at once, which has no races to wait for', async () => {
    await openEvent({
      event: anEvent({ kind: 'training' }),
      races: [],
      today: '2027-01-01',
      held: { path: '/api/races', until: new Promise<void>(() => undefined) },
    })
    await screen.findByRole('heading', { level: 1 })

    expect(leafWaits()).toBe(false)
    expect(head().querySelector('.event-head__awaited')).toBeNull()
  }, SLOW)

  it.each(['/api/races', '/api/results'])('once %s cannot be read before the event, says the first day and leaves no buttons behind', async (path) => {
    await openEvent({ races: on('2027-04-18'), today: '2027-01-01', failing: path, ...superadmin })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()

    expect(leafWaits()).toBe(false)
    expect(head().querySelector('.event-head__awaited')).toBeNull()
    expect(head().querySelector('.event__actions')).toBeNull()
    expect(head()).not.toHaveClass('event-head--awaiting')
    expect(head()).not.toHaveClass('event-head--refused')
  }, SLOW)

  /* After the event the name is beside a room that was given out, and the buttons leave theirs. */
  it.each(['/api/races', '/api/results'])('once %s cannot be read after the event, leaves the room of the buttons and nothing of them', async (path) => {
    await openEvent({ races: on('2027-04-18'), today: '2027-04-19', failing: path, ...superadmin })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()

    expect(head().querySelector('.event__actions')).not.toBeNull()
    expect(head()).toHaveClass('event-head--refused')
    expect(head()).not.toHaveClass('event-head--awaiting')
  }, SLOW)

  it('says the first day once the races have been late as long as the portal waits, and no dot before it until then', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => void vi.useRealTimers())
    await openEvent({
      races: on('2027-04-18', '2027-04-19'),
      today: '2027-01-01',
      held: { path: '/api/races', until: new Promise<void>(() => undefined) },
    })
    await screen.findByRole('heading', { level: 1 })

    await act(() => vi.advanceTimersByTimeAsync(HOW_LONG_THE_DOOR_WAITS / 2))
    expect(leafWaits()).toBe(true)
    /* The dot keeps its room with the day, and nothing of either is seen. */
    expect(head().querySelector('.event-head__awaited')?.textContent).toBe(' · nedelja')
    expect(line()).toBe('Beograd, Srbija · nedelja')

    await act(() => vi.advanceTimersByTimeAsync(HOW_LONG_THE_DOOR_WAITS))
    expect(leafWaits()).toBe(false)
    expect(head().querySelector('.event-head__awaited')).toBeNull()
    expect(leaf()).toEqual(['apr 2027', '18'])
    expect(line()).toBe('Beograd, Srbija · 18. aprila 2027., nedelja')
  }, SLOW)
})

describe('the room of a figure that was waited for', () => {
  const rooms = () => [...head().querySelectorAll('.event-count--room')].map((one) => one.getAttribute('data-words'))
  const ran = ['naš član je trčao', 'naša člana su trčala', 'naših članova je trčalo']

  it.each<[string, BtlEvent['kind'], string[], string, string[]]>([
    ['the day after', 'race', ['2027-04-18'], '2027-04-19', [...ran, 'drugi dan', '2. dan']],
    ['two days after', 'race', ['2027-04-18'], '2027-04-20', [...ran, 'poslednji dan', '3. dan']],
    [
      'the day after an event the league does not score',
      'unscored',
      ['2027-04-18'],
      '2027-04-19',
      ['naš član je učestvovao', 'naša člana su učestvovala', 'naših članova je učestvovalo', 'drugi dan', '2. dan'],
    ],
  ])('holds everything it may say %s, before the runs are in and after', async (_what, kind, dates, today, said) => {
    const results = kept()

    await openEvent({ event: anEvent({ kind }), races: on(...dates), today, held: { path: '/api/results', until: results.until } })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()
    expect(rooms()).toEqual(said)
    expect(head().querySelector('.event-count--awaited')).not.toBeNull()

    await act(async () => {
      results.release()
      await results.until
    })
    await aMoment()
    /* Nobody of ours ran: the room stays, with nothing in it seen or heard. */
    expect(rooms()).toEqual(said)
    expect(head().querySelector('.event-count--nobody')).toHaveAttribute('aria-hidden', 'true')
    expect(figure()).toBe(`00 ${said[2] ?? ''}`)
  }, SLOW)

  it('is given out while only the races are late, with the runs in and nobody of ours among them', async () => {
    await openEvent({ races: on('2027-04-18'), today: '2027-04-19', held: { path: '/api/races', until: new Promise<void>(() => undefined) } })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()

    expect(rooms()).toHaveLength(5)
    /* Not gone yet: while the page is waited for the figure keeps its height, so nothing under it moves when the runs
       come (a telephone gives a figure of nobody no row, `EventPage.css`). */
    expect(head().querySelector('.event-count--nobody')).toBeNull()
    /* And the room is that of the figure a past day will say, how many ran, and not of „today". */
    expect(figure()).toMatch(/^0/)
  }, SLOW)

  it('is where the figure of a later day of a weekend comes to stand', async () => {
    const results = kept()

    await openEvent({
      races: on('2027-04-17', '2027-04-18'),
      today: '2027-04-18',
      event: anEvent({ date: '2027-04-17' }),
      held: { path: '/api/results', until: results.until },
    })
    await screen.findByRole('heading', { level: 1 })
    await act(async () => {
      results.release()
      await results.until
    })
    await aMoment()

    expect(head().querySelector('.event-count-room > .event-count:not(.event-count--room)')?.textContent).toBe('Danas drugi dan')
  }, SLOW)

  /* On the day itself the page is waited for as well, and what the figure may turn out to say includes the words of a
     first day. */
  it('holds the words of the first day with those of the runs, on the day of the event', async () => {
    const races = kept()

    await openEvent({ races: on('2027-04-18'), today: '2027-04-18', held: { path: '/api/races', until: races.until } })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()
    const said = [...ran, 'je dan trke', 'prvi dan']
    expect(rooms()).toEqual(said)

    await act(async () => {
      races.release()
      await races.until
    })
    await aMoment()
    expect(rooms()).toEqual(said)
    expect(head().querySelector('.event-count-room > .event-count:not(.event-count--room)')?.textContent).toBe(
      `${sr.event.head.today} ${sr.event.head.raceDay}`,
    )
  }, SLOW)

  /* The head of that day is drawn while it is waited for, so the buttons of a read that fails leave their room there as
     after the event (`EventDetail.tsx`). */
  it.each(['/api/races', '/api/results'])('once %s cannot be read on the day of the event, leaves the room of the buttons', async (path) => {
    await openEvent({ races: on('2027-04-18'), today: '2027-04-18', failing: path, as: 'superadmin', member: '000001' })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()

    expect(head().querySelector('.event__actions')).not.toBeNull()
    expect(head()).toHaveClass('event-head--refused')
  }, SLOW)

  it.each([
    ['before the event', '2027-04-01'],
    ['on the first of its two days', '2027-04-18'],
  ])('is not given out %s, where no figure is waited for', async (_what, today) => {
    await openEvent({
      races: on('2027-04-18', '2027-04-19'),
      today,
      held: { path: '/api/results', until: new Promise<void>(() => undefined) },
    })
    await screen.findByRole('heading', { level: 1 })
    await aMoment()

    expect(head().querySelector('.event-count')).not.toBeNull()
    expect(head().querySelector('.event-count-room')).toBeNull()
  }, SLOW)
})
