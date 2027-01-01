import { act, configure, fireEvent, screen, waitFor, within } from '@testing-library/react'
import sr from '../../i18n/sr.json'
import en from '../../i18n/en.json'
import type { Attending, BtlEvent, Race } from '../../data/types'
import { must } from '../../test/at'
import { matchingMedia } from '../../test/media'
import { aRace, anEvent, monthOf } from '../../test/monthRecords'
import { renderAt } from '../../test/render'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { AGENDA } from './monthShape'
import { GOES_AFTER, OPENS_AFTER } from './TimetableBox'

/**
 * THE MONTH OF THE CALENDAR (owner, 27.12.2026: „Kreni sa izradom sređene mreže, sa satom i mestom"), the half of it that is
 * in the markup: what a tile says and to whom, the box with the timetable, and the list of days on a telephone. Where any
 * of it stands is asked of a browser (`geometry/calendar.geometry.ts`), and what the sheet says of it in `calendarStyle.test.ts`.
 */

configure({ asyncUtilTimeout: SLOW / 4 })

const ME = '000007'
const OTHER = '000032'
const TODAY = '2027-07-01'

const goes = (raceId: number, memberNumber: string): Attending => ({ raceId, memberNumber, resultEntered: false })

let stopServing: () => void = () => {}
const media = window.matchMedia

afterEach(() => {
  vi.restoreAllMocks()
  stopServing()
  stopServing = () => {}
  window.matchMedia = media
  document.documentElement.style.fontSize = ''
})

type Reader = 'visitor' | 'active' | 'superadmin'

async function july(
  events: BtlEvent[],
  races: Race[],
  { who = 'visitor', going = [], today = TODAY, locale = 'sr' }: {
    who?: Reader
    going?: Attending[]
    today?: string
    locale?: 'sr' | 'en'
  } = {},
) {
  stopServing = monthOf(events, races, { '/api/attendance': going }).stop

  const path = `/${locale}/kalendar?mesec=2027-07`
  const drawn =
    who === 'active'
      ? renderAt(path, 'competitor', ME, undefined, today)
      : renderAt(path, who, null, undefined, today)

  await screen.findByRole('heading', { level: 2, name: locale === 'sr' ? 'jul 2027.' : /July 2027/ })

  return drawn
}

/** The one link that leads to this event. */
const tileOf = (event: BtlEvent) =>
  must(
    screen.getAllByRole('link').find((one) => one.getAttribute('href')?.endsWith(`/kalendar/${event.slug}`)),
    `the tile of ${event.name}`,
  )

/** A focus from the keyboard, said outright: what jsdom answers for `:focus-visible` leans on the cases before it
 *  (`components/ActionButton.test.tsx`). */
function aFocusTheReaderSees(element: HTMLElement) {
  const asked = Element.prototype.matches

  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
    return selector === ':focus-visible' ? this === document.activeElement : asked.call(this, selector)
  })
  act(() => element.focus())
}

const part = (tile: HTMLElement, name: string) => tile.querySelector(`.tile__${name}`)

const nothingOpensFor = (long: number) => act(() => new Promise((settled) => { setTimeout(settled, long) }))

describe('what a tile says', () => {
  const RUN = anEvent(1, 'Trka na keju', '2027-07-10', { city: 'Beograd' })
  const TRAINING = anEvent(2, 'BTL sredom', '2027-07-07', { city: 'Novi Sad', kind: 'training', startTime: '18:00' })
  const ABROAD = anEvent(3, 'Zagreb21', '2027-07-11', { city: 'Zagreb', country: 'HR' })

  it('is the first start of the day with a colon, and the town with its country', async () => {
    await july(
      [RUN, TRAINING, ABROAD],
      [aRace(1, 1, '2027-07-10', '18:30'), aRace(2, 1, '2027-07-10', '09:00'), aRace(3, 3, '2027-07-11', '08:15')],
    )

    /* „NE ZABORAVI DA JE DOGOVOR DA SE VREME PREDSTAVLJA KAO 9:00, a ne 9.00", and the first of two starts, not the first written. */
    expect(part(tileOf(RUN), 'at')?.textContent).toBe('9:00')
    expect(part(tileOf(ABROAD), 'at')?.textContent).toBe('8:15')
    /* „Zasto za BTL sredom ne pise 18:00": a training has no race and carries its own. */
    expect(part(tileOf(TRAINING), 'at')?.textContent).toBe('18:00')

    /* Two letters for the eye, the whole name for the ear, and each event its own. */
    expect(part(tileOf(RUN), 'place')?.querySelector('[aria-hidden]')?.textContent).toBe(', RS')
    expect(part(tileOf(ABROAD), 'place')?.querySelector('[aria-hidden]')?.textContent).toBe(', HR')
    expect(tileOf(RUN)).toHaveAccessibleName(`Trka na keju 9:00 Beograd, Srbija ${sr.category.short}`)
    expect(tileOf(ABROAD)).toHaveAccessibleName(`Zagreb21 8:15 Zagreb, Hrvatska ${sr.category.short}`)
    expect(tileOf(TRAINING)).toHaveAccessibleName('BTL sredom, Trening 18:00 Novi Sad, Srbija')
  })

  it('leaves out what nobody wrote, and never the rest with it', async () => {
    const noTown = anEvent(4, 'Bez mesta', '2027-07-10', { city: '', country: '' })
    const noCountry = anEvent(5, 'Bez države', '2027-07-10', { country: '' })
    const noHour = anEvent(6, 'Bez sata', '2027-07-10')

    await july([noTown, noCountry, noHour], [aRace(1, 4, '2027-07-10', '09:00'), aRace(2, 6, '2027-07-10')])

    expect(tileOf(noTown)).toHaveAccessibleName(`Bez mesta 9:00 ${sr.category.short}`)
    expect(tileOf(noCountry)).toHaveAccessibleName('Bez države Niš')
    expect(tileOf(noHour)).toHaveAccessibleName(`Bez sata Niš, Srbija ${sr.category.short}`)
    expect(part(tileOf(noCountry), 'lengths')).toBeNull()

    /* The three the sheet lays out by, each on the tile it is true of and on no other. */
    expect([noTown, noCountry, noHour].map((one) => tileOf(one).className)).toEqual([
      'tile tile--no-count',
      'tile tile--no-hour tile--no-lengths tile--no-count',
      'tile tile--no-hour tile--no-count',
    ])
  })

  it('of several days is one bar with the hour of the first and the lengths of all', async () => {
    const weekend = anEvent(7, 'Vikend', '2027-07-01')

    await july(
      [weekend],
      [
        aRace(1, 7, '2027-07-17', '09:00'),
        aRace(2, 7, '2027-07-18', '07:00', { category: 'marathon', dots: ['marathon'] }),
      ],
    )

    expect(screen.getAllByRole('link', { name: /Vikend/ })).toHaveLength(1)
    expect(tileOf(weekend)).toHaveAccessibleName(
      `Vikend, od 17. jula 2027. do 18. jula 2027. 9:00 Niš, Srbija ${sr.category.short}, ${sr.category.marathon}`,
    )
  })
})

it('carries the hour it began at into the next week, though the day it goes on in has its own', async () => {
  const long = anEvent(8, 'Preko nedelje', '2027-07-01')

  await july([long], [aRace(1, 8, '2027-07-18', '16:00'), aRace(2, 8, '2027-07-19', '07:00')])

  const pieces = screen.getAllByRole('link', { name: /Preko nedelje/ })

  expect(pieces.map((one) => part(one, 'at')?.textContent)).toEqual(['16:00', '16:00'])
})

describe('what an active member is told', () => {
  const HIS = anEvent(1, 'Moja trka', '2027-07-10')
  const ANOTHERS = anEvent(2, 'Tuđa trka', '2027-07-11')
  const NOBODYS = anEvent(3, 'Ničija trka', '2027-07-24')
  const RAN = anEvent(4, 'Istrčana trka', '2027-07-03')
  const EVENTS = [NOBODYS, ANOTHERS, HIS, RAN]
  const RACES = [
    aRace(1, 1, '2027-07-10', '09:00'),
    aRace(2, 2, '2027-07-11', '09:00'),
    aRace(3, 3, '2027-07-24', '09:00'),
    aRace(4, 4, '2027-07-03', '09:00'),
  ]
  const GOING = [goes(2, OTHER), goes(1, ME), goes(1, OTHER), goes(4, ME)]

  it('is which are his, by a frame, a tick and a word, and how many are going under the lengths', async () => {
    await july(EVENTS, RACES, { who: 'active', going: GOING, today: '2027-07-05' })
    await waitFor(() => expect(part(tileOf(HIS), 'going')).not.toBeNull())

    expect(tileOf(HIS)).toHaveClass('tile--mine')
    expect(tileOf(HIS).querySelector('.going-tick')).not.toBeNull()
    expect(tileOf(HIS)).toHaveAccessibleName(
      `Moja trka, ${sr.calendar.mine} 9:00 Niš, Srbija ${sr.category.short} idu 2 člana`,
    )
    /* „Može li broj ljudi ispod tačkica": the number after the dots, and with the figure of a person. */
    expect(part(tileOf(HIS), 'lengths')?.nextElementSibling).toBe(part(tileOf(HIS), 'going'))
    expect(part(tileOf(HIS), 'going')?.querySelector('.person-mark')).not.toBeNull()

    /* Another member's is counted and is not his; his own that he has already run is not one he is going to. */
    for (const other of [ANOTHERS, RAN, NOBODYS]) {
      expect(tileOf(other), other.name).not.toHaveClass('tile--mine')
      expect(tileOf(other).querySelector('.going-tick'), other.name).toBeNull()
      expect(tileOf(other), other.name).not.toHaveAccessibleName(new RegExp(sr.calendar.mine))
    }

    expect(part(tileOf(ANOTHERS), 'going')?.textContent).toBe('1ide 1 član')
    /* „kad niko ne ide, ne stoji ništa" */
    expect(part(tileOf(NOBODYS), 'going')).toBeNull()

    const legend = within(screen.getByRole('list', { name: sr.calendar.legend }))

    expect(legend.getByText(sr.calendar.legendMine)).toBeVisible()
    expect(legend.getByText(sr.calendar.legendMembers)).toBeVisible()
  })

  it.each(['visitor', 'superadmin'] as const)('is nothing of the kind to a %s, nor in the legend', async (who) => {
    await july(EVENTS, RACES, { who, going: GOING })

    expect(document.querySelectorAll('.tile--mine, .going-tick, .person-mark, .tile__going')).toHaveLength(0)
    expect(screen.queryByText(sr.calendar.legendMine)).toBeNull()
    expect(screen.queryByText(sr.calendar.legendMembers)).toBeNull()
  })
})

describe('the box with the timetable', () => {
  const FESTIVAL = anEvent(1, 'Festival', '2027-07-01', { city: 'Tivat', country: 'ME' })
  const PLAIN = anEvent(2, 'Obična', '2027-07-22')
  const TRAINING = anEvent(3, 'BTL sredom', '2027-07-07', { kind: 'training', startTime: '18:00' })
  const GATHERING = anEvent(4, 'Druženje', '2027-07-08', { kind: 'gathering', city: '', country: '' })
  const EVENTS = [FESTIVAL, PLAIN, TRAINING, GATHERING]
  const RACES = [
    aRace(1, 1, '2027-07-18', '08:00', { name: 'Festival - 5k', distanceKm: 5 }),
    aRace(2, 1, '2027-07-17', '09:00', { name: 'Festival - štafeta', distanceKm: 20 }),
    /* The longest, which every other list of races begins with, starts last. */
    aRace(3, 1, '2027-07-17', '18:00', { name: 'Trka zaliva', distanceKm: 42.2, category: 'marathon', dots: ['marathon'] }),
    aRace(4, 2, '2027-07-22', '10:00', { name: 'Slobodna', kind: 'free', distanceKm: 0 }),
  ]
  const box = () => screen.findByRole('tooltip')
  const rows = (found: HTMLElement) =>
    [...found.querySelectorAll('.timetable__weekday, .timetable__row')].map((one) => one.textContent)

  it('opens under the mouse with every race by its start, each day under its name, and the country in full', async () => {
    const user = setupUser()

    await july(EVENTS, RACES, { who: 'active', going: [goes(3, ME), goes(3, OTHER), goes(1, OTHER)] })
    await waitFor(() => expect(part(tileOf(FESTIVAL), 'going')).not.toBeNull())
    await user.hover(tileOf(FESTIVAL))

    const found = await box()

    expect(within(found).getByText('Festival')).toBeVisible()
    expect(within(found).getByText('Tivat, Crna Gora')).toBeVisible()
    expect(within(found).getByText('idu 2 člana')).toBeVisible()
    /* The name of the event is not said again before the name of a race, nor its length; his race carries the tick. */
    expect(rows(found)).toEqual([
      'subota, 17. jul 2027.',
      '9:00 20 km štafeta',
      `18:00 42,2 km Trka zaliva, ${sr.calendar.mine}`,
      'nedelja, 18. jul 2027.',
      '8:00 5 km ',
    ])
    expect(found.querySelectorAll('.going-tick')).toHaveLength(1)
    /* And it is what the link is described by, for whoever hears it. */
    expect(tileOf(FESTIVAL)).toHaveAttribute('aria-describedby', found.id)
    expect(tileOf(PLAIN)).not.toHaveAttribute('aria-describedby')
  })

  it('says the kind and the hour of what has no race, one day without its name, and a race of no length', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    await user.hover(tileOf(TRAINING))
    expect(within(await box()).getByText('Trening u 18:00')).toBeVisible()

    await user.hover(tileOf(GATHERING))
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Druženje'))
    expect(within(await box()).getByText('Skup')).toBeVisible()

    await user.hover(tileOf(PLAIN))
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Obična'))
    expect(rows(await box())).toEqual([`10:00 ${sr.event.lanes.free} Slobodna`])
    expect((await box()).querySelector('.person-mark')).toBeNull()
  })

  it('stays while the mouse is on it, and goes when the mouse has left both', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    await user.hover(tileOf(PLAIN))

    const found = await box()

    await user.unhover(tileOf(PLAIN))
    await user.hover(found)
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(found, 'it went from under the mouse').toBeInTheDocument()

    await user.unhover(found)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })

  it('stays while the mouse goes from one part of the tile to another, and goes when it leaves the window', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    await user.hover(tileOf(PLAIN))
    await box()

    const name = must(tileOf(PLAIN).querySelector('.tile__name'), 'the name')

    fireEvent.pointerOut(name, { pointerType: 'mouse', relatedTarget: tileOf(PLAIN).querySelector('.tile__note') })
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Obična')

    /* Out of the window there is nothing it went to. */
    fireEvent.pointerOut(name, { pointerType: 'mouse', relatedTarget: null })
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })

  it('opens at once for the keyboard, goes on Escape and leaves the focus where it was', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))
    expect(screen.getByRole('tooltip')).toHaveTextContent('Festival')

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(tileOf(FESTIVAL)).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('tooltip')).toHaveTextContent('Obična')
    await user.tab()
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
  })

  it('is not taken away by the pointer while the keyboard holds it open', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))

    const found = screen.getByRole('tooltip')

    await user.hover(tileOf(FESTIVAL))
    await user.unhover(tileOf(FESTIVAL))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Festival')

    await user.hover(found)
    await user.unhover(found)
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Festival')

    /* The box of another tile the pointer opened goes as it always did, and the focus is where it was. */
    await user.hover(tileOf(PLAIN))
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Obična'))
    await user.unhover(tileOf(PLAIN))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(tileOf(FESTIVAL)).toHaveFocus()
  })

  it('goes with the mouse when the reader had put away what the keyboard opened, though the focus is still there', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))
    await user.keyboard('{Escape}')
    await user.hover(tileOf(FESTIVAL))
    await box()
    await user.unhover(tileOf(FESTIVAL))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(tileOf(FESTIVAL)).toHaveFocus()
  })

  it('goes with the mouse when the box of another tile had put away what the keyboard opened, though the focus is still there', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))
    await user.hover(tileOf(PLAIN))
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Obična'))
    await user.unhover(tileOf(PLAIN))
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
    await user.hover(tileOf(FESTIVAL))
    expect(await box()).toHaveTextContent('Festival')
    await user.unhover(tileOf(FESTIVAL))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(tileOf(FESTIVAL)).toHaveFocus()
  })

  it('is still held by the keyboard after the mouse has rested on its own tile and left', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))
    await user.hover(tileOf(FESTIVAL))
    /* Long enough for the mouse to open it over again. */
    await nothingOpensFor(OPENS_AFTER * 2)
    await user.unhover(tileOf(FESTIVAL))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Festival')
  })

  it('is still held by the keyboard when the mouse only passes another tile', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))
    await user.hover(tileOf(PLAIN))
    await user.unhover(tileOf(PLAIN))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Festival')
  })

  it('goes with the mouse where the focus was given by a press and the ring came later', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)

    const asked = Element.prototype.matches
    let ring = false

    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector === ':focus-visible' ? ring && this === document.activeElement : asked.call(this, selector)
    })
    act(() => tileOf(FESTIVAL).focus())
    /* An arrow pressed after it: the browser now draws the ring, and nothing was opened by the keyboard. */
    ring = true
    await user.hover(tileOf(FESTIVAL))
    await box()
    await user.unhover(tileOf(FESTIVAL))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('stays under the mouse that is on it when the focus leaves its tile, and goes when the mouse does', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))

    const found = screen.getByRole('tooltip')

    await user.hover(found)
    act(() => tileOf(FESTIVAL).blur())
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(found, 'it went from under the mouse').toBeInTheDocument()

    await user.unhover(found)
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('stays when the focus leaves a tile the mouse rests on, and goes when the mouse does', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    await user.hover(tileOf(FESTIVAL))
    await box()
    aFocusTheReaderSees(tileOf(FESTIVAL))
    act(() => tileOf(FESTIVAL).blur())
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Festival')

    await user.unhover(tileOf(FESTIVAL))
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('is not held by a mouse it was on before the keyboard took it to another tile', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    aFocusTheReaderSees(tileOf(FESTIVAL))
    await user.hover(screen.getByRole('tooltip'))
    act(() => tileOf(PLAIN).focus())
    act(() => tileOf(PLAIN).blur())
    await nothingOpensFor(GOES_AFTER * 1.5)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('does not open for a focus the reader does not see, which is the one a press gives', async () => {
    await july(EVENTS, RACES)

    const asked = Element.prototype.matches

    vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, selector: string) {
      return selector !== ':focus-visible' && asked.call(this, selector)
    })
    act(() => tileOf(FESTIVAL).focus())

    expect(tileOf(FESTIVAL)).toHaveFocus()
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('goes on a press anywhere else, and stays on a press inside it', async () => {
    const user = setupUser()

    await july(EVENTS, RACES)
    await user.hover(tileOf(PLAIN))

    const found = await box()

    fireEvent.pointerDown(found, { pointerType: 'mouse' })
    expect(found).toBeInTheDocument()
    fireEvent.pointerDown(tileOf(PLAIN), { pointerType: 'mouse' })
    expect(found).toBeInTheDocument()
    fireEvent.pointerDown(document.body, { pointerType: 'mouse' })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('never opens for a finger, also where there is a mouse, and the finger goes to the page of the event', async () => {
    /* Owner, 27.12.2026: „Neka dodir odmah otvara stranu događaja". The same reader with a mouse and with a finger, so what
       decides is how he reached the tile and nothing about his machine. */
    const user = setupUser()
    const { router } = await july(EVENTS, RACES)

    fireEvent.pointerOver(tileOf(FESTIVAL), { pointerType: 'touch' })
    fireEvent.pointerOut(tileOf(FESTIVAL), { pointerType: 'touch' })
    await nothingOpensFor(OPENS_AFTER * 2)
    expect(screen.queryByRole('tooltip')).toBeNull()

    /* A box a mouse has left open does not stand in the way of a finger either, on the very tile it is about. */
    await user.hover(tileOf(PLAIN))
    await box()
    fireEvent.pointerDown(tileOf(PLAIN), { pointerType: 'touch' })
    expect(screen.queryByRole('tooltip')).toBeNull()

    await user.pointer({ keys: '[TouchA]', target: tileOf(FESTIVAL) })
    await waitFor(() => expect(router.state.location.pathname).toBe(`/sr/kalendar/${FESTIVAL.slug}`))
  })

  it('of a day that holds more than fits is that whole day by the hour', async () => {
    const user = setupUser()
    const six = [6, 5, 4, 3, 2, 1].map((id) => anEvent(id, `Trka ${id}`, '2027-07-24', { startsAt: `2027-07-24T0${id}:00:00Z` }))

    await july(six, six.map(({ id }) => aRace(id, id, '2027-07-24', `0${id}:00`)))
    await user.hover(screen.getByRole('link', { name: 'Još 1, 24. jul 2027.' }))

    const found = await box()

    expect(within(found).getByText('subota, 24. jul 2027.')).toBeVisible()
    expect(rows(found)).toEqual([1, 2, 3, 4, 5, 6].map((id) => `${id}:00 Trka ${id} Niš, Srbija `))
    expect(found.querySelectorAll('.length-dot')).toHaveLength(6)
  })

  it('is placed inside the window: under its tile, over it, or beside it', async () => {
    /* jsdom measures every box as nothing, so the two that matter are given their sizes here. */
    const user = setupUser()
    const boxes = { tile: new DOMRect(300, 100, 100, 40), card: new DOMRect(0, 0, 200, 150) }
    const measured = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('timetable') ? boxes.card : boxes.tile
    })
    const across = vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(800)
    const down = vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(400)

    try {
      await july(EVENTS, RACES)
      await user.hover(tileOf(PLAIN))

      const found = await box()
      const placed = (tile: DOMRect, card = boxes.card) => {
        boxes.tile = tile
        boxes.card = card
        fireEvent.scroll(window)

        return [found.style.left, found.style.top]
      }

      expect([found.style.left, found.style.top]).toEqual(['300px', '146px'])
      expect(placed(new DOMRect(750, 100, 100, 40)), 'off the right edge').toEqual(['592px', '146px'])
      expect(placed(new DOMRect(300, 300, 100, 40)), 'no room under').toEqual(['300px', '144px'])
      expect(placed(new DOMRect(300, 180, 100, 40), new DOMRect(0, 0, 200, 300)), 'nor over').toEqual(['408px', '92px'])
      expect(placed(new DOMRect(650, 180, 100, 40)), 'nor to the right').toEqual(['442px', '92px'])
    } finally {
      measured.mockRestore()
      across.mockRestore()
      down.mockRestore()
    }
  })
})

describe('the list of days, where seven columns do not fit', () => {
  const onATelephone = () => {
    window.matchMedia = matchingMedia((query) => query === AGENDA)
  }
  /** What each day of the list holds, by its number. */
  const list = () =>
    [...document.querySelectorAll('.agenda__day')].map((day) => [
      day.querySelector('.agenda__number')?.textContent,
      ...[...day.querySelectorAll('.tile__name, .day__more, .agenda__today')].map((one) => one.firstChild?.textContent),
    ])

  const WEEKEND = anEvent(1, 'Vikend', '2027-07-01')
  const EARLY = anEvent(2, 'Jutarnja', '2027-07-18', { startsAt: '2027-07-18T06:00:00Z' })
  const RACES = [
    aRace(1, 1, '2027-07-17', '09:00'),
    aRace(2, 1, '2027-07-18', '07:00', { category: 'marathon', dots: ['marathon'] }),
    aRace(3, 2, '2027-07-18', '06:00'),
  ]

  it('holds the days with something on and today, by the hour, each with the hour and the lengths of THAT day', async () => {
    onATelephone()
    await july([WEEKEND, EARLY], RACES)

    expect(list()).toEqual([
      ['1.', 'Danas'],
      ['17.', 'Vikend'],
      ['18.', 'Jutarnja', 'Vikend'],
    ])

    const both = screen.getAllByRole('link', { name: /^Vikend/ })
    const range = 'Vikend, od 17. jula 2027. do 18. jula 2027.'

    expect(both).toHaveLength(2)
    expect(both[0]).toHaveAccessibleName(`${range} 9:00 Niš, Srbija ${sr.category.short}`)
    expect(both[1]).toHaveAccessibleName(`${range} 7:00 Niš, Srbija ${sr.category.marathon}`)

    /* The two days of a weekend on one ground, and today on its own. */
    expect([...document.querySelectorAll('.agenda > *')].map((one) => [one.className, one.childElementCount])).toEqual([
      ['agenda__group', 1],
      ['agenda__weekend', 2],
    ])
    expect(document.querySelectorAll('.day')).toHaveLength(0)
  })

  it('does not put a Sunday under the Saturday of another week', async () => {
    onATelephone()
    await july([anEvent(1, 'Subotnja', '2027-07-10'), anEvent(2, 'Nedeljna', '2027-07-18')], [], { today: '2027-06-01' })

    expect([...document.querySelectorAll('.agenda > *')].map((one) => one.childElementCount)).toEqual([1, 1])
  })

  it('has every day, with a way to add on it, for whoever may, and for nobody else', async () => {
    onATelephone()
    await july([WEEKEND, EARLY], RACES, { who: 'superadmin' })

    expect(list()).toHaveLength(31)
    expect(screen.getAllByRole('link', { name: /^Nov događaj/ })).toHaveLength(31)
  })

  it('shows five of a day and the way to the rest', async () => {
    onATelephone()

    const six = [1, 2, 3, 4, 5, 6].map((id) => anEvent(id, `Trka ${id}`, '2027-07-24'))

    await july(six, [])
    expect(list().at(-1)).toEqual(['24.', 'Trka 1', 'Trka 2', 'Trka 3', 'Trka 4', 'Trka 5', 'Još 1'])

    await setupUser().hover(screen.getByRole('link', { name: 'Još 1, 24. jul 2027.' }))
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Trka 6')
  })

  it('opens the timetable for the mouse here too, since what decides is the hand and not the width', async () => {
    onATelephone()
    await july([WEEKEND, EARLY], RACES)
    await setupUser().hover(tileOf(EARLY))

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Jutarnja')
  })

  it('leads on to the next month from its end, to the top of it', async () => {
    onATelephone()

    const user = setupUser()
    const { router } = await july([WEEKEND, EARLY], RACES)
    const on = screen.getByRole('link', { name: 'Sledeći mesec, avgust 2027.' })

    expect(on).toHaveAttribute('href', '/sr/kalendar?mesec=2027-08')

    /* How far down the page stands, until it is moved. */
    let stands = 700

    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => stands)
    vi.mocked(window.scrollTo).mockReset().mockImplementation(() => {
      stands = 0
    })
    await user.click(on)

    expect(screen.getByRole('heading', { level: 2, name: 'avgust 2027.' })).toBeVisible()
    expect(vi.mocked(window.scrollTo).mock.calls).toEqual([[0, 0]])
    expect(screen.getByRole('link', { name: 'Sledeći mesec' })).toHaveFocus()

    /* And Back is the month it was pressed in, at the place it was pressed at. */
    await act(() => router.navigate(-1))
    expect(screen.getByRole('heading', { level: 2, name: 'jul 2027.' })).toBeVisible()
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 700)
  })

  it.each(['ctrlKey', 'metaKey', 'shiftKey', 'altKey'])('moves nothing here on a press with %s, which opens the month elsewhere', async (held) => {
    onATelephone()

    const { router } = await july([WEEKEND, EARLY], RACES)
    const on = screen.getByRole('link', { name: 'Sledeći mesec, avgust 2027.' })

    vi.mocked(window.scrollTo).mockClear()
    on.focus()

    /* Not taken from the browser, whose it is; stopped at the window, since jsdom has nowhere to open it. */
    const left = vi.fn((pressed: Event) => {
      const taken = pressed.defaultPrevented

      pressed.preventDefault()

      return taken
    })

    window.addEventListener('click', left, { once: true })
    fireEvent.click(on, { [held]: true })

    expect(left).toHaveReturnedWith(false)
    expect(window.scrollTo).not.toHaveBeenCalled()
    expect(on).toHaveFocus()
    expect(router.state.location.search).toBe('?mesec=2027-07')
  })

  it('is drawn as the way on, and no press on it turns into a drag', async () => {
    onATelephone()
    await july([WEEKEND, EARLY], RACES)

    const on = screen.getByRole('link', { name: /^Sledeći mesec, / })

    expect(on).toHaveClass('calendar__following')
    expect(on).toHaveAttribute('draggable', 'false')
  })

  it('tells a search engine where the calendar ends at the end of the list too', async () => {
    onATelephone()
    await july([WEEKEND, EARLY], RACES)

    expect(screen.getByRole('link', { name: /^Sledeći mesec, / })).toHaveAttribute('rel', 'nofollow')
  })

  it('and not before it ends', async () => {
    onATelephone()
    await july([WEEKEND, anEvent(9, 'Avgustovska', '2027-08-01')], RACES)

    expect(screen.getByRole('link', { name: /^Sledeći mesec, / })).not.toHaveAttribute('rel')
  })

  it('is what a reader of large letters gets, however wide his window is, and the grid is there without them', async () => {
    await july([WEEKEND, EARLY], RACES)
    expect(document.querySelectorAll('.day')).toHaveLength(31)
    expect(screen.queryByRole('link', { name: /^Sledeći mesec, / })).toBeNull()

    act(() => {
      document.documentElement.style.fontSize = '32px'
      window.dispatchEvent(new Event('resize'))
    })

    expect(document.querySelectorAll('.day')).toHaveLength(0)
    expect(document.querySelectorAll('.agenda__day')).toHaveLength(3)
  })
})

describe('the month in English', () => {
  it('says all of it in English', async () => {
    await july([anEvent(1, 'Moja trka', '2027-07-10')], [aRace(1, 1, '2027-07-10', '09:00')], {
      who: 'active',
      going: [goes(1, ME)],
      locale: 'en',
    })
    await waitFor(() => expect(document.querySelector('.tile__going')).not.toBeNull())

    expect(screen.getByRole('link', { name: /Moja trka/ })).toHaveAccessibleName(new RegExp(`, ${en.calendar.mine} 9:00`))
    expect(screen.getByText(en.calendar.legendMembers)).toBeVisible()
  })
})
