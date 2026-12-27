import cases from './pointsForms.cases.json'
import en from './en.json'
import { formatPoints, pointsSaid } from './format'
import sr from './sr.json'
import { translate } from './translate'

/**
 * THE NOUN BESIDE A NUMBER OF POINTS (owner, 27.12.2026, PDL „Imenica uz broj: „2,23 boda”, svuda na portalu”).
 *
 * The thirteen numbers are the ones the proofreader judged, and they stand in a file of their own because the server
 * writes the same words into its messages and is held to the same table (`WhatAResultChangeSaysTest`).
 */
const said = (key: string, params: Record<string, string | number>) => translate(sr, 'sr', key, params)

describe('the noun beside a number of points', () => {
  it('has the thirteen numbers of the judged table', () => {
    expect(cases.map((one) => one.written)).toEqual([
      '2,23', '1,05', '1,79', '2,21', '2,11', '2,12', '2,20', '2,00', '2,01', '0,00', '13,00', '21,00', '12,34',
    ])
  })

  it.each(cases)('agrees with the two decimals of $written in every sentence that says it', ({ points, written, bod, poen }) => {
    const worth = pointsSaid(points, 'sr')

    expect(formatPoints(points, 'sr')).toBe(written)
    expect(worth.value).toBe(written)
    expect(said('units.pointsWord', worth)).toBe(bod)
    expect(said('event.plan.value', { ...worth, plan: '26:20', points: worth.value })).toBe(`26:20, ${written} ${bod}`)
    expect(said('units.btlPoints', worth)).toBe(`${written} BTL ${poen}`)
    expect(said('home.pointsUnit', worth)).toBe(` BTL ${poen}`)
  })

  /* The figure read to a screen reader on the front page is rounded to a whole number and written with no decimals,
     so there the ordinary rule of a whole number stands. */
  it.each([
    [1, 'poen'], [2, 'poena'], [5, 'poena'], [11, 'poena'], [21, 'poen'], [101, 'poen'],
  ])('agrees with the whole number %i where no decimals are written', (count, poen) => {
    expect(said('home.pointsUnit', { count, decimals: 0 })).toBe(` BTL ${poen}`)
  })

  it.each([
    [2, 'predloga'], [5, 'predloga'], [11, 'predloga'], [21, 'predlog'], [22, 'predloga'], [101, 'predlog'],
  ])('says „%i %s” of the suggestions by name', (count, noun) => {
    expect(said('review.statement.choice.severalNotChosen', { count })).toBe(
      `${count} ${noun} po imenu, nijedan nije izabran`,
    )
  })

  /* English has one form for every number written with decimals, „1.00 points", and the singular only for the whole
     number 1 that is written without them. */
  it('stays „points” in English, but for the whole number one', () => {
    const english = (key: string, params: Record<string, string | number>) => translate(en, 'en', key, params)

    expect(english('units.pointsWord', pointsSaid(1, 'en'))).toBe('points')
    expect(english('units.btlPoints', pointsSaid(1, 'en'))).toBe('1.00 BTL points')
    expect(english('event.plan.value', { plan: '26:20', points: '1.00', count: 1, decimals: 2 })).toBe('26:20, 1.00 points')
    expect(english('home.pointsUnit', { count: 1, decimals: 2 })).toBe(' BTL points')
    expect(english('home.pointsUnit', { count: 1, decimals: 0 })).toBe(' BTL point')
    expect(english('home.pointsUnit', { count: 2, decimals: 0 })).toBe(' BTL points')
    expect(english('review.statement.choice.severalNotChosen', { count: 2 })).toBe('2 suggestions by name, none chosen')
  })
})
