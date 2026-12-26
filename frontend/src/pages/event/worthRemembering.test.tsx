import { screen, within } from '@testing-library/react'
import { aRace, aResult, aRunning, anEvent, theRun } from '../../test/raceHistory'
import { listed, readersOf, renderBox } from '../../test/renderBox'
import { setupUser } from '../../test/user'
import type { Milestone } from './milestones'
import { theRarest, WorthRemembering, type Remembered } from './WorthRemembering'

/** „VREDI ZAPAMTITI" (owner, 26.12.2026): one thing about each member, the rarest there is, the rarest first. What is said of
 *  which run is `milestones.test.ts`'s. */
const EVENT = anEvent(10, '2026-12-12')
const HALF = aRace(1, EVENT)
const LONG = aRace(2, EVENT, { name: 'Bokeški maraton', distanceKm: 42.2, category: 'marathon' })
const DAY = aRunning(
  EVENT,
  [HALF, LONG],
  [
    aResult(1, HALF, EVENT, '000001'),
    aResult(2, HALF, EVENT, '000002'),
    aResult(3, LONG, EVENT, '000001'),
    aResult(4, HALF, EVENT, '000004', { runner: null }),
  ],
)
const said = (id: number, milestone: Milestone): Remembered => ({ run: theRun(DAY, id), milestone })
const lines = () => within(screen.getByRole('list')).getAllByRole('listitem').map((one) => one.querySelector('small')?.textContent)
const draw = (remembered: Remembered[], first = 7, locale: 'sr' | 'en' = 'sr') =>
  renderBox(<WorthRemembering remembered={remembered} first={first} readers={readersOf([listed('000002')], '000002')} />, { locale })

describe('the rarest things of a day', () => {
  it('come first, and a member who ran twice stands once, with the rarer of his two', () => {
    const rarest = theRarest([
      said(1, { what: 'visit', nth: 1 }),
      said(2, { what: 'mostPoints' }),
      said(3, { what: 'firstMarathon' }),
    ])

    expect(rarest.map((one) => [one.run.result.id, one.milestone.what])).toEqual([
      [3, 'firstMarathon'],
      [2, 'mostPoints'],
    ])
  })
})

describe('worth remembering', () => {
  it.each([
    [{ what: 'record', faster: 580 }, 'Lični rekord, 9:40 brži od prethodnog', 'Personal best, 9:40 faster than the one before'],
    [{ what: 'record', faster: 4000 }, 'Lični rekord, 1:06:40 brži od prethodnog', 'Personal best, 1:06:40 faster than the one before'],
    [{ what: 'fasterHere', faster: 75, year: '2024' }, '1:15 brže nego ovde 2024.', '1:15 faster than here in 2024'],
    [{ what: 'fartherHere', farther: 3.25, year: '2023' }, '3,25 km više nego ovde 2023.', '3.25 km farther than here in 2023'],
    [{ what: 'mostPointsOfYear', year: '2022' }, 'Najviše bodova u 2022.', 'The most points in 2022'],
    [{ what: 'mostPoints' }, 'Najviše bodova do tog dana', 'The most points up to that day'],
    [{ what: 'firstMarathon' }, 'Prvi maraton upisan u ligi', 'First marathon in the league'],
    [{ what: 'firstHalf' }, 'Prvi polumaraton upisan u ligi', 'First half marathon in the league'],
    [{ what: 'visit', nth: 1 }, 'Prvi put ovde', 'First time here'],
    [{ what: 'visit', nth: 9 }, 'Deveti put ovde', 'Ninth time here'],
    [{ what: 'visit', nth: 10 }, '10. put ovde', 'Time number 10 here'],
  ] as const)('says %o in both languages', (milestone, sr, en) => {
    const first = draw([said(1, milestone)])

    expect(lines()).toEqual([sr])
    first.unmount()
    draw([said(1, milestone)], 7, 'en')
    expect(lines()).toEqual([en])
  })

  it('names each by his name, the reader too, with a way to a profile there is', () => {
    draw([said(1, { what: 'mostPoints' }), said(2, { what: 'visit', nth: 2 }), said(4, { what: 'visit', nth: 1 })])

    const [other, reader, nobody] = screen.getAllByRole('listitem')

    expect(other).toHaveTextContent('Ime000001 Petrović')
    expect(reader).toHaveTextContent('Ime000002 Petrović')
    expect(reader?.querySelector('.ran-face--me')).not.toBeNull()
    expect(screen.getAllByRole('link')).toHaveLength(1)
    expect(nobody).toHaveTextContent('Član lige')
  })

  it('opens the ones past the first in the same place', async () => {
    const user = setupUser()

    draw([said(1, { what: 'mostPoints' }), said(2, { what: 'visit', nth: 2 }), said(4, { what: 'visit', nth: 1 })], 2)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: 'Prikaži svih 3' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('has no button where all of them stand, and is no box where there are none', () => {
    const three = draw([said(1, { what: 'mostPoints' }), said(2, { what: 'visit', nth: 2 })], 2)

    expect(screen.queryByRole('button')).toBeNull()
    three.unmount()
    expect(draw([]).container).toBeEmptyDOMElement()
  })
})
