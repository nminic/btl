import { act, fireEvent, configure, getConfig, screen, within } from '@testing-library/react'
import sr from '../../i18n/sr.json'
import { anEvent, openEvent } from '../../test/anEventPage'
import { must } from '../../test/at'
import { sayYes } from '../../test/deleteSheet'
import { everyLane, findTheLanes, noLanes, theLanes } from '../../test/lanes'
import { aRace, aResult } from '../../test/raceHistory'
import { serverThat } from '../../test/serverAnswers'
import { HOW_LONG_THE_DOOR_WAITS } from '../../session/useTheServersSession'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'

/* Every wait is half of the case's own clock, so that one which never comes fails on what it asked for and not on the
   clock of the case (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

it('gives a wait half of the clock of a case', () => {
  expect(getConfig().asyncUtilTimeout).toBe(SLOW / 2)
})

/**
 * THE DAY OF THE EVENT IS OVER ONCE A RUN OF ITS LAST DAY IS IN (owner, 26.12.2026, over the page of a race read on its
 * day with two columns „2026" in the club: „Meni uneto vreme, a ovde vidi šta stoji!!!! Dve 2026. Čim mi je uneto vreme to
 * znači da se događaj završio!"), and a member whose run is in is not also one who is going.
 *
 * The postavka is the one of his picture: the same race in 2023, 2024 and 2025, today the day of the fourth running, he
 * with a result on it and an announcement, and another member who is going and has none.
 */
const TODAY = '2026-12-26'
const ME = '000007'
const OTHER = '000002'

const earlier = [2023, 2024, 2025].map((year, at) =>
  anEvent({ id: at + 1, slug: `resolution-${String(year)}`, date: `${String(year)}-12-26`, copiedFrom: at === 0 ? null : at }),
)
const today = anEvent({ id: 4, slug: 'resolution-2026', name: 'Resolution Run', date: TODAY, copiedFrom: 3 })

const earlierRaces = earlier.map((event) => aRace(event.id * 10, event, { name: `Trka ${String(event.id)}` }))
const earlierRuns = earlier.map((event, at) => aResult(100 + at, must(earlierRaces[at], 'a race'), event, ME))

/* The race of today, and the two of a weekend that begins today. */
const theRace = aRace(40, today, { name: 'Desetka' })
const tomorrows = aRace(41, today, { name: 'Sutrašnji polumaraton', date: '2026-12-27' })
const mineToday = aResult(400, theRace, today, ME)

const going = (raceId: number, memberNumber: string, resultEntered = false) => ({ raceId, memberNumber, resultEntered })

const open = (more: Partial<Parameters<typeof openEvent>[0]> = {}) =>
  openEvent({
    event: today,
    events: earlier,
    races: [...earlierRaces, theRace],
    results: [...earlierRuns, mineToday],
    going: [going(theRace.id, ME, true), going(theRace.id, OTHER)],
    as: 'competitor',
    member: ME,
    today: TODAY,
    ...more,
  })

const head = () => must(screen.getByRole('heading', { level: 1 }).closest('header'), 'the head')
const figure = () => head().querySelector('.event-count')?.textContent ?? null
const club = () => screen.findByRole('table', { name: 'Klub lojalnosti' })
/** What each column is called: the year alone, also where the year leads to that running. */
const columns = async () =>
  within(await club())
    .getAllByRole('columnheader')
    .map((one) => one.getAttribute('aria-label') ?? one.querySelector('.visually-hidden')?.textContent)
const cellsOf = async (name: RegExp) =>
  [...must(within(await club()).getByRole('rowheader', { name }).closest('tr'), 'a row').querySelectorAll('td')].map(
    (one) => one.querySelector('.visually-hidden')?.textContent ?? '',
  )

describe('the day of the race once a result is in', () => {
  it('is the page after the race: one column of this year, and nobody said to be going', async () => {
    await open()

    expect(await screen.findByRole('heading', { name: sr.event.after.day.title })).toBeInTheDocument()
    expect(figure()).toBe('1 naš član je trčao')
    expect(await columns()).toEqual(['Član', '2023', '2024', '2025', '2026'])
    expect(await cellsOf(/Ime000007/)).toEqual(Array(4).fill('Polumaraton, 1:40:00'))
    expect(screen.queryByText(sr.event.after.club.going)).toBeNull()
    expect(screen.queryByText(sr.event.head.today)).toBeNull()
    expect(noLanes()).toBe(true)
    expect(screen.queryByRole('button', { name: /^Idem na trku/ })).toBeNull()
    expect(screen.getByRole('link', { name: sr.event.addComment })).toBeInTheDocument()
  }, SLOW)

  it.each([
    ['nobody has a result yet', earlierRuns],
    ['the only run of the day is on another event', [...earlierRuns, { ...mineToday, raceId: 10, eventSlug: 'resolution-2023' }]],
  ])('stays the page of the day where %s', async (_what, results) => {
    await open({ results, going: [going(theRace.id, OTHER)] })

    await club()
    expect(figure()).toBe(`${sr.event.head.today} ${sr.event.head.raceDay}`)
    expect(await columns()).toEqual(['Član', '2023', '2024', '2025', '2026'])
    expect(await findTheLanes()).toHaveAccessibleName(sr.event.lanes.atTheStartToday)
  }, SLOW)

  it("is over on anybody's run, not only the reader's", async () => {
    await open({ results: [...earlierRuns, aResult(401, theRace, today, OTHER)], going: [] })

    expect(await screen.findByText('naš član je trčao')).toBeInTheDocument()
    expect(figure()).toBe('1 naš član je trčao')
    expect(noLanes()).toBe(true)
  }, SLOW)

  it('is over for an event the league does not score as well', async () => {
    const unscored = { ...today, kind: 'unscored' as const }

    await open({
      event: unscored,
      results: earlierRuns,
      unscoredResults: [{ ...mineToday, points: 0 }],
      going: [],
    })

    expect(await screen.findByRole('heading', { name: sr.event.after.day.title })).toBeInTheDocument()
    expect(figure()).toBe('1 naš član je učestvovao')
  }, SLOW)

  it('is not drawn as one page and then the other: only the head stands, held, until the results are in', async () => {
    let answer = (): void => undefined
    const until = new Promise<void>((done) => {
      answer = done
    })

    await open({ held: { path: '/api/results', until } })

    /* The events and the races have arrived by now, and the page still waits for the runs: the name and the whole date
       stand, the figure only keeps its place, and nothing of either page is under them. */
    await act(() => new Promise((done) => setTimeout(done, 50)))
    expect(screen.getByText(sr.data.loading)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: today.name })).toBeInTheDocument()
    expect(head().querySelector('.event-leaf--awaited')).toBeNull()
    expect(head().querySelector('.event-leaf')).toHaveTextContent('26')
    expect(head()).toHaveClass('event-head--held')
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull()

    await act(async () => {
      answer()
      await until
    })
    expect(await screen.findByRole('heading', { name: sr.event.after.day.title })).toBeInTheDocument()
  }, SLOW)

  it.each([
    ['the day before', '2026-12-25'],
    ['the day after', '2026-12-27'],
  ])('waits for no results on %s', async (_what, on) => {
    await open({ today: on, held: { path: '/api/results', until: new Promise<void>(() => undefined) } })

    expect(await screen.findByRole('heading', { level: 1, name: today.name })).toBeInTheDocument()
  }, SLOW)

  it('waits for no results on the day of a training, which has none to wait for', async () => {
    const training = { ...today, kind: 'training' as const }

    await open({ event: training, held: { path: '/api/results', until: new Promise<void>(() => undefined) } })

    expect(await screen.findByRole('heading', { level: 1, name: today.name })).toBeInTheDocument()
  }, SLOW)

  it('is the page of the day where the results cannot be read, and says so', async () => {
    await open({ failing: '/api/results' })

    expect(await findTheLanes()).toHaveAccessibleName(sr.event.lanes.atTheStartToday)
    expect(await screen.findByRole('alert')).toHaveTextContent(sr.data.error)
  }, SLOW)

  it('goes back to the page of the day when the only run of it is deleted, and says that it was', async () => {
    const user = setupUser()

    await open()
    const day = await screen.findByRole('region', { name: sr.event.after.day.title })
    const sent: string[] = []
    const server = serverThat((path, init) =>
      init?.method === 'DELETE' ? (sent.push(path), new Response(null, { status: 204 })) : null,
    )

    await user.click(within(day).getByRole('button', { name: /^Obriši:/ }))
    await sayYes(user, sr.results.deleteAsk)

    expect(await screen.findByText(sr.results.deleted)).toBeVisible()
    expect(sent).toEqual(['/api/results/400'])
    expect(await findTheLanes()).toHaveAccessibleName(sr.event.lanes.atTheStartToday)
    server.stop()
  }, SLOW)
})

describe('a weekend whose first day is today, with a result of that day in', () => {
  const weekend = {
    races: [...earlierRaces, theRace, tomorrows],
    going: [going(theRace.id, ME, true), going(theRace.id, OTHER), going(tomorrows.id, ME), going(tomorrows.id, OTHER)],
  }

  it('is still the page of the event, with one column of this year: a dot for who ran and a circle for who is going', async () => {
    await open({ ...weekend, results: [...earlierRuns, mineToday, aResult(402, theRace, today, '000032')] })

    expect(await findTheLanes()).toHaveAccessibleName(sr.event.lanes.atTheStartToday)
    expect(await columns()).toEqual(['Član', '2023', '2024', '2025', '2026'])
    expect(await cellsOf(/Ime000007/)).toEqual(Array(4).fill('Polumaraton, 1:40:00'))
    expect(await cellsOf(/Ime000032/)).toEqual(['', '', '', 'Polumaraton, 1:40:00'])
  }, SLOW)

  it('draws the circle in that column for who is going and has no run on it', async () => {
    await open({
      ...weekend,
      results: [...earlierRuns, aResult(403, must(earlierRaces[0], 'a race'), must(earlier[0], 'an event'), OTHER), mineToday],
    })

    expect(await columns()).toEqual(['Član', '2023', '2024', '2025', '2026'])
    expect(await cellsOf(/Ime000002/)).toEqual(['Polumaraton, 1:40:00', '', '', 'ide'])
  }, SLOW)

  it('does not stand him among those going to the race he ran, and leaves him on the one he has not', async () => {
    await open(weekend)
    await findTheLanes()
    await screen.findByRole('button', { name: /^Idem na trku/ })

    const [run, ahead] = everyLane()
    const faces = (lane: HTMLElement | undefined) => within(must(lane, 'a lane')).queryAllByRole('link', { name: /./ }).map((one) => one.getAttribute('aria-label')).filter((name) => name !== null && !name.startsWith('Unesi'))

    expect(faces(run)).toHaveLength(1)
    expect(faces(ahead)).toHaveLength(2)
    expect(within(must(run, 'the run race')).queryByRole('button', { name: /^Idem na trku/ })).toBeNull()
    expect(within(must(ahead, 'the race ahead')).getByRole('button', { name: /^Idem na trku/ })).toHaveAttribute('aria-pressed', 'true')
  }, SLOW)

  it("leaves the reader his switch on a race another member has run already", async () => {
    await open({ ...weekend, going: [going(theRace.id, OTHER, true)], results: [...earlierRuns, aResult(405, theRace, today, OTHER)] })
    await findTheLanes()
    await screen.findAllByRole('button', { name: /^Idem na trku/ })

    const [run] = everyLane()

    expect(within(must(run, 'the race')).getByRole('button', { name: /^Idem na trku/ })).toHaveAttribute('aria-pressed', 'false')
  }, SLOW)

  const kept = () => {
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })

    return { until, release: () => release() }
  }

  /* Which day is the last the races say: drawn before them, Sunday would be a page that is then taken away. */
  it('draws nothing on Sunday until both the races and the results are in, the races first', async () => {
    const races = kept()
    const results = kept()

    await open({
      ...weekend,
      today: '2026-12-27',
      held: [
        { path: '/api/races', until: races.until },
        { path: '/api/results', until: results.until },
      ],
    })
    /* Only the head of it stands, and nothing of either page. */
    const onlyTheName = () => {
      expect(screen.getByRole('heading', { level: 1, name: today.name })).toBeInTheDocument()
      expect(document.querySelector('.event-head:not(.event-head--held) .event-count')).toBeNull()
      expect(document.querySelector('.event-page__stack .event-page__pair')).toBeNull()
      expect(screen.getByText(sr.data.loading)).toBeInTheDocument()
      /* Not under the sheet that covers a page, which would blur the name. */
      expect(document.querySelector('.loader')?.className).toBe('loader loader--inline')
    }

    await act(() => new Promise((done) => setTimeout(done, 50)))
    onlyTheName()

    await act(async () => {
      races.release()
      await new Promise((done) => setTimeout(done, 50))
    })
    onlyTheName()

    await act(async () => {
      results.release()
      await results.until
    })
    await club()
    expect(figure()).toBe(`${sr.event.head.today} ${sr.event.head.secondDay}`)
  }, SLOW)

  it('draws nothing on Sunday until both the races and the results are in, the results first', async () => {
    const races = kept()
    const results = kept()

    await open({
      ...weekend,
      results: [...earlierRuns, mineToday, aResult(404, tomorrows, today, OTHER)],
      today: '2026-12-27',
      held: [
        { path: '/api/races', until: races.until },
        { path: '/api/results', until: results.until },
      ],
    })

    await act(async () => {
      results.release()
      await new Promise((done) => setTimeout(done, 50))
    })
    /* The head, and a figure that only keeps its place: the runs cannot yet say whether today is over. */
    expect(document.querySelector('.event-count')?.closest('header')).toHaveClass('event-head--held')
    expect(screen.getByRole('heading', { level: 1, name: today.name })).toBeInTheDocument()
    expect(screen.getByText(sr.data.loading)).toBeInTheDocument()

    await act(async () => {
      races.release()
      await races.until
    })
    await club()
    expect(figure()).toBe('2 naša člana su trčala')
  }, SLOW)

  /* The leaf has its place from the start, so the name is not moved when the page comes, and what is written of the event
     does not wait for a read of the races that may hang. */
  it('draws the head of an earlier day at once, keeps its name, and says the words ahead of races that are late', async () => {
    const races = kept()
    const results = kept()

    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => void vi.useRealTimers())
    await open({
      ...weekend,
      today: '2026-12-28',
      event: { ...today, description: 'Trka uz reku.' },
      held: [
        { path: '/api/races', until: races.until },
        { path: '/api/results', until: results.until },
      ],
    })
    const name = await screen.findByRole('heading', { level: 1, name: today.name })

    expect(document.querySelector('.event-head .event-leaf')).not.toBeNull()
    expect(screen.queryByText('Trka uz reku.')).toBeNull()

    await act(async () => {
      results.release()
      await new Promise((done) => setTimeout(done, 50))
    })
    /* Not yet: the races that come in time are drawn over the words, which therefore do not stand there first. */
    expect(screen.queryByText('Trka uz reku.')).toBeNull()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(HOW_LONG_THE_DOOR_WAITS)
    })
    expect(screen.getByText('Trka uz reku.')).toBeInTheDocument()

    await act(async () => {
      races.release()
      await races.until
    })
    await club()
    expect(screen.getByRole('heading', { level: 1, name: today.name })).toBe(name)
    expect(screen.getAllByText('Trka uz reku.')).toHaveLength(1)
  }, SLOW)

  /* Only the first day is known until the races are in, so neither the number nor the day of the week is said. */
  it.each([
    ['an earlier weekend', '2026-12-28'],
    ['a weekend still ahead', '2026-12-25'],
  ])('keeps the place of the days of %s without naming the first alone, until the races are in', async (_what, on) => {
    const races = kept()

    await open({ ...weekend, today: on, held: [{ path: '/api/races', until: races.until }] })
    await screen.findByRole('heading', { level: 1, name: today.name })
    const leaf = () => must(head().querySelector('.event-leaf'), 'a leaf')
    const weekday = () => head().querySelector('.event-head__awaited')

    expect(leaf()).toHaveClass('event-leaf--awaited')
    expect(weekday()).toHaveTextContent('subota')
    expect(head().querySelector('.event-head__meta .visually-hidden')).toBeNull()

    await act(async () => {
      races.release()
      await races.until
    })
    await vi.waitFor(() => expect(leaf()).not.toHaveClass('event-leaf--awaited'))
    expect(leaf()).toHaveTextContent('26–27')
    expect(weekday()).toBeNull()
    expect(head().querySelector('.event-head__meta .visually-hidden')).not.toBeNull()
  }, SLOW)

  /* What the results say and what is done with them keep their place, so the name stays where it is. */
  it.each([
    ['the scored', '/api/results'],
    ['the unscored', '/api/unscored-results'],
  ])('keeps the place of the figure and of the buttons while %s results are on their way', async (_what, path) => {
    const results = kept()

    await open({ today: '2026-12-28', as: 'superadmin', held: [{ path, until: results.until }] })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await vi.waitFor(() => expect(head().querySelector('.event__actions')).not.toBeNull())

    const waited = must(head().querySelector('.event-count'), 'the room of the figure')

    expect(waited).toHaveClass('event-count--awaited')
    expect(waited).toHaveAttribute('aria-hidden', 'true')
    expect(head()).toHaveClass('event-head--awaiting')

    await act(async () => {
      results.release()
      await results.until
    })
    await vi.waitFor(() => expect(figure()).toBe('1 naš član je trčao'))
    expect(head().querySelector('.event-count--awaited')).toBeNull()
    expect(head()).not.toHaveClass('event-head--awaiting')
  }, SLOW)

  /* On the day itself the races are what say there is a second one, so the page under the head waits for them, and the
     head does not: a member stands there on a weak network (owner's day of the race). */
  it('draws the name, the town and the month on the day of the event while the races hang, and the day once they are late', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => void vi.useRealTimers())
    const races = kept()

    await open({ ...weekend, event: { ...today, description: 'Trka uz reku.' }, held: [{ path: '/api/races', until: races.until }] })
    const name = await screen.findByRole('heading', { level: 1, name: today.name })
    /* Not yet: what comes in time is drawn over the words, which therefore do not stand there first. */
    expect(screen.queryByText('Trka uz reku.')).toBeNull()
    const leaf = () => must(head().querySelector('.event-leaf'), 'a leaf')

    expect(head().querySelector('.event-head__meta b')).toHaveTextContent(today.city)
    expect(leaf().querySelector('b')).toHaveTextContent('dec 2026')
    expect(leaf()).toHaveClass('event-leaf--awaited')
    expect(head()).toHaveClass('event-head--held')
    expect(screen.getByText(sr.data.loading)).toBeInTheDocument()

    await act(() => vi.advanceTimersByTimeAsync(HOW_LONG_THE_DOOR_WAITS))
    expect(leaf()).not.toHaveClass('event-leaf--awaited')
    expect(leaf()).toHaveTextContent('26')
    expect(head()).toHaveClass('event-head--held')
    expect(screen.getByText('Trka uz reku.')).toBeInTheDocument()
    /* The circle keeps to its own place under them, and is not the sheet over the page. */
    expect(document.querySelector('.loader')?.className).toBe('loader loader--inline')
    expect(standsBefore(screen.getByText('Trka uz reku.'), screen.getByText(sr.data.loading))).toBe(true)

    await act(async () => {
      races.release()
      await races.until
    })
    await club()
    expect(screen.getByRole('heading', { level: 1, name: today.name })).toBe(name)
    expect(head()).not.toHaveClass('event-head--held')
    expect(figure()).toBe(`${sr.event.head.today} ${sr.event.head.firstDay}`)
  }, SLOW)

  it('holds nothing back for the races before the day of the event, with the results still on their way', async () => {
    const never = new Promise<void>(() => undefined)

    await open({
      today: '2026-12-25',
      held: [
        { path: '/api/races', until: never },
        { path: '/api/results', until: never },
      ],
    })

    expect(await screen.findByRole('heading', { level: 1, name: today.name })).toBeInTheDocument()
  }, SLOW)

  it.each([
    ['a run of Saturday alone leaves Sunday the page of the event', [mineToday], false],
    ['a run of Sunday ends it', [mineToday, aResult(404, tomorrows, today, OTHER)], true],
  ])('%s', async (_what, runs, over) => {
    await open({ ...weekend, results: [...earlierRuns, ...runs], today: '2026-12-27' })

    await club()
    expect(figure()).toBe(over ? '2 naša člana su trčala' : `${sr.event.head.today} ${sr.event.head.secondDay}`)
  }, SLOW)
})

/** Whether one stands before another on the page, neither holding the other. */
const standsBefore = (one: Element, other: Element): boolean =>
  !one.contains(other) && !other.contains(one) && Boolean(one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING)

/**
 * WHAT HAS COME IS NOT HELD BACK BY WHAT HAS NOT. On the day of the race the races and the words may be in while the runs
 * hang, and the reader on a weak network then has them on the screen with the circle under them. Nothing that depends on
 * the runs is said or offered with them.
 */
describe('the page while the runs hang', () => {
  const words = 'Trka uz reku.'
  const described = { ...today, description: words }
  const races = [...earlierRaces, { ...theRace, startTime: '09:00' }]
  /* Somebody who enters results for others, so both ways in are offered once the page is read. */
  const asTheAdministration = { as: 'superadmin' as const, event: described, races }

  const late = () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    onTestFinished(() => void vi.useRealTimers())
  }
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

  const kept = () => {
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })

    return { until, release: () => release() }
  }
  const letGo = (held: ReturnType<typeof kept>) =>
    act(async () => {
      held.release()
      await held.until
    })
  const offered = () => [
    ...screen.queryAllByRole('button', { name: /^Idem na trku/ }),
    ...screen.queryAllByRole('link', { name: /^Unesi rezultat/ }),
  ]

  /* On the second of two days as on the only one: it is the last of them that says whether the event is past. */
  it.each([
    ['its only day', described, races],
    ['the last of its two days', { ...described, date: '2026-12-25' }, [...races, aRace(42, today, { name: 'Petkom', date: '2026-12-25' })]],
  ])('on %s shows the races and the words once it is late, with nothing to do on them, and keeps the words where they are', async (_day, event, its) => {
    late()
    const results = kept()
    const asked: string[] = []

    await open({
      ...asTheAdministration,
      event,
      races: its,
      results: earlierRuns,
      going: [going(theRace.id, OTHER)],
      held: [{ path: '/api/results', until: results.until }],
      answering: (name) => {
        asked.push(name)

        return null
      },
    })
    await screen.findByRole('heading', { level: 1, name: today.name })

    await wait(HOW_LONG_THE_DOOR_WAITS / 2)
    expect(noLanes()).toBe(true)
    expect(screen.queryByText(words)).toBeNull()
    /* Nor just short of the bound: it is the bound of the portal and not one of this page's own. */
    await wait(HOW_LONG_THE_DOOR_WAITS * 0.4)
    expect(noLanes()).toBe(true)
    expect(screen.queryByText(words)).toBeNull()

    await wait(HOW_LONG_THE_DOOR_WAITS)
    const said = screen.getByText(words)
    const lanes = await findTheLanes()
    const circle = screen.getByText(sr.data.loading)

    /* Titled as the page of the day is with no run in, so nothing under the title moves when that is the one drawn. */
    expect(lanes).toHaveAccessibleName(sr.event.lanes.atTheStartToday)
    expect(lanes).toHaveTextContent('Desetka')
    expect(lanes).toHaveTextContent('9:00')
    expect(offered()).toEqual([])
    /* Not an empty row where the ways in will stand either. */
    expect(lanes.querySelector('.event-lane__act')).toBeNull()
    expect(screen.queryByText(sr.event.noResults)).toBeNull()
    expect(standsBefore(said, lanes)).toBe(true)
    expect(standsBefore(lanes, circle)).toBe(true)
    /* Who is going is the page of the day's, and is asked for by that page alone. */
    expect(asked).not.toContain('/api/attendance')

    await letGo(results)
    await vi.waitFor(() => expect(offered().length).toBeGreaterThan(1))
    expect(asked).toContain('/api/attendance')
    expect(theLanes()).toHaveAccessibleName(sr.event.lanes.atTheStartToday)
    expect(screen.getByText(words)).toBe(said)
  }, SLOW)

  it('takes none of them back when a result turns the day into the page after the race, with more still to be read', async () => {
    late()
    const results = kept()

    await open({
      ...asTheAdministration,
      /* The members are one more read of the page after the race, and the harness holds only what it answers. */
      competitors: [],
      held: [
        { path: '/api/results', until: results.until },
        { path: '/api/competitors', until: new Promise<void>(() => undefined) },
      ],
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS)
    expect(screen.getByText(words)).toBeInTheDocument()

    await letGo(results)
    await vi.waitFor(() => expect(figure()).toBe('1 naš član je trčao'))
    expect(screen.getByText(words)).toBeInTheDocument()
    expect(theLanes()).toHaveAccessibleName(sr.event.races)
    expect(offered()).toEqual([])
    expect(screen.getByText('Učitavanje: Rezultati članova')).toBeInTheDocument()
  }, SLOW)

  it('says the words and draws one circle where the races hang as well', async () => {
    late()
    const never = new Promise<void>(() => undefined)

    await open({
      event: described,
      held: [
        { path: '/api/races', until: never },
        { path: '/api/results', until: never },
      ],
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS)

    expect(screen.getByText(words)).toBeInTheDocument()
    expect(noLanes()).toBe(true)
    expect(document.querySelectorAll('.loader')).toHaveLength(1)
  }, SLOW)

  /* The days after: the words stand under the boxes of the page once it is read, so they are not drawn under the circle
     first and pushed down. */
  it('after the day holds the words until the page is read, and once late stands them over the circle', async () => {
    late()
    const results = kept()

    await open({ today: '2026-12-28', event: described, held: [{ path: '/api/results', until: results.until }] })
    await screen.findByRole('heading', { level: 1, name: today.name })

    await wait(HOW_LONG_THE_DOOR_WAITS / 2)
    expect(screen.getByText('Učitavanje: Rezultati članova')).toBeInTheDocument()
    expect(screen.queryByText(words)).toBeNull()
    expect(noLanes()).toBe(true)

    await wait(HOW_LONG_THE_DOOR_WAITS)
    const circle = screen.getByText('Učitavanje: Rezultati članova')

    expect(standsBefore(screen.getByText(words), await findTheLanes())).toBe(true)
    expect(standsBefore(theLanes(), circle)).toBe(true)

    await letGo(results)
    const total = await screen.findByRole('heading', { name: sr.event.after.day.title })

    expect(noLanes()).toBe(true)
    expect(screen.getAllByText(words)).toHaveLength(1)
    expect(standsBefore(total, screen.getByText(words))).toBe(true)
  }, SLOW)

  /* What Chrome does to the page as the words with the keyboard in them are moved: here it is at 300 until the circle goes. */
  it.each([
    ['puts a reader in the words back where he was on the page', true, [[0, 300]]],
    ['leaves the page to a reader who is not in them', false, []],
  ])('%s when they move under what came', async (_what, inTheWords, scrolled) => {
    late()
    const results = kept()

    await open({
      today: '2026-12-28',
      event: { ...described, description: '[Prijave](https://primer.rs/prijave)' },
      held: [{ path: '/api/results', until: results.until }],
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS)
    const circle = screen.getByText('Učitavanje: Rezultati članova')
    const link = screen.getByRole('link', { name: /^Prijave/ })

    /* The reader who is not in the words has the keyboard all the same, elsewhere on the page. */
    act(() => (inTheWords ? link : screen.getByRole('main')).focus())

    const stands = vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => (circle.isConnected ? 300 : 0))

    onTestFinished(() => stands.mockRestore())
    vi.mocked(window.scrollTo).mockClear()
    await letGo(results)
    await screen.findByRole('heading', { name: sr.event.after.day.title })
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual(scrolled)
    expect(document.activeElement === link).toBe(inTheWords)
  }, SLOW)

  /* Said first and asked again, the words stay under what is read: what comes is drawn over them, and Chrome keeps the
     reader on the words as the page grows. To put him back where he was on the page would take him off them. */
  it('leaves the scroll to Chrome when what came is drawn over words that did not change places', async () => {
    late()
    const failing = asked('/api/results')

    await open({
      today: '2026-12-28',
      event: { ...described, description: '[Prijave](https://primer.rs/prijave)' },
      competitors: [],
      answering: (name) => failing.answering(name),
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS / 10)
    await failing.fails()
    await screen.findByRole('button', { name: /^Pokušaj ponovo/ })
    await askAgain()
    const reading = must(document.querySelector('.event-page__stack > .unreadable'), 'what is read')
    const link = screen.getByRole('link', { name: /^Prijave/ })
    act(() => link.focus())
    const stands = vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => (reading.isConnected ? 300 : 900))

    onTestFinished(() => stands.mockRestore())
    vi.mocked(window.scrollTo).mockClear()
    await failing.comes(earlierRuns)
    await vi.waitFor(() => expect(reading).not.toBeInTheDocument())
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([])
    expect(document.activeElement).toBe(link)
  }, SLOW)

  /* Over what was read and then over the page of the day: what is read is what moves, past words that stay, and Chrome
     keeps the reader on them as what stood over them goes. */
  it('leaves the scroll to Chrome when what is read is moved past the words to stand under them', async () => {
    late()
    const members = asked('/api/competitors')
    const results = kept()

    await open({
      event: { ...described, description: '[Prijave](https://primer.rs/prijave)' },
      competitors: [],
      /* No run of today among them, so what comes is the page of the day. */
      results: earlierRuns,
      held: { path: '/api/results', until: results.until },
      answering: (name) => members.answering(name),
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS / 10)
    await members.fails()
    const reading = must(document.querySelector('.event-page__stack > .unreadable'), 'what is read')
    const link = screen.getByRole('link', { name: /^Prijave/ })
    expect(standsBefore(reading, link)).toBe(true)
    act(() => link.focus())
    const stands = vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => (reading.isConnected ? 300 : 0))

    onTestFinished(() => stands.mockRestore())
    vi.mocked(window.scrollTo).mockClear()
    await letGo(results)
    await vi.waitFor(() => expect(head()).not.toHaveClass('event-head--held'))
    /* The page of the day, on which the words stand first: they did change places. */
    expect(standsBefore(screen.getByText('Prijave'), theLanes())).toBe(true)
    expect(reading).not.toBeInTheDocument()
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([])
    expect(document.activeElement).toBe(link)
  }, SLOW)

  /* The page of the day is drawn when the runs cannot be read. Where the other list of runs is still on its way, asking
     again for the one that failed leaves the runs unread, and the page is one that is waited for once more. The words
     stood over what is read on the page of the day, and stay there, whether or not a failure was said under them before. */
  it.each([
    ['after a failure said over the words', true],
    ['straight from the page of the day', false],
  ])('keeps the words over what is read when the page of the day is waited for again, %s', async (_how, saidFirst) => {
    late()
    const members = asked('/api/competitors')
    const results = asked('/api/results')

    await open({
      event: described,
      competitors: [],
      held: { path: '/api/unscored-results', until: new Promise<void>(() => undefined) },
      answering: (name) => (saidFirst ? members.answering(name) : null) ?? results.answering(name),
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS / 10)

    if (saidFirst) {
      await members.fails()
      expect(standsBefore(await screen.findByRole('button', { name: /^Pokušaj ponovo/ }), screen.getByText(words))).toBe(true)
    }

    await results.fails()
    await vi.waitFor(() => expect(head()).not.toHaveClass('event-head--held'))
    /* The table under the page asks for the runs itself once it is drawn, and is told the same. */
    await results.fails()
    await askAgain()
    await results.comes(earlierRuns)

    await vi.waitFor(() => expect(head()).toHaveClass('event-head--held'))
    const reading = must(document.querySelector<HTMLElement>('.event-page__stack > .loader, .event-page__stack > .unreadable'), 'what is read')
    expect(standsBefore(screen.getByText(words), reading)).toBe(true)
  }, SLOW)

  /* What the races are is said with the words once they are in. Until then there is one thing being read and it is said
     once: the lanes are not drawn to say a second time that the races could not be read, or are on their way. */
  it('draws no lanes to say again that the races could not be read or are on their way', async () => {
    late()
    const failing = asked('/api/races')

    await open({
      today: '2026-12-28',
      event: described,
      answering: (name) => failing.answering(name),
      held: { path: '/api/results', until: new Promise<void>(() => undefined) },
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS / 10)
    await failing.fails()
    await screen.findByRole('button', { name: /^Pokušaj ponovo/ })
    const said = () => document.querySelectorAll('.event-page__stack .loader, .event-page__stack .unreadable')

    expect(screen.getByText(words)).toBeInTheDocument()
    expect(said()).toHaveLength(1)
    await askAgain()
    expect(said()).toHaveLength(1)
  }, SLOW)

  it('after the day draws the words with the page where it is read in time', async () => {
    late()
    const results = kept()

    await open({ today: '2026-12-28', event: described, held: [{ path: '/api/results', until: results.until }] })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS / 2)
    expect(screen.queryByText(words)).toBeNull()

    await letGo(results)
    expect(await screen.findByRole('heading', { name: sr.event.after.day.title })).toBeInTheDocument()
    expect(screen.getByText(words)).toBeInTheDocument()
  }, SLOW)

  /** An address whose every asking waits until the case says how it ends. */
  const asked = (address: string) => {
    const waiting: ((response: Response) => void)[] = []
    const end = (response: () => Response) => () =>
      act(async () => {
        waiting.splice(0).forEach((answer) => answer(response()))
        await vi.advanceTimersByTimeAsync(0)
      })

    return {
      answering: (name: string) => (name === address ? new Promise<Response>((answer) => waiting.push(answer)) : null),
      fails: end(() => new Response(null, { status: 500 })),
      comes: (body: unknown) => end(() => Response.json(body))(),
      out: () => waiting.length,
    }
  }
  const askAgain = () =>
    act(async () => {
      fireEvent.click(must(screen.getAllByRole('button', { name: /^Pokušaj ponovo/ })[0], 'the button that asks again'))
      await vi.advanceTimersByTimeAsync(0)
    })
  /* The sentence and its button go when what failed has come, and the keyboard is then where what came begins. */
  it.each([
    ['after the day', '2026-12-28', '/api/results', earlierRuns, 'Rezultati članova'],
    ['on the day of the race, on a page that waits for the runs', today.date, '/api/races', earlierRuns, today.name],
  ])('%s says a failure first and does not leave the keyboard on nothing when asking again works', async (_when, day, address, runs, heard) => {
    late()
    const failing = asked(address)
    const held = kept()

    await open({
      today: day,
      event: described,
      competitors: [],
      results: runs,
      answering: (name) => failing.answering(name),
      held: { path: address === '/api/races' ? '/api/results' : '/api/unscored-results', until: held.until },
    })
    await screen.findByRole('heading', { level: 1, name: today.name })
    await wait(HOW_LONG_THE_DOOR_WAITS / 10)
    await failing.fails()
    const button = await screen.findByRole('button', { name: /^Pokušaj ponovo/ })

    expect(standsBefore(button, screen.getByText(words))).toBe(true)
    act(() => button.focus())
    await askAgain()
    await failing.comes(address === '/api/races' ? [...earlierRaces, theRace] : runs)
    await letGo(held)
    await vi.waitFor(() => expect(head()).not.toHaveClass('event-head--held'))
    await vi.waitFor(() => expect(button).not.toBeInTheDocument())
    await vi.waitFor(() => expect(document.activeElement).not.toBe(document.body))
    expect(document.activeElement).toHaveClass('visually-hidden')
    /* What is heard there. On the day the results are not read at that place, so it is not their name. */
    expect(document.activeElement).toHaveTextContent(heard)
  }, SLOW)

  it('begins with nothing drawn on another event, whatever was drawn of this one', async () => {
    late()
    const past = must(earlier[2], 'an event')
    let goTo = (_address: string): unknown => undefined

    await open({
      opened: ({ router }) => {
        goTo = (address) => router.navigate(address)
      },
      results: earlierRuns,
      events: earlier.map((one) => ({ ...one, description: 'Reči o ranijoj trci.' })),
      answering: (name) => (name === `/api/events/${past.slug}/editions` ? new Promise<Response>(() => undefined) : null),
    })
    await club()
    await act(async () => void (await goTo(`/sr/kalendar/${past.slug}`)))
    await wait(HOW_LONG_THE_DOOR_WAITS / 2)
    expect(screen.getByText('Učitavanje: Rezultati članova')).toBeInTheDocument()
    expect(screen.queryByText('Reči o ranijoj trci.')).toBeNull()
    expect(noLanes()).toBe(true)

    await wait(HOW_LONG_THE_DOOR_WAITS)
    expect(screen.getByText('Reči o ranijoj trci.')).toBeInTheDocument()
  }, SLOW)
})
