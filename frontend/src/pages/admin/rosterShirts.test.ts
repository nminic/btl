import { describe, expect, it } from 'vitest'
import { SHIRT_SIZES, type RosterRow } from '../../data/types'
import { registracija } from '../../forms/definitions'
import { filtersIn, meetsFilters, valuesOf } from './rosterFilters'
import { shirtIn, shirtsBySize, takenBackIn, waitingForAShirt, writtenAt } from './rosterShirts'

/**
 * THE SHIRTS OF A SEASON, asked without a screen (owner, 27. and 28.12.2026). The season asked about is never the only one
 * somebody holds a shirt of, the size that was ordered is never his size of today, and in every state there is a man and a
 * woman whose category would say the opposite of nothing: the sex is read off the row alone.
 */

const holds = (...seasons: number[]): RosterRow['memberships'] => seasons.map((season) => ({ season, basis: 'feeExempt', ranked: true }))

function row(competitorId: number, over: Partial<RosterRow>): RosterRow {
  return { competitorId, firstName: 'Ime', lastName: 'Prezime', gender: 'M', categories: [], tasks: [], ...over }
}

const given = { season: 2027, size: 'L', orderedOn: '2027-01-03', orderedBy: 'Nikola Minić', givenOn: '2027-01-10', givenBy: 'Milena Savić' } as const
const ofTheNext = { season: 2028, size: 'S', orderedOn: '2028-02-01', orderedBy: 'Nikola Minić' } as const
const ordered = { season: 2027, size: 'L', orderedOn: '2027-01-04', orderedBy: 'Milena Savić' } as const

const has = row(1, { shirtSize: 'XL', memberships: holds(2027, 2028), shirts: [given, ofTheNext] })
const waits = row(2, { shirtSize: 'L', memberships: holds(2027, 2028), shirts: [ofTheNext] })
const cancelled = row(3, { shirtSize: 'M', memberships: holds(2028), shirts: [given] })
const never = row(4, { shirtSize: 'M', memberships: holds(), shirts: [] })
const woman = row(5, { gender: 'F', shirtSize: 'M', memberships: holds(2027), shirts: [ordered] })
const womanWaits = row(6, { gender: 'F', shirtSize: 'L', memberships: holds(2027), shirts: [] })
const womanWaitsToo = row(7, { gender: 'F', shirtSize: 'L', memberships: holds(2027) })
const everybody = [never, has, waits, cancelled, woman, womanWaits, womanWaitsToo]

describe('where a member stands with the shirt of a season', () => {
  it('is the shirt of the season asked about, in the size that was ordered, with his size of today beside it', () => {
    expect(shirtIn(has, 2027)).toEqual({ state: 'given', size: 'L', now: 'XL', shirt: given })
    expect(shirtIn(has, 2028)).toEqual({ state: 'ordered', size: 'S', now: 'XL', shirt: ofTheNext })
    expect(shirtIn(woman, 2027)).toEqual({ state: 'ordered', size: 'L', now: 'M', shirt: ordered })
  })

  it('is his size of today while that season was not ordered, whatever another one says', () => {
    expect(shirtIn(waits, 2027)).toEqual({ state: 'none', size: 'L' })
    expect(shirtIn(womanWaitsToo, 2027), 'a server that serves no shirts').toEqual({ state: 'none', size: 'L' })
  })

  it('is nothing for whoever does not hold the season, a shirt he was given before it was cancelled included', () => {
    expect(shirtIn(cancelled, 2027)).toBeNull()
    expect(shirtIn(cancelled, 2028)).toEqual({ state: 'none', size: 'M' })
    expect(shirtIn(never, 2027)).toBeNull()
    expect(shirtIn(row(8, { memberships: holds(2027) }), 2027), 'a server that does not serve his size').toBeNull()
  })
})

describe('how many of every size', () => {
  const nobody = { M: 0, F: 0 }
  const counted = (season: number) =>
    shirtsBySize(everybody, season).filter((one) => one.waiting.M + one.waiting.F + one.ordered.M + one.ordered.F > 0)

  it('counts men and women apart, waiting and ordered, a given one among the ordered, under the size that was ordered', () => {
    expect(shirtsBySize(everybody, 2027).map((one) => one.size)).toEqual([...SHIRT_SIZES])
    expect(counted(2027)).toEqual([{ size: 'L', waiting: { M: 1, F: 2 }, ordered: { M: 1, F: 1 }, given: 1 }])
    expect(counted(2028)).toEqual([
      { size: 'S', waiting: nobody, ordered: { M: 2, F: 0 }, given: 0 },
      { size: 'M', waiting: { M: 1, F: 0 }, ordered: nobody, given: 0 },
    ])
  })

  it('names exactly those it counts as waiting', () => {
    expect(waitingForAShirt(everybody, 2027)).toEqual([
      { competitorId: 2, size: 'L' },
      { competitorId: 6, size: 'L' },
      { competitorId: 7, size: 'L' },
    ])
    expect(waitingForAShirt(everybody, 2028)).toEqual([{ competitorId: 3, size: 'M' }])
  })

  it('knows the sizes the registration offers, in its order', () => {
    const offered = registracija.fields.find((one) => one.name === 'shirtSize')?.options

    expect(offered?.map((one) => one.value)).toEqual([...SHIRT_SIZES])
  })
})

describe('what an order and its taking back answer with', () => {
  it('is read off the answer, and is nothing where the answer does not say', () => {
    expect(writtenAt({ at: '2027-01-02T11:00:00Z' })).toBe('2027-01-02T11:00:00Z')
    expect(takenBackIn({ shirts: 0 })).toBe(0)

    for (const silent of [null, undefined, 'x', {}, { at: 5, shirts: '5' }]) {
      expect(writtenAt(silent)).toBeNull()
      expect(takenBackIn(silent)).toBeNull()
    }
  })
})

describe('the filter of the shirt', () => {
  it('reads the chosen season, and has no value for whoever does not hold it', () => {
    expect(valuesOf('shirt', has, 2027)).toEqual(['given'])
    expect(valuesOf('shirt', has, 2028)).toEqual(['ordered'])
    expect(valuesOf('shirt', waits, 2027)).toEqual(['none'])
    expect(valuesOf('shirt', cancelled, 2027)).toEqual([])
  })

  it('is read out of the address, each of the three without the other two, and never whoever does not hold the season', () => {
    const met = (address: string) =>
      [has, waits, cancelled, never, woman]
        .filter((one) => meetsFilters(one, filtersIn(new URLSearchParams(address)), 2027))
        .map((one) => one.competitorId)

    expect(met('majica=predata')).toEqual([1])
    expect(met('majica=nije-narucena')).toEqual([2])
    expect(met('majica=narucena')).toEqual([5])
    expect(met('majica=narucena&majica=nije-narucena')).toEqual([2, 5])
    expect(met('majica=nesto')).toEqual([1, 2, 3, 4, 5])
  })
})
