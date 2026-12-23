import { describe, expect, it } from 'vitest'
import { first } from '../../test/at'
import { componentsOf } from '../../test/javaRecords'
import { anInvoice, answeringInvoice, serverThat } from '../../test/serverAnswers'
import { MY_MEMBERSHIP, owedIn, whatIOwe } from './myMembership'

/**
 * WHAT COUNTS AS AN ANSWER FROM `GET /api/me/membership`, AND WHAT DOES NOT.
 *
 * <p>The slip, its code and the PayPal amount are drawn off this, and every refusal here is the same
 * outcome on purpose (`null`, which the screen draws as „Iznos za uplatu nije stigao"). Each is
 * measured on its own, because folded into one answer a reader that stopped checking one field
 * would pass every case about the others.
 */
const FULL = anInvoice(2027, 'RSD')

describe('what the server says he sends', () => {
  it('reads the season, the membership, both amounts and the fee off a full answer', async () => {
    const { stop } = serverThat((path) => (path === MY_MEMBERSHIP ? answeringInvoice(FULL) : null))

    try {
      expect(await whatIOwe()).toEqual({
        season: 2027,
        alreadyAMember: false,
        fee: { amount: 4800, currency: 'RSD' },
        balance: { amount: 1100, currency: 'RSD' },
        fromTheBalance: { amount: 1100, currency: 'RSD' },
        toTransfer: { amount: 3700, currency: 'RSD' },
        processingFeeEur: 0,
        coveredByTheBalance: false,
        payer: 'Žarko Đurđević-Ćosić',
      })
    } finally {
      stop()
    }
  })

  it('asks the one address, with no method and no token', async () => {
    const { asked, stop } = serverThat(() => answeringInvoice(FULL))

    try {
      await whatIOwe()

      expect(first(asked).path).toBe('/api/me/membership')
      expect(first(asked).init).toBeUndefined()
    } finally {
      stop()
    }
  })

  it.each([
    ['a visitor', () => new Response(null, { status: 401 })],
    ['an account with no member, or a member freed of the season', () => new Response(null, { status: 404 })],
    ['a server that fails', () => new Response(null, { status: 500 })],
    ['a body that is not JSON', () => new Response('<html>', { status: 200 })],
    ['no server at all', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('is nothing for %s', async (_what, answer) => {
    const { stop } = serverThat(answer)

    try {
      expect(await whatIOwe()).toBeNull()
    } finally {
      stop()
    }
  })
})

describe('the answer, narrowed by looking at it', () => {
  it.each([
    ['nothing at all', null],
    ['a number', 7],
    ['a season that is not a whole number', { ...FULL, season: 2027.5 }],
    ['a season that is a string', { ...FULL, season: '2027' }],
    ['no word on a membership', { ...FULL, alreadyAMember: undefined }],
    ['a fee that is not a number', { ...FULL, processingFeeEur: '3' }],
    ['a fee that is not finite', { ...FULL, processingFeeEur: Number.POSITIVE_INFINITY }],
    ['no amount to transfer', { ...FULL, toTransfer: undefined }],
    ['an amount to transfer in a money the portal does not know', { ...FULL, toTransfer: { amount: 1, currency: 'USD' } }],
    ['no fee of the season', { ...FULL, fee: undefined }],
    ['no word on what the book holds', { ...FULL, balance: undefined }],
    ['no share of the balance', { ...FULL, fromTheBalance: undefined }],
    ['no word on whether the balance covers it', { ...FULL, coveredByTheBalance: undefined }],
    ['a word on it that is not a yes or a no', { ...FULL, coveredByTheBalance: 'true' }],
    ['no payer', { ...FULL, payer: undefined }],
    ['a payer that is not text', { ...FULL, payer: 7 }],
    ['a payer that is blank', { ...FULL, payer: '   ' }],
  ])('is nothing for %s', (_what, body) => {
    expect(owedIn(body)).toBeNull()
  })

  it('keeps the two amounts apart, so neither can stand in for the other', () => {
    const said = owedIn(anInvoice(2028, 'EUR', { toTransfer: 12, fromTheBalance: 28, processingFeeEur: 3 }))

    expect(said?.toTransfer).toEqual({ amount: 12, currency: 'EUR' })
    expect(said?.fromTheBalance).toEqual({ amount: 28, currency: 'EUR' })
    expect(said?.processingFeeEur).toBe(3)
    expect(said?.season).toBe(2028)
  })

  /* TWO FACTS AND NOT ONE, and the answer the owner chose turns on telling them apart (PDL, 25.10.2026:
     the member whose balance grew after his slip „vidi i dugme i uplatnicu"). A reader that worked
     „covered" out of a transfer of nought would say no here, where the book holds the whole 4.800 and
     the slip in his hand still asks for 4.200; and say yes for nought to transfer beside a book that
     does not reach the fee, which the second half stands in. */
  it('reads whether the balance covers the fee off its own field and not off the transfer', () => {
    const grew = owedIn(anInvoice(2027, 'RSD', { toTransfer: 4200, fromTheBalance: 600, balance: 4800 }))
    const short = owedIn({ ...anInvoice(2027, 'RSD', { toTransfer: 0, fromTheBalance: 4800 }), coveredByTheBalance: false })

    expect(grew?.coveredByTheBalance).toBe(true)
    expect(grew?.toTransfer.amount).toBe(4200)
    /* And the three figures of the one answer are three: the fee, the book and the promise. */
    expect(grew?.fee.amount).toBe(4800)
    expect(grew?.balance.amount).toBe(4800)
    expect(grew?.fromTheBalance.amount).toBe(600)
    expect(short?.coveredByTheBalance).toBe(false)
    expect(short?.toTransfer.amount).toBe(0)
  })
})

describe('the names it reads, against the record the route serves', () => {
  /* THE SPOJ BETWEEN THE TWO SIDES IS THE NAME, so it is asked of both: every name this side reads
     is a component of `MyMembershipApi.MyMembership`, and the answer the cases stand in with is
     that record exactly. A rename on the server fails here instead of leaving the screen to draw no
     amount for everybody. */
  it('reads only names the Java record declares', () => {
    const declared = componentsOf('MyMembership', 'MyMembershipApi.java')
    const read = Object.keys(owedIn(FULL) ?? {})

    expect(declared.length, 'the record was found and read').toBeGreaterThan(5)
    expect(read.length).toBe(9)
    expect(read.filter((name) => !declared.includes(name))).toEqual([])
  })

  it('stands in with the record exactly, no name more and none less', () => {
    expect(Object.keys(FULL).sort()).toEqual(componentsOf('MyMembership', 'MyMembershipApi.java'))
  })
})
