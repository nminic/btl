import { describe, expect, it } from 'vitest'
import { bookIn, lineSays, referralsIn } from './rosterBook'

/**
 * THE TWO ANSWERS OF `RosterBookApi`, NARROWED BY LOOKING AT THEM: a whole answer is taken as it is, and an answer with
 * any one field that is not what the route serves is no answer at all, which the window says in words rather than
 * drawing part of it.
 */

const BROUGHT = { competitorId: 1, memberNumber: '000045', firstName: 'Luka', lastName: 'Marić', seasons: [2027], reward: 600, rewardCurrency: 'RSD' }

const REFERRALS = { brought: [BROUGHT], rewardsOfTheDeleted: 0, balance: { amount: 600, currency: 'RSD' } }

const LINE = {
  on: '2026-11-12',
  reason: 'referral',
  amount: 600,
  currency: 'RSD',
  after: 600,
  recordedBy: 'Milena Savić',
  referred: { firstName: 'Luka', lastName: 'Marić', memberNumber: '000045' },
}

const BOOK = { lines: [LINE], balance: { amount: 600, currency: 'RSD' } }

describe('the answer of „Preporuke”', () => {
  it('is taken whole, the optional fields present or absent', () => {
    expect(referralsIn(REFERRALS)).toEqual({
      ...REFERRALS,
      brought: [{ competitorId: 1, memberNumber: '000045', firstName: 'Luka', lastName: 'Marić', seasons: [2027], reward: { amount: 600, currency: 'RSD' } }],
    })

    const bare = { competitorId: 2, firstName: 'Mira', lastName: 'Bez', seasons: [] }

    expect(referralsIn({ ...REFERRALS, brought: [bare] })?.brought).toEqual([bare])
    /* A reward without its money is no reward the window can write. */
    expect(referralsIn({ ...REFERRALS, brought: [{ ...bare, reward: 600 }] })?.brought).toEqual([bare])
  })

  it.each([
    ['nothing', null],
    ['a word', 'preporuke'],
    ['no list', { ...REFERRALS, brought: 'Luka' }],
    ['no count of the deleted', { ...REFERRALS, rewardsOfTheDeleted: '1' }],
    ['no balance', { ...REFERRALS, balance: null }],
    ['a balance with no amount', { ...REFERRALS, balance: { amount: '600', currency: 'RSD' } }],
    ['a balance in no money', { ...REFERRALS, balance: { amount: 600, currency: 'USD' } }],
    ['a member who is not a record', { ...REFERRALS, brought: [7] }],
    ['a member with no key', { ...REFERRALS, brought: [{ ...BROUGHT, competitorId: '1' }] }],
    ['a number that is not a word', { ...REFERRALS, brought: [{ ...BROUGHT, memberNumber: 45 }] }],
    ['no first name', { ...REFERRALS, brought: [{ ...BROUGHT, firstName: null }] }],
    ['no last name', { ...REFERRALS, brought: [{ ...BROUGHT, lastName: null }] }],
    ['no seasons', { ...REFERRALS, brought: [{ ...BROUGHT, seasons: 2027 }] }],
    ['a season that is not a number', { ...REFERRALS, brought: [{ ...BROUGHT, seasons: ['2027'] }] }],
    ['a reward that is not a number', { ...REFERRALS, brought: [{ ...BROUGHT, reward: '600' }] }],
    ['a reward in no money', { ...REFERRALS, brought: [{ ...BROUGHT, rewardCurrency: 'USD' }] }],
  ])('is no answer with %s', (_, body) => {
    expect(referralsIn(body)).toBeNull()
  })
})

describe('the answer of „Istorija balansa”', () => {
  it('is taken whole, the optional fields present or absent', () => {
    expect(bookIn(BOOK)).toEqual(BOOK)

    const { referred: _, ...bare } = LINE
    const withSeason = { ...bare, reason: 'membership', season: 2027, amount: -600 }
    const unnumbered = { ...LINE, referred: { firstName: 'Vuk', lastName: 'Vuković' } }

    expect(bookIn({ ...BOOK, lines: [bare, withSeason, unnumbered] })?.lines).toEqual([bare, withSeason, unnumbered])
  })

  it.each([
    ['nothing', null],
    ['no lines', { ...BOOK, lines: {} }],
    ['no balance', { ...BOOK, balance: 'nula' }],
    ['a line that is not a record', { ...BOOK, lines: [null] }],
    ['a line with no day', { ...BOOK, lines: [{ ...LINE, on: 20261112 }] }],
    ['a reason the book does not know', { ...BOOK, lines: [{ ...LINE, reason: 'gift' }] }],
    ['a season that is not a number', { ...BOOK, lines: [{ ...LINE, season: '2027' }] }],
    ['an amount that is not a number', { ...BOOK, lines: [{ ...LINE, amount: '600' }] }],
    ['a line in no money', { ...BOOK, lines: [{ ...LINE, currency: 'USD' }] }],
    ['no balance after it', { ...BOOK, lines: [{ ...LINE, after: null }] }],
    ['nobody who wrote it', { ...BOOK, lines: [{ ...LINE, recordedBy: 3 }] }],
    ['a member named by nothing', { ...BOOK, lines: [{ ...LINE, referred: 'Luka' }] }],
    ['a member with no first name', { ...BOOK, lines: [{ ...LINE, referred: { lastName: 'Marić' } }] }],
    ['a member with no last name', { ...BOOK, lines: [{ ...LINE, referred: { firstName: 'Luka' } }] }],
    ['a member whose number is not a word', { ...BOOK, lines: [{ ...LINE, referred: { firstName: 'Luka', lastName: 'Marić', memberNumber: 45 } }] }],
  ])('is no answer with %s', (_, body) => {
    expect(bookIn(body)).toBeNull()
  })

  it('writes a line that names no season with no season rather than with a word that is not one', () => {
    const t = (key: string, params?: Record<string, string | number>) => `${key} ${JSON.stringify(params ?? {})}`

    expect(lineSays({ on: '2026-11-12', reason: 'membership', amount: -600, currency: 'RSD', after: 0, recordedBy: 'M' }, t)).toBe(
      'rosterScreen.bookSays.membership {"season":""}',
    )
  })
})
