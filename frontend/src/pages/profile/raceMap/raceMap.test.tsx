import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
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
const GOING = [goingTo(8, 'Bečka desetka', '2099-10-10'), goingTo(9, 'Zagrebački maraton', '2099-11-10')]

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

type Answers = { map?: () => Response; ran?: Ran[]; unscored?: Ran[]; going?: boolean; coasts?: () => Response }

function answers({ ran = RAN, unscored = [], going = false, map, coasts }: Answers = {}) {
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

    if (going && path === '/api/attendance') {
      /* The last is a race whose event the calendar does not hold. */
      return Response.json([8, 9, 77].map((raceId) => ({ raceId, memberNumber: HE, resultEntered: false })))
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
const card = () => screen.findByRole('region', { name: /Mapa trka|Race map/ })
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

  it('names the races without a place in their country', async () => {
    answers()
    open()
    await card()
    await press(/^Slovačka/)
    expect(screen.getByText('Bez mesta: 1 trka')).toBeInTheDocument()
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

  it('are not there for a visitor', async () => {
    const { asked } = answers({ going: true })

    open()
    expect(await rows()).toHaveLength(3)
    expect(asked.map((one) => one.path)).not.toContain('/api/attendance')
  })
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

  it('stands a journey to the east on the other side', async () => {
    answers({ ran: [...HOME, ['2025-01-02', 'tokio']] })
    open()
    await card()
    expect(within(htmlElement(document.querySelector('.racemap__far--right'))).getByRole('button', { name: 'Tokio' })).toBeInTheDocument()
    expect(document.querySelector('.racemap__far--left')).toBeEmptyDOMElement()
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
    await waitFor(async () => {
      expect(await figures()).toBe('1 država 1 mesto 1 trka')
    })
    drawing.strokes.length = 0
    drawing.frames(50)
    expect(drawing.strokes).toEqual([])
    expect(await rows()).toEqual(['Srbija 1'])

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
})
