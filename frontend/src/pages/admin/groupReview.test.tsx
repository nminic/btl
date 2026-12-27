import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PER_PAGE } from '../../components/pageOf'
import { clearResourceCache } from '../../data/client'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import servedEvents from '../../test/mock/events.json'
import servedRaces from '../../test/mock/races.json'
import servedResults from '../../test/mock/results.json'
import servedRunners from '../../test/mock/results/runners.json'
import servedVerification from '../../test/mock/verification.json'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { forgetTheHand } from './lettersHand'

/**
 * THE GROUP REVIEW OF „DOGAĐAJI” („Odobri sve”, the plan `grupni-pregled-plan-v1.html`, accepted 21.12.2026), on the
 * screen, against the server the screen speaks to.
 *
 * <p>The set-up holds both states of every axis the review reads: a kind with two reports and a kind with one; a skipped
 * report that is NOT the last of its kind and an approved one that is NOT the first sent; a comment whose author ran at the
 * event and one whose author did not; two new races, which never go into a group; a refusal, a gone item and a broken way
 * each met on an item that is neither the first nor the last; and an item that arrives while the window stands. The order
 * the window sends in (reports, then the correction, then the comment) is not the order of age, whose oldest is the
 * correction.
 */

const ADDRESS = '/sr/administracija/dogadjaji'
const TODAY = '2026-07-11'

configure({ asyncUtilTimeout: SLOW / 2 })

type Served = Record<string, unknown>

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const E1 = must(
  servedEvents.find((event) => {
    const mine = servedRaces.filter((race) => race.eventId === event.id)

    return (
      event.date < TODAY &&
      event.kind === 'race' &&
      mine.length >= 2 &&
      mine.filter((race) => new Set(servedResults.filter((one) => one.raceId === race.id).map((one) => one.memberNumber)).size >= 2)
        .length >= 2
    )
  }),
  'a past event of two races with two members at each',
)
const BOTH = servedRaces.filter(
  (race) =>
    race.eventId === E1.id &&
    new Set(servedResults.filter((one) => one.raceId === race.id).map((one) => one.memberNumber)).size >= 2,
)
const FIRST = must(BOTH[0], 'the first race')
const SECOND = must(BOTH[1], 'the second race')
const R1 = { ...FIRST, name: `${FIRST.name} 21K` }
const R2 = { ...SECOND, name: `${SECOND.name} 10K` }
const RACES = servedRaces.map((race) => (race.id === R1.id ? R1 : race.id === R2.id ? R2 : race))
const COUNTED = must(servedResults.find((one) => one.raceId === R2.id), 'a counted result at the second race')
const E3 = must(
  servedEvents.find((one) => one.kind === 'race' && one.date < TODAY && one.id !== E1.id && servedRaces.some((race) => race.eventId === one.id)),
  'another past event',
)
const COPY = must(servedEvents.find((one) => one.id === 1120), 'the edition 2027 of Šidski novogodišnji maraton')

const COMMENT: Served = must(servedVerification.find((one) => one.queue === 'comments'), 'a comment in the mock')
const ANA = { memberNumber: '000901', firstName: 'Ana', lastName: 'Prva' }
const BOJAN = { memberNumber: '000902', firstName: 'Bojan', lastName: 'Drugi' }
const KATA = { memberNumber: '000903', firstName: 'Kata', lastName: 'Treća' }

function run(over: Served): Served {
  return {
    ...COMMENT,
    queue: 'results',
    kind: '',
    subjectId: '',
    body: '',
    rating: { organisation: 0, value: 0, ambience: 0 },
    raceKind: 'distance',
    distanceKm: 10,
    ascentM: 50,
    descentM: 50,
    eventKind: 'race',
    runSentAt: null,
    photoId: null,
    ...over,
  }
}

const A = run({ id: '501', date: '2026-07-05', memberNumber: ANA.memberNumber, who: 'Ana Prva', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3600 })
const B = run({ id: '502', date: '2026-07-06', memberNumber: BOJAN.memberNumber, who: 'Bojan Drugi', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3700 })
const K = run({ id: '511', date: '2026-07-08', memberNumber: KATA.memberNumber, who: 'Kata Treća', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3800 })
/* The oldest task of all is the correction, and the window still goes reports first. */
const C = run({
  id: '503',
  date: '2026-07-02',
  kind: 'correction',
  memberNumber: must(COUNTED.memberNumber, 'a member number'),
  who: 'Cvetko Treći',
  subject: R2.name,
  raceId: R2.id,
  raceDate: R2.date,
  seconds: COUNTED.seconds + 100,
})
const D = { ...COMMENT, id: '504', date: '2026-07-09', subjectId: String(E1.id), subject: E1.name, who: 'Dara Četvrta', memberNumber: must(COUNTED.memberNumber, 'n'), body: 'Odlična staza.' }
/* The same member, on an edition where he ran nowhere: barred (question 2). */
const E = { ...COMMENT, id: '505', date: '2026-07-10', subjectId: String(COPY.id), subject: COPY.name, who: 'Đorđe Peti', memberNumber: must(COUNTED.memberNumber, 'n'), body: 'Navijao sam.' }
const F = run({ id: '506', date: '2026-07-04', memberNumber: '000904', who: 'Filip Šesti', subject: 'Zimska trka Zemunski kej', eventName: 'Zimska trka Zemunski kej', raceId: null, raceDate: '2026-06-20', city: 'Beograd', country: 'RS', seconds: 2480, distanceKm: 8 })
const G = run({ id: '507', date: '2026-07-07', memberNumber: '000905', who: 'Goran Sedmi', subject: 'Nova trka 10 km', eventId: E3.id, eventName: E3.name, raceId: null, raceDate: E3.date, seconds: 2900 })

const WAITING = [A, B, C, D, E, F, G]

const servers: (() => void)[] = []

/** The waiting list, and decisions the server takes, or answers otherwise by the item. */
function theServer(queue: () => unknown[] = () => WAITING, decision: (id: string) => Response | Promise<Response> = () => json({ id: 1, state: 'approved' })) {
  const server = serverThat((path, init) => {
    const deciding = /^\/api\/verification\/(\d+)\/decision$/.exec(path)

    return path === '/api/verification'
      ? json(queue())
      : path === '/api/races'
        ? json(RACES)
        : path === '/api/results/runners'
          ? json([...servedRunners, ANA, BOJAN, KATA])
          : deciding !== null && init?.method === 'POST'
            ? decision(must(deciding[1], 'the id'))
            : null
  })

  servers.push(server.stop)

  return server
}

/** A box of a height and nothing else, what the window measures an item by. */
function boxOf(height: number): DOMRect {
  return { x: 0, y: 0, width: 0, height, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) }
}

/** One more door answered beside the ones `theServer` answers, stopped after the case as theirs are. */
function also(answers: Parameters<typeof serverThat>[0]): void {
  servers.push(serverThat(answers).stop)
}

/** The pictures asked for apart from the ones drawn (`new Image()`), which jsdom never loads: each answers as `answers` says. */
function picturesAskedApart(answers: () => 'load' | 'error'): string[] {
  const asked: string[] = []

  vi.spyOn(globalThis, 'Image').mockImplementation(function () {
    const apart = document.createElement('img')

    Object.defineProperty(apart, 'src', {
      set(address: string) {
        asked.push(address)
        queueMicrotask(() => apart.dispatchEvent(new Event(answers())))
      },
    })

    return apart
  })

  return asked
}

function writes(asked: Asked[]): string[] {
  return asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET').map((one) => one.path)
}

/** The clock of the page, which stands still until a case moves it, so that the half second is measured and not waited for. */
let clock = 0

beforeEach(() => {
  clearResourceCache()
  forgetTheHand()
  clock = 10_000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

/** Two frames of the page, in which a group a press brought is put on it and its half second begins. */
async function drawn(): Promise<void> {
  await act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
}

/** The group on the screen is drawn and this much of the clock goes by. */
async function later(ms: number): Promise<void> {
  await drawn()
  clock += ms
}

afterEach(() => {
  for (const stop of servers.splice(0).reverse()) {
    stop()
  }

  vi.restoreAllMocks()
})

async function opened(path = ADDRESS) {
  renderAt(path, 'superadmin', null, undefined, TODAY)
  await screen.findByRole('treegrid', { name: 'Događaji (administracija)' })
}

async function theWindow(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: 'Odobri sve' }))

  return screen.findByRole('dialog', { name: 'Grupni pregled: Događaji' })
}

/**
 * A press as a pointer gives it, by somebody answering: more than the half second of a group after what is on the screen was
 * drawn, a pointer put down and then the click. The cases of the half second press with `enter` and `clicked` instead.
 */
async function press(within: HTMLElement, name: string | RegExp): Promise<void> {
  const button = must(withinAll(within, name)[0], `the button ${String(name)}`)

  await later(600)
  fireEvent.pointerDown(button)
  fireEvent.click(button)
}

/**
 * A press of a pointer with no time given to it: its click of `detail` 1, away from where the window was opened from, which
 * the sheet would otherwise turn away by itself.
 */
function clicked(within: HTMLElement, name: string | RegExp): void {
  const button = must(withinAll(within, name)[0], `the button ${String(name)}`)

  fireEvent.pointerDown(button)
  fireEvent.click(button, { detail: 1, clientX: 500, clientY: 500 })
}

/** A press as the keyboard gives it: Enter on the button, a click of `detail` 0 with no pointer put down before it. */
function enter(within: HTMLElement, name: string | RegExp): void {
  fireEvent.click(must(withinAll(within, name)[0], `the button ${String(name)}`))
}

function withinAll(box: HTMLElement, name: string | RegExp): HTMLElement[] {
  return within(box).getAllByRole('button', { name })
}

const item = (who: string, subject: string, kind = 'Prijava') => `${kind}: ${who}, ${subject}`

/** Through every group to the confirmation, making ready all but the items named. */
async function toTheConfirmation(window: HTMLElement, skip: string[] = []): Promise<void> {
  for (const name of skip) {
    await press(window, `Preskoči: ${name}`)
  }

  for (let step = 0; step < 10 && within(window).queryByRole('button', { name: /^Odobri sve pregledane/ }) === null; step += 1) {
    await press(window, /^(Pregledane \(\d+\), dalje|Dalje)$/)
  }
}

/** Every item a hundred pixels high, and two and a half of them of room. */
function measuredAt(room: number, height = 100) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return boxOf(this.dataset.groupItem === undefined ? 0 : height)
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('group-review__group') ? room : 0
  })
}

describe('the button', () => {
  it('stands in „Zahteva akciju” and not in „Događaji”', async () => {
    const user = setupUser()

    theServer()
    await opened()

    expect(await screen.findByRole('button', { name: 'Odobri sve' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Događaji' }))

    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
  }, SLOW)

  it('is not drawn where nothing of the work list may go into a group (question 4)', async () => {
    theServer(() => [E, F, G])
    await opened()

    await screen.findByRole('button', { name: 'Zahteva akciju 3' })
    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
  }, SLOW)

  it('takes the kinds chosen: with only the comments chosen, the reports are not in the review', async () => {
    theServer()
    await opened(`${ADDRESS}?prikaz=akcija&vrsta=komentari`)

    const window = await theWindow()

    expect(window).toHaveTextContent('U pregledu su 2 stavke iz "Zahteva akciju" (vrste: Komentari)')
    expect(within(window).queryByRole('group', { name: item('Ana Prva', R1.name) })).toBeNull()
    expect(within(window).getByRole('group', { name: item('Dara Četvrta', E1.name, 'Komentar') })).toBeInTheDocument()
  }, SLOW)
})

describe('the review', () => {
  it('names its scope and what cannot go in, and goes kind by kind, reports first', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    expect(window).toHaveTextContent('U pregledu je 7 stavki iz "Zahteva akciju" (vrste: Prijave, Ispravke, Nove trke, Komentari)')
    expect(window).toHaveTextContent('Ne može u grupu: 3')
    /* The list of them stands in no paragraph (review of PR 967, N6). */
    expect(window.querySelector('p details, p ul')).toBeNull()
    expect(window).toHaveTextContent(`Komentar: Đorđe Peti, ${COPY.name}: autor više nema odobren rezultat na ovom događaju.`)
    expect(window).toHaveTextContent('Nova trka: Filip Šesti, Zimska trka Zemunski kej: trke nema u kalendaru, pa ide kroz "Upiši trku".')
    /* The first group is the reports; the correction, the oldest, is not on the screen yet. */
    expect(within(window).getByRole('group', { name: item('Ana Prva', R1.name) })).toBeInTheDocument()
    expect(within(window).getByRole('group', { name: item('Bojan Drugi', R1.name) })).toBeInTheDocument()
    expect(within(window).queryByRole('group', { name: item('Cvetko Treći', R2.name, 'Ispravka') })).toBeNull()
    expect(within(window).getByRole('list', { name: 'Koraci pregleda' })).toHaveTextContent('PrijaveIspravkeKomentariPotvrda')
  }, SLOW)

  it('publishes nothing before the last button: not a skip, not a step, not a letter, not a close', async () => {
    const server = theServer()

    await opened()

    const window = await theWindow()

    await press(window, `Preskoči: ${item('Bojan Drugi', R1.name)}`)
    expect(window).toHaveTextContent('preskočena, ostaje u radnoj listi')
    expect(within(window).getByRole('button', { name: 'Pregledane (1), dalje' })).toBeInTheDocument()
    /* Vrati takes the skip back, and skipping again puts it back. */
    await press(window, `Vrati: ${item('Bojan Drugi', R1.name)}`)
    expect(within(window).getByRole('button', { name: 'Pregledane (2), dalje' })).toBeInTheDocument()
    await press(window, `Preskoči: ${item('Bojan Drugi', R1.name)}`)

    fireEvent.keyDown(window, { key: 'o' })
    fireEvent.keyDown(window, { key: 'v' })
    await toTheConfirmation(window)
    fireEvent.keyDown(window, { key: 'o' })

    expect(window).toHaveTextContent('Spremno: 3')
    expect(window).toHaveTextContent('Preskočeno: 1')
    expect(within(window).getByRole('button', { name: 'Odobri sve pregledane (3)' })).toBeInTheDocument()

    /* Closing asks, because what was made ready is lost; going on keeps it. */
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    const asking = await screen.findByRole('dialog', { name: 'Zatvoriti pregled?' })

    expect(asking).toHaveTextContent('Pripremljene su 3 stavke, a nijedna nije odobrena.')
    fireEvent.click(within(asking).getByRole('button', { name: 'Nastavi pregled' }))
    const back = await screen.findByRole('dialog', { name: 'Grupni pregled: Događaji' })

    expect(within(back).getByRole('button', { name: 'Odobri sve pregledane (3)' })).toBeInTheDocument()
    fireEvent.click(within(back).getByRole('button', { name: 'Zatvori' }))
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Zatvoriti pregled?' })).getByRole('button', { name: 'Zatvori bez odobravanja' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(writes(server.asked)).toEqual([])
  }, SLOW)

  it('closes without asking where nothing is made ready', async () => {
    const server = theServer()

    await opened()

    const window = await theWindow()

    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(writes(server.asked)).toEqual([])
  }, SLOW)

  it('says „Dalje” over a group whose every item is skipped, and makes nothing of it ready', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    await press(window, `Preskoči: ${item('Ana Prva', R1.name)}`)
    await press(window, `Preskoči: ${item('Bojan Drugi', R1.name)}`)
    await press(window, 'Dalje')
    await press(window, 'Pregledane (1), dalje')
    await press(window, 'Pregledane (1), dalje')

    expect(within(window).getByRole('button', { name: 'Odobri sve pregledane (2)' })).toBeInTheDocument()
    expect(window).toHaveTextContent('Preskočeno: 2')
  }, SLOW)
})

describe('the sending', () => {
  it('approves exactly what was made ready, one by one in the order of the review, and says what became of each', async () => {
    /* The correction, sent second, was decided elsewhere; the comment, sent last, is gone. */
    const server = theServer(
      () => WAITING,
      (id) =>
        id === '503'
          ? json({ reason: 'O stavci je već odlučeno.' }, 409)
          : id === '504'
            ? new Response(null, { status: 404 })
            : json({ id: 1, state: 'approved' }),
    )

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window, [item('Bojan Drugi', R1.name)])
    await press(window, 'Odobri sve pregledane (3)')

    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).toEqual([
      '/api/verification/501/decision',
      '/api/verification/503/decision',
      '/api/verification/504/decision',
    ])
    const body = JSON.parse(String(must(server.asked.find((one) => one.path === '/api/verification/501/decision'), 'the first').init?.body))

    expect(body).toEqual({ approved: true, reason: '' })
    expect(window).toHaveTextContent('Odobreno: 1')
    expect(window).toHaveTextContent('Već odlučeno: 1')
    expect(window).toHaveTextContent('Nema je više: 1')
    /* Each item carries its own outcome, not the first one's. */
    const rowOf = (name: string) => must(within(window).getByText(name).closest('li'), `the outcome of ${name}`)

    expect(rowOf(item('Ana Prva', R1.name))).toHaveTextContent('Odobreno')
    expect(rowOf(item('Cvetko Treći', R2.name, 'Ispravka'))).toHaveTextContent('Već odlučenoO stavci je već odlučeno.')
    expect(rowOf(item('Dara Četvrta', E1.name, 'Komentar'))).toHaveTextContent('Nema je višeStavke više nema u radnoj listi.')
    /* Nothing to try again: every item reached the server. */
    expect(within(window).queryByRole('button', { name: /^Pokušaj ponovo/ })).toBeNull()

    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    /* The approved report has left the work list, the skipped one stays. */
    await waitFor(() => expect(screen.queryByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` })).toBeNull())
    expect(screen.getByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` })).toBeInTheDocument()
  }, SLOW)

  it('stops where the way breaks, and tries again only what was not sent', async () => {
    let broken = true
    const server = theServer(
      () => WAITING,
      (id) => (id === '502' && broken ? Promise.reject(new TypeError('offline')) : json({ id: 1, state: 'approved' })),
    )

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (4)')

    await within(window).findByText('Slanje je stalo.')
    expect(writes(server.asked)).toEqual(['/api/verification/501/decision', '/api/verification/502/decision'])
    expect(window).toHaveTextContent('Odobreno: 1')
    expect(window).toHaveTextContent('Nije poslato: 3')

    broken = false
    await press(window, 'Pokušaj ponovo (3)')

    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).toEqual([
      '/api/verification/501/decision',
      '/api/verification/502/decision',
      '/api/verification/502/decision',
      '/api/verification/503/decision',
      '/api/verification/504/decision',
    ])
    expect(window).toHaveTextContent('Odobreno: 4')
  }, SLOW)

  it('says the site is locked when it locks under the sending, and takes what was not sent again (owner, 22.10.2026)', async () => {
    let locked = true
    const challenge = () => new Response('', { status: 401, headers: { 'www-authenticate': 'Basic realm="restricted"' } })
    const server = theServer(
      () => WAITING,
      (id) => (id === '502' && locked ? challenge() : json({ id: 1, state: 'approved' })),
    )

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (4)')

    await within(window).findByText('Slanje je stalo.')
    expect(within(window).getByRole('alert')).toHaveTextContent(sr.server.locked)
    expect(within(window).getByRole('link', { name: sr.server.lockedOpen })).toHaveAttribute('href', '/sr')
    expect(writes(server.asked)).toEqual(['/api/verification/501/decision', '/api/verification/502/decision'])
    expect(window).toHaveTextContent('Nije poslato: 3')

    locked = false
    await press(window, 'Pokušaj ponovo (3)')

    await within(window).findByText('Završeno.')
    expect(writes(server.asked).slice(2)).toEqual([
      '/api/verification/502/decision',
      '/api/verification/503/decision',
      '/api/verification/504/decision',
    ])
    expect(within(window).queryByRole('alert')).toBeNull()
    expect(window).toHaveTextContent('Odobreno: 4')
  }, SLOW)

  it('reads the work list again where the server said every item was decided elsewhere and none was approved', async () => {
    const server = theServer(() => WAITING, () => json({ reason: 'O stavci je već odlučeno.' }, 409))
    const reads = () => server.asked.filter((one) => one.path === '/api/verification' && (one.init?.method ?? 'GET') === 'GET').length

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    const before = reads()

    await press(window, 'Odobri sve pregledane (4)')
    await within(window).findByText('Završeno.')
    expect(window).toHaveTextContent('Već odlučeno: 4')
    await waitFor(() => expect(reads()).toBeGreaterThan(before))
  }, SLOW)

  it('reads the comments again where a comment was published', async () => {
    const server = theServer(() => [A, D], () => json({ id: 1, state: 'approved' }))
    const reads = () => server.asked.filter((one) => one.path === '/api/comments').length

    await opened()

    const window = await theWindow()

    await press(window, `Preskoči: ${item('Ana Prva', R1.name)}`)
    await toTheConfirmation(window)
    const before = reads()

    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    await waitFor(() => expect(reads()).toBeGreaterThan(before))
  }, SLOW)

  it('says what arrived while the window stood, and keeps it out of the review', async () => {
    let queue = WAITING
    const server = theServer(() => queue)

    await opened()

    const window = await theWindow()

    queue = [...WAITING, K]
    act(() => {
      clearResourceCache('verification')
    })
    await screen.findByRole('button', { name: 'Zahteva akciju 8' })
    await toTheConfirmation(window)

    expect(window).toHaveTextContent('Stigla je još 1 stavka dok je pregled bio otvoren; ona nije u ovom pregledu.')
    await press(window, 'Odobri sve pregledane (4)')
    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).not.toContain('/api/verification/511/decision')
  }, SLOW)
})

describe('whole items in groups', () => {
  it('shows as many whole items as the room holds, and makes ready only those it showed', async () => {
    measuredAt(250)
    const server = theServer(() => [A, B, K, C])

    await opened()

    const window = await theWindow()

    await within(window).findByText('Prijave 1 od 2')
    expect(within(window).getByRole('group', { name: item('Ana Prva', R1.name) })).toBeInTheDocument()
    expect(within(window).getByRole('group', { name: item('Bojan Drugi', R1.name) })).toBeInTheDocument()
    expect(within(window).queryByRole('group', { name: item('Kata Treća', R1.name) })).toBeNull()

    await press(window, 'Pregledane (2), dalje')
    expect(within(window).getByRole('group', { name: item('Kata Treća', R1.name) })).toBeInTheDocument()
    expect(window).toHaveTextContent('Spremno: 2')

    /* Back shows what was made ready, and changes nothing. */
    await press(window, 'Nazad')
    expect(within(window).getByRole('group', { name: item('Ana Prva', R1.name) })).toHaveTextContent('pripremljena')
    expect(window).toHaveTextContent('Spremno: 2')
    expect(writes(server.asked)).toEqual([])
  }, SLOW)

  it('stands an item taller than the room alone in its group', async () => {
    measuredAt(80)
    theServer(() => [A, B, C])
    await opened()

    const window = await theWindow()

    await within(window).findByText('Prijave 1 od 2')
    expect(within(window).getAllByRole('group')).toHaveLength(1)
  }, SLOW)
})

describe('the picture of a proof', () => {
  const P = run({ id: '520', date: '2026-07-03', memberNumber: KATA.memberNumber, who: 'Kata Treća', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3800, photoId: 77 })

  it('is not made ready before it arrives, nor once it has failed, and the confirmation says why', async () => {
    const server = theServer(() => [A, P])

    await opened()

    const window = await theWindow()
    const picture = await within(window).findByRole('img', { name: 'Slika dokaza uz rezultat: Kata Treća' })

    expect(within(window).getByRole('button', { name: 'Pregledane (1), dalje' })).toBeInTheDocument()
    fireEvent.load(picture)
    expect(within(window).getByRole('button', { name: 'Pregledane (2), dalje' })).toBeInTheDocument()
    fireEvent.error(picture)
    await press(window, 'Pregledane (1), dalje')

    expect(window).toHaveTextContent('Ne može u grupu: 1')
    expect(window).toHaveTextContent(`Prijava: Kata Treća, ${R1.name}: slika se ne može učitati, pa se ne može ni odobriti.`)
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).toEqual(['/api/verification/501/decision'])
  }, SLOW)

  it('is asked once more before sending: one that failed after it was made ready is not sent, and not on a second try', async () => {
    const server = theServer(() => [P, C])

    await opened()

    const window = await theWindow()

    fireEvent.load(await within(window).findByRole('img', { name: 'Slika dokaza uz rezultat: Kata Treća' }))
    await press(window, 'Pregledane (1), dalje')
    /* The report's group is behind, its picture still standing unseen; there it fails. */
    fireEvent.error(must(window.querySelector('img[alt="Slika dokaza uz rezultat: Kata Treća"]'), 'the picture, away'))
    await press(window, 'Pregledane (1), dalje')
    await press(window, 'Odobri sve pregledane (2)')

    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).toEqual(['/api/verification/503/decision'])
    expect(window).toHaveTextContent('Nije poslato: 1')
    expect(window).toHaveTextContent('Slika se ne može učitati, pa se ne može ni odobriti.')

    /* „Pokušaj ponovo” takes it (owner, 22.12.2026), and still sends nothing while the picture does not work. */
    picturesAskedApart(() => 'error')
    await press(window, 'Pokušaj ponovo (1)')
    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).toEqual(['/api/verification/503/decision'])
    expect(window).toHaveTextContent('Nije poslato: 1')
  }, SLOW)

  it('is asked once more by „Pokušaj ponovo”, and sent once it loads (review of PR 967, N2)', async () => {
    let works = false
    const asked = picturesAskedApart(() => (works ? 'load' : 'error'))

    const server = theServer(() => [P, C])

    await opened()

    const window = await theWindow()
    const picture = await within(window).findByRole('img', { name: 'Slika dokaza uz rezultat: Kata Treća' })
    const address = must(picture.getAttribute('src'), 'the address of the picture')

    fireEvent.load(picture)
    await press(window, 'Pregledane (1), dalje')
    fireEvent.error(must(window.querySelector('img[alt="Slika dokaza uz rezultat: Kata Treća"]'), 'the picture, away'))
    await press(window, 'Pregledane (1), dalje')
    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Završeno.')
    /* The first sending asks nothing of a picture that failed. */
    expect(asked).toEqual([])

    works = true
    await press(window, 'Pokušaj ponovo (1)')
    await waitFor(() => expect(window).toHaveTextContent('Odobreno: 2'))
    expect(asked).toEqual([address])
    expect(writes(server.asked)).toEqual(['/api/verification/503/decision', '/api/verification/520/decision'])
  }, SLOW)
})

describe('what an item shows, whole', () => {
  it('shows a run to a time limit, its proof, his words and the season, and a comment with no marks', async () => {
    const T = run({ id: '530', date: '2026-07-03', memberNumber: ANA.memberNumber, who: 'Ana Prva', subject: R1.name, raceId: R1.id, raceDate: '2027-03-01', raceKind: 'time', distanceKm: 12.5, seconds: 3600, link: 'https://rezultati.example/t', body: 'Sat je stao.' })
    const U = run({ id: '531', date: '2026-07-04', memberNumber: BOJAN.memberNumber, who: 'Bojan Drugi', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3900, link: 'nije adresa' })
    const Z = { ...COMMENT, id: '532', date: '2026-07-05', subjectId: String(E1.id), subject: E1.name, who: 'Zora Bez Ocene', memberNumber: must(COUNTED.memberNumber, 'n'), body: '', rating: { organisation: 0, value: 0, ambience: 0 } }

    also((path) => (path === '/api/frozen-seasons' ? json([{ season: 2027 }]) : null))
    theServer(() => [T, U, Z])
    await opened()

    const window = await theWindow()
    const timed = within(window).getByRole('group', { name: item('Ana Prva', R1.name) })

    expect(timed).toHaveTextContent('Pređeno')
    expect(within(timed).getByRole('link', { name: 'rezultati.example' })).toHaveAttribute('href', 'https://rezultati.example/t')
    expect(timed).toHaveTextContent('Sat je stao.')
    await waitFor(() => expect(timed).toHaveTextContent('Sezona 2027 je zamrznuta'))
    const unusable = within(window).getByRole('group', { name: item('Bojan Drugi', R1.name) })

    expect(unusable).toHaveTextContent('Član je poslao adresu koju portal ne otvara.')
    await press(window, 'Pregledane (2), dalje')
    expect(within(window).getByRole('group', { name: item('Zora Bez Ocene', E1.name, 'Komentar') })).toHaveTextContent('Bez ocene')
  }, SLOW)

  it('bars the correction and the comment while the results are not known, and still shows the reports', async () => {
    also((path) => (path === '/api/results' ? new Response(null, { status: 500 }) : null))
    theServer(() => [A, C, D])
    await opened()

    const window = await theWindow()

    expect(window).toHaveTextContent(`Ispravka: Cvetko Treći, ${R2.name}: rezultat koji se članu sada računa ne može da se prikaže, pa ispravka nema sa čim da se uporedi.`)
    expect(window).toHaveTextContent(`Komentar: Dara Četvrta, ${E1.name}: rezultati nisu učitani, pa se ne zna da li autor ima odobren rezultat.`)
    expect(within(window).getByRole('group', { name: item('Ana Prva', R1.name) })).toBeInTheDocument()
  }, SLOW)
})

describe('the keys and the presses of the window', () => {
  const P = run({ id: '520', date: '2026-07-03', memberNumber: KATA.memberNumber, who: 'Kata Treća', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3800, photoId: 77 })

  it('opens the picture of the item in focus with S, and with nothing else', async () => {
    theServer(() => [P, A])
    await opened()

    const window = await theWindow()
    const picture = must((await within(window).findByRole('img', { name: 'Slika dokaza uz rezultat: Kata Treća' })).closest('a'), 'its link')
    let opened_ = 0

    picture.addEventListener('click', (clicked) => {
      clicked.preventDefault()
      opened_ += 1
    })
    const hers = within(window).getByRole('button', { name: `Preskoči: ${item('Kata Treća', R1.name)}` })

    hers.focus()
    fireEvent.keyDown(hers, { key: 's', repeat: true })
    fireEvent.keyDown(hers, { key: 's', altKey: true })
    fireEvent.keyDown(hers, { key: 's', ctrlKey: true })
    fireEvent.keyDown(hers, { key: 's', metaKey: true })
    fireEvent.keyDown(hers, { key: 'o' })
    expect(opened_).toBe(0)
    fireEvent.keyDown(hers, { key: 'S' })
    expect(opened_).toBe(1)
    /* On an item with no picture, S opens nothing. */
    const his = within(window).getByRole('button', { name: `Preskoči: ${item('Ana Prva', R1.name)}` })

    his.focus()
    fireEvent.keyDown(his, { key: 's' })
    expect(opened_).toBe(1)
  }, SLOW)

  it('says the picture had not arrived when the group was pressed on', async () => {
    const server = theServer(() => [P, A])

    await opened()

    const window = await theWindow()

    await press(window, 'Pregledane (1), dalje')
    expect(window).toHaveTextContent(`Prijava: Kata Treća, ${R1.name}: slika nije stigla do pritiska na "Pregledane".`)
    /* Back to the group, where the picture arrives; a second press makes it ready. */
    await press(window, 'Nazad')
    fireEvent.load(await within(window).findByRole('img', { name: 'Slika dokaza uz rezultat: Kata Treća' }))
    await press(window, 'Pregledane (2), dalje')
    expect(within(window).getByRole('button', { name: 'Odobri sve pregledane (2)' })).toBeInTheDocument()
    expect(writes(server.asked)).toEqual([])
  }, SLOW)

  /* Review of PR 963, round 4, N3: a report with no picture at all was said to have waited for one. */
  it('says of an item brought back and passed by that it was not reviewed, and nothing of a picture', async () => {
    let first = 100

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return boxOf(this.dataset.groupItem === undefined ? 0 : this.dataset.groupItem === A.id ? first : 100)
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('group-review__group') ? 250 : 0
    })
    theServer(() => [A, B, K])
    await opened()

    const window = await theWindow()
    const layOutAgain = (height: number) => {
      first = height
      fireEvent(globalThis.window, new Event('resize'))
    }
    const second = item('Bojan Drugi', R1.name)

    /* Made ready with the first, then the first grows and the second stands with the third. */
    await press(window, 'Pregledane (2), dalje')
    layOutAgain(200)
    await press(window, `Preskoči: ${second}`)
    await press(window, `Vrati: ${second}`)
    /* Brought back, it wears no mark. */
    expect(within(window).getByRole('group', { name: second })).not.toHaveTextContent('pripremljena')
    /* The first shrinks, and the second goes back into the group already passed. */
    layOutAgain(100)
    await press(window, 'Pregledane (1), dalje')
    expect(window).toHaveTextContent(`Prijava: Bojan Drugi, ${R1.name}: preskočena pa vraćena, a još nije pregledana.`)
    expect(within(window).getByRole('button', { name: 'Odobri sve pregledane (2)' })).toBeInTheDocument()
  }, SLOW)

  it('sends nothing for a press on „Odobri sve pregledane (0)”', async () => {
    const server = theServer(() => [A])

    await opened()

    const window = await theWindow()

    await press(window, `Preskoči: ${item('Ana Prva', R1.name)}`)
    await press(window, 'Dalje')
    await press(window, 'Odobri sve pregledane (0)')
    expect(writes(server.asked)).toEqual([])
  }, SLOW)

  it('answers no second press and no step back while it sends, says how far it is, and says a refusal word for word', async () => {
    let answer: (said: Response) => void = () => undefined
    const server = theServer(
      () => [A, B],
      (id) =>
        id === '501'
          ? new Promise<Response>((done) => {
              answer = done
            })
          : json({ reason: 'Član već ima rezultat na toj trci, pa prijava ne može da se odobri.' }, 409),
    )

    await opened()

    const window = await theWindow()

    await press(window, 'Pregledane (2), dalje')
    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Šalje se 1 od 2.')
    await press(window, 'Odobri sve pregledane (2)')
    await press(window, 'Nazad')
    expect(within(window).getByRole('button', { name: 'Odobri sve pregledane (2)' })).toBeInTheDocument()

    await act(async () => {
      answer(json({ id: 1, state: 'approved' }))
      await Promise.resolve()
    })
    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).toEqual(['/api/verification/501/decision', '/api/verification/502/decision'])
    expect(window).toHaveTextContent('Server je odbio: 1')
    expect(window).toHaveTextContent('Član već ima rezultat na toj trci, pa prijava ne može da se odobri.')
  }, SLOW)

  it('lays the groups out again when a size changes, and keeps what was made ready on its item', async () => {
    let height = 100
    const watched: (() => void)[] = []

    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(heard: () => void) {
          watched.push(heard)
        }

        observe(): void {}

        disconnect(): void {}
      },
    )
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return boxOf(this.dataset.groupItem === undefined ? 0 : height)
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('group-review__group') ? 250 : 0
    })
    theServer(() => [A, B, K])
    await opened()

    const window = await theWindow()

    await within(window).findByText('Prijave 1 od 2')
    height = 200
    act(() => {
      for (const heard of watched) {
        heard()
      }
    })
    await within(window).findByText('Prijave 1 od 3')
    expect(within(window).getAllByRole('group')).toHaveLength(1)
    vi.unstubAllGlobals()
  }, SLOW)
})

describe('the scope is what „Zahteva akciju” shows', () => {
  it('takes the search: only the tasks of the lines it keeps', async () => {
    const user = setupUser()

    theServer()
    await opened()
    expect(await screen.findByRole('button', { name: 'Odobri sve' })).toBeInTheDocument()
    await user.type(screen.getByRole('searchbox'), COPY.name)
    /* The edition holds only the comment whose author ran nowhere there, so nothing may go into a group. */
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull())
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), E3.name)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull())
    /* And the first event keeps its four, without the new races and the other edition's comment. */
    await user.clear(screen.getByRole('searchbox'))
    await user.type(screen.getByRole('searchbox'), E1.name)

    const window = await theWindow()

    expect(window).toHaveTextContent('U pregledu su 4 stavke iz "Zahteva akciju" (vrste: Prijave, Ispravke, Komentari)')
  }, SLOW)

  it('takes every page and not only the one drawn', async () => {
    const pastEvents = [...new Set(servedRaces.filter((one) => one.date < TODAY).map((one) => one.eventId))]
      .flatMap((id) => servedEvents.filter((one) => one.id === id && one.kind === 'race'))
      .slice(0, PER_PAGE + 2)
    const many = pastEvents.map((one, at) => {
      const itsRace = must(servedRaces.find((race) => race.eventId === one.id), 'a race of the event')

      return run({ id: String(800 + at), date: '2026-07-05', memberNumber: ANA.memberNumber, who: 'Ana Prva', subject: itsRace.name, raceId: itsRace.id, raceDate: itsRace.date, seconds: 3600 })
    })

    expect(many).toHaveLength(PER_PAGE + 2)
    theServer(() => many)
    await opened()

    const window = await theWindow()

    expect(window).toHaveTextContent(`U pregledu su ${String(PER_PAGE + 2)} stavke iz "Zahteva akciju" (vrste: Prijave`)
  }, SLOW)
})

/*
 * THE CORRECTIONS OF THE REVIEW OF PR 963 (`rec-963.md`): V1, V2 and V3, and the owner's decisions of 22.12.2026, (d), (e)
 * and (f) (PDL „[ODLUKE 22.12.2026, vlasnik, grupni pregled, Događaji]”).
 */

describe('V2: only what was made ready is sent', () => {
  const PICTURED = run({ id: '520', date: '2026-07-03', memberNumber: KATA.memberNumber, who: 'Kata Treća', subject: R1.name, raceId: R1.id, raceDate: R1.date, seconds: 3800, photoId: 77 })

  it('leaves out an item whose picture had not arrived at the press, though it was not skipped (PDL 11.10.2026)', async () => {
    const server = theServer(() => [PICTURED, A])

    await opened()

    const window = await theWindow()

    /* Its picture is drawn and never loads, and the press comes anyway: the picture is not „failed” but not arrived. */
    await within(window).findByRole('img', { name: 'Slika dokaza uz rezultat: Kata Treća' })
    await press(window, 'Pregledane (1), dalje')
    expect(window).toHaveTextContent('Spremno: 1')
    await press(window, 'Odobri sve pregledane (1)')

    await within(window).findByText('Završeno.')
    expect(writes(server.asked)).toEqual(['/api/verification/501/decision'])
    expect(window).toHaveTextContent('Odobreno: 1')
    expect(window).not.toHaveTextContent('Nije poslato')
  }, SLOW)
})

describe('V3: what was not approved stays in the work list', () => {
  it('keeps an item the server refused in „Zahteva akciju”, and takes the approved one out', async () => {
    const server = theServer(
      () => [A, B],
      (id) => (id === '501' ? json({ reason: 'Član već ima rezultat na toj trci, pa prijava ne može da se odobri.' }, 409) : json({ id: 1, state: 'approved' })),
    )

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Završeno.')
    expect(window).toHaveTextContent('Server je odbio: 1')
    expect(window).toHaveTextContent('Odobreno: 1')
    expect(writes(server.asked)).toEqual(['/api/verification/501/decision', '/api/verification/502/decision'])

    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(screen.queryByRole('button', { name: `Odobri prijavu: Bojan Drugi, ${R1.name}` })).toBeNull())
    expect(screen.getByRole('button', { name: `Odobri prijavu: Ana Prva, ${R1.name}` })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Zahteva akciju 1' })).toBeInTheDocument()
  }, SLOW)
})

describe('(d) a 5xx is „Nije poslato”', () => {
  it('goes on past it, says it was not sent, and takes it again in „Pokušaj ponovo”, once and alone', async () => {
    let trouble = true
    const server = theServer(
      () => WAITING,
      (id) => (id === '502' && trouble ? new Response(null, { status: 502 }) : json({ id: 1, state: 'approved' })),
    )

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (4)')

    await within(window).findByText('Završeno.')
    /* The way was not broken by it: the two after it were sent. */
    expect(writes(server.asked)).toEqual([
      '/api/verification/501/decision',
      '/api/verification/502/decision',
      '/api/verification/503/decision',
      '/api/verification/504/decision',
    ])
    expect(window).toHaveTextContent('Odobreno: 3')
    expect(window).toHaveTextContent('Nije poslato: 1')
    expect(window).not.toHaveTextContent('Server je odbio')
    expect(window).not.toHaveTextContent('Slanje je stalo.')

    trouble = false
    await press(window, 'Pokušaj ponovo (1)')
    await waitFor(() => expect(window).toHaveTextContent('Odobreno: 4'))
    expect(writes(server.asked).slice(4)).toEqual(['/api/verification/502/decision'])
    expect(within(window).queryByRole('button', { name: /^Pokušaj ponovo/ })).toBeNull()
  }, SLOW)
})

describe('the retry of an item whose decision had landed after all (review of PR 963, round 2, N4)', () => {
  it('says it has been decided', async () => {
    let first = true

    theServer(
      () => [A],
      () => {
        if (first) {
          first = false

          return new Response(null, { status: 502 })
        }

        return json({ reason: 'O stavci je već odlučeno.' }, 409)
      },
    )
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    await press(window, 'Pokušaj ponovo (1)')
    await waitFor(() => expect(window).toHaveTextContent('Već odlučeno'))
    expect(window).not.toHaveTextContent('Server je odbio')
  }, SLOW)
})

describe('(e) the half second of a new group', () => {
  const CORRECTION = item('Cvetko Treći', R2.name, 'Ispravka')
  const COMMENTED = item('Dara Četvrta', E1.name, 'Komentar')
  const ONWARD = /^(Pregledane \(\d+\), dalje|Dalje)$/
  const HANDS = [
    ['the keyboard', (window: HTMLElement, name: string | RegExp) => enter(window, name)],
    ['a pointer', (window: HTMLElement, name: string | RegExp) => clicked(window, name)],
  ] as const

  const stands = (window: HTMLElement, name: string) => expect(within(window).getByRole('group', { name })).toBeInTheDocument()
  const ana = item('Ana Prva', R1.name)

  async function theReview(): Promise<HTMLElement> {
    theServer()
    await opened()

    return theWindow()
  }

  /* The press that opened the window brought its first group, so a press of „Pregledane” in it is the second one. */
  it.each(HANDS)('counts no press of %s in the half second after the window opened, and counts one after', async (_, by) => {
    const window = await theReview()

    by(window, ONWARD)
    stands(window, ana)
    await later(499)
    by(window, ONWARD)
    stands(window, ana)
    await later(1)
    by(window, ONWARD)
    stands(window, CORRECTION)
  }, SLOW)

  it.each(HANDS)('counts no second press of %s in the half second of the group „Pregledane” brought, and counts one after', async (_, by) => {
    const window = await theReview()

    await later(600)
    by(window, ONWARD)
    stands(window, CORRECTION)
    by(window, ONWARD)
    stands(window, CORRECTION)
    await later(200)
    by(window, ONWARD)
    stands(window, CORRECTION)
    expect(window).toHaveTextContent('Spremno: 2')
    /* Counted from the group, not from the presses that were turned away. */
    await later(300)
    by(window, ONWARD)
    stands(window, COMMENTED)
    expect(window).toHaveTextContent('Spremno: 3')
  }, SLOW)

  it('turns away a key after a click, and a double click, as a second press (owner, 22.12.2026, (g))', async () => {
    const window = await theReview()

    await later(600)
    clicked(window, ONWARD)
    fireEvent.click(must(withinAll(window, ONWARD)[0], 'the button'), { detail: 2 })
    enter(window, ONWARD)
    stands(window, CORRECTION)
  }, SLOW)

  /* „Nazad” brings a group, from a group and from the confirmation, so the half second runs from it (owner, 22.12.2026, (i)). */
  it.each(HANDS)('counts no press of %s in the half second of a group „Nazad” brought, from a group or the confirmation', async (_, by) => {
    const window = await theReview()

    await press(window, ONWARD)
    await press(window, ONWARD)
    stands(window, COMMENTED)

    await later(600)
    by(window, 'Nazad')
    stands(window, CORRECTION)
    by(window, ONWARD)
    stands(window, CORRECTION)
    await later(500)
    by(window, ONWARD)
    stands(window, COMMENTED)

    await press(window, ONWARD)
    expect(within(window).getByRole('button', { name: /^Odobri sve pregledane/ })).toBeInTheDocument()
    await later(600)
    by(window, 'Nazad')
    stands(window, COMMENTED)
    by(window, ONWARD)
    stands(window, COMMENTED)
    await later(500)
    by(window, ONWARD)
    expect(within(window).getByRole('button', { name: /^Odobri sve pregledane/ })).toBeInTheDocument()
  }, SLOW)

  /* „Preskoči” brings no group: it neither ends a half second that runs nor starts one. */
  it.each(HANDS)('leaves the half second as it is over „Preskoči” of %s', async (_, by) => {
    const window = await theReview()

    by(window, /^Preskoči: Prijava: Ana Prva/)
    by(window, ONWARD)
    stands(window, ana)
    await later(600)
    by(window, /^Vrati: Prijava: Ana Prva/)
    by(window, ONWARD)
    stands(window, CORRECTION)
  }, SLOW)

  /**
   * The groups laid out again by themselves (a new measuring, as when an item gets shorter): the group on the screen, the
   * third report alone, becomes the group of all three.
   */
  async function onTheSecondGroup() {
    let height = 100

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return boxOf(this.dataset.groupItem === undefined ? 0 : height)
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('group-review__group') ? 250 : 0
    })
    theServer(() => [A, B, K, C])
    await opened()

    const window = await theWindow()

    await within(window).findByText('Prijave 1 od 2')
    await press(window, 'Pregledane (2), dalje')
    stands(window, item('Kata Treća', R1.name))

    return {
      window,
      layOutAgain() {
        height = 50
        fireEvent(globalThis.window, new Event('resize'))
        stands(window, ana)
      },
    }
  }

  it.each(HANDS)('counts a press of %s at once where the groups were laid out again with no half second running (owner, 22.12.2026, (i))', async (_, by) => {
    const { window, layOutAgain } = await onTheSecondGroup()

    await later(600)
    layOutAgain()
    by(window, ONWARD)
    stands(window, item('Cvetko Treći', R2.name, 'Ispravka'))
  }, SLOW)

  it.each(HANDS)('keeps the half second of the press over groups laid out again, and does not start it anew, for %s', async (_, by) => {
    const { window, layOutAgain } = await onTheSecondGroup()

    await later(300)
    layOutAgain()
    by(window, ONWARD)
    stands(window, ana)
    /* 550 ms after the group the press brought, and 250 ms after the groups were laid out again. */
    await later(250)
    by(window, ONWARD)
    stands(window, item('Cvetko Treći', R2.name, 'Ispravka'))
  }, SLOW)
})

describe('the focus stays in the window while the review goes on (review of PR 963, S1)', () => {
  const title = (window: HTMLElement) => within(window).getByRole('heading', { name: 'Grupni pregled: Događaji' })

  /** A press of a reader who stands on the button, as a keyboard does and a pointer does in most browsers. */
  async function pressedWithTheFocus(window: HTMLElement, name: string | RegExp): Promise<void> {
    must(withinAll(window, name)[0], `the button ${String(name)}`).focus()
    await press(window, name)
  }

  it('goes to the title whenever the button pressed leaves with its step, and stays where a button stays', async () => {
    let trouble = true

    theServer(
      () => [A, C],
      (id) => (id === '501' && trouble ? new Response(null, { status: 502 }) : json({ id: 1, state: 'approved' })),
    )
    await opened()

    const window = await theWindow()

    expect(title(window)).toHaveFocus()
    await pressedWithTheFocus(window, 'Pregledane (1), dalje')
    /* The same button, over the next group. */
    expect(withinAll(window, 'Pregledane (1), dalje')[0]).toHaveFocus()
    /* „Nazad” onto the first group, which has none. */
    await pressedWithTheFocus(window, 'Nazad')
    expect(title(window)).toHaveFocus()
    await pressedWithTheFocus(window, 'Pregledane (1), dalje')
    await pressedWithTheFocus(window, 'Pregledane (1), dalje')
    expect(title(window)).toHaveFocus()
    await pressedWithTheFocus(window, 'Nazad')
    expect(title(window)).toHaveFocus()
    await pressedWithTheFocus(window, 'Pregledane (1), dalje')
    await pressedWithTheFocus(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Završeno.')
    expect(title(window)).toHaveFocus()
    trouble = false
    await pressedWithTheFocus(window, 'Pokušaj ponovo (1)')
    await waitFor(() => expect(within(window).queryByRole('button', { name: /^Pokušaj ponovo/ })).toBeNull())
    await waitFor(() => expect(title(window)).toHaveFocus())
  }, SLOW)
})

describe('the focus stays in the window over the question of closing (review of PR 979, S2)', () => {
  const titled = (name: string) => screen.getByRole('heading', { name })

  /** The first group made ready, so that closing asks, and a reader left standing on a button of the step. */
  async function withSomethingReady() {
    theServer(() => [A, C])
    await opened()

    const window = await theWindow()

    await press(window, 'Pregledane (1), dalje')
    must(withinAll(window, 'Pregledane (1), dalje')[0], 'the button').focus()

    return window
  }

  /** Escape as it reaches the portal: on what has the focus. */
  const escape = () => fireEvent.keyDown(must(document.activeElement, 'the focus'), { key: 'Escape' })

  it('from a group to the question, where a second Escape still answers', async () => {
    await withSomethingReady()

    escape()
    expect(titled('Zatvoriti pregled?')).toHaveFocus()
    escape()
    expect(screen.queryByRole('heading', { name: 'Zatvoriti pregled?' })).toBeNull()
  }, SLOW)

  it('from the question back to the review by Escape on one of its answers', async () => {
    await withSomethingReady()

    escape()
    screen.getByRole('button', { name: 'Zatvori bez odobravanja' }).focus()
    escape()
    expect(titled('Grupni pregled: Događaji')).toHaveFocus()
  }, SLOW)

  it('from the question back to the review by the press that goes on', async () => {
    const window = await withSomethingReady()

    escape()
    screen.getByRole('button', { name: 'Nastavi pregled' }).focus()
    await press(window, 'Nastavi pregled')
    expect(window.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  }, SLOW)

  it('while the sending is out', async () => {
    theServer(
      () => [A],
      () => new Promise<Response>(() => undefined),
    )
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    must(withinAll(window, 'Odobri sve pregledane (1)')[0], 'the button').focus()
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText(/^Šalje se 1 od 1/)
    expect(window.contains(document.activeElement)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
  }, SLOW)
})

describe('the half second, by the frame and by a press inside it', () => {
  const ONWARD = 'Pregledane (1), dalje'

  /* The clock starts at the second frame after the group is on the page (review of PR 963, round 4, N2). */
  it('does not run from the first frame', async () => {
    let frames: FrameRequestCallback[] = []
    const frame = () =>
      act(async () => {
        const now = frames

        frames = []
        now.forEach((run) => run(0))
      })

    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((run) => frames.push(run))
    theServer(() => [A, C])
    await opened()

    const window = await theWindow()

    await frame()
    clock += 600
    enter(window, ONWARD)
    expect(within(window).getByRole('group', { name: item('Ana Prva', R1.name) })).toBeInTheDocument()
    await frame()
    clock += 600
    enter(window, ONWARD)
    expect(within(window).getByRole('group', { name: item('Cvetko Treći', R2.name, 'Ispravka') })).toBeInTheDocument()
  }, SLOW)

  /* „Nazad” brings a group even where it is pressed while the half second runs (review of PR 963, round 4, N1). */
  it('starts anew with a „Nazad” pressed while it runs', async () => {
    theServer(() => [A, C])
    await opened()

    const window = await theWindow()
    const first = () => expect(within(window).getByRole('group', { name: item('Ana Prva', R1.name) })).toBeInTheDocument()

    await later(600)
    enter(window, ONWARD)
    await later(300)
    enter(window, 'Nazad')
    first()
    await later(300)
    enter(window, ONWARD)
    first()
    await later(200)
    enter(window, ONWARD)
    expect(within(window).getByRole('group', { name: item('Cvetko Treći', R2.name, 'Ispravka') })).toBeInTheDocument()
  }, SLOW)
})

describe('(f) the focus when the review closes', () => {
  it('goes to the title of the work list when „Odobri sve” is no more, and is left to the sheet where it is', async () => {
    theServer(() => [A, B])
    await opened()

    const opener = await screen.findByRole('button', { name: 'Odobri sve' })

    opener.focus()
    fireEvent.click(opener)

    const window = await screen.findByRole('dialog', { name: 'Grupni pregled: Događaji' })

    await toTheConfirmation(window, [item('Bojan Drugi', R1.name)])
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    /* One item stays, so the button is drawn and the sheet gives the focus back to it. */
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Odobri sve' }))

    /* A second review, of the one that stayed, which leaves nothing for the button. */
    const again = screen.getByRole('button', { name: 'Odobri sve' })

    again.focus()
    fireEvent.click(again)

    const second = await screen.findByRole('dialog', { name: 'Grupni pregled: Događaji' })

    await toTheConfirmation(second)
    await press(second, 'Odobri sve pregledane (1)')
    await within(second).findByText('Završeno.')
    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
    fireEvent.click(within(second).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const title = await screen.findByRole('button', { name: /^Zahteva akciju/ })

    await waitFor(() => expect(document.activeElement).toBe(title))
    expect(title).toHaveAttribute('aria-pressed', 'true')
  }, SLOW)

  it('does not take the focus where the sheet closed over a button that stays, whoever had the focus before', async () => {
    theServer(() => [A, B])
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window, [item('Bojan Drugi', R1.name)])
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: 'Odobri sve' })).toBeInTheDocument()
    expect(document.activeElement).toBe(document.body)
  }, SLOW)
})

describe('V1: a new group stands at its own top', () => {
  it('puts the scroll of the box of the groups back at its start when the group changes, forward and back', async () => {
    theServer()
    await opened()

    const window = await theWindow()
    const box = must(window.querySelector<HTMLElement>('.group-review__group'), 'the box of the groups')

    box.scrollTop = 150
    expect(box.scrollTop).toBe(150)
    await press(window, 'Pregledane (2), dalje')
    expect(box.scrollTop).toBe(0)

    box.scrollTop = 90
    await press(window, 'Nazad')
    expect(box.scrollTop).toBe(0)
  }, SLOW)

  it('brings the start of the group on the screen where the press left it above', async () => {
    theServer()
    await opened()

    const window = await theWindow()
    const brought: string[] = []

    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        brought.push(this.className)
      },
    })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('group-review__who') ? { ...boxOf(20), top: -30, bottom: -10 } : boxOf(0)
    })
    await press(window, 'Pregledane (2), dalje')
    expect(brought).toEqual(['group-review__group'])
    /* To the confirmation, which draws no group and brings none, and back from it to the last group, which does. */
    await press(window, 'Pregledane (1), dalje')
    await press(window, 'Pregledane (1), dalje')
    expect(brought).toHaveLength(2)
    await press(window, 'Nazad')
    expect(brought).toEqual(['group-review__group', 'group-review__group', 'group-review__group'])
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  }, SLOW)
})

describe('the sentences of the lector (PR 963)', () => {
  it('says one prepared item as „još nije odobrena”', async () => {
    theServer(() => [A, B])
    await opened()

    const window = await theWindow()

    await press(window, `Preskoči: ${item('Bojan Drugi', R1.name)}`)
    await press(window, 'Pregledane (1), dalje')
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    expect(await screen.findByRole('dialog', { name: 'Zatvoriti pregled?' })).toHaveTextContent('Pripremljena je 1 stavka, a još nije odobrena.')
  }, SLOW)
})
