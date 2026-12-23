import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ClockProvider } from '../../clock/ClockProvider'
import { clearResourceCache } from '../../data/client'
import type { RosterRow, RosterTaskKind } from '../../data/types'
import { I18nProvider } from '../../i18n/I18nProvider'
import { RoleProvider } from '../../roles/RoleProvider'
import { SessionProvider } from '../../session/SessionProvider'
import { forgetTheRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { must } from '../../test/at'
import servedRoster from '../../test/mock/roster.json'
import servedVerification from '../../test/mock/verification.json'
import { moderatorWith, renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { forgetTheHand } from './lettersHand'
import { Roster as RosterScreen } from './Roster'

/**
 * THE GROUP REVIEW OF „TAKMIČARI” („Odobri sve”, the plan `grupni-pregled-plan-v1.html`), on the screen, against the server the
 * screen speaks to. What the window does whatever it holds (the half second, the scroll, the closing asked first) is asked of
 * „Događaji” (`groupReview.test.tsx`).
 *
 * <p>Both states of every axis: one member with a biography and a photograph, and another of the very same name with a photograph
 * alone, so the head can count neither items nor names; a payment beside a biography; a row whose item the queue has not and an
 * item whose row says nothing waits; a picture that arrives, one on its way and one that fails; an item refused, gone and
 * changed that is not the first sent. The oldest of all is a photograph, so the order of the review is not the order of age.
 */

const ADDRESS = '/sr/administracija/takmicari'
const TODAY = '2026-12-20'

configure({ asyncUtilTimeout: SLOW / 2 })

type Served = Record<string, unknown>

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const TEMPLATE: Served = must(servedVerification.find((one) => one.queue === 'profiles'), 'an item of the profiles in the mock')
const ROWS: RosterRow[] = JSON.parse(JSON.stringify(servedRoster.competitors))
const PERSON = must(ROWS[3], 'a member of the sample')

const waiting = (id: string, date: string, over: Served): Served => ({ ...TEMPLATE, id, date, photoId: null, crop: null, ...over })
const person = (competitorId: number, memberNumber: string | undefined, name: [string, string], city: string, ...kinds: RosterTaskKind[]): RosterRow => ({
  ...PERSON,
  competitorId,
  memberNumber,
  firstName: name[0],
  lastName: name[1],
  city,
  bio: kinds.includes('bio') ? 'waiting' : 'none',
  photo: kinds.includes('photo') ? 'waiting' : 'none',
  tasks: kinds.map((kind) => (kind === 'payment' ? { kind, since: '2026-12-01', line: 7, amount: 4800, season: 2027 } : { kind, since: '2026-12-01' })),
})

const CROP = { x: 0.25, y: 0.75, size: 0.5 }
const OTHER_CROP = { x: 0.5, y: 0.5, size: 0.75 }
const LONG = `${'Trčim od studentskih dana, a ozbiljnije od 2015.\n\n'.repeat(12)}Kraj priče.`

const ANA = person(1, '000030', ['Ana', 'Kovač'], 'Novi Sad', 'bio', 'photo')
const ANOTHER_ANA = person(2, '000044', ['Ana', 'Kovač'], 'Niš', 'photo')
const JOVANA = person(3, '000019', ['Jovana', 'Radić'], 'Niš', 'bio')
const PETAR = person(4, '000027', ['Petar', 'Lazić'], 'Novi Sad', 'payment', 'bio')
/* A photograph whose picture has no key: barred. */
const STEVAN = person(5, '000003', ['Stevan', 'Ilić'], 'Subotica', 'photo')
/* The list ahead of the queue, and the queue ahead of the list. */
const MARKO = person(6, '000012', ['Marko', 'Petrović'], 'Niš', 'bio')
const DRAGAN = person(7, '000008', ['Dragan', 'Pavlović'], 'Niš', 'unconfirmed')
const MILICA = person(8, undefined, ['Milica', 'Tasić'], 'Niš', 'payment')
const EVERYBODY = [ANA, ANOTHER_ANA, JOVANA, PETAR, STEVAN, MARKO, DRAGAN, MILICA]

const B_ANA = waiting('701', '2026-12-12', { kind: 'bio', memberNumber: '000030', who: 'Ana Kovač', body: LONG })
const B_JOVANA = waiting('702', '2026-12-10', { kind: 'bio', memberNumber: '000019', who: 'Jovana Radić', body: 'Rekreativka.\nVolim blato.' })
const B_PETAR = waiting('703', '2026-12-11', { kind: 'bio', memberNumber: '000027', who: 'Petar Lazić', body: 'Planinar.' })
const B_DRAGAN = waiting('704', '2026-12-09', { kind: 'bio', memberNumber: '000008', who: 'Dragan Pavlović', body: 'Red o ovome ćuti.' })
const P_ANA = waiting('711', '2026-12-03', { kind: 'photo', memberNumber: '000030', who: 'Ana Kovač', photoId: 17, crop: CROP })
const P_ANOTHER = waiting('712', '2026-12-02', { kind: 'photo', memberNumber: '000044', who: 'Ana Kovač', photoId: 18, crop: OTHER_CROP })
const P_STEVAN = waiting('713', '2026-12-01', { kind: 'photo', memberNumber: '000003', who: 'Stevan Ilić' })
const QUEUE = [P_STEVAN, P_ANOTHER, P_ANA, B_DRAGAN, B_JOVANA, B_PETAR, B_ANA]

const NB_ANA = 'Biografija: Ana Kovač, 000030'
const NB_JOVANA = 'Biografija: Jovana Radić, 000019'
const NB_PETAR = 'Biografija: Petar Lazić, 000027'
const NP_ANA = 'Fotografija: Ana Kovač, 000030'
const NP_ANOTHER = 'Fotografija: Ana Kovač, 000044'

const NOT_READ = 'Biografije i fotografije koje čekaju nisu učitane, pa grupni pregled sada ne može da se otvori.'

const servers: (() => void)[] = []

function theServer({
  rows = () => json({ seasonOnSale: 2027, competitors: EVERYBODY }),
  queue = () => json(QUEUE),
  decision = () => json({ id: 1, state: 'approved' }),
}: { rows?: () => Response; queue?: () => Response | Promise<Response>; decision?: (id: string) => Response | Promise<Response> } = {}) {
  const server = serverThat((path, init) => {
    const deciding = /^\/api\/verification\/(\d+)\/decision$/.exec(path)

    return path === '/api/verification'
      ? queue()
      : path === '/api/roster'
        ? rows()
        : path === '/api/frozen-seasons'
          ? json([])
          : deciding !== null && init?.method === 'POST'
            ? decision(must(deciding[1], 'the id'))
            : null
  })

  servers.push(server.stop)

  return server
}

const rowsOf = (...people: RosterRow[]) => () => json({ seasonOnSale: 2027, competitors: people })
const queueOf = (...items: unknown[]) => () => json(items)
const written = (asked: Asked[]) => asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET')
const idsSent = (asked: Asked[]) => written(asked).map((one) => /(\d+)\/decision$/.exec(one.path)?.[1])
const bodyOf = (asked: Asked[], id: string): unknown =>
  JSON.parse(String(must(written(asked).find((one) => one.path.includes(`/${id}/`)), `the decision of ${id}`).init?.body))
const read = (asked: Asked[], path: string) => asked.filter((one) => one.path === path).length

/** The clock of the page, which stands still until a case moves it (`groupReview.test.tsx`). */
let clock = 0

beforeEach(() => {
  clearResourceCache()
  forgetTheHand()
  forgetTheRosterChoice()
  clock = 10_000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

afterEach(() => {
  for (const stop of servers.splice(0).reverse()) {
    stop()
  }

  vi.restoreAllMocks()
})

async function opened(search = '') {
  renderAt(`${ADDRESS}${search}`, 'superadmin', null, undefined, TODAY)
  await screen.findByRole('table', { name: 'Takmičari (administracija)' })
}

async function theWindow(): Promise<HTMLElement> {
  const opener = await screen.findByRole('button', { name: 'Odobri sve' })

  opener.focus()
  fireEvent.click(opener)

  return screen.findByRole('dialog', { name: 'Grupni pregled: Takmičari' })
}

async function later(ms: number): Promise<void> {
  await act(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
  clock += ms
}

/** A press of a pointer by somebody who has looked at what is on the screen. */
async function press(window: HTMLElement, name: string | RegExp): Promise<void> {
  const button = must(within(window).getAllByRole('button', { name })[0], `the button ${String(name)}`)

  await later(600)
  fireEvent.pointerDown(button)
  fireEvent.click(button)
}

const itemOf = (window: HTMLElement, name: string) => within(window).getByRole('group', { name })
const shown = (window: HTMLElement) =>
  within(window)
    .getAllByRole('group')
    .flatMap((one) => one.getAttribute('aria-label') ?? [])
const ONWARD = /^(Pregledane \(\d+\), dalje|Dalje)$/

/** Every picture in the window arrives, in the group on the screen or behind it. */
function thePicturesArrive(window: HTMLElement): void {
  for (const one of window.querySelectorAll('.group-review__photo img')) {
    fireEvent.load(one)
  }
}

const pictureOf = (window: HTMLElement, id: string) =>
  must(window.querySelector(`[data-group-item="${id}"] img`), `the picture of ${id}`)

async function toTheConfirmation(window: HTMLElement): Promise<void> {
  for (let step = 0; step < 10 && within(window).queryByRole('button', { name: /^Odobri sve pregledane/ }) === null; step += 1) {
    await press(window, ONWARD)
  }
}

const scopeSaid = (window: HTMLElement) => window.querySelector('.group-review__scope')?.textContent
const outcomeOf = (window: HTMLElement, name: string) =>
  must([...window.querySelectorAll('.group-review__outcomes li')].find((one) => one.textContent?.startsWith(name)), `the outcome of ${name}`).textContent
const search = (words: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: words } })
const kind = (name: RegExp) => within(screen.getByRole('group', { name: 'Vrste radne liste' })).getByRole('button', { name })

describe('the button', () => {
  it('stands over „Zahteva akciju” and not over „Svi takmičari”', async () => {
    theServer()
    await opened()
    expect(await screen.findByRole('button', { name: 'Odobri sve' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Svi takmičari/ }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull())
  }, SLOW)

  it.each([
    ['what waits is a payment and a registration alone', rowsOf(DRAGAN, MILICA), queueOf(...QUEUE)],
    ['the only photograph has no picture', rowsOf(STEVAN, MILICA), queueOf(P_STEVAN)],
    ['the queue holds none of what the list says waits', rowsOf(MARKO), queueOf(B_JOVANA)],
  ])('is not drawn where %s, and the list stands as it was', async (_, rows, queue) => {
    const server = theServer({ rows, queue })

    await opened()
    await waitFor(() => expect(read(server.asked, '/api/verification')).toBeGreaterThan(0))
    await later(0)
    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
    expect(screen.getByRole('table', { name: 'Takmičari (administracija)' })).toBeInTheDocument()
    expect(screen.queryByText(NOT_READ)).toBeNull()
  }, SLOW)

  it('is not drawn where the queue did not come, and the screen says over the list that the queue did not come', async () => {
    let works = false
    const server = theServer({ queue: () => (works ? json(QUEUE) : json({}, 500)) })

    await opened()

    const said = await screen.findByText(NOT_READ)
    const list = screen.getByRole('table', { name: 'Takmičari (administracija)' })
    const again = screen.getByRole('button', { name: 'Pokušaj ponovo' })

    expect(said).toHaveAttribute('role', 'alert')
    expect(said.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()

    const asked = read(server.asked, '/api/verification')

    works = true
    again.focus()
    fireEvent.click(again)
    expect(await screen.findByRole('button', { name: 'Odobri sve' })).toBeInTheDocument()
    expect(read(server.asked, '/api/verification')).toBe(asked + 1)
    expect(screen.queryByText(NOT_READ)).toBeNull()
    /* The button that asked is gone, and the keyboard stands on the view and not at the top of the page. */
    await waitFor(() => expect(screen.getByRole('button', { name: /^Zahteva akciju/ })).toHaveFocus())
  }, SLOW)

  it.each([
    ['queue:profiles', true],
    ['queue:payments', false],
  ])('is drawn to %s: %s, and the queue is asked only for the first', async (right, drawn) => {
    const server = theServer()

    render(
      <ClockProvider simulatedDay={TODAY}>
        <I18nProvider locale="sr">
          <RoleProvider initialRole="moderator" initialModerator={moderatorWith([right])}>
            <SessionProvider initialMemberNumber={null}>
              <MemoryRouter>
                <RosterScreen />
              </MemoryRouter>
            </SessionProvider>
          </RoleProvider>
        </I18nProvider>
      </ClockProvider>,
    )
    await screen.findByRole('table', { name: 'Takmičari (administracija)' })
    await later(0)

    if (drawn) {
      expect(await screen.findByRole('button', { name: 'Odobri sve' })).toBeInTheDocument()
    } else {
      expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
    }

    expect(read(server.asked, '/api/verification')).toBe(drawn ? 1 : 0)
  }, SLOW)
})

describe('the scope', () => {
  it('is the biographies and then the photographs, the oldest first, and the head counts the items and the people', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    /* Six items of five people, of whom two are of one name. Marko's item is not in the queue, Dragan's row says nothing of his. */
    expect(scopeSaid(window)).toBe('U pregledu: 6 stavki, 5 takmičara, iz "Zahteva akciju" (vrste: Biografije, Fotografije)')
    expect(window).toHaveTextContent('Fotografija: Stevan Ilić, 000003: fotografija se ne može učitati, pa se ne može ni odobriti.')
    expect(shown(window)).toEqual([NB_JOVANA, NB_PETAR, NB_ANA])
    await press(window, 'Pregledane (3), dalje')
    expect(shown(window)).toEqual([NP_ANOTHER, NP_ANA])
    expect(window).not.toHaveTextContent('Marko')
    expect(window).not.toHaveTextContent('Dragan')
  }, SLOW)

  it('says one item and one competitor in the words of one', async () => {
    theServer({ rows: rowsOf(JOVANA), queue: queueOf(B_JOVANA) })
    await opened()
    expect(scopeSaid(await theWindow())).toBe('U pregledu: 1 stavka, 1 takmičar, iz "Zahteva akciju" (vrste: Biografije)')
  }, SLOW)

  it('leaves out a kind that is not chosen, of a member whose row stands by the other', async () => {
    theServer()
    await opened()
    await screen.findByRole('button', { name: 'Odobri sve' })
    fireEvent.click(kind(/^Biografije/))

    const window = await theWindow()

    expect(shown(window)).toEqual([NP_ANOTHER, NP_ANA])
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    fireEvent.click(kind(/^Fotografije/))
    /* The payments still stand in the list, and nothing of the review does. */
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull())
    expect(screen.getByRole('link', { name: 'Petar Lazić' })).toBeInTheDocument()
  }, SLOW)

  it('is what the search leaves', async () => {
    theServer()
    await opened()
    await screen.findByRole('button', { name: 'Odobri sve' })
    search('000030')

    const window = await theWindow()

    expect(shown(window)).toEqual([NB_ANA])
    expect(scopeSaid(window)).toContain('2 stavke, 1 takmičar,')
  }, SLOW)

  it('is what the panel leaves, in the order of the review and not the one the table was given', async () => {
    theServer()
    await opened('?prikaz=akcija&mesto=Novi+Sad&redosled=prezime')

    const window = await theWindow()

    /* By the surname Kovač stands before Lazić; by age the other way about. */
    expect(shown(window)).toEqual([NB_PETAR, NB_ANA])
    expect(scopeSaid(window)).toContain('3 stavke, 2 takmičara,')
  }, SLOW)

  it('says how many came while the window stood, of the same choice alone', async () => {
    let rows = [ANA, PETAR]
    let queue = [B_ANA, B_PETAR]
    const server = theServer({ rows: () => json({ seasonOnSale: 2027, competitors: rows }), queue: () => json(queue) })

    await opened('?prikaz=akcija&mesto=Novi+Sad')

    const window = await theWindow()

    rows = [ANA, PETAR, JOVANA]
    queue = [B_ANA, B_PETAR, P_ANA, B_JOVANA]
    act(() => {
      clearResourceCache('verification')
    })
    await waitFor(() => expect(read(server.asked, '/api/verification')).toBe(2))
    await toTheConfirmation(window)
    expect(window).toHaveTextContent('Stigla je još 1 stavka dok je pregled bio otvoren; ona nije u ovom pregledu.')
  }, SLOW)
})

describe('an item', () => {
  it('shows the whole text of a biography, with its lines, and who sent it and when', async () => {
    theServer()
    await opened()

    const window = await theWindow()
    const long = itemOf(window, NB_ANA)

    expect(long.querySelector('.pending__body')?.textContent).toBe(LONG)
    expect(within(long).queryByRole('button', { name: /ceo tekst/ })).toBeNull()
    expect(long).toHaveTextContent('Ana Kovač · 000030 · poslato 12.12.2026. · Biografija')
  }, SLOW)

  it('shows the photograph whole with its own circle lit, capped, and opens it whole on S and on a press', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    await press(window, ONWARD)

    const photo = itemOf(window, NP_ANA)
    const picture = within(photo).getByRole('img', { name: 'Fotografija koju je poslao Ana Kovač, sa uokvirenim delom koji će se videti' })
    const link = within(photo).getByRole('link')
    const frame = must(photo.querySelector<HTMLElement>('.crop__frame'), 'the circle')

    expect(picture).toHaveAttribute('src', '/api/verification/711/photo?photo=17')
    expect(link).toHaveAttribute('href', '/api/verification/711/photo?photo=17')
    expect(photo.querySelector('.crop__shade')).not.toBeNull()
    /* The circle of the member and not of another item: half of the picture, in its lower left. */
    expect([frame.style.inlineSize, frame.style.insetInlineStart, frame.style.insetBlockStart]).toEqual(['50%', '12.5%', '37.5%'])
    expect(photo.querySelector<HTMLElement>('.crop__picture')?.style.maxBlockSize).toBe('var(--group-photo-tallest)')
    /* Nothing moves the circle here. */
    expect(within(photo).queryByRole('slider')).toBeNull()

    const pressed = vi.fn((event: Event) => event.preventDefault())

    link.addEventListener('click', pressed)
    link.focus()
    fireEvent.keyDown(link, { key: 's' })
    expect(pressed).toHaveBeenCalledTimes(1)
  }, SLOW)

  it('is told once, over the group of photographs and in none of them, where the circle is moved, and never over the biographies', async () => {
    theServer()
    await opened()

    const window = await theWindow()
    const NOTE = 'Krug stoji kako ga je član namestio. Ako treba da se pomeri, preskoči fotografiju, pa je odobri u prozoru "Moderacija profila".'

    expect(window).not.toHaveTextContent('Krug stoji')
    await press(window, ONWARD)
    expect(within(window).getAllByText(NOTE)).toHaveLength(1)
    expect(window.querySelector('.group-review__group')?.previousElementSibling?.textContent).toBe(NOTE)
    await toTheConfirmation(window)
    expect(window).not.toHaveTextContent('Krug stoji')
  }, SLOW)

  it('is dimmed once when it is skipped, whichever its kind: its facts wear the class the sheet dims', async () => {
    theServer({ queue: queueOf(B_ANA, P_ANA) })
    await opened()

    const window = await theWindow()
    const sheet = readFileSync(join(process.cwd(), 'src/pages/admin/GroupReview.css'), 'utf-8')
    const dimmed = /([^{}]+)\{\s*opacity: 0\.55;\s*\}/.exec(sheet.replace(/\/\*[\s\S]*?\*\//g, ''))?.[1]?.split(',').map((one) => one.trim()) ?? []

    for (const [name, what] of [[NB_ANA, '.pending__body'], [NP_ANA, 'img']] as const) {
      await press(window, `Preskoči: ${name}`)

      const facts = dimmed.flatMap((one) => [...(itemOf(window, name).parentElement?.querySelectorAll(one) ?? [])])

      expect(facts, name).toHaveLength(1)
      expect(facts[0]?.querySelectorAll(what), name).toHaveLength(1)
      await press(window, 'Dalje')
    }
  }, SLOW)
})

describe('a photograph', () => {
  it('is made ready only once its own picture has arrived, and one that failed says so', async () => {
    const server = theServer()

    await opened()

    const window = await theWindow()

    await press(window, 'Pregledane (3), dalje')
    expect(within(window).getByRole('button', { name: 'Pregledane (0), dalje' })).toBeInTheDocument()
    fireEvent.load(pictureOf(window, '712'))
    expect(within(window).getByRole('button', { name: 'Pregledane (1), dalje' })).toBeInTheDocument()
    fireEvent.error(pictureOf(window, '711'))
    expect(itemOf(window, NP_ANA)).toHaveTextContent('Fotografija se ne može učitati, pa se ne može ni odobriti.')
    expect(itemOf(window, NP_ANA)).not.toHaveTextContent('Odbijanje')
    await press(window, 'Pregledane (1), dalje')
    expect(window).toHaveTextContent(`${NP_ANA}: fotografija se ne može učitati, pa se ne može ni odobriti.`)
    await press(window, 'Odobri sve pregledane (4)')
    await within(window).findByText('Završeno.')
    expect(idsSent(server.asked)).toEqual(['702', '703', '701', '712'])
  }, SLOW)

  it('that had not arrived by the press is not made ready, and says so in the word of this screen', async () => {
    theServer({ rows: rowsOf(ANA), queue: queueOf(B_ANA, P_ANA) })
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    expect(window).toHaveTextContent(`${NP_ANA}: fotografija nije stigla do pritiska na "Pregledane".`)
    expect(within(window).getByRole('button', { name: 'Odobri sve pregledane (1)' })).toBeInTheDocument()
  }, SLOW)

  it('that was ready and failed before it was sent is not sent, and says so in the word of this screen', async () => {
    /* Each photograph a group of its own: the first fails while the second is on the screen. */
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return new DOMRect(0, 0, 500, this.dataset.groupItem === undefined ? 0 : 300)
    })
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)

    const server = theServer({ rows: rowsOf(ANA, ANOTHER_ANA), queue: queueOf(P_ANOTHER, P_ANA) })

    await opened()

    const window = await theWindow()

    thePicturesArrive(window)
    await press(window, 'Pregledane (1), dalje')
    expect(shown(window)).toEqual([NP_ANA])
    fireEvent.error(pictureOf(window, '712'))
    await toTheConfirmation(window)
    await press(window, /^Odobri sve pregledane/)
    await waitFor(() => expect(window.querySelectorAll('.group-review__outcomes li')).toHaveLength(2))
    expect(idsSent(server.asked)).toEqual(['711'])
    expect(outcomeOf(window, NP_ANOTHER)).toContain('Fotografija se ne može učitati, pa se ne može ni odobriti.')
  }, SLOW)
})

describe('the sending', () => {
  it('names what was read of each, and nothing before the last press', async () => {
    const server = theServer()

    await opened()

    const window = await theWindow()

    thePicturesArrive(window)
    await toTheConfirmation(window)
    expect(written(server.asked)).toEqual([])
    await press(window, 'Odobri sve pregledane (5)')
    await within(window).findByText('Završeno.')
    expect(idsSent(server.asked)).toEqual(['702', '703', '701', '712', '711'])
    expect(bodyOf(server.asked, '701')).toEqual({ approved: true, reason: '', seenText: LONG })
    expect(bodyOf(server.asked, '711')).toEqual({ approved: true, reason: '', seenPhotoId: 17, seenCrop: CROP })
    expect(bodyOf(server.asked, '712')).toEqual({ approved: true, reason: '', seenPhotoId: 18, seenCrop: OTHER_CROP })
  }, SLOW)

  it('names the version that was read though the member sent another meanwhile, and says it was changed', async () => {
    let queue = [B_ANA, P_ANA, B_JOVANA]
    const server = theServer({
      queue: () => json(queue),
      decision: (id) =>
        id === '701'
          ? json({ reason: 'Tekst je promenjen, pogledaj ga ponovo.' }, 409)
          : id === '711'
            ? json({ reason: 'Slika je promenjena, pogledaj je ponovo.' }, 409)
            : json({ id: 1, state: 'approved' }),
    })

    await opened()

    const window = await theWindow()

    thePicturesArrive(window)
    queue = [{ ...B_ANA, body: 'Sasvim druge reči.' }, { ...P_ANA, photoId: 99, crop: OTHER_CROP }, B_JOVANA]
    act(() => clearResourceCache('verification'))
    await waitFor(() => expect(read(server.asked, '/api/verification')).toBe(2))
    expect(itemOf(window, NB_ANA)).toHaveTextContent('Kraj priče.')
    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (3)')
    await within(window).findByText('Završeno.')
    expect(bodyOf(server.asked, '701')).toEqual({ approved: true, reason: '', seenText: LONG })
    expect(bodyOf(server.asked, '711')).toEqual({ approved: true, reason: '', seenPhotoId: 17, seenCrop: CROP })
    expect(outcomeOf(window, NB_ANA)).toBe(`${NB_ANA}PromenjenoTekst je promenjen, pogledaj ga ponovo.`)
    expect(outcomeOf(window, NP_ANA)).toBe(`${NP_ANA}PromenjenoSlika je promenjena, pogledaj je ponovo.`)
    expect(within(window).queryByRole('button', { name: /^Pokušaj ponovo/ })).toBeNull()
  }, SLOW)

  it('of one member approves the one and leaves the other, which somebody holds, in the list, with every number read again', async () => {
    /* What the server holds after: Jovana's and Ana's photograph gone, Ana's biography still waiting. */
    let after = false
    const server = theServer({
      rows: () => json({ seasonOnSale: 2027, competitors: after ? [{ ...ANA, photo: 'approved', tasks: ANA.tasks.slice(0, 1) }, { ...JOVANA, tasks: [] }] : [ANA, JOVANA] }),
      queue: () => json(after ? [B_ANA] : [B_ANA, P_ANA, B_JOVANA]),
      decision: (id) => {
        after = true

        return id === '701' ? json({ reason: 'Stavku trenutno drži drugi moderator.' }, 409) : json({ id: 1, state: 'approved' })
      },
    })

    await opened()
    expect(await screen.findByRole('button', { name: 'Zahteva akciju 2' })).toBeInTheDocument()

    const window = await theWindow()

    thePicturesArrive(window)
    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (3)')
    await within(window).findByText('Završeno.')
    expect(outcomeOf(window, NB_ANA)).toContain('Server je odbioStavku trenutno drži drugi moderator.')
    expect(outcomeOf(window, NP_ANA)).toBe(`${NP_ANA}Odobreno`)
    await waitFor(() => expect(read(server.asked, '/api/roster')).toBe(2))
    expect(read(server.asked, '/api/verification')).toBe(2)
    expect(await screen.findByRole('button', { name: 'Zahteva akciju 1', hidden: true })).toBeInTheDocument()
    expect(must(document.querySelector('a[href="/sr/administracija/takmicari"]'), 'the entry of the bar')).toHaveTextContent('Takmičari1')
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))

    /* The man is still in the list, for what is left of him alone. */
    const again = await theWindow()

    expect(scopeSaid(again)).toBe('U pregledu: 1 stavka, 1 takmičar, iz "Zahteva akciju" (vrste: Biografije)')
    expect(shown(again)).toEqual([NB_ANA])
  }, SLOW)

  it('reads the list again after an answer that says it is stale, and not after one that sent nothing', async () => {
    let status = 503
    const server = theServer({ rows: rowsOf(JOVANA), queue: queueOf(B_JOVANA), decision: () => json({}, status) })

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByRole('button', { name: 'Pokušaj ponovo (1)' })
    await later(0)
    expect(read(server.asked, '/api/roster')).toBe(1)
    status = 404
    await press(window, 'Pokušaj ponovo (1)')
    await waitFor(() => expect(outcomeOf(window, NB_JOVANA)).toContain('Nema je više'))
    await waitFor(() => expect(read(server.asked, '/api/roster')).toBe(2))
    expect(read(server.asked, '/api/verification')).toBe(2)
  }, SLOW)

  it('keeps the outcome on the screen where the list could not be read again', async () => {
    let after = false

    theServer({
      rows: () => (after ? json({}, 500) : json({ seasonOnSale: 2027, competitors: [JOVANA] })),
      queue: queueOf(B_JOVANA),
      decision: () => {
        after = true

        return json({ id: 1, state: 'approved' })
      },
    })
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (1)')
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Takmičari (administracija)', hidden: true })).toBeNull())
    expect(outcomeOf(screen.getByRole('dialog'), NB_JOVANA)).toBe(`${NB_JOVANA}Odobreno`)
    /* Closed, the screen has neither the button nor its views: the focus goes to `main` (review of PR 973, N2). */
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.getByRole('main')).toHaveFocus())
  }, SLOW)

  /* Review of PR 973, N5: each of the four was right and nothing held it. */
  it('reads the list again where some of it was approved before the way broke', async () => {
    const server = theServer({
      rows: rowsOf(ANA, JOVANA),
      queue: queueOf(B_JOVANA, B_ANA),
      decision: (id) => (id === '701' ? Promise.reject(new TypeError('offline')) : json({ id: 1, state: 'approved' })),
    })

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Slanje je stalo.')
    await waitFor(() => expect(read(server.asked, '/api/roster')).toBe(2))
  }, SLOW)

  it('does not offer again what was just approved though the list read again still holds it', async () => {
    const server = theServer({ rows: rowsOf(JOVANA), queue: queueOf(B_JOVANA) })

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(read(server.asked, '/api/verification')).toBe(2))
    await later(0)
    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
  }, SLOW)

  it('does not count an item barred from the review as one that came while it stood', async () => {
    theServer({ rows: rowsOf(JOVANA, STEVAN), queue: queueOf(P_STEVAN, B_JOVANA) })
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    expect(window.querySelector('.group-review__arrived')).toBeNull()
  }, SLOW)

  it('says nothing of a queue that is still being read, and says of one that failed over „Zahteva akciju” alone', async () => {
    theServer({ queue: () => new Promise<Response>(() => {}) })
    await opened()
    await later(0)
    expect(screen.queryByText(NOT_READ)).toBeNull()
  }, SLOW)

  it('draws the failure of the queue over the work list and not over all members (review of PR 973, N3)', async () => {
    theServer({ queue: () => json({}, 500) })
    await opened()
    expect(await screen.findByText(NOT_READ)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Svi takmičari/ }))
    await waitFor(() => expect(screen.queryByText(NOT_READ)).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: /^Zahteva akciju/ }))
    expect(await screen.findByText(NOT_READ)).toBeInTheDocument()
  }, SLOW)

  it('puts the focus on „Zahteva akciju” when it closes over a list with nothing left for it', async () => {
    let after = false

    theServer({
      rows: () => json({ seasonOnSale: 2027, competitors: after ? [MILICA, { ...JOVANA, tasks: [] }] : [MILICA, JOVANA] }),
      queue: () => json(after ? [] : [B_JOVANA]),
      decision: () => {
        after = true

        return json({ id: 1, state: 'approved' })
      },
    })
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Zahteva akciju 1' })).toHaveFocus())
    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
  }, SLOW)
})
