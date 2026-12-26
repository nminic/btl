import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import type { Race, Result } from '../../data/types'
import { beforeAnyRunIsIn } from '../../test/itsOwnDay'
import { must } from '../../test/at'
import { findTheLanes } from '../../test/lanes'
import { sayYes } from '../../test/deleteSheet'
import { onA } from '../../test/band'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { findTheResults } from '../../test/theResults'
import { setupUser } from '../../test/user'

/**
 * THE LEAGUE ENTERS, CHANGES AND DELETES MEMBERS' RESULTS FROM THE EVENT PAGE (PDL P9, 18.10.2026),
 * on the screen: who sees the ways in, which boxes each kind of race asks for, what is sent, and how a
 * refusal is said.
 *
 * <p><b>The axes and where each state stands.</b> Who reads: a visitor, a member, a moderator with
 * another right only, a moderator with the right that checks results, the superadmin. The race: one of
 * each kind, on one event (`maraton-maratona-2015`, whose four races are re-shaped by the server below,
 * the precedent `raceOrderOnTheEventPage.test.tsx` keeps). The rows: two members, one of them chosen by
 * name and one by number, and a refusal naming the SECOND row, so a sentence drawn under the first is
 * a sentence under the wrong member. The results: an event with many rows (`mrazijada-2020`), and the
 * SECOND row is the one acted on, so a pencil or an x that reached for the first is caught.
 */

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, the precedent of
   `admin/saveWhileSaving.test.tsx` (CLAUDE.md, section 25): a wait that never comes then fails on its
   own assertion, and never on the clock of the case, which a mutation series reads as „not measured". */
configure({ asyncUtilTimeout: SLOW / 2 })

const EVENT = 'maraton-maratona-2015'
const WITH_RESULTS = 'mrazijada-2020'
const CHECKS_RESULTS = moderatorWith(['queue:results'])
const ANOTHER_RIGHT = moderatorWith(['entity:events'])

function mock<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(join(process.cwd(), 'src/test/mock', `${name}.json`), 'utf-8'))

  return read
}

/** The four races of the event, in the order of their keys. */
const OWN = (() => {
  const events = mock<{ id: number; slug: string }[]>('events')
  const id = must(events.find((one) => one.slug === EVENT)?.id, 'the event these cases are written around')

  return mock<Race[]>('races').filter((one) => one.eventId === id).map((one) => one.id)
})()

const TIMED = must(OWN[0], 'a race made timed')
const FREE = must(OWN[1], 'a race made free')
const OF_A_LENGTH = must(OWN[3], 'a race of a length')

function reshaped(race: Race): Race {
  if (race.id === TIMED) {
    return { ...race, kind: 'time', limitSeconds: 6 * 3600, distanceKm: 0 }
  }

  return race.id === FREE ? { ...race, kind: 'free', limitSeconds: 0, distanceKm: 0 } : race
}

/** The results of the event with many rows, in the order the event page draws them (by points). */
const ITS_RESULTS = mock<Result[]>('results')
  .filter((one) => one.eventSlug === WITH_RESULTS)
  .sort((left, right) => right.points - left.points)

const SECOND = must(ITS_RESULTS[1], 'a second result on the event')

/**
 * A server that re-shapes the races, answers every write with `write`, and keeps what was asked.
 */
function serving(
  write: (path: string, init: RequestInit | undefined) => Response | Promise<Response> | null = () => created(),
  /** The calendar answered with the event of these cases as one which is not scored. */
  unscored = false,
) {
  const real = globalThis.fetch
  const server = serverThat((path, init) => {
    const method = init?.method ?? 'GET'

    if (path.endsWith('/api/races') && method === 'GET') {
      return real(path).then(async (answer) => {
        const all: Race[] = await answer.json()

        return new Response(JSON.stringify(all.map(reshaped)), { status: 200 })
      })
    }

    if (unscored && path.endsWith('/api/events') && method === 'GET') {
      return real(path).then(async (answer) => {
        const all: { slug: string }[] = await answer.json()
        const read = all.map((one) => (one.slug === EVENT ? { ...one, kind: 'unscored' } : one))

        return new Response(JSON.stringify(read), { status: 200 })
      })
    }

    return method === 'GET' ? null : write(path, init)
  })

  return server
}

function created(): Response {
  return new Response(JSON.stringify({ results: [1] }), {
    status: 201,
    headers: { 'content-type': 'application/json' },
  })
}

/** The writes the screen sent, as method, address and body. */
function writes(asked: Asked[]): { method: string; path: string; body: unknown }[] {
  return asked
    .filter((one) => (one.init?.method ?? 'GET') !== 'GET')
    .map((one) => ({
      method: one.init?.method ?? 'GET',
      path: one.path,
      body: typeof one.init?.body === 'string' ? JSON.parse(one.init.body) : undefined,
    }))
}

/**
 * The addresses asked of the server AFTER the first write of one method, in the order they went out.
 *
 * <p>Taken at the moment it is called and not once at the top of a case, so that a wait around it
 * reads the requests that have come in since: a slice made before the wait would be the same slice
 * on every retry.
 */
function askedAfterTheWrite(asked: Asked[], method: string): string[] {
  const at = asked.findIndex((one) => one.init?.method === method)

  return at === -1 ? [] : asked.slice(at + 1).map((one) => one.path)
}

/** The readers of a result that are asked again once the league has written one (`leagueResultWrites.ts`). */
const EVERY_READER_OF_A_RESULT = ['/api/results', '/api/races', '/api/events']

/** The box of one figure in one row, by the name it carries with the number of its row („Sati, 2. red”, PDL,
 *  04.12.2026: „sakrivene labele kontrola u redu nose broj reda kao u nacrtu"). */
const box = (label: string, row: number): HTMLElement => screen.getByLabelText(`${label}, ${String(row + 1)}. red`)

/** The rows the table draws: each has a header of its own, its number. */
const rowsDrawn = (): HTMLElement[] => screen.queryAllByRole('rowheader')

/** The sentence a row is described by, read through the box of its member: the link the screen draws, and not
 *  where the sentence happens to stand. */
function sentenceOf(row: number): HTMLElement | null {
  const said = box('Član', row).getAttribute('aria-describedby')

  return said === null ? null : document.getElementById(said)
}

/** Chooses a member in the box of one row by typing part of him and pressing his row of the list (`MemberChoice`). */
async function choose(user: ReturnType<typeof setupUser>, row: number, typed: string, line: RegExp) {
  const here = must(screen.getAllByLabelText(/^Član/)[row], `the box of row ${String(row + 1)}`)

  await user.clear(here)
  await user.type(here, typed)
  await user.click(await screen.findByRole('option', { name: line }))
}

describe('the ways in, on the page of an event', () => {
  /* On the day itself the ways in stand on the lanes; once it is over they are in the box of the entry
     (`afterTheRace.test.tsx`). */
  const ON_THE_DAY = '2015-03-14'

  it('lead a moderator who checks results to the entry of several members, from every race', async () => {
    beforeAnyRunIsIn()
    renderAt(`/sr/kalendar/${EVENT}`, 'moderator', null, CHECKS_RESULTS, ON_THE_DAY)

    const table = await findTheLanes()
    const ways = within(table).getAllByRole('link', { name: /^Unesi rezultat/ })

    expect(ways).toHaveLength(4)
    /* As a set: the rows stand in the owner's order of races (`data/raceOrder.ts`), which is not
       this case's question. */
    expect(ways.map((one) => one.getAttribute('href')).sort()).toEqual(
      OWN.map((race) => `/sr/kalendar/${EVENT}/rezultati?trka=${String(race)}`).sort(),
    )
  }, SLOW)

  it.each([
    ['a moderator who is a member too', 'moderator' as const, CHECKS_RESULTS],
    ['the superadmin who is a member too', 'superadmin' as const, undefined],
  ])('lead %s to the entry of several members and not to his own report', async (_, role, moderator) => {
    beforeAnyRunIsIn()
    renderAt(`/sr/kalendar/${EVENT}`, role, '000001', moderator, ON_THE_DAY)

    const table = await findTheLanes()
    const ways = within(table).getAllByRole('link', { name: /^Unesi rezultat/ })

    expect(ways).toHaveLength(4)
    expect(ways.map((one) => one.getAttribute('href')).sort()).toEqual(
      OWN.map((race) => `/sr/kalendar/${EVENT}/rezultati?trka=${String(race)}`).sort(),
    )
  }, SLOW)

  it('draw a pencil and an x on every result for whoever checks results, named by whose run it is', async () => {
    onA('desk')
    renderAt(`/sr/kalendar/${WITH_RESULTS}`, 'moderator', null, CHECKS_RESULTS)

    const table = await findTheResults()

    expect(within(table).getByRole('columnheader', { name: 'Opcije' })).toBeInTheDocument()

    const rows = within(table).getAllByRole('row').slice(1)

    expect(within(must(rows[1], 'the second row')).getAllByRole('link', { name: /^Izmeni rezultat: / })).toHaveLength(1)
    /* The pencil of the second row names that result and the race it is on, which are two different
       keys: the screen it opens finds the race by the first and the result by the second. */
    expect(within(must(rows[1], 'the second row')).getByRole('link', { name: /^Izmeni rezultat: / })).toHaveAttribute(
      'href',
      `/sr/kalendar/${WITH_RESULTS}/rezultati?trka=${String(SECOND.raceId)}&rezultat=${String(SECOND.id)}`,
    )
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
    expect(within(must(rows[1], 'the second row')).getAllByRole('button', { name: /^Obriši: / })).toHaveLength(1)
    expect(within(table).getAllByRole('link', { name: /^Izmeni rezultat: / })).toHaveLength(ITS_RESULTS.length)
  }, SLOW)

  it.each([
    ['a visitor', 'visitor' as const, null, undefined],
    ['a member', 'competitor' as const, '000001', undefined],
    ['a moderator with another right', 'moderator' as const, null, ANOTHER_RIGHT],
  ])('draw neither for %s', async (_, role, who, moderator) => {
    renderAt(`/sr/kalendar/${WITH_RESULTS}`, role, who, moderator)

    const table = await findTheResults()

    expect(within(table).queryByRole('columnheader', { name: 'Opcije' })).toBeNull()
    expect(within(table).queryAllByRole('link', { name: /^Izmeni rezultat: / })).toEqual([])
    expect(within(table).queryAllByRole('button', { name: /^Obriši: / })).toEqual([])
  }, SLOW)
})

describe('the entry of several members', () => {
  it('is no screen for a visitor or a member: both are sent to the front page', async () => {
    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'competitor', '000001')

    expect(await screen.findByRole('heading', { level: 1, name: 'Balkanska trkačka liga' })).toBeVisible()
  }, SLOW)

  it('opens for a moderator who holds the right that checks results, and for no other right', async () => {
    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'moderator', null, CHECKS_RESULTS)

    expect(await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })).toBeVisible()
    expect(rowsDrawn()).toHaveLength(1)
  }, SLOW)

  it('sends a moderator who holds another right only to the front page, with no row drawn', async () => {
    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'moderator', null, ANOTHER_RIGHT)

    await expectFrontPage()
    expect(rowsDrawn()).toEqual([])
  }, SLOW)

  it.each([
    ['of a length, the time', OF_A_LENGTH, ['Sati', 'Minuti', 'Sekunde']],
    ['to a limit, the course', TIMED, ['Dužina (km)', 'Uspon (m)', 'Spust (m)']],
    ['that is free, all six', FREE, ['Dužina (km)', 'Uspon (m)', 'Spust (m)', 'Sati', 'Minuti', 'Sekunde']],
  ])('asks on a race %s', async (_, race, boxes) => {
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(race)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })

    const every = ['Dužina (km)', 'Uspon (m)', 'Spust (m)', 'Sati', 'Minuti', 'Sekunde']
    /* The boxes of the row, and the heads of the columns over them: the two must name the same figures, in the
       same order, because a head that the kind does not follow would stand over the wrong box. */
    const asked = every.filter((one) => screen.queryAllByLabelText(`${one}, 1. red`).length > 0)
    const heads = screen
      .getAllByRole('columnheader')
      .map((one) => (one.textContent ?? '').replace(/\*$/, ''))

    expect(asked).toEqual(boxes)
    expect(heads).toEqual(['Član', ...boxes])
    server.stop()
  }, SLOW)

  it('offers every member with a number, the one whose fee lapsed too, by last name and by number', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    const box = await screen.findByLabelText(/^Član/)

    await user.type(box, 'Antonij')
    expect(await screen.findByRole('option', { name: 'Vojislav Antonijević (000032)' })).toBeVisible()

    await user.clear(box)
    await user.type(box, '00000')
    expect(await screen.findByRole('option', { name: 'Vladan Đurišić (000001)' })).toBeVisible()
    server.stop()
  }, SLOW)

  it('offers the members the route for this screen answers, and no other list', async () => {
    /* Two lists answer the same people in the served files (`roster.json` for the screen
       „Takmičari”, `results/runners.json` for this screen), so a screen that read the wrong one would offer
       the same names. This list is told apart by a member only it holds. */
    const user = setupUser()
    const server = serving()
    const served = globalThis.fetch

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/api/results/runners')
        ? new Response(JSON.stringify([{ memberNumber: '000777', firstName: 'Jedini', lastName: 'Ovde' }]), {
            status: 200,
          })
        : served(input, init)

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await user.type(await screen.findByLabelText(/^Član/), 'Ovde')
    expect(await screen.findByRole('option', { name: 'Jedini Ovde (000777)' })).toBeVisible()
    server.stop()
  }, SLOW)

  it('sends every row with the figures its race takes, in one save, and goes back to the event', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(TIMED)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Dužina (km)', 0), '61,25')
    await user.type(box('Uspon (m)', 0), '420')
    await user.type(box('Spust (m)', 0), '380')
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 1, '000003', /Anđelija Vukotić \(000003\)/)
    await user.type(box('Dužina (km)', 1), '58')
    await user.type(box('Uspon (m)', 1), '0')
    await user.type(box('Spust (m)', 1), '12')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Maraton maratona' })).toBeVisible()

    /* AND EVERY READER OF A RESULT ASKS AGAIN: the results, and the races and the events, which carry
       the lengths run at a race (`leagueResultWrites.ts`). Asked after the write, by the order of the
       requests, so a read made before it does not count. */
    await waitFor(() => {
      expect(askedAfterTheWrite(server.asked, 'POST')).toEqual(expect.arrayContaining(EVERY_READER_OF_A_RESULT))
    })
    expect(writes(server.asked)).toEqual([
      {
        method: 'POST',
        path: `/api/races/${String(TIMED)}/results`,
        body: {
          rows: [
            { memberNumber: '000002', distanceKm: 61.25, ascentM: 420, descentM: 380, seconds: null },
            { memberNumber: '000003', distanceKm: 58, ascentM: 0, descentM: 12, seconds: null },
          ],
        },
      },
    ])
    server.stop()
  }, SLOW)

  it('sends the number of the member whose row was pressed, which is not the first row the typing offered', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    /* „00000" offers 000001 first, so the member pressed is the fourth row of the list and the number sent
       cannot come from the first hit. */
    await choose(user, 0, '00000', /Časlav Radenković \(000004\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Maraton maratona' })).toBeVisible()
    expect(writes(server.asked).map((one) => one.body)).toEqual([
      { rows: [expect.objectContaining({ memberNumber: '000004' })] },
    ])
    server.stop()
  }, SLOW)

  it('asks the inbox again once a save is written, which may be the inbox of the moderator himself', async () => {
    /* A moderator who is also a member has an inbox, drawn in the header on every screen, and the
       route writes the member a line. Read once while the header is drawn, and again only if the
       write said that it changed. */
    const user = setupUser()
    const server = serving()
    const inboxReads = (asked: string[]) => asked.filter((one) => one === '/api/inbox').length

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'moderator', '000002', CHECKS_RESULTS)

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await waitFor(() => {
      expect(inboxReads(server.asked.map((one) => one.path))).toBeGreaterThan(0)
    })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Maraton maratona' })).toBeVisible()
    await waitFor(() => {
      expect(inboxReads(askedAfterTheWrite(server.asked, 'POST'))).toBeGreaterThan(0)
    })
    server.stop()
  }, SLOW)

  it('names each row the server refused in that row, and says that nothing was saved', async () => {
    const user = setupUser()
    const server = serving(
      () =>
        new Response(
          JSON.stringify({
            reason: 'aRowIsWrong',
            rows: [{ row: 1, reason: 'heHoldsNoMembershipOfTheRunningSeason' }],
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    )

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 1, 'Đuriš', /Vladan Đurišić \(000001\)/)
    await user.type(box('Sati', 1), '4')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ništa nije sačuvano. Ispravi redove označene ispod pa sačuvaj ponovo.',
    )

    const said = 'Član nema aktivno članstvo za sezonu ove trke.'

    expect(sentenceOf(1)).toHaveTextContent(said)
    expect(sentenceOf(1)).toBeVisible()
    expect(sentenceOf(0)).toBeNull()
    expect(box('Sati', 1)).toHaveAttribute('aria-invalid', 'true')
    expect(box('Sati', 0)).toHaveAttribute('aria-invalid', 'false')
    server.stop()
  }, SLOW)

  it.each([
    ['an event the calendar does not hold', `/sr/kalendar/nema-ovog-dogadjaja/rezultati?trka=1`, 'Ovog događaja nema.'],
    ['a race the event has not run', `/sr/kalendar/${EVENT}/rezultati?trka=1`, 'Maraton maratona'],
    [
      'a result that is not on the race',
      `/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}&rezultat=${String(SECOND.id)}`,
      'Maraton maratona',
    ],
  ])('draws no rows for %s, and says what is missing', async (_, address, heading) => {
    renderAt(address, 'superadmin')

    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeVisible()
    expect(rowsDrawn()).toEqual([])
  }, SLOW)

  it('describes each refused row by its own sentence, when two rows are refused for two reasons', async () => {
    /* Both rows wrong at once, each for a reason of its own: a row whose boxes were described by another row's
       sentence reads that row's reason, which one wrong row alone cannot tell from its own. */
    const user = setupUser()
    const server = serving(
      () =>
        new Response(
          JSON.stringify({
            reason: 'aRowIsWrong',
            rows: [
              { row: 0, reason: 'theMemberIsNamedTwice' },
              { row: 1, reason: 'heHasAResultOnThisRace' },
            ],
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    )

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 1, 'Đurišić', /Vladan Đurišić \(000001\)/)
    await user.type(box('Sati', 1), '4')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => expect(sentenceOf(1)).toHaveTextContent('Član već ima rezultat na ovoj trci.'))
    expect(sentenceOf(0)).toHaveTextContent('Isti član je unet u više redova.')
    /* AND THE BOX OF A FIGURE IS DESCRIBED BY ITS OWN ROW'S SENTENCE TOO (review of PR 871): a screen reader on
       „Sati, 2. red” reads the reason of the second row, not the first's, which a figure box pointed at the first
       row's sentence would read while the member box beside it read the right one. */
    expect(box('Sati', 0)).toHaveAccessibleDescription('Isti član je unet u više redova.')
    expect(box('Sati', 1)).toHaveAccessibleDescription(/^Član već ima rezultat na ovoj trci\./)
    expect(box('Sati', 1)).not.toHaveAccessibleDescription(/Isti član je unet/)
    server.stop()
  }, SLOW)

  it('says a refusal of the whole save under the form, and a reason it does not know in the server’s word', async () => {
    const user = setupUser()
    const server = serving(
      () =>
        new Response(JSON.stringify({ reason: 'aRowIsWrong', rows: [{ row: 0, reason: 'somethingNew' }] }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
    )

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => expect(sentenceOf(0)).toHaveTextContent(/somethingNew/))
    expect(sentenceOf(0)).toBeVisible()
    server.stop()
  }, SLOW)

  it('sends one save for two presses that arrive while the first is out', async () => {
    const user = setupUser()
    let answer: (made: Response) => void = () => {}
    const held = new Promise<Response>((resolve) => {
      answer = resolve
    })
    const server = serving(() => held)

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(await screen.findByText('Čuva se')).toHaveAttribute('role', 'status')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    answer(created())

    expect(await screen.findByRole('heading', { level: 1, name: 'Maraton maratona' })).toBeVisible()
    expect(server.asked.filter((one) => one.init?.method === 'POST')).toHaveLength(1)
    server.stop()
  }, SLOW)

  it('says a refusal of the whole save that names no row, and marks no row', async () => {
    const user = setupUser()
    const server = serving(
      () =>
        new Response(JSON.stringify({ reason: 'theGroupIsTooBig', rows: [] }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
    )

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Previše redova za jedno čuvanje. Podeli ih na dva čuvanja.',
    )
    expect(box('Sati', 0)).toHaveAttribute('aria-invalid', 'false')
    server.stop()
  }, SLOW)

  it('says that an event has run no race yet, on a day before all of them', async () => {
    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin', null, undefined, '2000-01-01')

    expect(await screen.findByRole('heading', { level: 1, name: 'Maraton maratona' })).toBeVisible()
    expect(rowsDrawn()).toEqual([])
  }, SLOW)

  it('says an answer that is no refusal in the portal’s words for a number, and marks no row', async () => {
    const user = setupUser()
    const server = serving(() => new Response(null, { status: 500 }))

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/500/)
    expect(box('Sati', 0)).toHaveAttribute('aria-invalid', 'false')
    server.stop()
  }, SLOW)

  it('lets go of a chosen member the moment his name is typed over', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(must(screen.getAllByLabelText(/^Član/)[0], 'the box of the member'), 'x')
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText('Izaberi člana sa spiska.')).toBeVisible()
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  it('sends nothing while a row names nobody, and says so in that row', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    const member = await screen.findByLabelText(/^Član/)

    /* Typed and not chosen: a name typed is nobody until it is chosen. */
    await user.type(member, 'Relja Momčilović')
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText('Izaberi člana sa spiska.')).toBeVisible()
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  /* Owner, 04.12.2026, PDL „Ekran „Unos rezultata za događaj” po nacrtu 08”, (4): „posle pritiska na „+ Dodaj člana”
     (mišem ili Enterom) fokus ide na polje Član novog reda”. The rows of this screen are the ones that stood on the screen
     the decision names, and their cases went with that screen (review of PR 960, phase 4, S1). */
  it.each(['a press', 'Enter'] as const)('puts the cursor on the member of the row it adds, after %s on the button', async (how) => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })

    const add = screen.getByRole('button', { name: /Dodaj člana/ })

    for (const row of [1, 2]) {
      if (how === 'a press') {
        await user.click(add)
      } else {
        add.focus()
        await user.keyboard('{Enter}')
      }

      expect(box('Član', row)).toHaveFocus()
    }

    server.stop()
  }, SLOW)

  /* A press that lands between a draw of the screen and that draw's effect: a `MutationObserver` is told of the button
     before React runs the effect of the draw that put it there (review of PR 974, S1). */
  it('puts the cursor on the new row when the press lands before the effect of the draw that brought the button', async () => {
    const server = serving()
    let pressed = false
    const atFirstSight = new MutationObserver(() => {
      const button = [...document.querySelectorAll('button')].find((one) => /Dodaj člana/.test(one.textContent))

      if (button !== undefined && !pressed) {
        pressed = true
        button.click()
      }
    })

    atFirstSight.observe(document.body, { childList: true, subtree: true })
    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await waitFor(() => expect(box('Član', 1)).toHaveFocus(), { timeout: 3000 })
    atFirstSight.disconnect()
    server.stop()
  }, SLOW)

  /* Two presses answered by one draw: the debt of the first is paid by that draw and none stays behind, so taking a row
     away later moves no cursor (review of PR 974, N1). */
  it('leaves no cursor owed after two presses answered by one draw', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })

    const add = screen.getByRole('button', { name: /Dodaj člana/ })

    act(() => {
      add.click()
      add.click()
    })

    expect(box('Član', 2)).toHaveFocus()

    await user.click(must(screen.getAllByRole('button', { name: /^Ukloni/ })[0], 'the button that takes the first row away'))

    expect(box('Član', 1)).not.toHaveFocus()
    server.stop()
  }, SLOW)

  it('says what the box of a member takes while it is empty, on every row', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))

    for (const row of [0, 1]) {
      expect(box('Član', row)).toHaveAttribute('placeholder', 'Ime ili članski broj')
    }

    server.stop()
  }, SLOW)

  it('takes a row away with its x, and adds one with the button under them', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    expect(screen.queryByRole('button', { name: /^Ukloni / })).toBeNull()

    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    expect(rowsDrawn()).toHaveLength(3)

    await user.type(box('Sati', 0), '1')
    await user.type(box('Sati', 1), '2')
    await user.type(box('Sati', 2), '3')
    await user.click(screen.getByRole('button', { name: 'Ukloni 2. red' }))
    expect(rowsDrawn()).toHaveLength(2)
    /* The second went, and the first and the third stand, in their order. */
    expect(screen.getAllByLabelText(/^Sati, \d+\. red$/).map((one) => one.getAttribute('value'))).toEqual(['1', '3'])
    server.stop()
  }, SLOW)
})

/* TWO DESCRIBES STOOD HERE ABOUT THE BLOCK OF A NEW EVENT AND OF A NEW RACE OF A TIME on the moderator's own screen „Unos
   rezultata za događaj”, which is gone with the old screens (the plan of 20.12.2026, „Faza 4: prelaz”: „tek onda nestaju
   stavke Rezultati, Unos rezultata i Komentari i stari ekrani”). A result is entered under its race on the screen
   „Događaji” („+ Rezultat”), whose row asks no event and no race, and on the event page, which this file asks. */

describe('what the server said about a row, when a row is taken away', () => {
  /**
   * THE SENTENCE OF THE SERVER IS TAKEN DOWN WITH THE ROW THAT IS REMOVED (PENDING, review of PR 575,
   * 19.10.2026, test).
   *
   * <p>The server names a refused row by its PLACE in what was sent. Taking a row away moves every row after
   * it up by one, so a sentence kept would stand under the member who is now where the refused one was.
   * `setRefusal(null)` in the handler of the x is what prevents it, and no case held it: with three rows
   * and the second refused, taking the first away left the whole file green. The sentence and the alert are
   * both gone, and the two rows that are left carry neither.
   */
  it('takes the refusal of the server away with the row that is removed, so it cannot stand under another member', async () => {
    const user = setupUser()
    const server = serving(
      () =>
        new Response(
          JSON.stringify({
            reason: 'aRowIsWrong',
            rows: [{ row: 1, reason: 'heHoldsNoMembershipOfTheRunningSeason' }],
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    )

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 1, 'Đuriš', /Vladan Đurišić \(000001\)/)
    await user.type(box('Sati', 1), '4')
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 2, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 2), '5')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const said = 'Član nema aktivno članstvo za sezonu ove trke.'

    expect(await screen.findByText(said)).toBeVisible()
    expect(box('Sati', 1)).toHaveAttribute('aria-invalid', 'true')

    await user.click(screen.getByRole('button', { name: 'Ukloni 1. red' }))

    expect(screen.queryByText(said)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(rowsDrawn()).toHaveLength(2)

    for (const one of screen.getAllByLabelText(/^Sati, \d+\. red$/)) {
      expect(one).toHaveAttribute('aria-invalid', 'false')
    }

    server.stop()
  }, SLOW)

  /**
   * THE BOX OF THE MEMBER IS MARKED WRONG IN THE ROW THAT IS WRONG, AND ONLY IN THAT ROW (PENDING, same round,
   * „Polje za clana u pogresnom redu nikad nije provereno kao aria-invalid (samo „Sati”)").
   *
   * <p>A row is wrong as a whole, and the box of the member carries the mark with the figures
   * (`aria-invalid={words !== undefined}`). Only `Sati` was asked, so the member's box could lose its mark
   * and every case stayed green. Asked of both boxes of both rows.
   */
  it('marks the box of the member in the refused row and not in the other', async () => {
    const user = setupUser()
    const server = serving(
      () =>
        new Response(
          JSON.stringify({
            reason: 'aRowIsWrong',
            rows: [{ row: 1, reason: 'heHoldsNoMembershipOfTheRunningSeason' }],
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    )

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 1, 'Đuriš', /Vladan Đurišić \(000001\)/)
    await user.type(box('Sati', 1), '4')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('alert')

    const members = screen.getAllByLabelText(/^Član/)

    expect(members).toHaveLength(2)
    expect(must(members[0], 'the member of the first row')).toHaveAttribute('aria-invalid', 'false')
    expect(must(members[1], 'the member of the second row')).toHaveAttribute('aria-invalid', 'true')
    server.stop()
  }, SLOW)
})

describe('a time the member’s own form would refuse (review of PR 941, S3)', () => {
  it('is said under the row with its limit, and nothing is sent', async () => {
    const user = setupUser()
    const server = serving()
    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '1')
    await user.type(box('Minuti', 0), '75')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* The sentence names the box it is about, that box alone is marked, and the cursor goes to it and not to the
       member (review of PR 988, N2). */
    expect(await screen.findByText('Minuti: Najveća dozvoljena vrednost je 59.')).toBeVisible()
    expect(box('Minuti', 0)).toHaveAccessibleDescription('Minuti: Najveća dozvoljena vrednost je 59.')
    expect(box('Minuti', 0)).toHaveAttribute('aria-invalid', 'true')
    expect(box('Sati', 0)).toHaveAttribute('aria-invalid', 'false')
    expect(box('Sati', 0)).not.toHaveAccessibleDescription()
    expect(must(screen.getAllByLabelText(/^Član/)[0], 'the member')).toHaveAttribute('aria-invalid', 'false')
    expect(must(screen.getAllByLabelText(/^Član/)[0], 'the member')).not.toHaveAccessibleDescription()
    expect(box('Minuti', 0)).toHaveFocus()
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)
})

describe('a press the screen refuses itself', () => {
  /* The precedent is the cursor `forms/FormRenderer.tsx` puts on the first control that is wrong: a
     sentence drawn into a row is heard by nobody whose cursor is still on the button. Every case below
     has TWO rows, so „the first row" and „the row that is wrong" are two different sources. */
  const SAID = 'Upiši sve tražene vrednosti.'

  async function twoRowsTheSecondWithNoFigures(user: ReturnType<typeof setupUser>) {
    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Sati', 0), '3')
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 1, 'Đuriš', /Vladan Đurišić \(000001\)/)
  }

  /* At an unscored race the climb and the fall may be left out, and „250m” went out as nothing, which the server
     writes as nought (measured 24.12.2026). It is lacking, as in a box that must be filled. */
  it('refuses a climb that reads as no number where it may be left out, puts the cursor on it, and sends an empty one', async () => {
    const user = setupUser()
    const server = serving(undefined, true)

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(TIMED)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await choose(user, 0, 'Momčilo', /Relja Momčilović \(000002\)/)
    await user.type(box('Dužina (km)', 0), '12')
    await user.type(box('Uspon (m)', 0), '250m')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(SAID)).toBeVisible()
    expect(box('Uspon (m)', 0)).toHaveFocus()
    expect(box('Uspon (m)', 0)).toHaveAccessibleDescription(SAID)
    expect(box('Uspon (m)', 0)).toHaveValue('250m')

    /* A number the server would cut to another one is refused too, with the box named. */
    await user.clear(box('Uspon (m)', 0))
    await user.type(box('Uspon (m)', 0), '1.9')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText('Uspon (m): Unesi ceo broj.')).toBeVisible()
    expect(box('Uspon (m)', 0)).toHaveFocus()
    expect(box('Uspon (m)', 0)).toHaveAttribute('aria-invalid', 'true')
    expect(box('Spust (m)', 0)).toHaveAttribute('aria-invalid', 'false')
    expect(writes(server.asked)).toEqual([])

    await user.clear(box('Uspon (m)', 0))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => {
      expect(writes(server.asked)).toHaveLength(1)
    })
    expect(writes(server.asked)[0]?.body).toEqual({
      rows: [{ memberNumber: '000002', distanceKm: 12, ascentM: null, descentM: null, seconds: null }],
    })
    server.stop()
  }, SLOW)

  /* The fault of the second row is read off the second row and not off the first (review of PR 994, N3). */
  it('names the box of the second row, when only the second has a fault of the clock', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await twoRowsTheSecondWithNoFigures(user)
    await user.type(box('Minuti', 1), '75')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText('Minuti: Najveća dozvoljena vrednost je 59.')).toBeVisible()
    expect(box('Minuti', 1)).toHaveFocus()
    expect(box('Minuti', 1)).toHaveAttribute('aria-invalid', 'true')
    expect(box('Sati', 1)).toHaveAttribute('aria-invalid', 'false')
    expect(must(screen.getAllByLabelText(/^Član/)[1], 'the second member')).toHaveAttribute('aria-invalid', 'false')
    expect(box('Minuti', 0)).toHaveAttribute('aria-invalid', 'false')
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  it('puts the cursor on the box that lacks its value in the row that is wrong, when only the second is, and reads the sentence', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await twoRowsTheSecondWithNoFigures(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(SAID)).toBeVisible()

    expect(box('Sati', 1)).toHaveFocus()
    /* What is read when the cursor arrives: the sentence, through the description of the control. */
    expect(box('Sati', 1)).toHaveAccessibleDescription(SAID)
    expect(box('Sati', 0)).toHaveAttribute('aria-invalid', 'false')
    expect(writes(server.asked)).toEqual([])
    server.stop()
  }, SLOW)

  it('puts it on the first row when both are wrong, and not on the last', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await screen.findByRole('heading', { level: 1, name: /^Unos rezultata: / })
    await user.click(screen.getByRole('button', { name: /Dodaj člana/ }))
    await choose(user, 1, 'Đuriš', /Vladan Đurišić \(000001\)/)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findAllByText('Izaberi člana sa spiska.')).toHaveLength(1)
    expect(must(screen.getAllByLabelText(/^Član/)[0], 'the member box of the first row')).toHaveFocus()
    server.stop()
  }, SLOW)

  it('moves the cursor on the press and on no draw after it, so typing in another row is not taken from the reader', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await twoRowsTheSecondWithNoFigures(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(await screen.findByText(SAID)).toBeVisible()
    expect(box('Sati', 1)).toHaveFocus()

    /* The sentence is still there, so the second row is still wrong while the reader fixes the first. */
    await user.type(box('Sati', 0), '1')

    expect(box('Sati', 0)).toHaveFocus()
    expect(box('Sati', 0)).toHaveValue('31')
    expect(screen.getByText(SAID)).toBeVisible()
    server.stop()
  }, SLOW)

  it('leaves the cursor on the button when it is the server that refuses a row, which its alert announces', async () => {
    const user = setupUser()
    const server = serving(
      () =>
        new Response(
          JSON.stringify({
            reason: 'aRowIsWrong',
            rows: [{ row: 1, reason: 'heHoldsNoMembershipOfTheRunningSeason' }],
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    )

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await twoRowsTheSecondWithNoFigures(user)
    await user.type(box('Sati', 1), '4')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Ništa nije sačuvano.')
    expect(sentenceOf(1)).toHaveTextContent('Član nema aktivno članstvo za sezonu ove trke.')
    expect(sentenceOf(1)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Sačuvaj' })).toHaveFocus()
    server.stop()
  }, SLOW)

  it('puts the sentences down with a row taken away, and moves the cursor again on the next refused press', async () => {
    const user = setupUser()
    const server = serving()

    renderAt(`/sr/kalendar/${EVENT}/rezultati?trka=${String(OF_A_LENGTH)}`, 'superadmin')

    await twoRowsTheSecondWithNoFigures(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    expect(await screen.findByText(SAID)).toBeVisible()

    /* Taking the first row away puts the sentences down, and the cursor is not put anywhere on
       account of the earlier press. */
    await user.click(screen.getByRole('button', { name: 'Ukloni 1. red' }))
    expect(screen.queryByText(SAID)).toBeNull()
    expect(rowsDrawn()).toHaveLength(1)
    expect(box('Sati', 0)).not.toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(SAID)).toBeVisible()
    expect(box('Sati', 0)).toHaveFocus()
    server.stop()
  }, SLOW)
})

describe('the pencil and the x', () => {
  it('opens one row with the member fixed and the figures filled, and sends the figures alone', async () => {
    const user = setupUser()
    const server = serving(() => new Response(null, { status: 204 }))

    renderAt(
      `/sr/kalendar/${WITH_RESULTS}/rezultati?trka=${String(SECOND.raceId)}&rezultat=${String(SECOND.id)}`,
      'superadmin',
    )

    expect(await screen.findByRole('heading', { level: 1, name: /^Izmena rezultata: / })).toBeVisible()
    expect(rowsDrawn()).toHaveLength(1)
    expect(screen.getByLabelText(/^Član/)).toHaveAttribute('readonly')
    expect(screen.getByLabelText(/^Član/)).toHaveDisplayValue(
      must(
        mock<{ memberNumber: string; firstName: string; lastName: string }[]>('results/runners')
          .filter((one) => one.memberNumber === SECOND.memberNumber)
          .map((one) => `${one.firstName} ${one.lastName} (${one.memberNumber})`)[0],
        'the member of the second result on the list',
      ),
    )
    expect(screen.queryByRole('button', { name: /Dodaj člana/ })).toBeNull()

    const hours = box('Sati', 0)

    expect(hours).toHaveValue(String(Math.floor(SECOND.seconds / 3600)))

    await user.clear(hours)
    await user.type(hours, '5')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => {
      expect(writes(server.asked)).toHaveLength(1)
    })
    expect(writes(server.asked)).toEqual([
      {
        method: 'PUT',
        path: `/api/races/${String(SECOND.raceId)}/results/${String(SECOND.id)}`,
        body: {
          distanceKm: null,
          ascentM: null,
          descentM: null,
          seconds: 5 * 3600 + (SECOND.seconds % 3600),
        },
      },
    ])
    /* AND EVERY READER OF A RESULT ASKS AGAIN after the pencil, as after the entry: the page it goes
       back to is drawn from what was read before the change unless the three were dropped. */
    await waitFor(() => {
      expect(askedAfterTheWrite(server.asked, 'PUT')).toEqual(expect.arrayContaining(EVERY_READER_OF_A_RESULT))
    })
    server.stop()
  }, SLOW)

  it('says why the pencil was refused, and names nobody by a list that does not know him', async () => {
    /* The list answered without him (a result of somebody with no number, or a list read before
       he was given one): the row is named by the number the result carries. And the server refuses
       the change while his correction waits, which is a refusal of the one row and names no row. */
    const user = setupUser()
    const real = globalThis.fetch
    const server = serving(
      () =>
        new Response(JSON.stringify({ reason: 'hisSubmissionWaits' }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        }),
    )
    const served = globalThis.fetch

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/api/results/runners') ? new Response('[]', { status: 200 }) : served(input, init)

    renderAt(
      `/sr/kalendar/${WITH_RESULTS}/rezultati?trka=${String(SECOND.raceId)}&rezultat=${String(SECOND.id)}`,
      'superadmin',
    )

    expect(
      await screen.findByRole('heading', { level: 1, name: `Izmena rezultata: ${String(SECOND.memberNumber)}` }),
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Član već ima prijavu koja čeka za ovu trku. Prvo je odobri ili odbij u redu za proveru.',
    )
    expect(box('Sati', 0)).toHaveAttribute('aria-invalid', 'false')
    globalThis.fetch = real
    server.stop()
  }, SLOW)

  it('names the pencil and the x of a run by somebody with no number by the word for a member', async () => {
    const real = globalThis.fetch

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith('/api/results') || (init?.method ?? 'GET') !== 'GET') {
        return real(input, init)
      }

      const all: Result[] = await (await real(input)).json()

      return new Response(
        JSON.stringify(all.map((one) => (one.id === SECOND.id ? { ...one, memberNumber: null, runner: null } : one))),
        { status: 200 },
      )
    }

    renderAt(`/sr/kalendar/${WITH_RESULTS}`, 'superadmin')

    const table = await findTheResults()

    expect(within(table).getByRole('link', { name: 'Izmeni rezultat: Član lige' })).toBeVisible()
    expect(within(table).getByRole('button', { name: 'Obriši: Član lige' })).toBeVisible()
    globalThis.fetch = real
  }, SLOW)

  it('names the edit screen and its member box of a run by somebody with no number by the word for a member, and still saves', async () => {
    /* The heading and the member box are named from the result, and a result of somebody with no number
       has none: the word „null" is what a number of nothing read as before. The pencil's row is
       refused when it names nobody, so it must keep a name to name, and it sends the figures alone. */
    const user = setupUser()
    const server = serving(() => new Response(null, { status: 204 }))
    const served = globalThis.fetch

    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).endsWith('/api/results') || (init?.method ?? 'GET') !== 'GET') {
        return served(input, init)
      }

      const all: Result[] = await (await served(input)).json()

      return new Response(
        JSON.stringify(all.map((one) => (one.id === SECOND.id ? { ...one, memberNumber: null, runner: null } : one))),
        { status: 200 },
      )
    }

    renderAt(
      `/sr/kalendar/${WITH_RESULTS}/rezultati?trka=${String(SECOND.raceId)}&rezultat=${String(SECOND.id)}`,
      'superadmin',
    )

    expect(await screen.findByRole('heading', { level: 1, name: 'Izmena rezultata: Član lige' })).toBeVisible()
    expect(screen.getByLabelText(/^Član/)).toHaveDisplayValue('Član lige')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => {
      expect(writes(server.asked)).toHaveLength(1)
    })
    expect(writes(server.asked)[0]?.path).toBe(`/api/races/${String(SECOND.raceId)}/results/${String(SECOND.id)}`)
    globalThis.fetch = served
    server.stop()
  }, SLOW)

  it('deletes the result of its own row through the race it is on, and takes the row away at once', async () => {
    const user = setupUser()
    const server = serving(() => new Response(null, { status: 204 }))

    const { router } = renderAt(`/sr/kalendar/${WITH_RESULTS}`, 'superadmin')

    const table = await findTheResults()
    const row = must(within(table).getAllByRole('row').slice(1)[1], 'the second row')
    const ask = within(row).getByRole('button', { name: /^Obriši: / })

    /* The cross every deletion on the portal is drawn with since 20.10.2026, and its word for a
       reader is the one it always had. */
    expect(ask.querySelector('svg')?.getAttribute('data-symbol')).toBe('cross')
    expect(ask).toHaveTextContent('Obriši')

    await user.click(ask)
    await sayYes(user, 'Obriši rezultat?')

    await waitFor(() => {
      expect(within(table).getAllByRole('row').slice(1)).toHaveLength(ITS_RESULTS.length - 1)
    })
    expect(writes(server.asked)).toEqual([
      {
        method: 'DELETE',
        path: `/api/races/${String(SECOND.raceId)}/results/${String(SECOND.id)}`,
        body: {},
      },
    ])

    /* AND EVERY READER OF A RESULT ASKS AGAIN after the x. The page stays where it is, so nothing
       is read at once: the three are dropped from the cache, and that shows when the event is
       opened again from another screen, which has to go to the server for each of them. */
    await router.navigate('/sr/kalendar')
    expect(await screen.findByRole('heading', { level: 1, name: 'Kalendar' })).toBeVisible()
    await router.navigate(`/sr/kalendar/${WITH_RESULTS}`)
    await findTheResults()
    await waitFor(() => {
      expect(askedAfterTheWrite(server.asked, 'DELETE')).toEqual(expect.arrayContaining(EVERY_READER_OF_A_RESULT))
    })
    server.stop()
  }, SLOW)

  it('says why the x was refused beside the row it was pressed on', async () => {
    const user = setupUser()
    const server = serving(
      () =>
        new Response(JSON.stringify({ reason: 'hisSubmissionWaits' }), {
          status: 409,
          headers: { 'content-type': 'application/json' },
        }),
    )

    renderAt(`/sr/kalendar/${WITH_RESULTS}`, 'superadmin')

    const table = await findTheResults()
    const row = must(within(table).getAllByRole('row').slice(1)[1], 'the second row')
    const ask = within(row).getByRole('button', { name: /^Obriši: / })

    await user.click(ask)
    await sayYes(user, 'Obriši rezultat?')

    const said = 'Član već ima prijavu koja čeka za ovu trku. Prvo je odobri ili odbij u redu za proveru.'

    expect(await within(row).findByText(said)).toBeVisible()
    /* Beside that row and no other. */
    expect(within(table).getAllByText(said)).toHaveLength(1)
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(ITS_RESULTS.length)
    server.stop()
  }, SLOW)
})
