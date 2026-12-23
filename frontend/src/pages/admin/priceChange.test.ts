import type { Translate } from '../../i18n/context'
import { theRow } from '../../test/pricesOnTheServer'
import { amountIn, amountsOf, asTyped, isTheSame, movedIn, namesOtherDays, wrongWith } from './priceChange'

/** THE RULES OF THE WINDOW „IZMENA CENE” WITHOUT THE WINDOW: what counts as moved, as an amount and as another day. */
const LATE = theRow('late')
const FEE = theRow('processing')
const t: Translate = (key) => key

describe('an amount as written', () => {
  it.each([
    ['4800', 4800],
    [' 4800 ', 4800],
    ['0', 0],
    ['4.800', null],
    ['4,800', null],
    ['4800,00', null],
    ['4 800', null],
    ['', null],
    ['četiri', null],
  ])('„%s” is %s', (typed, amount) => {
    expect(amountIn(typed)).toBe(amount)
  })
})

describe('what is wrong with a box', () => {
  it('is an empty dinar box on a row that has a price in dinars, and not on the charge', () => {
    expect(wrongWith('rsd', { ...asTyped(LATE), rsd: '' }, LATE)?.key).toBe('form.errors.required')
    expect(wrongWith('rsd', asTyped(FEE), FEE)).toBeNull()
  })

  it('is nothing for a row as it stands', () => {
    expect((['label', 'eur', 'rsd'] as const).map((box) => wrongWith(box, asTyped(LATE), LATE))).toEqual([null, null, null])
  })
})

describe('which boxes say something else than the row', () => {
  it.each([
    [{}, []],
    [{ label: ` ${LATE.label} ` }, []],
    [{ label: 'Zima' }, ['label']],
    [{ eur: '050' }, []],
    [{ eur: '51' }, ['eur']],
    [{ eur: '' }, ['eur']],
    [{ rsd: ' 6000' }, []],
    [{ rsd: '6001' }, ['rsd']],
    [{ rsd: '6.000' }, ['rsd']],
  ])('%o moves %o', (typed, boxes) => {
    const moved = movedIn({ ...asTyped(LATE), ...typed }, LATE)

    expect(Object.entries(moved).filter(([, one]) => one).map(([box]) => box)).toEqual(boxes)
  })

  it('never says the charge moved in dinars', () => {
    expect(movedIn(asTyped(FEE), FEE)).toEqual({ label: false, eur: false, rsd: false })
  })
})

it('holds two readings to be the same price only where the name and both amounts are', () => {
  expect(isTheSame(LATE, theRow('late', { recorded: 9 }))).toBe(true)
  expect(isTheSame(LATE, theRow('late', { label: 'Zima' }))).toBe(false)
  expect(isTheSame(LATE, theRow('late', { eur: 51 }))).toBe(false)
  expect(isTheSame(LATE, theRow('late', { rsd: 6001 }))).toBe(false)
})

describe('a name that says a day which is not one of the row', () => {
  it.each([
    ['1. januara do 31. marta', false],
    ['Januar do mart', false],
    ['1. januara do 30. marta', true],
    ['1. januara do 31. maja', true],
    ['Novembar', true],
    /* A year is not a day, and a word that only begins as a month does is not a month. */
    ['Zima 2027', false],
    ['Majska akcija', false],
    ['Zimski upis', false],
  ])('„%s”: %s', (label, warns) => {
    expect(namesOtherDays(label, LATE)).toBe(warns)
  })

  it('is never asked of a row that has no days', () => {
    expect(namesOtherDays('30. februara', theRow('junior'))).toBe(false)
  })
})

describe('the amounts of a row in words', () => {
  it('are the dinars first, the euros alone where there are no dinars, and one word where there is nothing to pay', () => {
    expect(amountsOf(LATE, t, 'sr')).toEqual(['6.000 RSD', '50 EUR'])
    expect(amountsOf(FEE, t, 'sr')).toEqual(['3 EUR'])
    expect(amountsOf({ eur: 0, rsd: 0 }, t, 'sr')).toEqual(['priceTable.free'])
  })
})
