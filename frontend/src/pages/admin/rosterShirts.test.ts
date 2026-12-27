import { describe, expect, it } from 'vitest'
import { SHIRT_SIZES, type RosterRow } from '../../data/types'
import { registracija } from '../../forms/definitions'
import { filtersIn, meetsFilters, valuesOf } from './rosterFilters'
import { shirtIn, shirtsBySize } from './rosterShirts'

/**
 * THE SHIRTS OF A SEASON, asked without a screen (owner, 27.12.2026: „Evidencija majica moze”). The season asked about is
 * never the only one a man holds a shirt of, and the size he was given is never his size of today.
 */

const holds = (...seasons: number[]): RosterRow['memberships'] => seasons.map((season) => ({ season, basis: 'feeExempt', ranked: true }))

function row(competitorId: number, over: Partial<RosterRow>): RosterRow {
  return { competitorId, firstName: 'Ime', lastName: 'Prezime', gender: 'M', categories: [], tasks: [], ...over }
}

const first = { season: 2027, size: 'L', givenOn: '2027-01-10', givenBy: 'Milena Savić' } as const
const second = { season: 2028, size: 'S', givenOn: '2028-02-01', givenBy: 'Nikola Minić' } as const

const both = row(1, { shirtSize: 'XL', memberships: holds(2027, 2028), shirts: [first, second] })
const waits = row(2, { shirtSize: 'L', memberships: holds(2027, 2028), shirts: [second] })
const cancelled = row(3, { shirtSize: 'M', memberships: holds(2028), shirts: [first] })
const never = row(4, { shirtSize: 'M', memberships: holds(), shirts: [] })

describe('where a member stands with the shirt of a season', () => {
  it('is the shirt of the season asked about, in the size that was given', () => {
    expect(shirtIn(both, 2027)).toEqual({ given: true, size: 'L', shirt: first })
    expect(shirtIn(both, 2028)).toEqual({ given: true, size: 'S', shirt: second })
  })

  it('is his size of today while that season was not given, whatever another one says', () => {
    expect(shirtIn(waits, 2027)).toEqual({ given: false, size: 'L' })
    expect(shirtIn(row(5, { shirtSize: 'S', memberships: holds(2027) }), 2027)).toEqual({ given: false, size: 'S' })
  })

  it('is nothing for whoever does not hold the season, a shirt he was given before it was cancelled included', () => {
    expect(shirtIn(cancelled, 2027)).toBeNull()
    expect(shirtIn(cancelled, 2028)).toEqual({ given: false, size: 'M' })
    expect(shirtIn(never, 2027)).toBeNull()
    expect(shirtIn(row(6, { memberships: holds(2027) }), 2027), 'a server that does not serve his size').toBeNull()
  })
})

describe('how many of every size', () => {
  it('counts the members of the season, every size in its order, a given shirt under the size that was given', () => {
    const counted = shirtsBySize([never, both, waits, cancelled], 2027)

    expect(counted.map((one) => one.size)).toEqual([...SHIRT_SIZES])
    expect(counted.filter((one) => one.members > 0)).toEqual([{ size: 'L', members: 2, given: 1 }])
    expect(shirtsBySize([never, both, waits, cancelled], 2028).filter((one) => one.members > 0)).toEqual([
      { size: 'S', members: 2, given: 2 },
      { size: 'M', members: 1, given: 0 },
    ])
  })

  it('knows the sizes the registration offers, in its order', () => {
    const offered = registracija.fields.find((one) => one.name === 'shirtSize')?.options

    expect(offered?.map((one) => one.value)).toEqual([...SHIRT_SIZES])
  })
})

describe('the filter of the shirt', () => {
  it('reads the chosen season, and has no value for whoever does not hold it', () => {
    expect(valuesOf('shirt', both, 2027)).toEqual(['given'])
    expect(valuesOf('shirt', waits, 2027)).toEqual(['notGiven'])
    expect(valuesOf('shirt', waits, 2028)).toEqual(['given'])
    expect(valuesOf('shirt', cancelled, 2027)).toEqual([])
  })

  it('is read out of the address, and leaves whoever does not hold the season out of both answers', () => {
    const met = (address: string) =>
      [both, waits, cancelled, never]
        .filter((one) => meetsFilters(one, filtersIn(new URLSearchParams(address)), 2027))
        .map((one) => one.competitorId)

    expect(met('majica=data')).toEqual([1])
    expect(met('majica=nije-data')).toEqual([2])
    expect(met('majica=data&majica=nije-data')).toEqual([1, 2])
    expect(met('majica=nesto')).toEqual([1, 2, 3, 4])
  })
})
