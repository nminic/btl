import { act, configure, fireEvent, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache, timesDropped } from '../../data/client'
import type { FrontPageSponsors, SponsorEntered } from '../../data/types'
import { must } from '../../test/at'
import { sayYes, theSheet } from '../../test/deleteSheet'
import { expectFrontPage, moderatorWith, renderAt } from '../../test/render'
import { did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser, type Pressing } from '../../test/user'

/**
 * THE SCREEN „SPONZORI” OF THE ADMINISTRATION (owner, PDL 21.12.2026: the plan `sponzori-plan-v1.html` accepted whole,
 * „Potvrdjujem sve”, and its six answers: (1) the switch in the row acts at once and the same press takes it back, (2) a
 * new sponsor and its logo in one window with one „Sačuvaj”, (3) a new sponsor switched off, (4) only „Glavni”, (5)
 * „Pogledaj na naslovnoj” shows the box and the strip as they are today, (6) no „Zahteva akciju” and no number).
 *
 * <p>Each case answers `GET /api/sponsors/all` itself, out of a list the case changes when the server would have: the
 * screen reads the list again after every write, so a case that answered the same list twice could not tell a screen
 * that re-read from one that laid what was pressed over its first answer.
 *
 * <p><b>THE POSTAVKA KEEPS APART WHAT COULD GIVE THE SAME ANSWER</b>, axis by axis:
 * <ul>
 * <li>the served order is neither the order of the keys nor of the places (the main sponsor is the LAST by both), so a
 * list sorted again on this side draws a different first row;</li>
 * <li>the row a case presses is never the first, and the sponsor the server names for today is not the first either;</li>
 * <li>the box and the strip count differently (one in the box, two in the strip), and a sponsor switched ON with no logo
 * stands beside one switched OFF with no logo, so a count that read the switches and not the logo, or one switch for
 * the other, says another number;</li>
 * <li>every logo has its three addresses apart (the original, the cut for the box, the cut for the strip), so a row
 * that drew the original is seen;</li>
 * <li>the two descriptions of a sponsor have different lengths, and one of them a letter that is two bytes („č”).</li>
 * </ul>
 */

configure({ asyncUtilTimeout: SLOW / 2 })

it('waits less than a case has, so a miss is an assertion and never the clock', () => {
  expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
})

const VOLT: SponsorEntered = {
  id: 7,
  name: 'Volt',
  url: 'https://www.volt.primer.rs/',
  descriptionSr: 'Energetsko piće za duge treninge i noćne trke.',
  descriptionEn: 'An energy drink for long sessions and night races, and more.',
  main: true,
  inRotation: true,
  inStrip: true,
  position: 2,
  logo: '/api/photos/5e1f0a9c',
  boxLogo: '/api/photos/5e1f0b01',
  stripLogo: '/api/photos/5e1f0b02',
}
const SOFRA: SponsorEntered = {
  id: 3,
  name: 'Sofra',
  url: 'https://sofra.primer.rs/',
  descriptionSr: 'Domaća kuhinja posle svake trke.',
  descriptionEn: null,
  main: false,
  inRotation: false,
  inStrip: true,
  position: 0,
  logo: '/api/photos/b07d42e1',
  boxLogo: '/api/photos/b07d42e2',
  stripLogo: '/api/photos/b07d42e3',
}
const PLANINAR: SponsorEntered = {
  id: 5,
  name: 'Planinar plus',
  url: 'http://planinar.primer.rs/oprema',
  descriptionSr: 'Oprema za staze, od patika do štapova.',
  descriptionEn: 'Trail gear, from shoes to poles.',
  main: false,
  inRotation: true,
  inStrip: false,
  position: 1,
  logo: null,
  boxLogo: null,
  stripLogo: null,
}
/** Prepared and not yet switched on: no logo, and nothing asked of the administrator. */
const TEMPO: SponsorEntered = {
  id: 2,
  name: 'Tempo',
  url: 'https://tempo.primer.rs/',
  descriptionSr: 'Gel za dugu stazu.',
  descriptionEn: null,
  main: false,
  inRotation: false,
  inStrip: false,
  position: 4,
  logo: null,
  boxLogo: null,
  stripLogo: null,
}

const EVERY = [VOLT, SOFRA, PLANINAR, TEMPO]

const stops: (() => void)[] = []

afterEach(() => {
  while (stops.length > 0) {
    stops.pop()?.()
  }
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

/**
 * A server holding `list` as the sponsors, answering a write with `toAWrite` and then the list as the write left it
 * (`after`), and the front page with `front`.
 */
function serving(
  list: SponsorEntered[],
  toAWrite: (path: string, init: RequestInit | undefined) => Response = () => did(),
  after: (was: SponsorEntered[], path: string, init: RequestInit | undefined) => SponsorEntered[] = (was) => was,
  front: FrontPageSponsors = { ofTheDay: null, strip: [] },
): Asked[] {
  clearResourceCache()

  let now = list
  const { asked, stop } = serverThat((path, init) => {
    const how = init?.method ?? 'GET'

    if (path === '/api/sponsors/all' && how === 'GET') {
      return json(now)
    }

    if (path.startsWith('/api/sponsors?') && how === 'GET') {
      return json(front)
    }

    if (how === 'GET' || !path.startsWith('/api/sponsors')) {
      return null
    }

    const answer = toAWrite(path, init)

    if (answer.ok) {
      now = after(now, path, init)
    }

    return answer
  })

  stops.push(stop)

  return asked
}

function writes(asked: Asked[]): { path: string; how: string; body: unknown }[] {
  return asked
    .filter((one) => one.init?.method !== undefined && one.init.method !== 'GET' && one.path.startsWith('/api/sponsors'))
    .map((one) => ({
      path: one.path,
      how: String(one.init?.method),
      body: typeof one.init?.body === 'string' ? JSON.parse(one.init.body) : one.init?.body instanceof FormData ? 'form' : null,
    }))
}

function readsOfTheList(asked: Asked[]): number {
  return asked.filter((one) => one.path === '/api/sponsors/all' && one.init?.method === undefined).length
}

/** The table of the list once it is here: not the one drawn while it is on its way, which stands under `aria-busy`. */
async function theList(): Promise<HTMLElement> {
  return waitFor(() => {
    const table = screen.getByRole('table', { name: 'Sponzori' })

    expect(table.closest('[aria-busy="true"]'), 'the list is still on its way').toBeNull()

    return table
  })
}

function rowOf(table: HTMLElement, name: string): HTMLElement {
  return must(
    within(table)
      .getAllByRole('row')
      .slice(1)
      .find((one) => within(one).queryByRole('button', { name }) !== null),
    `the row of ${name}`,
  )
}

/** The names of the rows, in the order they stand. */
function names(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((one) => within(one).getAllByRole('cell')[0]?.querySelector('button')?.textContent ?? '')
}

/** The two lines of one cell of a row, as read, the label of a card left out. */
function cell(row: HTMLElement, index: number): [string, string] {
  const one = must(within(row).getAllByRole('cell')[index], `cell ${String(index)}`)

  return [one.querySelector('.two-lines__first')?.textContent ?? '', one.querySelector('.two-lines__second')?.textContent ?? '']
}

function drawn(as: 'superadmin' | 'moderator' = 'superadmin', rights = ['entity:sponsors']) {
  renderAt('/sr/administracija/sponzori', as, null, moderatorWith(rights))
}

/** The words over the table: the sentence of the front page and the warnings under it. */
function said(): string {
  return [...document.querySelectorAll('.sponsor-table__now, .sponsor-table__warning')].map((one) => one.textContent).join(' | ')
}

/** The bubble in the corner, as it reads now. */
function bubble(): string {
  return document.querySelector('.toast')?.textContent ?? ''
}

function theSwitch(row: HTMLElement, name: string): HTMLElement {
  return within(row).getByRole('switch', { name })
}

describe('the list of sponsors', () => {
  it('is drawn in the order the server gives, one row of two lines each, as the plan draws its six columns', async () => {
    serving(EVERY)
    drawn()

    const table = await theList()

    expect(within(table).getAllByRole('columnheader').map((one) => one.textContent)).toEqual([
      'Sponzor',
      'Logo',
      'Opis',
      'Naslovna',
      'Redosled u traci',
      'Akcije',
    ])
    expect(names(table)).toEqual(['Volt', 'Sofra', 'Planinar plus', 'Tempo'])

    /* THE NAME AND THE DOMAIN, „samo radi prepoznavanja”: the host without „www.” and without the path. */
    expect(cell(rowOf(table, 'Volt'), 0)).toEqual(['Volt', 'volt.primer.rs'])
    expect(cell(rowOf(table, 'Planinar plus'), 0)).toEqual(['Planinar plus', 'planinar.primer.rs'])
  }, SLOW)

  it('draws a logo as the strip draws it, and asks for one in orange only of a sponsor that is switched on', async () => {
    serving(EVERY)
    drawn()

    const table = await theList()
    const sofra = rowOf(table, 'Sofra')

    expect(cell(sofra, 1)).toEqual(['Logo', 'boks i traka spremni'])
    /* THE CUT FOR THE STRIP, and neither the original nor the cut for the box. */
    expect(must(sofra.querySelector('.sponsor-table__thumb img'), 'the picture').getAttribute('src')).toBe(SOFRA.stripLogo)
    expect(within(sofra).getByRole('button', { name: 'Logo sponzora: Sofra' })).toBeVisible()

    /* SWITCHED ON WITH NO LOGO: the row asks, in orange, with the line at its start. */
    const planinar = rowOf(table, 'Planinar plus')

    expect(cell(planinar, 1)).toEqual(['nema logo', 'Dodaj logo'])
    expect(within(planinar).getByRole('button', { name: 'Dodaj logo: Planinar plus' })).toHaveClass(
      'sponsor-table__action--attention',
    )
    expect(planinar).toHaveClass('two-lines__row--attention')

    /* SWITCHED OFF WITH NO LOGO: being prepared, and it asks nothing. */
    const tempo = rowOf(table, 'Tempo')

    expect(within(tempo).getByRole('button', { name: 'Dodaj logo: Tempo' })).toHaveClass('sponsor-table__action--quiet')
    expect(tempo).not.toHaveClass('two-lines__row--attention')
    expect(sofra).not.toHaveClass('two-lines__row--attention')
  }, SLOW)

  it('counts each description against 200 by the letter, and offers the English one where there is none', async () => {
    serving(EVERY)
    drawn()

    const table = await theList()

    /* „Energetsko piće za duge treninge i noćne trke.” is 46 letters and 48 bytes. */
    expect(cell(rowOf(table, 'Volt'), 2)).toEqual([
      `Srpski · ${String(Array.from(VOLT.descriptionSr).length)}/200`,
      `Engleski · ${String(must(VOLT.descriptionEn, 'english').length)}/200`,
    ])
    expect(Array.from(VOLT.descriptionSr).length).toBe(46)
    expect(cell(rowOf(table, 'Sofra'), 2)).toEqual(['Srpski · 32/200', 'Dodaj engleski'])
    expect(within(rowOf(table, 'Sofra')).getByRole('button', { name: 'Dodaj engleski' })).toHaveClass(
      'sponsor-table__action--quiet',
    )
  }, SLOW)

  it('draws the two switches of each row in the state the server gave, each named with its sponsor', async () => {
    serving(EVERY)
    drawn()

    const table = await theList()
    const state = (name: string): [string | null, string | null] => [
      theSwitch(rowOf(table, name), `Sponzor dana: ${name}`).getAttribute('aria-checked'),
      theSwitch(rowOf(table, name), `Traka: ${name}`).getAttribute('aria-checked'),
    ]

    expect(state('Volt')).toEqual(['true', 'true'])
    expect(state('Sofra')).toEqual(['false', 'true'])
    expect(state('Planinar plus')).toEqual(['true', 'false'])
    expect(state('Tempo')).toEqual(['false', 'false'])
  }, SLOW)

  it('puts the main sponsor first with no arrows, numbers the rest, and holds the first one up and the last one down', async () => {
    serving(EVERY)
    drawn()

    const table = await theList()

    expect(cell(rowOf(table, 'Volt'), 4)).toEqual(['1. · glavni', 'uvek prvi'])
    expect(within(rowOf(table, 'Volt')).queryByRole('button', { name: /^Pomeri/ })).toBeNull()
    expect(cell(rowOf(table, 'Sofra'), 4)[0]).toMatch(/^2\./)
    expect(cell(rowOf(table, 'Tempo'), 4)[0]).toMatch(/^4\./)
    expect(within(rowOf(table, 'Sofra')).getByRole('button', { name: 'Pomeri gore: Sofra' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(rowOf(table, 'Sofra')).getByRole('button', { name: 'Pomeri dole: Sofra' })).toHaveAttribute('aria-disabled', 'false')
    expect(within(rowOf(table, 'Tempo')).getByRole('button', { name: 'Pomeri dole: Tempo' })).toHaveAttribute('aria-disabled', 'true')
    expect(within(rowOf(table, 'Tempo')).getByRole('button', { name: 'Pomeri gore: Tempo' })).toHaveAttribute('aria-disabled', 'false')
  }, SLOW)

  it('offers no list „Zahteva akciju” and no number beside „Sponzori”', async () => {
    serving(EVERY)
    drawn()

    await theList()

    expect(screen.queryByRole('radio', { name: /Zahteva akciju/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Zahteva akciju/ })).toBeNull()
    expect(screen.getByRole('link', { name: 'Sponzori' }).textContent).toBe('Sponzori')
  }, SLOW)
})

describe('the sentence over the table', () => {
  it('counts what the front page draws, a sponsor switched on with no logo is named and not counted, and says who is main', async () => {
    serving(EVERY)
    drawn()

    await theList()

    /* One in the box (Volt; Planinar is switched on and has no logo), two in the strip (Volt and Sofra). */
    expect(said()).toBe(
      'Na naslovnoj sada: 1 u boksu "Sponzor dana", 2 u traci. Glavni: Volt | ' +
        'Sponzor Planinar plus je uključen u boks "Sponzor dana", ali nema logo, pa se na naslovnoj ne prikazuje.',
    )
  }, SLOW)

  /* THE THREE STATES OF THE MAIN SPONSOR (owner, 21.12.2026, „Rečenica iznad tabele imenuje glavnog sponzora samo kad
     ga posetilac vidi (uključen i sa logom)”), each beside the same other sponsor, so the name cannot come from
     anywhere but the main one. */
  it.each([
    ['switched off', { inRotation: false, inStrip: false }, false],
    ['switched on with no logo', { logo: null, boxLogo: null, stripLogo: null }, false],
    ['switched on with a logo', {}, true],
  ] as const)('names the main sponsor %s', async (_state, own, named) => {
    serving([{ ...VOLT, main: true, ...own }, { ...SOFRA, main: false }])
    drawn()

    await theList()

    expect(said().includes('Glavni: Volt')).toBe(named)
  }, SLOW)

  it('says that the box is not shown and the calendar runs to the bottom, where only the strip has somebody', async () => {
    serving([{ ...SOFRA, main: false }, TEMPO])
    drawn()

    await theList()

    expect(said()).toBe(
      'Na naslovnoj sada: 1 u traci. Boks "Sponzor dana" se ne prikazuje, a kalendar na naslovnoj ide do dna.',
    )
  }, SLOW)

  it('says that the strip is not shown, where only the box has somebody', async () => {
    serving([{ ...SOFRA, inRotation: true, inStrip: false }, TEMPO])
    drawn()

    await theList()

    expect(said()).toBe('Na naslovnoj sada: 1 u boksu "Sponzor dana", a traka se ne prikazuje.')
  }, SLOW)

  it('says that nobody is on the front page, which is where the production stands today, and names who is on in both without a logo', async () => {
    /* GB3 and Sportska prodavnica are entered with both switches off (PDL 19.12.2026, „Ne objavljuj ništa”). */
    serving([
      { ...SOFRA, inStrip: false },
      { ...TEMPO, inRotation: true, inStrip: true },
    ])
    drawn()

    await theList()

    expect(said()).toBe(
      'Na naslovnoj sada nema sponzora: ne prikazuju se ni boks "Sponzor dana" ni traka, a kalendar ide do dna. | ' +
        'Sponzor Tempo je uključen u boks "Sponzor dana" i u traku, ali nema logo, pa se na naslovnoj ne prikazuje.',
    )
  }, SLOW)

  it('stands in place of the table when there is no sponsor, with „Novi sponzor” beside it', async () => {
    serving([])
    drawn()

    expect(
      await screen.findByText(
        'Još nema nijednog sponzora. Dok nijedan nije uključen, naslovna nema ni boks "Sponzor dana" ni traku, a kalendar ide do dna.',
      ),
    ).toBeVisible()
    expect(screen.queryByRole('table', { name: 'Sponzori' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Novi sponzor' })).toBeVisible()
  }, SLOW)
})

describe('a switch of a row', () => {
  it('turns at once, sends only that switch in the state it was pressed to, says so in the bubble, and the list is read again', async () => {
    const user = setupUser()
    const asked = serving(EVERY, () => did(), (was) => was.map((one) => (one.id === SOFRA.id ? { ...one, inRotation: true } : one)))
    const front = timesDropped('sponsors')

    drawn()

    const sofra = rowOf(await theList(), 'Sofra')

    await user.click(theSwitch(sofra, 'Sponzor dana: Sofra'))

    expect(theSwitch(sofra, 'Sponzor dana: Sofra')).toHaveAttribute('aria-checked', 'true')
    expect(writes(asked)).toEqual([{ path: '/api/sponsors/3/shown', how: 'PUT', body: { inRotation: true } }])
    await waitFor(() => expect(bubble()).toBe('Sponzor Sofra je sada u boksu "Sponzor dana".'))
    await waitFor(() => expect(readsOfTheList(asked)).toBe(2))
    /* The front page in both its languages reads the same rows, so both answers are dropped. */
    expect(timesDropped('sponsors')).toBe(front + 2)
    /* The strip of the same row and the switches of the other rows are where they were. */
    expect(theSwitch(sofra, 'Traka: Sofra')).toHaveAttribute('aria-checked', 'true')
    expect(theSwitch(rowOf(screen.getByRole('table', { name: 'Sponzori' }), 'Tempo'), 'Sponzor dana: Tempo')).toHaveAttribute(
      'aria-checked',
      'false',
    )
  }, SLOW)

  it('takes it back with the same press, and the strip says its own words', async () => {
    const user = setupUser()
    const asked = serving(EVERY, () => did(), (was, _path, init) => {
      const body: unknown = JSON.parse(String(init?.body))
      const strip = Reflect.get(Object(body), 'inStrip')

      return was.map((one) => (one.id === SOFRA.id && typeof strip === 'boolean' ? { ...one, inStrip: strip } : one))
    })

    drawn()

    const press = async () => user.click(theSwitch(rowOf(await theList(), 'Sofra'), 'Traka: Sofra'))

    await press()
    await waitFor(() => expect(bubble()).toBe('Sponzor Sofra više nije u traci.'))
    await waitFor(() => expect(readsOfTheList(asked)).toBe(2))
    await press()
    await waitFor(() => expect(bubble()).toBe('Sponzor Sofra je sada u traci.'))

    expect(writes(asked).map((one) => one.body)).toEqual([{ inStrip: false }, { inStrip: true }])
  }, SLOW)

  it('says that a sponsor switched on with no logo is still not shown', async () => {
    const user = setupUser()

    serving(EVERY, () => did(), (was) => was.map((one) => (one.id === TEMPO.id ? { ...one, inStrip: true } : one)))
    drawn()

    await user.click(theSwitch(rowOf(await theList(), 'Tempo'), 'Traka: Tempo'))

    await waitFor(() => expect(bubble()).toBe('Sponzor Tempo je uključen, ali se bez loga na naslovnoj ne prikazuje.'))
    /* And switched on, the row asks for its logo. */
    expect(rowOf(screen.getByRole('table', { name: 'Sponzori' }), 'Tempo')).toHaveClass('two-lines__row--attention')
  }, SLOW)

  it('goes back to where it stood when the server refuses, and the bubble says why', async () => {
    const user = setupUser()
    const asked = serving(EVERY, () => refused('theFormIsNotComplete'))

    drawn()

    const sofra = rowOf(await theList(), 'Sofra')

    await user.click(theSwitch(sofra, 'Sponzor dana: Sofra'))

    await waitFor(() => expect(bubble()).toBe('Nedostaje naziv, link ili opis na srpskom.'))
    expect(theSwitch(sofra, 'Sponzor dana: Sofra')).toHaveAttribute('aria-checked', 'false')
    expect(readsOfTheList(asked)).toBe(1)
  }, SLOW)

  /* WHAT A REFUSAL LETS GO OF IS ITS OWN SWITCH, asked while another press is still out, so that there is another to keep.
     It is also the one case that calls what picks the switch out on every run: with one press out, the list's first drawing
     could empty what is held before the refusal came, and the whole suite then missed a function of the screen now and
     again (coverage on CI, 23.12.2026). */
  it('lets go of the refused switch alone while another press is still out', async () => {
    const answers = new Map<string, (response: Response) => void>()

    serving(EVERY, () => did())
    const { stop } = serverThat((path, init) =>
      path.endsWith('/shown') && init?.method === 'PUT' ? new Promise<Response>((resolve) => answers.set(path, resolve)) : null,
    )

    stops.push(stop)
    drawn()

    const sofra = rowOf(await theList(), 'Sofra')
    const tempo = rowOf(screen.getByRole('table', { name: 'Sponzori' }), 'Tempo')

    /* The list is on the screen with nothing of its first drawing left to run. */
    await act(async () => {})
    fireEvent.click(theSwitch(sofra, 'Sponzor dana: Sofra'))
    fireEvent.click(theSwitch(tempo, 'Traka: Tempo'))
    await waitFor(() => expect(answers.size).toBe(2))

    await act(async () => must(answers.get('/api/sponsors/3/shown'), 'the press of Sofra')(refused('theFormIsNotComplete')))

    await waitFor(() => expect(theSwitch(sofra, 'Sponzor dana: Sofra')).toHaveAttribute('aria-checked', 'false'))
    expect(theSwitch(tempo, 'Traka: Tempo')).toHaveAttribute('aria-checked', 'true')
  }, SLOW)

  it('takes the box out with the same press, and the box says its own words', async () => {
    const user = setupUser()
    const inTheBox = EVERY.map((one) => (one.id === SOFRA.id ? { ...one, inRotation: true } : one))
    const asked = serving(inTheBox, () => did(), (was) => was.map((one) => (one.id === SOFRA.id ? { ...one, inRotation: false } : one)))

    drawn()

    await user.click(theSwitch(rowOf(await theList(), 'Sofra'), 'Sponzor dana: Sofra'))

    await waitFor(() => expect(bubble()).toBe('Sponzor Sofra više nije u boksu "Sponzor dana".'))
    expect(writes(asked).map((one) => one.body)).toEqual([{ inRotation: false }])
  }, SLOW)

  it('draws the logo itself where a sponsor has no cut for the strip', async () => {
    serving(EVERY.map((one) => (one.id === SOFRA.id ? { ...one, stripLogo: null } : one)))
    drawn()

    const sofra = rowOf(await theList(), 'Sofra')

    expect(must(sofra.querySelector('.sponsor-table__thumb img'), 'the picture').getAttribute('src')).toBe(SOFRA.logo)
  }, SLOW)

  it('is sent once for two presses that come before the answer', async () => {
    let answer: (response: Response) => void = () => undefined
    const asked = serving(EVERY, () => did())
    const { asked: held, stop } = serverThat((path, init) =>
      path.endsWith('/shown') && init?.method === 'PUT' ? new Promise<Response>((resolve) => (answer = resolve)) : null,
    )

    stops.push(stop)
    drawn()

    const box = theSwitch(rowOf(await theList(), 'Sofra'), 'Sponzor dana: Sofra')

    act(() => {
      fireEvent.click(box)
      fireEvent.click(box)
    })

    await waitFor(() => expect(held.filter((one) => one.path.endsWith('/shown'))).toHaveLength(1))
    act(() => answer(did()))
    expect(writes(asked).filter((one) => one.path.endsWith('/shown')).length).toBeLessThanOrEqual(1)
  }, SLOW)
})

describe('a sponsor moved in the manual order', () => {
  it('is sent once for two moves that come before the answer', async () => {
    let answer: (response: Response) => void = () => undefined
    const asked = serving(EVERY, () => did())
    const { asked: held, stop } = serverThat((path, init) =>
      /\/(up|down)$/.test(path) && init?.method === 'POST' ? new Promise<Response>((resolve) => (answer = resolve)) : null,
    )

    stops.push(stop)
    drawn()

    const down = within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Pomeri dole: Sofra' })

    act(() => {
      fireEvent.click(down)
      fireEvent.click(down)
    })

    await waitFor(() => expect(held.filter((one) => /\/(up|down)$/.test(one.path))).toHaveLength(1))
    act(() => answer(did()))
    expect(writes(asked).filter((one) => /\/(up|down)$/.test(one.path)).length).toBeLessThanOrEqual(1)
  }, SLOW)

  it('is sent one place down, the list is read again in its new order, and the focus stays on the arrow', async () => {
    const user = setupUser()
    const asked = serving(EVERY, () => did(), () => [VOLT, PLANINAR, SOFRA, TEMPO])

    drawn()

    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Pomeri dole: Sofra' }))

    await waitFor(() => expect(names(screen.getByRole('table', { name: 'Sponzori' }))).toEqual(['Volt', 'Planinar plus', 'Sofra', 'Tempo']))
    expect(writes(asked)).toEqual([{ path: '/api/sponsors/3/down', how: 'POST', body: {} }])
    await waitFor(() => expect(screen.getByRole('button', { name: 'Pomeri dole: Sofra' })).toHaveFocus())
  }, SLOW)

  it('is not sent where the arrow is held, and a refusal is said in the bubble', async () => {
    const user = setupUser()
    const asked = serving(EVERY, () => refused('theFormIsNotComplete'))

    drawn()

    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Pomeri gore: Sofra' }))
    expect(writes(asked)).toEqual([])

    await user.click(within(rowOf(await theList(), 'Planinar plus')).getByRole('button', { name: 'Pomeri gore: Planinar plus' }))
    await waitFor(() => expect(bubble()).toBe('Nedostaje naziv, link ili opis na srpskom.'))
  }, SLOW)
})

/** Types the three asked fields of a new sponsor. */
async function typeANewOne(user: Pressing): Promise<void> {
  await user.type(screen.getByLabelText(/^Naziv sponzora/), 'Novi')
  await user.type(screen.getByLabelText(/^Link ka strani sponzora/), 'https://novi.primer.rs/')
  await user.type(screen.getByLabelText(/^Opis na srpskom/), 'Kratak opis.')
}

const A_PNG = new File(['logo'], 'novi.png', { type: 'image/png' })

describe('a new sponsor, in one window with its logo', () => {
  it('says before the press that it starts switched off, offers no switch, and sends neither', async () => {
    const user = setupUser()
    const asked = serving(EVERY, (path) => (path === '/api/sponsors' ? json({ id: 9 }, 201) : did()))

    drawn()
    await theList()
    await user.click(screen.getByRole('button', { name: 'Novi sponzor' }))

    const window = within(await screen.findByRole('dialog', { name: 'Novi sponzor' }))

    expect(
      window.getByText(
        'Novi sponzor se dodaje isključen, pa ne stoji ni u boksu ni u traci dok ga ne uključiš u njegovom redu. Tako možeš da ga pogledaš pre nego što ga vide posetioci.',
      ),
    ).toBeVisible()
    expect(window.queryByRole('checkbox', { name: /Sponzor dana|traci/ })).toBeNull()
    expect(window.getByRole('checkbox', { name: 'Glavni sponzor' })).not.toBeChecked()

    await typeANewOne(user)
    await user.click(window.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => expect(bubble()).toBe('Sponzor Novi je sačuvan.'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(writes(asked)).toEqual([
      {
        path: '/api/sponsors',
        how: 'POST',
        body: { name: 'Novi', url: 'https://novi.primer.rs/', descriptionSr: 'Kratak opis.', descriptionEn: '', main: false },
      },
    ])
  }, SLOW)

  it('sends the logo chosen in the same window to the address the server gave, after the sponsor, with one press', async () => {
    const user = setupUser()
    const asked = serving(EVERY, (path) => (path === '/api/sponsors' ? json({ id: 9 }, 201) : json({ logo: '/api/photos/ab12' })))

    drawn()
    await theList()
    await user.click(screen.getByRole('button', { name: 'Novi sponzor' }))
    await typeANewOne(user)
    await user.upload(screen.getByLabelText('Logo (PNG, WebP ili JPEG, sa providnom pozadinom)'), A_PNG)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => expect(bubble()).toBe('Sponzor Novi je sačuvan.'))
    expect(writes(asked).map((one) => [one.how, one.path, one.body === 'form' ? 'form' : 'json'])).toEqual([
      ['POST', '/api/sponsors', 'json'],
      ['POST', '/api/sponsors/9/logo', 'form'],
    ])
    const sent = must(asked.find((one) => one.path === '/api/sponsors/9/logo')?.init?.body, 'the logo sent')

    expect(sent instanceof FormData ? sent.get('picture') : null).toBe(A_PNG)
  }, SLOW)

  it('says only that the sponsor is saved where the answer to the write names no address for its logo, and sends no logo', async () => {
    const user = setupUser()
    const asked = serving(EVERY, (path) => (path === '/api/sponsors' ? json({}, 201) : did()))

    drawn()
    await theList()
    await user.click(screen.getByRole('button', { name: 'Novi sponzor' }))
    await typeANewOne(user)
    await user.upload(screen.getByLabelText('Logo (PNG, WebP ili JPEG, sa providnom pozadinom)'), A_PNG)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText('Sponzor je sačuvan.')).toBeVisible()
    expect(writes(asked).map((one) => one.path)).toEqual(['/api/sponsors'])
  }, SLOW)

  it('sends the English description that was typed together with the logo, to the address the server gave', async () => {
    const user = setupUser()
    const asked = serving(EVERY, (path) => (path === '/api/sponsors' ? json({ id: 9 }, 201) : json({ logo: '/api/photos/ab12' })))

    drawn()
    await theList()
    await user.click(screen.getByRole('button', { name: 'Novi sponzor' }))
    await typeANewOne(user)
    await user.type(screen.getByLabelText(/^Opis na engleskom/), 'A short one.')
    await user.upload(screen.getByLabelText('Logo (PNG, WebP ili JPEG, sa providnom pozadinom)'), A_PNG)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => expect(bubble()).toBe('Sponzor Novi je sačuvan.'))
    expect(writes(asked).map((one) => [one.how, one.path])).toEqual([
      ['POST', '/api/sponsors'],
      ['POST', '/api/sponsors/9/logo'],
    ])
    expect(writes(asked)[0]?.body).toEqual({
      name: 'Novi',
      url: 'https://novi.primer.rs/',
      descriptionSr: 'Kratak opis.',
      descriptionEn: 'A short one.',
      main: false,
    })
  }, SLOW)

  it('hands the English description that was typed to the window of the logo where the logo is refused', async () => {
    const user = setupUser()

    serving(EVERY, (path) => (path === '/api/sponsors' ? json({ id: 9 }, 201) : refused('thisIsNotAPicture')))
    drawn()
    await theList()
    await user.click(screen.getByRole('button', { name: 'Novi sponzor' }))
    await typeANewOne(user)
    await user.type(screen.getByLabelText(/^Opis na engleskom/), 'A short one.')
    await user.upload(screen.getByLabelText('Logo (PNG, WebP ili JPEG, sa providnom pozadinom)'), A_PNG)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(
      within(await screen.findByRole('dialog', { name: 'Logo sponzora: Novi' })).getByText(
        'Sponzor Novi je sačuvan, ali logo nije. Izaberi logo ponovo.',
      ),
    ).toBeVisible()
  }, SLOW)

  it('sends no logo where the one that was chosen is taken out again before the press', async () => {
    const user = setupUser()
    const asked = serving(EVERY, (path) => (path === '/api/sponsors' ? json({ id: 9 }, 201) : did()))

    drawn()
    await theList()
    await user.click(screen.getByRole('button', { name: 'Novi sponzor' }))
    await typeANewOne(user)

    const logo = screen.getByLabelText('Logo (PNG, WebP ili JPEG, sa providnom pozadinom)')

    await user.upload(logo, A_PNG)
    fireEvent.change(logo, { target: { files: [] } })
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => expect(bubble()).toBe('Sponzor Novi je sačuvan.'))
    expect(writes(asked).map((one) => one.path)).toEqual(['/api/sponsors'])
  }, SLOW)

  it('keeps the sponsor and says so where the logo is refused, in the window of its logo, and enters it once', async () => {
    const user = setupUser()
    const asked = serving(EVERY, (path) => (path === '/api/sponsors' ? json({ id: 9 }, 201) : refused('thisIsNotAPicture')))

    drawn()
    await theList()
    await user.click(screen.getByRole('button', { name: 'Novi sponzor' }))
    await typeANewOne(user)
    await user.upload(screen.getByLabelText('Logo (PNG, WebP ili JPEG, sa providnom pozadinom)'), A_PNG)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const window = within(await screen.findByRole('dialog', { name: 'Logo sponzora: Novi' }))

    expect(window.getByText('Sponzor Novi je sačuvan, ali logo nije. Izaberi logo ponovo.')).toBeVisible()
    expect(window.getByRole('region', { name: 'Logo sponzora' })).toBeVisible()
    expect(writes(asked).map((one) => [one.how, one.path])).toEqual([
      ['POST', '/api/sponsors'],
      ['POST', '/api/sponsors/9/logo'],
    ])
  }, SLOW)
})

describe('the window „Podaci sponzora”', () => {
  it('opens off the name on what the sponsor is, carries no switch, and sends a change that leaves them as they stand', async () => {
    const user = setupUser()
    const asked = serving(EVERY, () => json({ id: 3 }))

    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Sofra' }))

    const window = within(await screen.findByRole('dialog', { name: 'Podaci sponzora: Sofra' }))

    expect(window.getByLabelText(/^Naziv sponzora/)).toHaveValue('Sofra')
    expect(window.getByLabelText(/^Opis na srpskom/)).toHaveValue('Domaća kuhinja posle svake trke.')
    expect(window.queryByRole('checkbox', { name: /Sponzor dana|traci/ })).toBeNull()

    await user.type(window.getByLabelText(/^Opis na engleskom/), 'Home cooking after every race.')
    await user.click(window.getByRole('button', { name: 'Sačuvaj' }))

    await waitFor(() => expect(bubble()).toBe('Sponzor Sofra je sačuvan.'))
    expect(writes(asked)).toEqual([
      {
        path: '/api/sponsors/3',
        how: 'PUT',
        body: {
          name: 'Sofra',
          url: 'https://sofra.primer.rs/',
          descriptionSr: 'Domaća kuhinja posle svake trke.',
          descriptionEn: 'Home cooking after every race.',
          main: false,
        },
      },
    ])
    expect(screen.queryByRole('dialog')).toBeNull()
  }, SLOW)

  it('names the main sponsor who stops being main, and says nothing of it in the window of the main one', async () => {
    const user = setupUser()

    serving(EVERY)
    drawn()
    await user.click(within(rowOf(await theList(), 'Planinar plus')).getByRole('button', { name: 'Planinar plus' }))

    expect(
      within(await screen.findByRole('dialog', { name: 'Podaci sponzora: Planinar plus' })).getByText(
        'Glavni može biti samo jedan sponzor. Ako ovo označiš, sponzor Volt prestaje da bude glavni, a ovaj sponzor stoji prvi u traci i dvaput češće se smenjuje u boksu.',
      ),
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await user.click(within(rowOf(await theList(), 'Volt')).getByRole('button', { name: 'Volt' }))

    expect(within(await screen.findByRole('dialog', { name: 'Podaci sponzora: Volt' })).queryByText(/Glavni može biti samo jedan sponzor/)).toBeNull()
  }, SLOW)

  it('names no main sponsor where there is none, though a sponsor stands first', async () => {
    const user = setupUser()

    serving([{ ...SOFRA }, { ...VOLT, main: false }, PLANINAR])
    drawn()
    await user.click(within(rowOf(await theList(), 'Planinar plus')).getByRole('button', { name: 'Planinar plus' }))

    expect(
      within(await screen.findByRole('dialog', { name: 'Podaci sponzora: Planinar plus' })).getByText(
        'Glavni može biti samo jedan sponzor. Ako ovo označiš, ovaj sponzor stoji prvi u traci i dvaput češće se smenjuje u boksu.',
      ),
    ).toBeVisible()
  }, SLOW)

  it('opens off the column „Opis” with the cursor in the description it was opened from', async () => {
    const user = setupUser()

    serving(EVERY)
    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Dodaj engleski' }))

    await waitFor(() => expect(screen.getByLabelText(/^Opis na engleskom/)).toHaveFocus())
    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await user.click(within(rowOf(await theList(), 'Volt')).getByRole('button', { name: /^Srpski · / }))

    await waitFor(() => expect(screen.getByLabelText(/^Opis na srpskom/)).toHaveFocus())
  }, SLOW)

  it.each([
    ['theFormIsNotComplete', 'Nedostaje naziv, link ili opis na srpskom.'],
    ['theLinkIsNotALink', 'Link nije ispravna veb adresa. Mora da počinje sa http:// ili https://.'],
  ])('stays open with everything typed and says the server’s refusal %s', async (reason, sentence) => {
    const user = setupUser()

    serving(EVERY, () => refused(reason))
    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Sofra' }))
    await user.type(screen.getByLabelText(/^Opis na engleskom/), 'Typed.')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(sentence)).toHaveAttribute('role', 'alert')
    expect(screen.getByRole('dialog', { name: 'Podaci sponzora: Sofra' })).toBeVisible()
    expect(screen.getByLabelText(/^Opis na engleskom/)).toHaveValue('Typed.')
  }, SLOW)
})

describe('the window „Logo sponzora”', () => {
  it('opens off the column Logo on the logo that stands, and off „Dodaj logo” on a sponsor with none', async () => {
    const user = setupUser()

    serving(EVERY)
    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Logo sponzora: Sofra' }))

    const window = within(await screen.findByRole('dialog', { name: 'Logo sponzora: Sofra' }))

    expect(window.getByRole('img', { name: 'Logo sponzora Sofra' })).toHaveAttribute('src', SOFRA.boxLogo)

    await user.click(screen.getByRole('button', { name: 'Zatvori' }))
    await user.click(within(rowOf(await theList(), 'Planinar plus')).getByRole('button', { name: 'Dodaj logo: Planinar plus' }))

    expect(
      within(await screen.findByRole('dialog', { name: 'Logo sponzora: Planinar plus' })).getByText(
        'Sponzor još nema logo, pa se ne prikazuje ni u boksu "Sponzor dana" ni u traci na dnu naslovne.',
      ),
    ).toBeVisible()
  }, SLOW)
})

describe('the window „Na naslovnoj danas”', () => {
  it('draws the box and the strip out of the front page’s own answer, in the language of the screen, with the sponsor the server chose', async () => {
    const user = setupUser()
    /* THE SERVER'S SPONSOR OF THE DAY IS SOFRA, which is not the first row: a window that took the first of the list
       would draw Volt. */
    const today: FrontPageSponsors = {
      ofTheDay: { id: 3, name: 'Sofra', url: SOFRA.url, logo: '/api/photos/b07d42e2', description: SOFRA.descriptionSr, language: 'sr' },
      strip: [
        { id: 7, name: 'Volt', url: VOLT.url, logo: '/api/photos/5e1f0b02', description: VOLT.descriptionSr, language: 'sr' },
        { id: 3, name: 'Sofra', url: SOFRA.url, logo: '/api/photos/b07d42e3', description: SOFRA.descriptionSr, language: 'sr' },
      ],
    }
    const asked = serving(EVERY, () => did(), (was) => was, today)

    drawn()
    await user.click(within(rowOf(await theList(), 'Tempo')).getByRole('button', { name: 'Pogledaj na naslovnoj: Tempo' }))

    const window = within(await screen.findByRole('dialog', { name: 'Na naslovnoj danas' }))
    const box = await window.findByRole('region', { name: 'Sponzor dana' })

    expect(within(box).getByRole('img', { name: 'Sofra' })).toHaveAttribute('src', '/api/photos/b07d42e2')
    expect(within(window.getByRole('region', { name: /Partneri|Sponzori/ })).getAllByRole('img').map((one) => one.getAttribute('alt'))).toEqual([
      'Volt',
      'Sofra',
    ])
    expect(window.getByText('Sponzor Planinar plus je uključen u boks "Sponzor dana", ali nema logo, pa se na naslovnoj ne prikazuje.')).toBeVisible()
    expect(asked.some((one) => one.path === '/api/sponsors?lang=sr')).toBe(true)
    /* „Pregled ne menja ništa.” */
    expect(writes(asked)).toEqual([])
  }, SLOW)

  /* THE OTHER STATE OF THE BOX: nobody in it today and somebody in the strip (the plan, „Nijedan u boksu, a neki u
     traci … Ovo nije greška nego izbor”). The window says the box is not shown and draws the strip; a window that asked
     the strip whether there is a box would draw the first of the strip in it. */
  it('says that the box is not shown today and draws the strip, where only the strip has somebody', async () => {
    const user = setupUser()
    const today: FrontPageSponsors = {
      ofTheDay: null,
      strip: [{ id: 3, name: 'Sofra', url: SOFRA.url, logo: '/api/photos/b07d42e3', description: SOFRA.descriptionSr, language: 'sr' }],
    }

    serving([{ ...SOFRA }], () => did(), (was) => was, today)
    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Pogledaj na naslovnoj: Sofra' }))

    const window = within(await screen.findByRole('dialog', { name: 'Na naslovnoj danas' }))

    expect(await window.findByText('Boks "Sponzor dana" se danas ne prikazuje, a kalendar na naslovnoj ide do dna.')).toBeVisible()
    expect(window.queryByRole('region', { name: 'Sponzor dana' })).toBeNull()
    expect(window.getAllByRole('img').map((one) => one.getAttribute('alt'))).toEqual(['Sofra'])
    expect(window.queryByText('Traka sponzora se danas ne prikazuje.')).toBeNull()
  }, SLOW)

  it('says that the box and the strip are not shown today, where the front page has nobody', async () => {
    const user = setupUser()

    serving([SOFRA], () => did(), (was) => was, { ofTheDay: null, strip: [] })
    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Pogledaj na naslovnoj: Sofra' }))

    const window = within(await screen.findByRole('dialog', { name: 'Na naslovnoj danas' }))

    expect(await window.findByText('Boks "Sponzor dana" se danas ne prikazuje, a kalendar na naslovnoj ide do dna.')).toBeVisible()
    expect(window.getByText('Traka sponzora se danas ne prikazuje.')).toBeVisible()
  }, SLOW)
})

describe('a sponsor deleted', () => {
  it('asks first, sends the deletion of the row pressed, says so in the bubble, and the row is gone', async () => {
    const user = setupUser()
    const asked = serving(EVERY, () => did(), (was) => was.filter((one) => one.id !== SOFRA.id))

    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Obriši: Sofra' }))

    expect(
      within(await theSheet('Obriši sponzora?')).getByText('Sponzor nestaje sa naslovne strane, a zajedno sa njim briše se i njegov logo.'),
    ).toBeVisible()
    await sayYes(user, 'Obriši sponzora?')

    await waitFor(() => expect(bubble()).toBe('Sponzor je obrisan.'))
    expect(writes(asked)).toEqual([{ path: '/api/sponsors/3', how: 'DELETE', body: {} }])
    await waitFor(() => expect(names(screen.getByRole('table', { name: 'Sponzori' }))).toEqual(['Volt', 'Planinar plus', 'Tempo']))
  }, SLOW)

  /* THE REFUSAL STAYS IN THE WINDOW, which stays open over it: the shape of „Obriši tim?” on the screen „Timovi”
     (`TeamTable.tsx`, `DeleteTeam`), and the plan's „Greška pri čuvanju … stoji u prozoru”. */
  it('says why in its window when the server refuses it, and the row stays', async () => {
    const user = setupUser()

    serving(EVERY, () => new Response(null, { status: 404 }))
    drawn()
    await user.click(within(rowOf(await theList(), 'Sofra')).getByRole('button', { name: 'Obriši: Sofra' }))
    await user.click(within(await theSheet('Obriši sponzora?')).getByRole('button', { name: 'Obriši' }))

    await waitFor(() =>
      expect(within(screen.getByRole('dialog', { name: 'Obriši sponzora?' })).getByRole('alert')).toHaveTextContent('404'),
    )
    expect(bubble()).toBe('')
    expect(names(await theList())).toContain('Sofra')
  }, SLOW)
})

describe('the screen before the list is here, and when it cannot be read', () => {
  it('draws the head of the table and three grey rows while the list is on its way', async () => {
    clearResourceCache()

    const { stop } = serverThat((path) => (path === '/api/sponsors/all' ? new Promise<Response>(() => undefined) : null))

    stops.push(stop)
    drawn()

    const table = await screen.findByRole('table', { name: 'Sponzori' })

    expect(within(table).getAllByRole('columnheader')).toHaveLength(6)
    expect(table.querySelectorAll('.sponsor-table__waiting')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Novi sponzor' })).toBeVisible()
  }, SLOW)

  it('offers to ask again and nothing over the list that did not come', async () => {
    clearResourceCache()

    const { stop } = serverThat((path) => (path === '/api/sponsors/all' ? new Response(null, { status: 500 }) : null))

    stops.push(stop)
    drawn()

    expect(await screen.findByRole('button', { name: /Pokušaj ponovo/ })).toBeVisible()
    expect(screen.queryByRole('table', { name: 'Sponzori' })).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  }, SLOW)
})

describe('who reaches the sponsors', () => {
  it('a moderator with the right „Sponzori" finds them in „Podaci" and opens the list', async () => {
    serving([VOLT])
    drawn('moderator', ['entity:sponsors'])

    expect(await theList()).toBeVisible()
    expect(screen.getByRole('link', { name: 'Sponzori' })).toHaveAttribute('href', '/sr/administracija/sponzori')
  }, SLOW)

  it('a moderator without it is not offered them, and the door takes him to the front page', async () => {
    const asked = serving([VOLT])

    drawn('moderator', ['entity:leagues'])

    await expectFrontPage()
    expect(screen.queryByRole('table', { name: 'Sponzori' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Sponzori' })).toBeNull()
    expect(readsOfTheList(asked)).toBe(0)
  }, SLOW)

  it('a moderator without it is not offered them in „Podaci" either, beside the entity he may open', async () => {
    serving([VOLT])
    renderAt('/sr/administracija/lige', 'moderator', null, moderatorWith(['entity:leagues']))

    expect(await screen.findByRole('table', { name: 'Lige (administracija)' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Sponzori' })).toBeNull()
  }, SLOW)
})
