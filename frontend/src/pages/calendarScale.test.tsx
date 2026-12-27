import { screen } from '@testing-library/react'
import type { BtlEvent, Race } from '../data/types'
import sr from '../i18n/sr.json'
import { must } from '../test/at'
import { aRace, anEvent, monthOf } from '../test/monthRecords'
import { renderAt } from '../test/render'

/**
 * A MULTI-DAY EVENT IS ONE MARK ACROSS ITS DAYS (PDL P35, 21.09.2026).
 *
 * Owner: „napravi skale u Kalendar view koje mogu zauzimati vise dana ako se radi o takvom dogadjaju", and „Raspon se
 * IZVODI, ne upisuje: `race.date` je `not null`, pa su granice najranija i najkasnija trka."
 *
 * Since 27.12.2026 it is one bar with one name, one link in each week it is run in (the approved draft „Mreža, sređena"),
 * and the days it covers are the columns it is given. On a telephone each of its days has a tile of its own
 * (`calendar/month.test.tsx`).
 *
 * **Every event below is entered under a day no race of it is run on**, so a portal reading the event for the range draws
 * the wrong days. Where the bar then stands is asked of a browser (`geometry/calendar.geometry.ts`).
 */

const LENGTH = ` ${sr.category.short}`

const TWO_DAY = anEvent(7, 'Dvodnevna trka', '2027-07-15')
/* A second event, so that what a bar says is not satisfied by every tile saying it. */
const ONE_DAY = anEvent(9, 'Jednodnevna trka', '2027-07-15')
const RACES = [aRace(1, 7, '2027-07-17'), aRace(2, 7, '2027-07-18'), aRace(3, 9, '2027-07-22')]

let stop: () => void = () => {}

afterEach(() => stop())

async function draw(events: BtlEvent[], races: Race[], month: string, title: string) {
  stop = monthOf(events, races).stop
  renderAt(`/sr/kalendar?mesec=${month}`)
  await screen.findByRole('heading', { level: 2, name: title })
}

const july = (events = [TWO_DAY, ONE_DAY], races = RACES) => draw(events, races, '2027-07', 'jul 2027.')

/** Every bar and tile of an event: the day it begins on, how many days it covers, and the line of its week. */
function piecesOf(name: string) {
  return screen.getAllByRole('link', { name: new RegExp(`^${name}`) }).map((link) => {
    const day = must(link.closest('.day'), 'the day it stands in').querySelector('.day__number')?.firstChild?.textContent
    const bar = link.closest<HTMLElement>('.month__bar')

    return bar === null
      ? `${String(day)}`
      : `${String(day)} over ${bar.style.getPropertyValue('--across')}, line ${bar.style.getPropertyValue('--lane')}`
  })
}

describe('an event that runs over several days', () => {
  it('is one bar over the days of its races, whatever day it was entered under, and says them', async () => {
    await july()

    expect(piecesOf('Dvodnevna trka')).toEqual(['17 over 2, line 0'])
    expect(piecesOf('Jednodnevna trka')).toEqual(['22'])

    const bar = screen.getByRole('link', { name: /Dvodnevna trka/ })

    expect(bar).toHaveAccessibleName(`Dvodnevna trka, od 17. jula 2027. do 18. jula 2027. Niš, Srbija${LENGTH}`)
    expect(bar).toHaveAttribute('href', '/sr/kalendar/dogadjaj-7')
    expect(screen.getByRole('link', { name: `Jednodnevna trka Niš, Srbija${LENGTH}` })).toBeVisible()
  })

  it('becomes a plain tile again the moment it is left with one day', async () => {
    await july([TWO_DAY, ONE_DAY], [aRace(1, 7, '2027-07-17'), aRace(3, 9, '2027-07-22')])

    expect(piecesOf('Dvodnevna trka')).toEqual(['17'])
    expect(screen.getByRole('link', { name: `Dvodnevna trka Niš, Srbija${LENGTH}` })).toBeVisible()
  })

  it('begins again where a new week does, over the days between its races too, with the range of the event in both', async () => {
    /* Races on a Sunday and on the Wednesday after it, and none between: „najranija i najkasnija trka". */
    await draw(
      [anEvent(7, 'Trka sa razmakom', '2020-09-20')],
      [aRace(1, 7, '2020-09-27'), aRace(2, 7, '2020-09-30')],
      '2020-09',
      'septembar 2020.',
    )

    expect(piecesOf('Trka sa razmakom')).toEqual(['27 over 1, line 0', '28 over 3, line 0'])
    for (const piece of screen.getAllByRole('link', { name: /Trka sa razmakom/ })) {
      expect(piece).toHaveAccessibleName(`Trka sa razmakom, od 27. septembra 2020. do 30. septembra 2020. Niš, Srbija${LENGTH}`)
    }
  })

  it.each([
    ['2019-05', 'maj 2019.', '31 over 1, line 0'],
    ['2019-06', 'jun 2019.', '1 over 1, line 0'],
  ])('is drawn in both months it touches, and says the whole range in each (%s)', async (month, title, piece) => {
    await draw(
      [anEvent(7, 'Trka preko meseca', '2019-05-20')],
      [aRace(1, 7, '2019-05-31'), aRace(2, 7, '2019-06-01')],
      month,
      title,
    )

    expect(piecesOf('Trka preko meseca')).toEqual([piece])
    expect(screen.getByRole('link', { name: /Trka preko meseca/ })).toHaveAccessibleName(
      `Trka preko meseca, od 31. maja 2019. do 1. juna 2019. Niš, Srbija${LENGTH}`,
    )
  })

  it('keeps its line under one that ends before it, and what is only in that day stands under both', async () => {
    await july(
      [anEvent(7, 'Gornja trka', '2027-07-01'), anEvent(8, 'Donja trka', '2027-07-01'), ONE_DAY],
      [
        aRace(1, 7, '2027-07-16'),
        aRace(2, 7, '2027-07-17'),
        aRace(3, 8, '2027-07-17'),
        aRace(4, 8, '2027-07-18'),
        aRace(5, 9, '2027-07-18'),
      ],
    )

    expect(piecesOf('Gornja trka')).toEqual(['16 over 2, line 0'])
    expect(piecesOf('Donja trka')).toEqual(['17 over 2, line 1'])

    const day = must(screen.getByRole('link', { name: /Jednodnevna/ }).closest<HTMLElement>('.day'), 'its day')

    expect(day.style.getPropertyValue('--over')).toBe('2')
  })

  it('stacks two of the very same days one under the other, the same way whichever arrived first', async () => {
    const events = [anEvent(7, 'Prva dvodnevna', '2027-07-15'), anEvent(9, 'Druga dvodnevna', '2027-07-15')]
    const races = [17, 18].flatMap((day) => [aRace(day, 7, `2027-07-${day}`), aRace(day + 10, 9, `2027-07-${day}`)])

    await july(events, races)

    expect(piecesOf('Druga dvodnevna')).toEqual(['17 over 2, line 0'])
    expect(piecesOf('Prva dvodnevna')).toEqual(['17 over 2, line 1'])
  })

  it('keeps the colour its kind always wore, and goes on saying which kind it is', async () => {
    await july([{ ...TWO_DAY, name: 'Višednevni trening', kind: 'training' }, ONE_DAY])

    const bar = screen.getByRole('link', { name: /Višednevni trening/ })

    expect(bar).toHaveClass('tile--training')
    expect(bar).toHaveAccessibleName(
      `Višednevni trening, ${sr.event.kind.training}, od 17. jula 2027. do 18. jula 2027. Niš, Srbija${LENGTH}`,
    )
  })

  it('is on the page of every day it covers, not only of the one it was entered under', async () => {
    stop = monthOf([TWO_DAY, ONE_DAY], RACES).stop
    renderAt('/sr/kalendar/dan/2027-07-18')

    expect(await screen.findByRole('heading', { level: 1, name: /18\. jul 2027/ })).toBeVisible()
    expect(screen.getByRole('link', { name: /Dvodnevna trka/ })).toBeVisible()
    expect(screen.queryByRole('link', { name: /Jednodnevna trka/ })).toBeNull()
  })
})
