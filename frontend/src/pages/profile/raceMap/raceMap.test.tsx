import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HisMap } from '../../../data/hisMap'
import { anEvent, goingTo, mapOf, runsOf, SQUARES, TOWNS, type Ran } from '../../../test/aMap'
import { at, htmlElement, must } from '../../../test/at'
import { aMapScreen } from '../../../test/mapScreen'
import { renderAt } from '../../../test/render'
import { serverThat } from '../../../test/serverAnswers'
import { SLOW } from '../../../test/slow'
import { setupUser } from '../../../test/user'

/* THE MAP ON A PROFILE (owner, 28.12.2026: „Kreni sa izradom mape, pravac Svetla").

   THE AXES: the reader (a visitor against a member), the member (two of them, with different towns), the language, the read
   (on its way, failed, failed and then ready), the coasts apart from the map, and a race he ran against one he plans. */

vi.setConfig({ testTimeout: SLOW })
configure({ asyncUtilTimeout: SLOW / 4 })

const HE = '000002'
const ANOTHER = '000001'

const RAN: Ran[] = [
  ['2025-03-05', 'bec', 'marathon'],
  ['2023-03-05', 'beograd', 'half'],
  ['2024-03-05', 'beograd'],
  ['2024-06-05', 'nis', 'ultra'],
  ['2025-06-05', 'SK'],
]
const GOING = [goingTo(8, 'Bečka desetka', '2099-10-10'), goingTo(9, 'Zagrebački maraton', '2099-11-10'), goingTo(10, 'Treća trka', '2099-12-10')]

/** Thirty runs near home, beside which a journey across the sea stands apart. */
const HOME = Array.from({ length: 30 }, (_, index): Ran => [`2024-05-${String((index % 28) + 1).padStart(2, '0')}`, (['beograd', 'nis', 'sombor', 'zagreb'] as const)[index % 4] ?? 'nis'])

let drawing: ReturnType<typeof aMapScreen>
const stops: (() => void)[] = []

beforeEach(() => {
  drawing = aMapScreen()
})

afterEach(() => {
  drawing.takeDown()
  stops.splice(0).forEach((stop) => stop())
})

type Answers = {
  map?: () => Response | Promise<Response>
  ran?: Ran[]
  unscored?: Ran[]
  going?: boolean
  coasts?: () => Response
  /** When the answer about who is going comes, for the cases where it is late. */
  attendance?: Promise<unknown>
}

function answers({ ran = RAN, unscored = [], going = false, map, coasts, attendance = Promise.resolve() }: Answers = {}) {
  const his: HisMap = mapOf(ran, unscored, going ? [[8, 'bec'], [9, 'zagreb']] : [])
  const server = serverThat((path) => {
    const [, member, door] = /^\/api\/competitors\/(\d+)\/([a-z-]+)$/.exec(path) ?? []

    if (door === 'map') {
      return member === ANOTHER ? Response.json(mapOf([['2025-01-01', 'sombor']])) : (map?.() ?? Response.json(his))
    }

    if (door === 'results') {
      return Response.json(member === ANOTHER ? runsOf([['2025-01-01', 'sombor']], ANOTHER) : runsOf(ran))
    }

    if (door === 'unscored-results') {
      return Response.json(member === ANOTHER ? [] : runsOf(unscored).map((one, index) => ({ ...one, id: 400 - index, raceName: `Van lige ${index}` })))
    }

    if (path.includes('outlines')) {
      return coasts?.() ?? Response.json(SQUARES)
    }

    if (path === '/api/attendance') {
      /* The last is a race whose event the calendar does not hold. */
      return attendance.then(() => Response.json((going ? [8, 9, 10, 77] : []).map((raceId) => ({ raceId, memberNumber: HE, resultEntered: false }))))
    }

    if (going && path === '/api/races') {
      return Response.json([...GOING.map(({ race }) => race), { ...must(GOING[0], 'race').race, id: 77, eventId: 78 }])
    }

    if (going && path === '/api/events') {
      return Response.json([anEvent(500, 'drugi'), ...GOING.map(({ event }) => event)])
    }

    return null
  })

  stops.push(server.stop)

  return server
}

const open = (member = HE, language = 'sr', reader: 'member' | 'visitor' = 'visitor') =>
  renderAt(`/${language}/takmicar/${member}`, reader === 'member' ? 'competitor' : 'visitor', reader === 'member' ? '000003' : null)
/** The card once the places have come: before that it stands and is busy. */
const card = () =>
  waitFor(() => {
    const one = screen.getByRole('region', { name: /Mapa trka|Race map/ })

    expect(one).toHaveAttribute('aria-busy', 'false')

    return one
  })
const listOf = async () => within(await screen.findByRole('list', { name: /Trke po državama i mestima|Races by country and place/ }))
const rows = async () => (await listOf()).getAllByRole('button').map((one) => one.textContent)
const figures = async () => (await card()).querySelector('.racemap__figures')?.textContent
const press = (name: string | RegExp) => setupUser().click(screen.getByRole('button', { name }))
const canvas = async () => within(await card()).getByRole('img')

/** Brings the map to the screen with its coasts and lets it settle. */
async function shown() {
  await card()
  drawing.comeNear()
  drawing.see(true)
  await waitFor(() => {
    expect(drawing.waiting()).toBeGreaterThan(0)
  })
  drawing.frames(500)
}

/** Where the light of a town was last drawn. */
const lightOf = (town: string) => {
  const [x, y] = must(drawing.strokes.findLast((one) => one.did === 'fillText' && one.with[0] === town), `name ${town}`).with.slice(1)

  return { clientX: Number(x) - 10, clientY: Number(y) }
}

describe('the map on a profile', () => {
  it('counts countries, places and races, and says all of it in the list', async () => {
    answers({ unscored: [['2025-07-05', 'nis'], ['2025-08-05', 'sombor']] })
    open()

    expect(await figures()).toBe('3 države 4 mesta 7 trka')
    expect(await rows()).toEqual(['Srbija 3 mesta5', 'Austrija 1', 'Slovačka 1'])
    expect(await canvas()).toHaveAccessibleName('Mapa trka: 3 države, 4 mesta, 7 trka. Isti podaci su u spisku država.')

    const parts = [...must((await listOf()).getAllByRole('button')[0], 'Serbia').querySelectorAll<HTMLElement>('.racemap__part')]

    expect(parts.map((one) => [one.className, one.style.flexGrow])).toEqual([
      ['racemap__part racemap__part--short', '1'],
      ['racemap__part racemap__part--half', '1'],
      ['racemap__part racemap__part--ultra', '1'],
      ['racemap__part racemap__part--unscored', '2'],
    ])
  })

  it('opens a country into its places and a place into its races, which lead to their events', async () => {
    answers({ unscored: [['2025-07-05', 'nis']] })
    open()
    await card()
    await press(/^Srbija/)
    expect(screen.getByRole('button', { name: /^Srbija/ })).toHaveAttribute('aria-expanded', 'true')
    await press('Niš2')

    const races = await screen.findByRole('group', { name: 'Niš 2 trke' })

    expect(within(races).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'nebodovana trka: Van lige 05. 7. 2025.',
      'Ultramaraton: Trka 35. 6. 2024.',
    ])
    expect(within(races).getByRole('link', { name: 'Trka 3' })).toHaveAttribute('href', '/sr/kalendar/trka-3')
    expect(within(races).getByRole('button', { name: 'Zatvori' })).toHaveFocus()

    await setupUser().keyboard('a{Escape}')
    expect(screen.queryByRole('group', { name: 'Niš 2 trke' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Niš2' })).toHaveFocus()

    await press('Početni prikaz')
    expect(screen.queryByRole('button', { name: 'Niš2' })).toBeNull()
    expect(await canvas()).toHaveFocus()
  })

  it('stays as it was left when a season is chosen above', async () => {
    answers()
    open()
    await card()
    await press(/^Srbija/)
    await press('Niš1')
    await setupUser().selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '2025')
    expect(screen.getByRole('group', { name: 'Niš 1 trka' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Srbija/ })).toHaveAttribute('aria-expanded', 'true')
    expect(await figures()).toBe('3 države 3 mesta 5 trka')
  })

  it('names the races without a place in their country, and only those', async () => {
    answers({ ran: [...RAN, ['2025-07-05', 'HR'], ['2025-08-05', 'zagreb'], ['2025-09-05', 'zagreb']] })
    open()
    await card()
    await press(/^Hrvatska/)
    expect(screen.getByText('Bez mesta: 1 trka')).toBeInTheDocument()
  })

  it('draws the bar of a country by its races beside those of the first', async () => {
    answers({ ran: [...HOME.slice(0, 4), ['2025-01-01', 'nis']] })
    open()
    await card()

    expect([...document.querySelectorAll<HTMLElement>('.racemap__bar')].map((one) => one.style.getPropertyValue('--long'))).toEqual(['100%', '50%'])
  })

  it('is not drawn for a member without a run', async () => {
    answers({ ran: [] })
    open()
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Mapa trka' })).toBeNull()
    })
    expect(document.querySelector('.racemap')).toBeNull()
  })

  it('is drawn for a member with unscored runs alone, and for one race', async () => {
    answers({ ran: [], unscored: [['2025-07-05', 'nis']] })
    open()
    expect(await figures()).toBe('1 država 1 mesto 1 trka')
  })

  it('writes the towns and the countries in the language of the page, both ways', async () => {
    answers()
    const { router } = open(HE, 'en')

    expect(await figures()).toBe('3 countries 3 places 5 races')
    expect(await rows()).toEqual(['Serbia 2 places3', 'Austria 1', 'Slovakia 1'])
    await press(/^Austria/)
    expect(screen.getByRole('button', { name: 'Vienna1' })).toBeInTheDocument()

    await router.navigate(`/sr/takmicar/${HE}`)
    await waitFor(async () => {
      expect(await rows()).toEqual(['Srbija 2 mesta3', 'Austrija 1', 'Slovačka 1'])
    })
    await press(/^Austrija/)
    expect(screen.getByRole('button', { name: 'Beč1' })).toBeInTheDocument()
  })
})

describe('while its places are on their way', () => {
  it('the profile stands, the card holds its room, and then it is filled', async () => {
    let come: (answer: Response) => void = () => {}
    const { asked } = answers({
      map: () =>
        new Promise<Response>((done) => {
          come = done
        }),
    })

    open()
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Trka 1' })).toHaveLength(1)

    const waits = screen.getByRole('region', { name: 'Mapa trka' })

    expect(waits).toHaveAttribute('aria-busy', 'true')
    expect(within(waits).getByRole('status')).toHaveTextContent('Mapa trka')
    expect(within(waits).queryByText(/ne može/)).toBeNull()
    /* With the runs and not after them. */
    expect(asked.map((one) => one.path)).toContain(`/api/competitors/${HE}/map`)

    come(Response.json(mapOf(RAN)))
    expect(await figures()).toBe('3 države 3 mesta 5 trka')
    expect(within(await card()).queryByRole('status')).toBeNull()
    expect(await card()).toBe(waits)
  })

  it('no room is held for a member without a run', async () => {
    answers({ ran: [], map: () => new Promise<Response>(() => {}) })
    open()
    await screen.findByRole('heading', { level: 1 })
    expect(document.querySelector('.racemap')).toBeNull()
  })
})

describe('what cannot be read', () => {
  it('says so when the map cannot be read, and draws it once it can', async () => {
    let fails = true

    answers({ map: () => (fails ? new Response('', { status: 500 }) : Response.json(mapOf(RAN))) })
    open()
    expect(await screen.findByText('Mapa trka se ne može učitati.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()

    fails = false
    await setupUser().click(within(await card()).getByRole('button'))
    expect(await rows()).toHaveLength(3)
  })

  it('draws the lights without the coasts, says so, and takes them when they come', async () => {
    let fails = true

    answers({ coasts: () => (fails ? new Response('', { status: 500 }) : Response.json(SQUARES)) })
    open()
    await card()
    drawing.comeNear(false)
    expect(screen.queryByText(/Granice država/)).toBeNull()
    await shown()
    expect(await screen.findByText(/Granice država se ne mogu učitati/)).toBeInTheDocument()
    expect(await rows()).toHaveLength(3)

    const land = () => drawing.strokes.filter((one) => one.did === 'fill' && one.with.length === 1).length

    expect(land()).toBe(0)

    fails = false
    await setupUser().click(within(await card()).getByRole('button', { name: /ponovo/i }))
    drawing.comeNear()
    await waitFor(() => {
      expect(screen.queryByText(/Granice država/)).toBeNull()
    })
    drawing.frames(50)
    expect(land()).toBeGreaterThan(0)
  })

  it('is the list and the words around it in a browser that cannot say what is on the screen', async () => {
    vi.stubGlobal('IntersectionObserver', undefined)

    const { asked } = answers()

    open()
    expect(await rows()).toHaveLength(3)
    expect(asked.filter((one) => one.path.includes('outlines'))).toEqual([])
    expect(drawing.strokes).toEqual([])
  })

  it('asks for the coasts only as the map comes near, and once for two profiles', async () => {
    const { asked } = answers()
    const { router } = open()

    await card()
    const coasts = () => asked.filter((one) => one.path.includes('outlines')).length

    await shown()
    const first = coasts()

    expect(first).toBeLessThanOrEqual(1)
    await router.navigate(`/sr/takmicar/${ANOTHER}`)
    await waitFor(async () => {
      expect(await figures()).toBe('1 država 1 mesto 1 trka')
    })
    drawing.comeNear()
    expect(coasts()).toBe(first)
  })
})

describe('the planned races', () => {
  it('stand on the map for a member, and are asked for by nobody else', async () => {
    answers({ going: true })
    open(HE, 'sr', 'member')
    await waitFor(async () => {
      expect(await rows()).toContain('Hrvatska planirano1')
    })
    expect(await figures()).toBe('3 države 3 mesta 5 trka')

    await press(/^Hrvatska/)
    await press('Zagrebplanirano')

    const races = await screen.findByRole('group', { name: 'Zagreb' })

    expect(within(races).getByRole('listitem')).toHaveTextContent('planirano: Zagrebački maraton10. 11. 2099.')
    expect([races.querySelectorAll('.racemap__ring').length, races.querySelectorAll('.profile__dot').length]).toEqual([1, 0])
    expect(within(races).getByRole('link')).toHaveAttribute('href', '/sr/kalendar/plan-9')
  })

  it('are counted neither among the places of a country nor in the name of the picture', async () => {
    answers({ ran: [['2025-03-05', 'zagreb'], ['2025-04-05', 'zagreb']], map: () => Response.json(mapOf([['2025-03-05', 'zagreb'], ['2025-04-05', 'zagreb']], [], [[8, 'bec'], [9, 'HR'], [10, 'zagreb']])), going: true })
    open(HE, 'sr', 'member')
    await waitFor(async () => {
      expect(await rows()).toEqual(['Hrvatska 2', 'Austrija planirano1'])
    })
    /* Drawn once more with the planned ones already on the map. */
    await setupUser().selectOptions(screen.getByRole('combobox', { name: 'Godina' }), '2025')
    expect(await canvas()).toHaveAccessibleName(/^Mapa trka: 1 država, 1 mesto, 2 trke\./)
  })

  it('are left out of the number of places of a country he ran in', async () => {
    const ran: Ran[] = [['2025-03-05', 'beograd'], ['2025-04-05', 'nis']]

    answers({ ran, map: () => Response.json(mapOf(ran, [], [[8, 'sombor']])), going: true })
    open(HE, 'sr', 'member')
    await card()
    await press(/^Srbija/)
    expect(await screen.findByRole('button', { name: 'Somborplanirano' })).toBeInTheDocument()
    expect((await rows())[0]).toBe('Srbija 2 mesta2')
  })

  it.each([
    ['with some', true],
    ['with none', false],
  ])('that come late, %s, leave a place open where it was, with the focus in it', async (_, going) => {
    let come: (of: unknown) => void = () => {}

    answers({ going, attendance: new Promise((done) => { come = done }) })
    open(HE, 'sr', 'member')
    await card()
    await press(/^Srbija/)
    await press('Niš1')

    const races = screen.getByRole('group', { name: 'Niš 1 trka' })

    await arrive(come)
    expect((await rows()).filter((one) => one === 'Hrvatska planirano1')).toHaveLength(going ? 1 : 0)
    expect(screen.getByRole('group', { name: 'Niš 1 trka' })).toBe(races)
    expect(within(races).getByRole('button', { name: 'Zatvori' })).toHaveFocus()
    expect(screen.getByRole('button', { name: /^Srbija/ })).toHaveAttribute('aria-expanded', 'true')

    await press('Zatvori')
    expect(screen.getByRole('button', { name: 'Niš1' })).toHaveFocus()
  })

  it('that come late do not stop the years', async () => {
    let come: (of: unknown) => void = () => {}

    answers({ going: true, attendance: new Promise((done) => { come = done }) })
    open(HE, 'sr', 'member')
    await shown()
    await press('Pusti godine')
    drawing.frames(120)

    const slider = screen.getByRole<HTMLInputElement>('slider')
    const at = Number(slider.value)

    await arrive(come)
    expect(await rows()).toContain('Hrvatska planirano1')
    expect(screen.getByRole('button', { name: 'Zaustavi' })).toHaveFocus()
    expect(at).toBeGreaterThan(0)
    expect(Number(slider.value)).toBe(at)
    drawing.frames(60)
    expect(Number(slider.value)).toBeGreaterThan(at)
  })

  it('are not there for a visitor', async () => {
    const { asked } = answers({ going: true })

    open()
    expect(await rows()).toHaveLength(3)
    expect(asked.map((one) => one.path)).not.toContain('/api/attendance')
  })
})

/** The answer about who is going comes, and the page takes it. */
const arrive = (come: (of: unknown) => void) =>
  act(async () => {
    come(null)
    await new Promise((done) => setTimeout(done, 50))
  })

describe('the picture', () => {
  it('shows the last races under the mouse, and all of them when it is pressed', async () => {
    const many = Array.from({ length: 5 }, (_, index): Ran => [`2024-0${index + 1}-05`, 'nis'])

    answers({ ran: [...many, ['2025-01-01', 'bec']], going: true })
    open(HE, 'sr', 'member')
    await waitFor(async () => {
      expect(await rows()).toHaveLength(3)
    })
    await shown()

    const picture = await canvas()
    const nis = lightOf('Niš')

    fireEvent.pointerMove(picture, { ...nis, pointerType: 'mouse' })

    const tip = htmlElement(document.querySelector('.racemap__tip'))

    expect(within(tip).getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      'Kraća trka: Trka 45. 5. 2024.',
      'Kraća trka: Trka 35. 4. 2024.',
      'Kraća trka: Trka 25. 3. 2024.',
    ])
    expect(within(tip).getByText('i još 2')).toBeInTheDocument()
    expect(within(tip).queryByRole('link')).toBeNull()
    expect(picture.style.cursor).toBe('pointer')

    fireEvent.pointerMove(picture, { clientX: 2, clientY: 2, pointerType: 'mouse' })
    expect(document.querySelector('.racemap__tip')).toBeNull()
    expect(picture.style.cursor).toBe('')

    fireEvent.pointerMove(picture, { ...lightOf('Zagreb'), pointerType: 'mouse' })
    expect(within(htmlElement(document.querySelector('.racemap__tip'))).getByRole('listitem')).toHaveTextContent('Zagrebački maraton')
    fireEvent.pointerLeave(must(picture.parentElement, 'map'))
    expect(document.querySelector('.racemap__tip')).toBeNull()

    fireEvent.pointerMove(picture, { ...nis, pointerType: 'touch' })
    expect(document.querySelector('.racemap__tip')).toBeNull()

    fireEvent.pointerDown(picture, { ...nis, pointerType: 'touch' })
    fireEvent.click(picture, nis)

    const all = await screen.findByRole('group', { name: 'Niš 5 trka' })

    expect(within(all).getAllByRole('link')).toHaveLength(5)
    expect(within(all).getByRole('button', { name: 'Zatvori' })).not.toHaveFocus()
    await press('Zatvori')
    expect(screen.queryByRole('group', { name: 'Niš 5 trka' })).toBeNull()
    /* Opened from the map, so the focus stays on the map and does not fall to the top of the page. */
    expect(picture).toHaveFocus()
  })

  it('plays the years, says the year on the slider, and moves by whole years from the keyboard', async () => {
    answers()
    open()
    await shown()

    const slider = screen.getByRole('slider', { name: 'Trke do godine' })

    expect(slider).toHaveAttribute('aria-valuetext', 'sve godine, 5 trka')
    await press('Pusti godine')
    expect(await figures()).toBe('0 država 0 mesta 0 trka')
    /* As far as the first run and no further, wherever in its year it stands. */
    for (let one = 0; one < 200 && document.querySelector('.racemap__figures')?.textContent.startsWith('0') === true; one++) {
      drawing.frames(1)
    }

    expect(await figures()).toBe('1 država 1 mesto 1 trka')
    expect(slider).toHaveAttribute('aria-valuetext', '2023., 1 trka')
    expect(document.querySelector('.racemap__year')).toHaveTextContent('2023')
    await press('Zaustavi')
    expect(screen.getByRole('button', { name: 'Pusti godine' })).toBeInTheDocument()

    fireEvent.change(slider, { target: { value: '1000' } })
    expect(slider).toHaveAttribute('aria-valuetext', 'sve godine, 5 trka')
    slider.focus()

    const user = setupUser()

    await user.keyboard('{ArrowLeft}')
    expect(slider).toHaveAttribute('aria-valuetext', '2024., 3 trke')
    await user.keyboard('{ArrowDown}')
    expect(slider).toHaveAttribute('aria-valuetext', '2023., 1 trka')
    await user.keyboard('{ArrowUp}{ArrowRight}')
    expect(slider).toHaveAttribute('aria-valuetext', 'sve godine, 5 trka')
    await user.keyboard('{Tab}')
    expect(slider).not.toHaveFocus()
    expect([...document.querySelectorAll('.racemap__scale span')].map((one) => one.textContent)).toEqual(['2023', '2024', '2025'])
  })

  it('stands a far journey on its own side of the edge, and shows all of them when pressed', async () => {
    answers({ ran: [...HOME, ['2025-01-02', 'losAngeles', 'half']] })
    open()
    await shown()

    const west = within(htmlElement(document.querySelector('.racemap__far--left'))).getByRole('button', { name: TOWNS.losAngeles.name })

    expect(west.querySelector('.profile__dot--half')).not.toBeNull()
    await setupUser().click(west)
    expect(screen.queryByRole('button', { name: 'Los Angeles' })).toBeNull()
    await press('Početni prikaz')
    expect(screen.getByRole('button', { name: 'Los Angeles' })).toBeInTheDocument()
  })

  it('dots a far journey by the last race there', async () => {
    answers({ ran: [...HOME, ...HOME, ['2024-01-02', 'losAngeles', 'half'], ['2025-01-02', 'losAngeles', 'ultra']] })
    open()
    await card()
    expect(screen.getByRole('button', { name: 'Los Angeles' }).querySelector('.profile__dot')).toHaveClass('profile__dot--ultra')
  })

  it('stands a journey to the east on the other side', async () => {
    answers({ ran: [...HOME, ['2025-01-02', 'tokio']] })
    open()
    await card()
    expect(within(htmlElement(document.querySelector('.racemap__far--right'))).getByRole('button', { name: 'Tokio' })).toBeInTheDocument()
    expect(document.querySelector('.racemap__far--left')).toBeEmptyDOMElement()
  })

  /* What the browser does with it is asked of Chrome (`geometry/raceMap.geometry.ts`). */
  it('writes on the card whether its map is being watched', async () => {
    answers()
    open()
    await shown()

    const written = async () => (await card()).hasAttribute('data-watched')

    expect(await written()).toBe(true)
    drawing.see(false)
    expect(await written()).toBe(false)
    /* The drawn card is asked about whole, as the one on its way: the years and the list are the card being read as much
       as the map is, and the planned races lengthen the list under them. */
    drawing.see(true, '.racemap__map', '.racemap__list')
    expect(await written()).toBe(false)
    drawing.see(true, '.racemap')
    expect(await written()).toBe(true)
  })

  it('holds the room of the figures with their words, and not shown, while the places are on their way', async () => {
    answers({ unscored: [['2025-07-05', 'nis'], ['2025-08-05', 'sombor']], map: () => new Promise<Response>(() => {}) })
    open()

    /* Five runs that score and two that do not. */
    /* The runs are read before the card is drawn at all. */
    await waitFor(() => expect(document.querySelector('.racemap__map--awaited')).not.toBeNull())
    expect(document.querySelector('.racemap__figures--awaited')?.textContent).toBe('1 država 4 mesta 7 trka')
  })

  it('asks about the whole card while the places are on their way', async () => {
    answers({ map: () => new Promise<Response>(() => {}) })
    open()

    await waitFor(() => expect(document.querySelector('.racemap__map--awaited')).not.toBeNull())
    const awaited = htmlElement(document.querySelector('.racemap'))

    drawing.see(true, '.racemap__map')
    expect(awaited).not.toHaveAttribute('data-watched')
    drawing.see(true, '.racemap')
    expect(awaited).toHaveAttribute('data-watched')
  })

  it('leaves nothing behind when the page is left or another member is opened', async () => {
    answers()
    const { router } = open()

    await shown()
    await press('Pusti godine')
    drawing.frames(10)
    drawing.strokes.length = 0
    drawing.frames(10)
    expect(drawing.strokes.length).toBeGreaterThan(0)

    await router.navigate(`/sr/takmicar/${ANOTHER}`)
    /* By what only his map has. The numbers over the first one, a moment into its years, are these same ones, so waiting
       for them was over while the map that was left still stood and was still being drawn. */
    await waitFor(async () => {
      expect(await rows()).toEqual(['Srbija 1'])
    })
    drawing.strokes.length = 0
    drawing.frames(50)
    expect(drawing.strokes).toEqual([])
    expect(await figures()).toBe('1 država 1 mesto 1 trka')

    await router.navigate('/sr/kalendar')
    await waitFor(() => {
      expect(document.querySelector('.racemap')).toBeNull()
    })
    drawing.frames(50)
    expect(drawing.strokes).toEqual([])
    expect(drawing.watched()).toBe(0)
  })
})

describe('a long list', () => {
  const codes = ['HR', 'BA', 'ME', 'MK', 'GR', 'BG', 'RO', 'HU', 'AT', 'DE', 'IT', 'SI', 'SK', 'CZ', 'PL', 'FR', 'ES', 'PT', 'BE', 'NL', 'DK', 'SE', 'NO', 'FI', 'EE', 'LV', 'LT', 'IE', 'GB', 'CY']

  it('is folded under the map with the count of the rest, and shows all of it with the focus on the next', async () => {
    const places = Array.from({ length: 80 }, (_, index) => ({ ...TOWNS.nis, id: 1000 + index, name: `Mesto ${index}`, country: index < 50 ? 'RS' : (codes[index - 50] ?? 'RS'), latitude: 40 + (index % 10), longitude: 10 + index / 4 }))
    const ran = places.map((_, index): Ran => [`20${10 + (index % 15)}-05-01`, 'nis'])

    answers({ ran, map: () => Response.json({ places, races: places.map((one, index) => ({ result: 500 - index, place: one.id, country: one.country })), planned: [] }) })
    open()
    expect(await figures()).toBe('31 država 80 mesta 80 trka')

    const list = await listOf()

    expect(list.getAllByRole('listitem')).toHaveLength(31)
    await press('Još 26 država')
    expect(screen.queryByRole('button', { name: 'Još 26 država' })).toBeNull()
    expect(at(list.getAllByRole('button'), 5)).toHaveFocus()

    await press(/^Srbija/)
    await press('Još 42 mesta')
    expect(document.activeElement?.textContent).toMatch(/^Mesto \d+1$/)
  })

  /** Runs in this many countries or towns, one in each, and the same number of races ahead in others. */
  function spreadOver(ranIn: number, ahead: number, inOne: boolean) {
    const towns = Array.from({ length: ranIn + ahead }, (_, index) => ({ ...TOWNS.nis, id: 1000 + index, name: `Mesto ${index}`, country: inOne ? 'RS' : must(codes[index], 'code') }))
    const ran = towns.slice(0, ranIn).map((_, index): Ran => [`20${10 + index}-05-01`, 'nis'])

    answers({
      ran,
      going: true,
      map: () =>
        Response.json({
          places: towns,
          races: towns.slice(0, ranIn).map((one, index) => ({ result: 500 - index, place: one.id, country: one.country })),
          planned: towns.slice(ranIn).map((one, index) => ({ race: 8 + index, place: one.id, country: one.country })),
        }),
    })
  }

  it.each([
    [7, 2, 'Još 2 države, 2 planirane', '2 more countries, 2 planned'],
    /* As many of each as differ, so that the one number cannot stand for the other. */
    [7, 3, 'Još 2 države, 3 planirane', '2 more countries, 3 planned'],
    [6, 1, 'Još 1 država, 1 planirana', '1 more country, 1 planned'],
    [7, 0, 'Još 2 države', '2 more countries'],
    [5, 2, 'Još 2 planirane države', '2 more planned countries'],
    [4, 3, 'Još 2 planirane države', '2 more planned countries'],
  ])('of %i countries and %i planned names both on its button, so that they add up to the number over the map', async (ranIn, ahead, said, english) => {
    spreadOver(ranIn, ahead, false)

    const { router } = open(HE, 'sr', 'member')

    expect(await screen.findByRole('button', { name: said })).toBeInTheDocument()
    expect(await figures()).toContain(`${ranIn} drž`)
    await router.navigate(`/en/takmicar/${HE}`)
    expect(await screen.findByRole('button', { name: english })).toBeInTheDocument()
  })

  it.each([
    [10, 2, 'Još 2 mesta, 2 planirana'],
    [10, 3, 'Još 2 mesta, 3 planirana'],
    [8, 3, 'Još 3 planirana mesta'],
  ])('of %i places and %i planned does the same', async (ranIn, ahead, said) => {
    spreadOver(ranIn, ahead, true)
    open(HE, 'sr', 'member')
    await card()
    await press(/^Srbija/)
    expect(await screen.findByRole('button', { name: said })).toBeInTheDocument()
  })

  it('says nothing of the planned ones to a visitor', async () => {
    spreadOver(7, 2, false)
    open()
    expect(await screen.findByRole('button', { name: 'Još 2 države' })).toBeInTheDocument()
  })

  it('that grows long enough to be folded while the reader stands past the first is not folded over him', async () => {
    let come: (of: unknown) => void = () => {}

    spreadOver(6, 2, false)
    stops.push(serverThat((path) => (path === '/api/attendance' ? new Promise<Response>((done) => { come = () => done(Response.json([8, 9].map((raceId) => ({ raceId, memberNumber: HE, resultEntered: false })))) }) : null)).stop)
    open(HE, 'sr', 'member')
    await card()

    const sixth = at((await listOf()).getAllByRole('button'), 5)

    act(() => sixth.focus())
    await arrive(come)
    expect(await rows()).toHaveLength(8)
    expect(sixth).toHaveFocus()
    expect(document.querySelector('.racemap__folded')).toBeNull()
  })
})
