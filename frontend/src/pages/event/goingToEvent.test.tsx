import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache, loadResource } from '../../data/client'
import { raceLabel } from '../../data/raceLabel'
import { everyLane, findTheLanes } from '../../test/lanes'
import { membersAsServed, refused, serverThat, type Asked } from '../../test/serverAnswers'
import type { Attending, BtlEvent, Competitor, Race } from '../../data/types'
import { must } from '../../test/at'
import { hisPageAsServed } from '../../test/hisPage'
import { renderAt } from '../../test/render'
import { whoTheCookieCurrentlyNames } from '../../test/setup'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { profilePath } from '../profileAddress'

/* Every wait is half of the case's own clock, so that one which never comes fails on what it asked for and not on the
   clock of the case (btl/CLAUDE.md, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

it('gives a wait half of the clock of a case', () => {
  expect(getConfig().asyncUtilTimeout).toBe(SLOW / 2)
})

/**
 * WHO IS GOING TO EACH RACE OF AN EVENT, ON THE START OF ITS LANE, AND THE SWITCH THAT SAYS SO.
 *
 * Owner, 28.11.2026 (PDL P6): „Želim da se takmicari prijavljuju ubuduće na nivou trke, a ne događaja", and the
 * same day, between offered outcomes: the switch „Idem" and who is going stand beside every race, each race its
 * own switch; and „u redu trke se pojavljuju kružići sa slikama ili inicijalima članova ko dolazi na tu trku",
 * each circle leading to the profile, all of them standing, a hidden profile never its picture. The readers are
 * those of 03.10.2026: active members and the administration. The row is a lane since 25.12.2026 (owner, „Start i
 * cilj"), and the rest of it stands.
 *
 * <p><b>THE TWO AXES THIS FILE PARTS, and the data is chosen for them.</b> `Beogradski maraton` is an event of
 * two races on two mornings, and the file has different people on the two (000001 on both, 000032 on the short
 * one, 999999 on the long one), so a list read off the EVENT rather than the race draws the same people on
 * both, and a press that named the event or the other race is a different address. `Topla Voda Trail` is the
 * busiest race of one, with five members, so „never the only one of its kind" holds for the circles.
 */

/** Somebody signed in who goes nowhere in the file. */
const ME = '000007'

/** A day before every race below, so they are ahead whatever day the suite is run on. */
const DAY = '2026-08-01'

const TWO_RACES = 'beogradski-maraton-2027'

const THE_SHORT_ONE = 125

const THE_LONG_ONE = 126

const THE_BUSIEST = 'topla-voda-trail-2027'

/** The race of an event and how its lane names it to whoever hears it. */
async function raceOf(id: number): Promise<{ race: Race; label: string }> {
  const races = await loadResource<Race[]>('races')
  const race = must(races.find((one) => one.id === id), `race ${String(id)}`)

  return { race, label: raceLabel(race, races.filter((one) => one.eventId === race.eventId), 'sr') }
}

async function eventCalled(slug: string): Promise<BtlEvent> {
  const events = await loadResource<BtlEvent[]>('events')

  return must(events.find((one) => one.slug === slug), slug)
}

/** The circles of one race as the page draws them now, as the names they are said by. */
function facesOn(label: string): string[] {
  return within(screen.getByRole('list', { name: `Na trku ${label} idu` }))
    .getAllByRole('listitem')
    .map((one) => {
      const named = one.querySelector('[aria-label]') ?? one.querySelector('.visually-hidden')

      return named?.getAttribute('aria-label') ?? named?.textContent ?? ''
    })
}

/** The switch of one race. */
function switchOf(label: string): HTMLElement {
  return screen.getByRole('button', { name: `Idem na trku ${label}` })
}

/**
 * Waits until the server has said who is reading, and a few ticks more, so that an absence asked afterwards is
 * an absence for a reader who is KNOWN.
 */
async function untilTheSessionHasAnswered(asked: Asked[]): Promise<void> {
  await waitFor(() => {
    expect(asked.some((one) => one.path === '/api/me')).toBe(true)
  })
  await act(async () => {
    for (let tick = 0; tick < 5; tick += 1) {
      await new Promise((settled) => {
        setTimeout(settled, 0)
      })
    }
  })
}

/**
 * WHAT THE SERVER KEEPS ABOUT WHO IS GOING, FOR ONE CASE, AND THE ONE ROUTE THAT WRITES IT.
 *
 * `test/setup.ts` answers `GET /api/attendance` off the disc and nothing at `/api/attendance/{race}`, so
 * without this every press would be measured as a refusal. It starts from the file and keeps every write under
 * the member the cookie names, never under anything the request carries, because `AttendanceWriteApi` reads
 * the member off the session and the key in the address is the race.
 */
let kept: Attending[] = []

let attendanceServer: { asked: Asked[]; stop: () => void } | null = null

let thePressIsAnswered: ((path: string, init: RequestInit | undefined) => Response | Promise<Response>) | null =
  null

const AN_ANNOUNCEMENT = /^\/api\/attendance\/(\d+)$/

function keep(path: string, init: RequestInit | undefined): Response {
  const raceId = Number(must(AN_ANNOUNCEMENT.exec(path), 'an announcement')[1])
  const mine = whoTheCookieCurrentlyNames()?.memberNumber ?? ''

  kept = kept.filter((one) => one.raceId !== raceId || one.memberNumber !== mine)

  if (init?.method === 'PUT') {
    kept = [...kept, { raceId, memberNumber: mine, resultEntered: false }]
  }

  return new Response(null, { status: 204 })
}

beforeEach(() => {
  thePressIsAnswered = null
  kept = JSON.parse(readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'attendance.json'), 'utf-8'))
  attendanceServer = serverThat((path, init) => {
    if (path === '/api/attendance') {
      return new Response(JSON.stringify(kept), { status: 200, headers: { 'content-type': 'application/json' } })
    }

    if (!AN_ANNOUNCEMENT.test(path)) {
      return null
    }

    return thePressIsAnswered === null ? keep(path, init) : thePressIsAnswered(path, init)
  })
})

afterEach(() => {
  attendanceServer?.stop()
  attendanceServer = null
})

/** The presses that reached the server, as the verb and the address, in order. */
function presses(): string[] {
  return (attendanceServer?.asked ?? [])
    .filter((one) => AN_ANNOUNCEMENT.test(one.path))
    .map((one) => `${one.init?.method ?? 'GET'} ${one.path}`)
}

/** How many times who is going was asked for. */
function readsOfTheList(): number {
  return (attendanceServer?.asked ?? []).filter((one) => one.path === '/api/attendance').length
}

describe('who is going to a race', () => {
  it('is not shown to a visitor at all, and nothing is asked for him', async () => {
    const event = await eventCalled(THE_BUSIEST)

    clearResourceCache('attendance')
    const asked = readsOfTheList()

    renderAt(`/sr/kalendar/${event.slug}`, 'visitor', null, undefined, DAY)

    await findTheLanes()
    expect(screen.queryByRole('list', { name: /^Na trku/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Idem na trku/ })).toBeNull()
    expect(readsOfTheList()).toBe(asked)
  })

  it('draws a circle for everybody going to the race, each leading to his profile under his name', async () => {
    const event = await eventCalled(THE_BUSIEST)
    const { race, label } = await raceOf(1292)
    const competitors = await loadResource<Competitor[]>('competitors')
    const going = kept.filter((one) => one.raceId === race.id)
    const named = going.map((one) => must(competitors.find((each) => each.memberNumber === one.memberNumber), 'a record'))

    expect(going.length).toBeGreaterThan(2)

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    const list = await screen.findByRole('list', { name: `Na trku ${label} idu` })

    for (const who of named) {
      const link = within(list).getByRole('link', { name: `${who.firstName} ${who.lastName}` })

      expect(link).toHaveAttribute('href', profilePath(who, 'sr'))
    }

    expect(within(list).getAllByRole('listitem')).toHaveLength(named.length)
    /* In the order the league lists people, by surname. */
    expect(facesOn(label)).toEqual(
      [...named]
        .sort((left, right) => left.lastName.localeCompare(right.lastName, 'sr'))
        .map((who) => `${who.firstName} ${who.lastName}`),
    )
  })

  it('draws each race of an event its own people, and not the people of the event', async () => {
    const event = await eventCalled(TWO_RACES)
    const short = await raceOf(THE_SHORT_ONE)
    const long = await raceOf(THE_LONG_ONE)

    /* The setting, asked before it is used: the two races have different people. */
    expect(kept.filter((one) => one.raceId === THE_SHORT_ONE).map((one) => one.memberNumber)).toEqual(['000001', '000032'])
    expect(kept.filter((one) => one.raceId === THE_LONG_ONE).map((one) => one.memberNumber)).toEqual(['000001', '999999'])

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    await screen.findByRole('list', { name: `Na trku ${long.label} idu` })

    expect(facesOn(long.label)).toEqual(['Vladan Đurišić'])
    expect(facesOn(short.label)).toEqual(['Vojislav Antonijević', 'Vladan Đurišić'])
  })

  it('draws nobody the server no longer names: a member whose fee has lapsed, and a number with no record', async () => {
    /* Owner, 13.09.2026: no answer names a member whose fee has lapsed, so the list of members the server
       serves does not carry him, and there is no face, no initials and no profile to draw. */
    const served = membersAsServed()

    try {
      expect(served.lapsed).toContain('000032')

      const event = await eventCalled(TWO_RACES)
      const short = await raceOf(THE_SHORT_ONE)
      const long = await raceOf(THE_LONG_ONE)

      renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

      await screen.findByRole('list', { name: `Na trku ${short.label} idu` })

      expect(facesOn(short.label)).toEqual(['Vladan Đurišić'])
      expect(facesOn(long.label)).toEqual(['Vladan Đurišić'])
    } finally {
      served.stop()
    }
  })

  it('draws the initials of a member who hides his profile and never his picture, and his picture where he hides nothing', async () => {
    /* Owner, 28.11.2026: „skriven profil nikad sliku", whoever reads. The member with a picture in the file is
       drawn twice: once as he is, so the case cannot pass on a member who has no picture at all, and once
       hidden. */
    const event = await eventCalled(TWO_RACES)
    const short = await raceOf(THE_SHORT_ONE)

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    const shown = within(await screen.findByRole('list', { name: `Na trku ${short.label} idu` })).getByRole('link', {
      name: 'Vladan Đurišić',
    })

    expect(shown.querySelector('img')).not.toBeNull()

    cleanup()
    clearResourceCache()

    const file: Competitor[] = JSON.parse(
      readFileSync(join(process.cwd(), 'src', 'test', 'mock', 'competitors.json'), 'utf-8'),
    )
    const hiding = serverThat((path) =>
      path === '/api/competitors'
        ? new Response(
            JSON.stringify(file.map((one) => (one.memberNumber === '000001' ? { ...one, profileHidden: true } : one))),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : null,
    )

    try {
      renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

      const list = await screen.findByRole('list', { name: `Na trku ${short.label} idu` })
      const hidden = within(list).getByRole('link', { name: 'Vladan Đurišić' })

      expect(hidden.querySelector('img')).toBeNull()
      expect(hidden).toHaveTextContent('VĐ')
    } finally {
      hiding.stop()
    }
  })

  it('is not offered at all on a race that has been run', async () => {
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const past = must(
      events.find((one) => one.date < '2020-01-01' && races.some((race) => race.eventId === one.id)),
      'a race long since run',
    )

    renderAt(`/sr/kalendar/${past.slug}`, 'competitor', ME)

    /* The first box of an event that is over, drawn from the read every one of them waits for. */
    await screen.findByRole('region', { name: 'Ulazak u cilj' })
    expect(screen.queryByRole('button', { name: /^Idem na trku/ })).toBeNull()
    expect(screen.queryByRole('list', { name: /^Na trku/ })).toBeNull()
  })

  it('is drawn neither the circles nor the switch to a member the session says has lapsed, and asks nothing for him', async () => {
    const event = await eventCalled(THE_BUSIEST)

    clearResourceCache('attendance')
    const asked = readsOfTheList()
    const session = hisPageAsServed({ memberNumber: ME, active: false })

    try {
      renderAt(`/sr/kalendar/${event.slug}`, 'visitor', null, undefined, DAY)

      await findTheLanes()
      await untilTheSessionHasAnswered(session.asked)

      expect(screen.queryByRole('list', { name: /^Na trku/ })).toBeNull()
      expect(screen.queryByRole('button', { name: /^Idem na trku/ })).toBeNull()
      expect(readsOfTheList()).toBe(asked)
    } finally {
      session.stop()
    }
  })

  it('is read by a moderator whose own fee has lapsed, who has no switch', async () => {
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)
    const session = hisPageAsServed({ memberNumber: ME, active: false }, 'moderator')

    try {
      renderAt(`/sr/kalendar/${event.slug}`, 'visitor', null, undefined, DAY)

      expect(await screen.findByRole('list', { name: `Na trku ${label} idu` })).toBeVisible()
      await untilTheSessionHasAnswered(session.asked)
      expect(screen.queryByRole('button', { name: /^Idem na trku/ })).toBeNull()
    } finally {
      session.stop()
    }
  })

  it('is read by the superadmin, who has no switch and is shown nothing at all where nobody is going', async () => {
    /* Owner, 28.11.2026: „Ne vidi ništa, ništa ne piše". The long race has nobody, the short one has its people,
       so the empty lane is an empty lane and not a page that drew nothing anywhere. */
    const event = await eventCalled(TWO_RACES)
    const short = await raceOf(THE_SHORT_ONE)

    kept = kept.filter((one) => one.raceId !== THE_LONG_ONE)

    renderAt(`/sr/kalendar/${event.slug}`, 'superadmin', null, undefined, DAY)

    expect(await screen.findByRole('list', { name: `Na trku ${short.label} idu` })).toBeVisible()
    expect(screen.queryByRole('button', { name: /^Idem na trku/ })).toBeNull()

    const tracks = everyLane().map((one) => must(one.querySelector('.event-lane__track'), 'a track'))

    expect(tracks).toHaveLength(2)
    expect(tracks.filter((one) => one.childNodes.length === 0)).toHaveLength(1)
    expect(screen.queryByText('Još se niko nije prijavio.')).toBeNull()
  })

  it('draws the administration nothing of it on an event nobody is going to', async () => {
    /* Owner, 28.11.2026: „Ne vidi ništa, ništa ne piše". Nobody is going to either race, and the administration has
       no switch, so the lanes are drawn as a visitor has them. Asked once both lists have been read, and then at
       once, so a list drawn anyway fails on this and not on the clock of the case. */
    const event = await eventCalled(TWO_RACES)

    kept = kept.filter((one) => one.raceId !== THE_SHORT_ONE && one.raceId !== THE_LONG_ONE)

    renderAt(`/sr/kalendar/${event.slug}`, 'superadmin', null, undefined, DAY)

    await findTheLanes()
    await waitFor(() => expect(readsOfTheList()).toBeGreaterThan(0))
    await act(async () => {
      await loadResource<Attending[]>('attendance')
      await loadResource<Competitor[]>('competitors')
    })

    expect(everyLane()).toHaveLength(2)
    expect(document.querySelector('.going__faces')).toBeNull()
    expect(document.querySelector('.event-lane__act')).toBeNull()
  })

  it('draws a member the switch of every race on an event nobody is going to', async () => {
    const event = await eventCalled(TWO_RACES)
    const long = await raceOf(THE_LONG_ONE)

    kept = kept.filter((one) => one.raceId !== THE_SHORT_ONE && one.raceId !== THE_LONG_ONE)

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    expect(await screen.findByRole('button', { name: `Idem na trku ${long.label}` })).toBeVisible()
    expect(screen.getAllByRole('button', { name: /^Idem na trku/ })).toHaveLength(2)
    expect(screen.queryByRole('list', { name: /^Na trku/ })).toBeNull()
  })

  it('offers no switch beside a race that has been run, on an event whose other race is still ahead', async () => {
    /* Owner, 28.11.2026: „ne može se prijaviti na trke u prošlosti". Read on the Sunday of the weekend: the short
       race of Saturday has been run, the long race of Sunday is run today and is still ahead (07.11.2026). The
       short one has people in the file, so its empty lane is the day and not an empty race. */
    const event = await eventCalled(TWO_RACES)
    const short = await raceOf(THE_SHORT_ONE)
    const long = await raceOf(THE_LONG_ONE)

    expect(short.race.date < long.race.date).toBe(true)

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, long.race.date)

    expect(await screen.findByRole('button', { name: `Idem na trku ${long.label}` })).toBeVisible()
    expect(screen.queryByRole('button', { name: `Idem na trku ${short.label}` })).toBeNull()
    expect(screen.queryByRole('list', { name: `Na trku ${short.label} idu` })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^Idem na trku/ })).toHaveLength(1)
  })
})

describe('the switch of a race', () => {
  it('puts the member on that race and no other race of the event, and says which of the two it is in', async () => {
    const user = setupUser()
    const event = await eventCalled(TWO_RACES)
    const short = await raceOf(THE_SHORT_ONE)
    const long = await raceOf(THE_LONG_ONE)

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    const button = await screen.findByRole('button', { name: `Idem na trku ${long.label}` })

    /* The owner's word on it, and the race in its name for whoever hears it. */
    expect(button).toHaveTextContent('Idem')
    expect(button).toHaveAttribute('aria-pressed', 'false')
    expect(switchOf(short.label)).toHaveAttribute('aria-pressed', 'false')

    await user.click(button)

    await waitFor(() => expect(switchOf(long.label)).toHaveAttribute('aria-pressed', 'true'))
    expect(presses()).toEqual([`PUT /api/attendance/${String(THE_LONG_ONE)}`])
    expect(switchOf(short.label)).toHaveAttribute('aria-pressed', 'false')
    expect(facesOn(long.label)).toContain('Strahinja Vukićević')
    expect(facesOn(short.label)).not.toContain('Strahinja Vukićević')
  })

  it('takes him off again, which is what makes it a switch', async () => {
    const user = setupUser()
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    await user.click(await screen.findByRole('button', { name: `Idem na trku ${label}` }))
    await waitFor(() => expect(switchOf(label)).toHaveAttribute('aria-pressed', 'true'))
    await user.click(switchOf(label))
    await waitFor(() => expect(switchOf(label)).toHaveAttribute('aria-pressed', 'false'))

    expect(presses()).toEqual(['PUT /api/attendance/1292', 'DELETE /api/attendance/1292'])
    expect(facesOn(label)).not.toContain('Strahinja Vukićević')
  })

  it('takes a member off a race the server has him on, with his first press', async () => {
    /* NOT THE FIRST of those going, so a page comparing the reader with the first row is about somebody else. */
    const user = setupUser()
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)
    const already = must(kept.filter((one) => one.raceId === 1292)[2], 'somebody going, and not first')

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', already.memberNumber, undefined, DAY)

    const button = await screen.findByRole('button', { name: `Idem na trku ${label}` })

    expect(button).toHaveAttribute('aria-pressed', 'true')

    await user.click(button)

    await waitFor(() => expect(presses()).toHaveLength(1))
    expect(presses()).toEqual(['DELETE /api/attendance/1292'])
  })

  it('is off on a race of the event he is not on, though he is on the other race of it', async () => {
    /* The second source of the same value is the other race of the same event: 000001 is not on it here. */
    const user = setupUser()
    const event = await eventCalled(TWO_RACES)
    const short = await raceOf(THE_SHORT_ONE)
    const long = await raceOf(THE_LONG_ONE)

    kept = kept.filter((one) => !(one.raceId === THE_LONG_ONE && one.memberNumber === '000001'))
    clearResourceCache('attendance')

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', '000001', undefined, DAY)

    expect(await screen.findByRole('button', { name: `Idem na trku ${short.label}` })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(switchOf(long.label)).toHaveAttribute('aria-pressed', 'false')

    await user.click(switchOf(long.label))

    await waitFor(() => expect(presses()).toHaveLength(1))
    expect(presses()).toEqual([`PUT /api/attendance/${String(THE_LONG_ONE)}`])
  })

  it('is still on when the page is opened again, because the server kept it', async () => {
    const user = setupUser()
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    await user.click(await screen.findByRole('button', { name: `Idem na trku ${label}` }))
    await waitFor(() => expect(switchOf(label)).toHaveAttribute('aria-pressed', 'true'))

    cleanup()
    clearResourceCache()
    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    expect(await screen.findByRole('button', { name: `Idem na trku ${label}` })).toHaveAttribute('aria-pressed', 'true')
  })

  it('draws what the server answered and not what was pressed', async () => {
    const user = setupUser()
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)

    thePressIsAnswered = () => new Response(null, { status: 204 })

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    await screen.findByRole('list', { name: `Na trku ${label} idu` })
    const before = facesOn(label)
    const reads = readsOfTheList()

    await user.click(switchOf(label))

    await waitFor(() => expect(readsOfTheList()).toBe(reads + 1))
    await act(async () => {
      await loadResource<Attending[]>('attendance')
    })

    expect(switchOf(label)).toHaveAttribute('aria-pressed', 'false')
    expect(facesOn(label)).toEqual(before)
  })

  it('keeps the switch as it was when the server refuses, and says why', async () => {
    const user = setupUser()
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)

    thePressIsAnswered = () => refused('theEventHasBeenRun')

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    await screen.findByRole('button', { name: `Idem na trku ${label}` })
    const reads = readsOfTheList()

    await user.click(switchOf(label))

    expect(await screen.findByText('Ova trka je već održana.')).toBeVisible()
    expect(switchOf(label)).toHaveAttribute('aria-pressed', 'false')
    expect(readsOfTheList()).toBe(reads)
  })

  it('sends one request for two presses before an answer, and says it is sending', async () => {
    const user = setupUser()
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)

    let letItAnswer = (): void => {}
    const held = new Promise<void>((resolve) => {
      letItAnswer = resolve
    })

    thePressIsAnswered = async (path, init) => {
      await held

      return keep(path, init)
    }

    renderAt(`/sr/kalendar/${event.slug}`, 'competitor', ME, undefined, DAY)

    const button = await screen.findByRole('button', { name: `Idem na trku ${label}` })

    expect(screen.queryByText('Šalje se')).toBeNull()

    await user.click(button)
    await user.click(button)

    expect(await screen.findByText('Šalje se')).toBeVisible()
    expect(presses()).toHaveLength(1)
    expect(switchOf(label)).toHaveAttribute('aria-pressed', 'false')

    letItAnswer()

    await waitFor(() => expect(switchOf(label)).toHaveAttribute('aria-pressed', 'true'))
    expect(presses()).toEqual(['PUT /api/attendance/1292'])
    expect(screen.queryByText('Šalje se')).toBeNull()
  })

  it('is drawn to a moderator who races, as the member he is', async () => {
    const event = await eventCalled(THE_BUSIEST)
    const { label } = await raceOf(1292)

    renderAt(`/sr/kalendar/${event.slug}`, 'moderator', ME, undefined, DAY)

    expect(await screen.findByRole('button', { name: `Idem na trku ${label}` })).toHaveAttribute('aria-pressed', 'false')
  })
})
