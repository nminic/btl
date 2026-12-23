import { timesDropped } from '../../data/client'
import cena from '../../forms/definitions/admin-cena.form.json'
import { theChangesOf, thePriceListHasChanged, thePriceOf } from './priceWrites'

describe('the addresses of a row', () => {
  it('are the row and its changes, the key written so that it stays one part of the address', () => {
    expect(thePriceOf('early')).toBe('/api/pricing/early')
    expect(theChangesOf('early')).toBe('/api/pricing/early/changes')
    expect(thePriceOf('a/b')).toBe('/api/pricing/a%2Fb')
  })
})

describe('what is read again once a price has changed', () => {
  it('is the list in both languages, the one of the administration and what each member owes', () => {
    const names = ['pricing', 'pricing/standing', 'roster'] as const
    const before = names.map(timesDropped)

    thePriceListHasChanged()

    expect(names.map(timesDropped).map((now, at) => now - (before[at] ?? 0))).toEqual([3, 1, 1])
  })
})

describe('the limits the window holds the boxes to', () => {
  it('stand in the form the server is held to, for exactly the three things the route takes', () => {
    expect(cena.fields.map((one) => one.name)).toEqual(['label', 'eur', 'rsd'])
  })

  it('carry the ceiling the route enforces, which is PDL P12c said twice on purpose', () => {
    /* Owner, 25.09.2026: 1.000 EUR and 200.000 RSD, refused by the ROUTE, and „ako jednog dana zatreba veci iznos, menja se
       na dva mesta, i u ruti i u formi" - a cost he was shown and took. The backend holds the same pair against its own
       constants by reading this very file (`WhatAPriceMayCostTest`). */
    const max = Object.fromEntries(cena.fields.map((one) => [one.name, one.max]))

    expect(max.eur).toBe(1000)
    expect(max.rsd).toBe(200000)
  })
})
