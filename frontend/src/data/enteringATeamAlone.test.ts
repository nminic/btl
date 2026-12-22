import { describe, expect, it } from 'vitest'

import { PRICES } from './pricing'
import {
  aTeamMayBeEntered,
  aTeamMayBeEnteredAloneDuringTheSeason,
  ENTERING_ALONE_UNTIL,
  inYearlyWindow,
  seasonATeamIsEnteredFor,
} from './season'

/* FROM 1 JANUARY TO 31 MARCH A MEMBER WITH NO TEAM MAY ENTER ONE (owner, 22.12.2026, PDL P13: „Od 1.
 * januara do 31. marta član koji nema tim sme da uđe u tim; prelazak iz tima u tim i izlazak ostaju samo
 * u prelaznom roku do 31. decembra”), for the season being run: „Ako uđe, upisuju se bodovi do tada novom
 * timu u toj godini”.
 *
 * **The last day is read out of `PRICES` and not written here.** The same entry ties it to the price list
 * („Rok 31. mart je isti kao rok za uplatu koja daje plasman (P8)”), so the expected day is the last day
 * of the ranked period that starts the calendar year, and `ENTERING_ALONE_UNTIL` is held to it. The
 * server reads the same day off `SeasonClock.lastDayAnActivationRanks`. */

const rankedFromNewYear = PRICES.filter((row) => row.ranking && row.from === '01-01')

describe('a team may be entered alone from 1 January to the last day a payment ranks', () => {
  it('has one ranked period that starts the calendar year, or it measures nothing', () => {
    expect(rankedFromNewYear).toHaveLength(1)
  })

  it('ends on the last day of that period, which is the constant', () => {
    expect(rankedFromNewYear.map((row) => row.to)).toEqual([ENTERING_ALONE_UNTIL])
  })

  it.each([
    ['2027-12-31', true, false, 2028, 'the last day of the window'],
    ['2028-01-01', true, true, 2028, 'the first day of the stretch'],
    ['2028-02-10', true, true, 2028, 'February'],
    ['2028-03-31', true, true, 2028, 'the last day'],
    ['2028-04-01', false, false, 2029, 'the first day of April'],
    ['2028-11-20', false, false, 2029, 'the eve of the window'],
    ['2028-11-21', true, false, 2029, 'the window again'],
  ])('%s: entered %s, alone %s, for %i (%s)', (today, entered, alone, season) => {
    expect(aTeamMayBeEntered(today)).toBe(entered)
    expect(aTeamMayBeEnteredAloneDuringTheSeason(today)).toBe(alone)
    expect(seasonATeamIsEnteredFor(today)).toBe(season)
  })

  it('is never a stretch of a year before the first season', () => {
    expect(aTeamMayBeEntered('2026-02-10')).toBe(false)
    expect(aTeamMayBeEntered('2027-02-10')).toBe(true)
  })

  it('leaves the window itself alone: leaving, deleting and founding still ask only the window', () => {
    expect(inYearlyWindow('2028-02-10')).toBe(false)
  })
})
