import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fittedTo } from '../../components/fitted'
import { clearResourceCache } from '../../data/client'
import { forgetTheTeamTableChoice } from '../../session/theTeamTableChoiceOfTheReader'
import { must } from '../../test/at'
import servedCompetitors from '../../test/mock/competitors.json'
import servedTeams from '../../test/mock/teams.json'
import servedVerification from '../../test/mock/verification.json'
import { renderAt } from '../../test/render'
import { serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { forgetTheHand } from './lettersHand'

/**
 * THE GROUP REVIEW OF „TIMOVI” („Odobri sve”, the plan `grupni-pregled-plan-v1.html`, and the owner's answers of 22.12.2026, PDL
 * „grupni pregled, Timovi”), on the screen, against the server the screen speaks to. What the window does whatever it holds (the
 * half second, the scroll, the closing) is asked of „Događaji” (`groupReview.test.tsx`), and here once, so that the two are one window.
 *
 * <p>Both states of every axis: a kind with several items and one of each barred; a change of every field and of one; a team with a
 * logo and one with none; a logo that arrives, one on its way and one that fails; two proposals of one member, two of one name in
 * other letters, and one nobody stands in the way of; an item refused, gone, changed and decided that is neither the first nor the
 * last sent. The order of the review (proposals, changes, logos) is not the order of age, whose oldest is a logo.
 */

const ADDRESS = '/sr/administracija/timovi'
const TODAY = '2026-12-20'

configure({ asyncUtilTimeout: SLOW / 2 })

type Served = Record<string, unknown>

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const TEMPLATE: Served = must(servedVerification.find((one) => one.queue === 'teams'), 'a team item in the mock')

function waiting(id: string, date: string, over: Served): Served {
  return { ...TEMPLATE, id, date, kind: '', subjectId: '', body: '', link: '', city: 'Zaječar', country: 'RS', photoId: null, ...over }
}

const CASLAV = { memberNumber: '000004', who: 'Časlav Radenković' }
const IVONA = { memberNumber: '000006', who: 'Ivona Stamenkovska' }
const OGNJEN = { memberNumber: '000008', who: 'Ognjen Perišić' }
const CROP = { x: 0.25, y: 0.75, size: 0.5 }

const P1 = waiting('601', '2026-12-10', { ...CASLAV, subject: 'Timočka družina', body: 'Devet ljudi.\nTrče od 2019.', link: 'https://timocka.example' })
const P2 = waiting('602', '2026-12-11', { ...IVONA, subject: 'Zapadni trkači' })
const P3 = waiting('603', '2026-12-12', { ...CASLAV, subject: 'Moravski maratonci' })
const P4 = waiting('604', '2026-12-13', { ...OGNJEN, subject: 'timočka DRUŽINA' })
/* Every field of team 3 moves; of team 1 the words alone. */
const E1 = waiting('611', '2026-12-09', { kind: 'teamEdit', subjectId: '3', memberNumber: '000003', who: 'Anđelija Vukotić', subject: 'Vardarski krug Skoplje', city: 'Bitolj', country: 'RS', body: 'Trčimo i noću.', link: 'https://vardar.example' })
const DUNAV = must(servedTeams.find((one) => one.id === 1), 'team 1')
const E2 = waiting('612', '2026-12-08', { kind: 'teamEdit', subjectId: '1', memberNumber: '000001', who: 'Vladan Đurišić', subject: DUNAV.name, city: DUNAV.city, country: DUNAV.country, body: 'Samo nove reči.', link: DUNAV.link ?? '' })
const L1 = waiting('621', '2026-12-02', { kind: 'teamLogo', subjectId: '2', memberNumber: '000005', who: 'Bogoljub Nikolajević', subject: 'Nišavski maraton klub', photoId: 17, crop: CROP })
const L2 = waiting('622', '2026-12-03', { kind: 'teamLogo', subjectId: '1', memberNumber: '000001', who: 'Vladan Đurišić', subject: DUNAV.name, photoId: 18, crop: CROP })
/* A name the league has already: barred. */
const TAKEN = waiting('609', '2026-12-01', { memberNumber: '000010', who: 'Miloje Stanojlović', subject: 'dunavski trkači' })

/* A logo of a team that is gone: barred, and called by the name it was sent with, since no list has another. */
const GONE = waiting('629', '2026-12-04', { kind: 'teamLogo', subjectId: '99', ...IVONA, subject: 'Obrisani tim', photoId: 19 })

const named = (kind: 'Predlog tima' | 'Izmena tima' | 'Logo tima', who: string, subject: string) => `${kind}: ${who}, ${subject}`
const N1 = named('Predlog tima', CASLAV.who, 'Timočka družina')
const N2 = named('Predlog tima', IVONA.who, 'Zapadni trkači')
const N3 = named('Predlog tima', CASLAV.who, 'Moravski maratonci')
const N4 = named('Predlog tima', OGNJEN.who, 'timočka DRUŽINA')
const NE1 = named('Izmena tima', 'Anđelija Vukotić', 'Vardarski krug')
const NE2 = named('Izmena tima', 'Vladan Đurišić', DUNAV.name)
const NL1 = named('Logo tima', 'Bogoljub Nikolajević', 'Nišavski maraton klub')
const NL2 = named('Logo tima', 'Vladan Đurišić', DUNAV.name)

const servers: (() => void)[] = []

function theServer({
  queue = () => [L1, L2, E1, E2, P1, P2, P3, P4, TAKEN, GONE],
  decision = () => json({ id: 1, state: 'approved' }),
  teams = () => json(servedTeams),
}: { queue?: () => unknown[]; decision?: (id: string) => Response; teams?: () => Response } = {}) {
  const server = serverThat((path, init) => {
    const deciding = /^\/api\/verification\/(\d+)\/decision$/.exec(path)

    return path === '/api/verification'
      ? json(queue())
      : path === '/api/teams'
        ? teams()
        : path === '/api/competitors'
          ? json(servedCompetitors)
          : deciding !== null && init?.method === 'POST'
            ? decision(must(deciding[1], 'the id'))
            : null
  })

  servers.push(server.stop)

  return server
}

const written = (asked: Asked[]) => asked.filter((one) => (one.init?.method ?? 'GET') !== 'GET')
const idsSent = (asked: Asked[]) => written(asked).map((one) => /(\d+)\/decision$/.exec(one.path)?.[1])
const bodyOf = (asked: Asked[], id: string): unknown =>
  JSON.parse(String(must(written(asked).find((one) => one.path.includes(`/${id}/`)), `the decision of ${id}`).init?.body))

/** The clock of the page, which stands still until a case moves it (`groupReview.test.tsx`). */
let clock = 0

beforeEach(() => {
  clearResourceCache()
  forgetTheHand()
  forgetTheTeamTableChoice()
  clock = 10_000
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
})

afterEach(() => {
  for (const stop of servers.splice(0).reverse()) {
    stop()
  }

  vi.restoreAllMocks()
})

async function opened(path = ADDRESS) {
  renderAt(path, 'superadmin', null, undefined, TODAY)
  await screen.findByRole('table', { name: 'Timovi (administracija)' })
}

async function theWindow(): Promise<HTMLElement> {
  const opener = await screen.findByRole('button', { name: 'Odobri sve' })

  opener.focus()
  fireEvent.click(opener)

  return screen.findByRole('dialog', { name: 'Grupni pregled: Timovi' })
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
/** The items of the group on the screen, by name; the list of what cannot go in is a group with no name of its own. */
const shown = (window: HTMLElement) =>
  within(window)
    .getAllByRole('group')
    .flatMap((one) => one.getAttribute('aria-label') ?? [])
const ONWARD = /^(Pregledane \(\d+\), dalje|Dalje)$/

/** Every picture of a logo in the window arrives, in the group on the screen or behind it. */
function theLogosArrive(window: HTMLElement): void {
  for (const one of window.querySelectorAll('.group-review__new-logo img')) {
    fireEvent.load(one)
  }
}

async function toTheConfirmation(window: HTMLElement): Promise<void> {
  for (let step = 0; step < 10 && within(window).queryByRole('button', { name: /^Odobri sve pregledane/ }) === null; step += 1) {
    await press(window, ONWARD)
  }
}

async function toTheLogos(window: HTMLElement): Promise<void> {
  await press(window, ONWARD)
  await press(window, ONWARD)
}

/** Every item a hundred pixels high, and this much room. */
function measuredAt(room: number) {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const height = this.dataset.groupItem === undefined ? 0 : 100

    return { x: 0, y: 0, width: 0, height, top: 0, left: 0, right: 0, bottom: height, toJSON: () => ({}) }
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.classList.contains('group-review__group') ? room : 0
  })
}

describe('the button', () => {
  it('stands over „Zahteva akciju” only while something of it may go into a group', async () => {
    theServer()
    await opened()

    expect(await screen.findByRole('button', { name: 'Odobri sve' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^Svi timovi/ }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull())
  }, SLOW)

  it('is not drawn where all that waits is barred', async () => {
    theServer({ queue: () => [TAKEN] })
    await opened()
    expect(await screen.findByRole('button', { name: 'Zahteva akciju 1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Odobri sve' })).toBeNull()
  }, SLOW)
})

describe('the scope', () => {
  it('is every kind chosen, kind by kind and never mixed, with what is barred and why', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    expect(window).toHaveTextContent('Novi timovi, Izmene, Logoi')
    expect(window).toHaveTextContent(`Predlog tima: Miloje Stanojlović, dunavski trkači: Tim pod ovim nazivom, ili pod nazivom koji daje istu adresu, već postoji u ligi.`)
    expect(window).toHaveTextContent('Logo tima: Ivona Stamenkovska, Obrisani tim: Tim je u međuvremenu obrisan.')
    expect(shown(window)).toEqual([N1, N2, N3, N4])
    await press(window, 'Pregledane (4), dalje')
    expect(shown(window)).toEqual([NE2, NE1])
    await press(window, 'Pregledane (2), dalje')
    expect(shown(window)).toEqual([NL1, NL2])
  }, SLOW)

  it('leaves out the kinds that are not chosen, of a team whose row stands by one that is', async () => {
    theServer()
    await opened()
    /* Team 1 has a change and a logo waiting; with „Izmene” off its row stays by the logo. */
    fireEvent.click(await screen.findByRole('button', { name: /^Izmene/ }))
    fireEvent.click(await screen.findByRole('button', { name: /^Novi timovi/ }))

    const window = await theWindow()

    expect(shown(window)).toEqual([NL1, NL2])
    expect(window).not.toHaveTextContent('Izmene')
  }, SLOW)

  it('is what the search leaves, and says how many came while the window stood, of that search alone', async () => {
    let queue: unknown[] = [P1, P2, E2]
    const server = theServer({ queue: () => queue })

    await opened()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Timočka' } })

    const window = await theWindow()

    expect(shown(window)).toEqual([N1])
    queue = [P1, P2, E2, P3, P4]
    act(() => clearResourceCache('verification'))
    await waitFor(() => expect(server.asked.filter((one) => one.path === '/api/verification').length).toBeGreaterThan(1))
    await press(window, 'Pregledane (1), dalje')
    /* P4 is found by the words searched for, P3 is not, and neither goes into the review that stands. */
    await waitFor(() => expect(window.querySelector('.group-review__arrived')).toHaveTextContent(/\b1\b/))
    expect(within(window).getByRole('button', { name: 'Odobri sve pregledane (1)' })).toBeInTheDocument()
  }, SLOW)
})

describe('what an item shows', () => {
  it('shows a proposal whole: who sent it and when, and its five fields, said even where they are empty', async () => {
    theServer()
    await opened()

    const window = await theWindow()
    const factsOf = (name: string) => {
      const box = itemOf(window, name)
      const said = [...box.querySelectorAll('dd')].map((one) => one.textContent)

      return [...box.querySelectorAll('dt')].map((one, at) => [one.textContent, said[at]])
    }

    expect(itemOf(window, N1)).toHaveTextContent('Časlav Radenković')
    expect(itemOf(window, N1)).toHaveTextContent('000004')
    expect(itemOf(window, N1)).toHaveTextContent('10.12.2026.')
    expect(factsOf(N1)).toEqual([
      ['Naziv', 'Timočka družina'],
      ['Mesto', 'Zaječar'],
      ['Država', 'Srbija'],
      ['Opis', 'Devet ljudi.\nTrče od 2019.'],
      ['Link', 'https://timocka.example'],
    ])
    expect(factsOf(N2).slice(3)).toEqual([
      ['Opis', 'nema'],
      ['Link', 'nema'],
    ])
  }, SLOW)

  it('shows a change with all five fields, „Sada” beside „Traži”, and marks what moves and only that (owner, 22.12.2026, (b))', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    await press(window, ONWARD)

    const rowsOf = (name: string) =>
      within(itemOf(window, name))
        .getAllByRole('row')
        .slice(1)
        .map((row) => ({ words: [...row.children].map((one) => one.textContent?.trim()), marked: row.classList.contains('team-table__changed') }))

    expect(rowsOf(NE1).map((one) => one.words[0])).toEqual(['Naziv', 'Mesto', 'Država', 'Opis', 'Link'])
    expect(rowsOf(NE1).every((one) => one.marked)).toBe(true)
    expect(rowsOf(NE1)[0]?.words).toEqual(['Naziv', 'Vardarski krug', 'Vardarski krug Skoplje promenjeno'])
    expect(rowsOf(NE2).map((one) => one.marked)).toEqual([false, false, false, true, false])
    expect(rowsOf(NE2)[0]?.words).toEqual(['Naziv', DUNAV.name, DUNAV.name])
    expect(rowsOf(NE2)[3]?.words).toEqual(['Opis', DUNAV.bio, 'Samo nove reči. promenjeno'])
  }, SLOW)

  it('reads „Sada” off the team as it is now, and keeps the name of the item it was opened with', async () => {
    let teams: unknown = servedTeams

    const server = theServer({ teams: () => json(teams) })

    await opened()

    const window = await theWindow()

    await press(window, ONWARD)
    teams = servedTeams.map((one) => (one.id === 3 ? { ...one, name: 'Vardarski krug, novi', city: 'Ohrid' } : one))
    act(() => clearResourceCache('teams'))
    await waitFor(() => expect(itemOf(window, NE1)).toHaveTextContent('Ohrid'))
    expect(itemOf(window, NE1)).toHaveTextContent('Vardarski krug, novi')

    /* A team the list no longer has, and a list that could not be read, leave what was there at the opening. */
    teams = servedTeams.filter((one) => one.id !== 3)
    act(() => clearResourceCache('teams'))
    await waitFor(() => expect(itemOf(window, NE1)).not.toHaveTextContent('Ohrid'))
    expect(itemOf(window, NE1)).toHaveTextContent('Skoplje')
    expect(server.asked.filter((one) => one.path === '/api/teams')).toHaveLength(3)
  }, SLOW)

  it('shows the logo now and the one asked for, each in its circle, the new one cut as the member cut it', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    await toTheLogos(window)

    const none = itemOf(window, NL1)
    const some = itemOf(window, NL2)
    const now = (box: HTMLElement) => must(box.querySelectorAll('dd')[0], 'Sada')

    expect([...none.querySelectorAll('dt')].map((one) => one.textContent)).toEqual(['Sada', 'Traži'])
    /* No logo yet: the initials, and the words for whoever does not see them. */
    expect(now(none).querySelector('img')).toBeNull()
    expect(now(none)).toHaveTextContent('nema')
    expect(now(some).querySelector('img')).not.toBeNull()
    expect(now(some)).not.toHaveTextContent('nema')

    const fresh = within(none).getByRole('img', { name: 'Novi logo: Nišavski maraton klub' })

    expect(fresh).toHaveAttribute('src', '/api/verification/621/photo?photo=17')
    expect(fresh).toHaveStyle(fittedTo(CROP))
    expect(fresh).not.toHaveAttribute('loading')

    /* Of the team that has one already, the new one is still the new one, in the member's circle and not in the team's. */
    const other = within(some).getByRole('img', { name: `Novi logo: ${DUNAV.name}` })

    expect(DUNAV.crop).not.toEqual(CROP)
    expect(other).toHaveAttribute('src', '/api/verification/622/photo?photo=18')
    expect(other).toHaveStyle(fittedTo(CROP))
    expect(within(none).getByRole('link', { name: 'Novi logo: Nišavski maraton klub' })).toHaveAttribute('href', '/api/verification/621/photo?photo=17')
  }, SLOW)
})

describe('a skipped item', () => {
  it('is dimmed whole, whatever its kind: its facts wear the class the sheet dims', async () => {
    theServer({ queue: () => [P1, E1, L1] })
    await opened()

    const window = await theWindow()
    const sheet = readFileSync(join(process.cwd(), 'src/pages/admin/GroupReview.css'), 'utf-8')
    const dimmed = /([^{}]+)\{\s*opacity: 0\.55;\s*\}/.exec(sheet.replace(/\/\*[\s\S]*?\*\//g, ''))?.[1]?.split(',').map((one) => one.trim()) ?? []

    for (const [name, words] of [[N1, 'Timočka družina'], [NE1, 'Trčimo i noću.'], [NL1, 'Traži']] as const) {
      await press(window, `Preskoči: ${name}`)

      const facts = dimmed.flatMap((one) => [...itemOf(window, name).parentElement?.querySelectorAll(one) ?? []])

      expect(facts, name).toHaveLength(1)
      expect(facts[0]).toHaveTextContent(words)
      await press(window, 'Dalje')
    }
  }, SLOW)
})

describe('(a) two of which only one can pass', () => {
  const HIS = `Isti član je poslao i: ${N3}. Između njih i ove može da prođe samo jedna: prva po redu koju ne preskočiš. Ako je server odbije, na red dolazi sledeća. Prva po redu je ova stavka.`
  const warnings = (window: HTMLElement, name: string) => [...itemOf(window, name).querySelectorAll('.group-review__clash')].map((one) => one.textContent)

  it('both stand in the group, each with the warning, and one nobody stands in the way of has none', async () => {
    theServer()
    await opened()

    const window = await theWindow()

    expect(warnings(window, N1)).toEqual([
      HIS,
      `Isti naziv traži i: ${N4}. Između njih i ove može da prođe samo jedna: prva po redu koju ne preskočiš. Ako je server odbije, na red dolazi sledeća. Prva po redu je ova stavka.`,
    ])
    expect(warnings(window, N3)).toEqual([
      `Isti član je poslao i: ${N1}. Između njih i ove može da prođe samo jedna: prva po redu koju ne preskočiš. Ako je server odbije, na red dolazi sledeća. Prva po redu: ${N1}.`,
    ])
    expect(warnings(window, N2)).toEqual([])
  }, SLOW)

  it('says the same with the first of the two skipped and given back, and sends the one that was not skipped', async () => {
    const server = theServer({ queue: () => [P1, P3] })

    await opened()

    const window = await theWindow()

    await press(window, `Preskoči: ${N1}`)
    expect(warnings(window, N1)).toEqual([HIS])
    await press(window, `Vrati: ${N1}`)
    expect(warnings(window, N1)).toEqual([HIS])
    await press(window, `Preskoči: ${N1}`)
    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    expect(idsSent(server.asked)).toEqual(['603'])
  }, SLOW)

  it('tells each of the other when they stand in two groups', async () => {
    measuredAt(100)
    theServer({ queue: () => [P1, P2, P3] })
    await opened()

    const window = await theWindow()

    await within(window).findByText('Novi timovi 1 od 3')
    expect(within(window).queryByRole('group', { name: N3 })).toBeNull()
    expect(warnings(window, N1)).toEqual([HIS])
    await press(window, 'Pregledane (1), dalje')
    await press(window, 'Pregledane (1), dalje')
    expect(within(window).queryByRole('group', { name: N1 })).toBeNull()
    expect(warnings(window, N3)[0]).toContain(`Prva po redu: ${N1}.`)
  }, SLOW)

  it('sends both in their order and shows what the server said to the second', async () => {
    const server = theServer({
      queue: () => [P3, P1, P2],
      decision: (id) => (id === '603' ? json({ reason: 'Osnivač je već u nekom timu.' }, 409) : json({ id: 1, state: 'approved' })),
    })

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (3)')
    await within(window).findByText('Završeno.')
    expect(idsSent(server.asked)).toEqual(['601', '602', '603'])
    expect(window).toHaveTextContent('Server je odbio: 1')
    expect(window).toHaveTextContent('Osnivač je već u nekom timu.')
  }, SLOW)
})

describe('two equal proposals of one member (owner, 23.12.2026)', () => {
  const AGAIN = waiting('605', '2026-12-14', { ...CASLAV, subject: 'Timočka družina' })
  const FIRST = named('Predlog tima', CASLAV.who, 'Timočka družina (poslato 10.12.2026.)')
  const SECOND = named('Predlog tima', CASLAV.who, 'Timočka družina (poslato 14.12.2026.)')

  it('say the day each was sent, in the warning and in the outcome, and the others say none', async () => {
    theServer({ queue: () => [P1, P2, AGAIN] })
    await opened()

    const window = await theWindow()
    const warning = itemOf(window, FIRST).querySelector('.group-review__clash')

    expect(warning).toHaveTextContent(`Isti član je poslao i: ${SECOND}.`)
    expect(itemOf(window, N2)).toBeDefined()
    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (3)')
    await within(window).findByText('Završeno.')
    expect(window).toHaveTextContent(FIRST)
    expect(window).toHaveTextContent(SECOND)
    /* The date ends in a full stop of its own, and no sentence that holds it adds a second one or a colon to it. */
    expect(window).not.toHaveTextContent(/\.\.|\.:/)
  }, SLOW)

  it('says the day beside the one seen where the search hides the other (review of PR 988, N4)', async () => {
    theServer({ queue: () => [P1, waiting('605', '2026-12-14', { ...CASLAV, subject: 'Timočka družina', city: 'Pirot' })] })
    await opened()
    await screen.findByRole('button', { name: 'Odobri sve' })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Pirot' } })

    const window = await theWindow()

    expect(shown(window)).toEqual([SECOND])
    expect(itemOf(window, SECOND).querySelector('.group-review__clash')).toHaveTextContent(`nije u ovom pregledu: ${FIRST}.`)
    expect(window).not.toHaveTextContent(/\.\.|\.:/)
  }, SLOW)

  it('says the day beside the one that fits where the other is barred, and on the line of the barred one (review of PR 988, N4)', async () => {
    theServer({ queue: () => [P1, waiting('605', '2026-12-14', { ...CASLAV, subject: 'Timočka družina', city: '' })] })
    await opened()

    const window = await theWindow()

    expect(shown(window)).toEqual([FIRST])
    expect(window).toHaveTextContent(`${SECOND}: `)
    expect(window).not.toHaveTextContent(/\.\.|\.:/)
  }, SLOW)
})

describe('(d) one of which only one can pass waits outside of the review', () => {
  /* A change of team 2, by the member who leads it, that asks for the name of P1 and of P4. */
  const E3 = waiting('613', '2026-12-05', { kind: 'teamEdit', subjectId: '2', memberNumber: '000005', who: 'Bogoljub Nikolajević', subject: 'Timočka Družina' })
  const NE3 = named('Izmena tima', 'Bogoljub Nikolajević', 'Nišavski maraton klub')
  const warnings = (window: HTMLElement, name: string) => [...itemOf(window, name).querySelectorAll('.group-review__clash')].map((one) => one.textContent)
  const search = (words: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: words } })
  const without = async (kind: RegExp) => fireEvent.click(await screen.findByRole('button', { name: kind }))

  it('says so beside the item seen where the search hides the other proposal of the member', async () => {
    theServer({ queue: () => [P1, P2, P3] })
    await opened()
    await screen.findByRole('button', { name: 'Odobri sve' })
    search('Moravski')

    const window = await theWindow()

    expect(shown(window)).toEqual([N3])
    expect(warnings(window, N3)).toEqual([
      `Isti član ima i drugi predlog, koji nije u ovom pregledu: ${N1}. Samo jedan od ta dva može da prođe.`,
    ])
  }, SLOW)

  it('says nothing to a change that keeps its team’s name where a proposal for that name waits hidden (review of PR 979, S1)', async () => {
    theServer({ queue: () => [E2, TAKEN] })
    await opened()
    await without(/^Novi timovi/)

    const window = await theWindow()

    expect(shown(window)).toHaveLength(1)
    expect(window.querySelectorAll('.group-review__clash')).toHaveLength(0)
  }, SLOW)

  it('says so where the filter hides a change that asks for the same name, and of two hidden in the words of more', async () => {
    const SECOND = waiting('614', '2026-12-06', { kind: 'teamEdit', subjectId: '3', memberNumber: '000003', who: 'Anđelija Vukotić', subject: 'timočka družina' })

    theServer({ queue: () => [P4, E3] })
    await opened()
    await without(/^Izmene/)

    const window = await theWindow()

    expect(warnings(window, N4)).toEqual([
      `Isti naziv traži i druga stavka, koja nije u ovom pregledu: ${NE3}. Samo jedna od te dve može da prođe.`,
    ])
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    theServer({ queue: () => [P4, E3, SECOND] })
    act(() => clearResourceCache('verification'))
    await screen.findByRole('button', { name: /^Izmene 2/ })

    const again = await theWindow()

    expect(warnings(again, N4)).toEqual([
      `Isti naziv traže i druge stavke, koje nisu u ovom pregledu: ${NE3}; ${named('Izmena tima', 'Anđelija Vukotić', 'Vardarski krug')}. Računajući i ovu, samo jedna može da prođe.`,
    ])
  }, SLOW)

  it('says of two hidden proposals of one member in the words of more', async () => {
    const THIRD = waiting('605', '2026-12-14', { ...CASLAV, subject: 'Južni trkači' })

    theServer({ queue: () => [P1, P3, THIRD] })
    await opened()
    await screen.findByRole('button', { name: 'Odobri sve' })
    search('Moravski')

    const window = await theWindow()

    expect(warnings(window, N3)).toEqual([
      `Isti član ima i druge predloge, koji nisu u ovom pregledu: ${N1}; ${named('Predlog tima', CASLAV.who, 'Južni trkači')}. Računajući i ovaj, samo jedan može da prođe.`,
    ])
  }, SLOW)

  it('stands beside what the review says of those it holds, after it', async () => {
    theServer({ queue: () => [P1, P4, E3] })
    await opened()
    await without(/^Izmene/)

    const window = await theWindow()

    expect(warnings(window, N1)).toEqual([
      `Isti naziv traži i: ${N4}. Između njih i ove može da prođe samo jedna: prva po redu koju ne preskočiš. Ako je server odbije, na red dolazi sledeća. Prva po redu je ova stavka. Isti naziv traži i druga stavka, koja nije u ovom pregledu: ${NE3}. Samo jedna od te dve može da prođe.`,
    ])
  }, SLOW)

  it('counts no item already decided, though the server still lists it', async () => {
    theServer({ queue: () => [P1, P3] })
    await opened()
    await screen.findByRole('button', { name: 'Odobri sve' })
    search('Timočka')

    const first = await theWindow()

    await toTheConfirmation(first)
    await press(first, 'Odobri sve pregledane (1)')
    await within(first).findByText('Završeno.')
    fireEvent.click(within(first).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    search('Moravski')

    const window = await theWindow()

    expect(shown(window)).toEqual([N3])
    expect(warnings(window, N3)).toEqual([])
  }, SLOW)
})

describe('the one line of the groups on a telephone', () => {
  const line = (window: HTMLElement) => must(window.querySelector('.group-review__where'), 'the line')
  const said = (window: HTMLElement) => [line(window).textContent, line(window).getAttribute('aria-hidden')]

  it('counts the groups and not the items, names the kind, and is not read aloud beside what says the group already', async () => {
    measuredAt(200)
    theServer({ queue: () => [L1, L2, E1, E2, P1, P2, P3, P4] })
    await opened()

    const window = await theWindow()

    await within(window).findByText('Novi timovi 1 od 2')
    expect(said(window)).toEqual(['Grupa 1 od 4: Novi timovi', 'true'])
    expect(window.querySelector('[role="status"].visually-hidden')).toHaveTextContent('Grupa 1 od 4')
    await press(window, 'Pregledane (2), dalje')
    expect(said(window)).toEqual(['Grupa 2 od 4: Novi timovi', 'true'])
    await press(window, 'Pregledane (2), dalje')
    expect(said(window)).toEqual(['Grupa 3 od 4: Izmene', 'true'])
    await press(window, 'Pregledane (2), dalje')
    theLogosArrive(window)
    expect(said(window)).toEqual(['Grupa 4 od 4: Logoi', 'true'])
    await press(window, ONWARD)
    expect(said(window)).toEqual(['Potvrda', null])
    await press(window, /^Odobri sve pregledane/)
    await within(window).findByText('Završeno.')
    expect(said(window)).toEqual(['Ishod', null])
  }, SLOW)
})

describe('the picture of a logo', () => {
  it('is what its approval waits for: not made ready on its way, nor once it failed, and the confirmation says why', async () => {
    const server = theServer({ queue: () => [L1, L2, E2] })

    await opened()

    const window = await theWindow()

    await press(window, ONWARD)
    expect(within(window).getByRole('button', { name: 'Pregledane (0), dalje' })).toBeInTheDocument()
    fireEvent.load(within(window).getByRole('img', { name: 'Novi logo: Nišavski maraton klub' }))
    expect(within(window).getByRole('button', { name: 'Pregledane (1), dalje' })).toBeInTheDocument()
    fireEvent.error(within(window).getByRole('img', { name: `Novi logo: ${DUNAV.name}` }))
    expect(itemOf(window, NL2)).toHaveTextContent('Slika se ne može učitati, pa se ne može ni odobriti.')
    expect(within(itemOf(window, NL2)).queryByRole('link')).toBeNull()
    await press(window, 'Pregledane (1), dalje')
    expect(window).toHaveTextContent(`${NL2}: slika se ne može učitati`)
    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Završeno.')
    expect(idsSent(server.asked)).toEqual(['612', '621'])
  }, SLOW)

  it('is asked once more before sending: one that failed after it was made ready is not sent', async () => {
    const server = theServer({ queue: () => [L1, L2] })

    await opened()

    const window = await theWindow()

    measuredAt(100)
    fireEvent(globalThis.window, new Event('resize'))
    await within(window).findByText('Logoi 1 od 2')
    theLogosArrive(window)
    await press(window, 'Pregledane (1), dalje')
    fireEvent.error(must(window.querySelector('img[alt="Novi logo: Nišavski maraton klub"]'), 'the first logo, away'))
    await press(window, 'Pregledane (1), dalje')
    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Završeno.')
    expect(idsSent(server.asked)).toEqual(['622'])
    expect(window).toHaveTextContent('Nije poslato: 1')
  }, SLOW)

  it('is opened whole by S from the item the focus stands in', async () => {
    theServer({ queue: () => [L1, L2] })
    await opened()

    const window = await theWindow()
    const presses: string[] = []

    for (const one of window.querySelectorAll('a[data-key="s"]')) {
      one.addEventListener('click', (click) => {
        click.preventDefault()
        presses.push(one.getAttribute('href') ?? '')
      })
    }

    within(itemOf(window, NL2)).getByRole('button', { name: `Preskoči: ${NL2}` }).focus()
    fireEvent.keyDown(must(document.activeElement, 'the focus'), { key: 's' })
    expect(presses).toEqual(['/api/verification/622/photo?photo=18'])
  }, SLOW)
})

describe('the sending', () => {
  it('sends what the window of one item sends, kind by kind, and takes what was approved out of the work list', async () => {
    let queue: unknown[] = [L1, E1, P1, P2]
    const server = theServer({
      queue: () => queue,
      decision: (id) => {
        queue = queue.filter((one) => one !== [L1, E1, P1, P2].find((each) => each.id === id))

        return json({ id: 1, state: 'approved' })
      },
    })
    const readsOf = (path: string) => server.asked.filter((one) => one.path === path).length

    await opened()

    const window = await theWindow()

    theLogosArrive(window)
    await toTheConfirmation(window)

    const before = { queue: readsOf('/api/verification'), teams: readsOf('/api/teams'), competitors: readsOf('/api/competitors') }

    await press(window, 'Odobri sve pregledane (4)')
    await within(window).findByText('Završeno.')
    expect(window).toHaveTextContent('Odobreno: 4')
    expect(idsSent(server.asked)).toEqual(['601', '602', '611', '621'])

    const team = { name: 'Vardarski krug Skoplje', city: 'Bitolj', country: 'RS', bio: 'Trčimo i noću.', link: 'https://vardar.example' }

    expect(bodyOf(server.asked, '611')).toEqual({ approved: true, reason: '', team, seenTeam: team })
    expect(bodyOf(server.asked, '621')).toEqual({ approved: true, reason: '', seenPhotoId: 17, seenCrop: CROP })
    await waitFor(() => {
      expect(readsOf('/api/verification')).toBe(before.queue + 1)
      expect(readsOf('/api/teams')).toBe(before.teams + 1)
      expect(readsOf('/api/competitors')).toBe(before.competitors + 1)
    })
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    expect(await screen.findByRole('button', { name: /^Zahteva akciju/ })).toHaveTextContent(/^Zahteva akciju\s*0?$/)
  }, SLOW)

  it('says of each what became of it: changed since, decided, gone and refused, and does not offer the changed one again', async () => {
    const answers: Record<string, () => Response> = {
      '601': () => json({ reason: 'O stavci je već odlučeno.' }, 409),
      '602': () => json({ reason: 'Tim sa tim nazivom već postoji.' }, 409),
      '611': () => json({ reason: 'Izmena tima je promenjena, pogledaj je ponovo.' }, 409),
      '612': () => new Response(null, { status: 404 }),
      '621': () => json({ reason: 'Slika je promenjena, pogledaj je ponovo.' }, 409),
      '622': () => new Response(null, { status: 502 }),
    }

    theServer({ queue: () => [L1, L2, E1, E2, P1, P2], decision: (id) => must(answers[id], id)() })
    await opened()

    const window = await theWindow()

    theLogosArrive(window)
    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (6)')
    await within(window).findByText('Završeno.')

    const outcomes = [...window.querySelectorAll('.group-review__outcomes li')].map((one) => [...one.children].map((part) => part.textContent))

    expect(outcomes.map((one) => one.slice(0, 2))).toEqual([
      [N1, 'Već odlučeno'],
      [N2, 'Server je odbio'],
      [NE2, 'Nema je više'],
      [NE1, 'Promenjeno'],
      [NL1, 'Promenjeno'],
      [NL2, 'Nije poslato'],
    ])
    expect(outcomes[3]?.[2]).toBe('Izmena tima je promenjena, pogledaj je ponovo.')
    expect(outcomes[4]?.[2]).toBe('Slika je promenjena, pogledaj je ponovo.')
    expect(within(window).getByRole('button', { name: 'Pokušaj ponovo (1)' })).toBeInTheDocument()
  }, SLOW)

  it('reads the lists again where an answer says they are stale, and not where nothing was sent', async () => {
    let answer = () => new Response(null, { status: 502 })
    const server = theServer({ queue: () => [P1, P2], decision: () => answer() })
    const reads = () => ['/api/verification', '/api/teams', '/api/competitors'].map((path) => server.asked.filter((one) => one.path === path).length)

    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)

    const before = reads()

    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Završeno.')
    await later(0)
    expect(reads()).toEqual(before)
    answer = () => new Response(null, { status: 404 })
    await press(window, 'Pokušaj ponovo (2)')
    await waitFor(() => expect(reads()).toEqual(before.map((one) => one + 1)))
  }, SLOW)

  it('keeps the window and its outcome on the screen when the teams cannot be read after it', async () => {
    let broken = false

    theServer({
      queue: () => [E1, E2],
      teams: () => (broken ? new Response(null, { status: 500 }) : json(servedTeams)),
      decision: () => {
        broken = true

        return json({ id: 1, state: 'approved' })
      },
    })
    await opened()

    const window = await theWindow()

    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (2)')
    await within(window).findByText('Završeno.')
    await waitFor(() => expect(screen.queryByRole('table', { name: 'Timovi (administracija)', hidden: true })).toBeNull())
    expect(screen.getByRole('dialog', { name: 'Grupni pregled: Timovi' })).toHaveTextContent(NE1)
  }, SLOW)
})

describe('one window with „Događaji”', () => {
  it('does not count a second press in the half second of a group a press brought', async () => {
    theServer({ queue: () => [L1, E1, P2] })
    await opened()

    const window = await theWindow()

    await press(window, ONWARD)
    expect(itemOf(window, NE1)).toBeInTheDocument()
    fireEvent.click(within(window).getByRole('button', { name: ONWARD }))
    expect(itemOf(window, NE1)).toBeInTheDocument()
    await later(500)
    fireEvent.click(within(window).getByRole('button', { name: ONWARD }))
    expect(itemOf(window, NL1)).toBeInTheDocument()
  }, SLOW)

  it('leaves the focus on the title of the work list once „Odobri sve” is no more, and on the button while it stands', async () => {
    let queue: unknown[] = [P1, P2]

    theServer({
      queue: () => queue,
      decision: (id) => {
        queue = queue.filter((one) => one !== (id === '601' ? P1 : P2))

        return json({ id: 1, state: 'approved' })
      },
    })
    await opened()

    const window = await theWindow()

    await press(window, `Preskoči: ${N2}`)
    await toTheConfirmation(window)
    await press(window, 'Odobri sve pregledane (1)')
    await within(window).findByText('Završeno.')
    fireEvent.click(within(window).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Odobri sve' })))

    const second = await theWindow()

    await toTheConfirmation(second)
    await press(second, 'Odobri sve pregledane (1)')
    await within(second).findByText('Završeno.')
    fireEvent.click(within(second).getByRole('button', { name: 'Zatvori' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Zahteva akciju/ })))
  }, SLOW)
})
