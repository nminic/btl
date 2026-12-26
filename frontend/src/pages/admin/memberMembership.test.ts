import { describe, expect, it } from 'vitest'
import { componentsOf } from '../../test/javaRecords'
import { serverThat } from '../../test/serverAnswers'
import { MEMBERSHIP_BASES } from '../../data/types'
import {
  actsOn,
  asksAboutThePayment,
  cancelling,
  granting,
  membershipOnTheRow,
  offeredFor,
  overTheExemption,
  paymentOfTheSeasonAt,
  paymentOfTheSeasonIn,
  reactivating,
  readThePaymentOfTheSeason,
  reasonsFor,
  recording,
  TO_THE_EXEMPTION,
  WHEN_CANCELLING,
  WHEN_CHANGING_TO_THE_EXEMPTION,
  WHEN_GRANTING_AN_EXEMPTION,
  WHEN_PAYING_OVER_THE_EXEMPTION,
} from './memberMembership'

/**
 * WHAT THE MEMBER'S ROW OFFERS FOR THE SEASON ON SALE, decided without a render.
 *
 * The owner, 18.10.2026 (PDL P8): payment and exemption change in both directions, an activation from
 * the balance is only cancelled („storno ..., pa nova radnja”), and every basis may be cancelled.
 */
describe('the options on a member’s row', () => {
  it('offers the change to the exemption on a payment and the payment on an exemption, and nothing on a balance', () => {
    expect(offeredFor('payment')).toEqual({ toTheExemption: true, paymentOverTheExemption: false })
    expect(offeredFor('feeExempt')).toEqual({ toTheExemption: false, paymentOverTheExemption: true })
    expect(offeredFor('balance')).toEqual({ toTheExemption: false, paymentOverTheExemption: false })
    expect(offeredFor(undefined)).toEqual({ toTheExemption: false, paymentOverTheExemption: false })
  })

  it('names both ends of a payment over the exemption, with what arrived and how', () => {
    expect(overTheExemption({ received: 3200, method: 'ips' })).toEqual({
      from: 'feeExempt',
      to: 'payment',
      received: 3200,
      method: 'ips',
    })
  })

  /* THE MONEY OF THE SHEET: nothing on an empty field, on a field that cannot be read and on money with no way to
     arrive; the question only where even the balance, always in, does not reach what is expected. Every number is its
     own, so none can stand for another. */
  it.each([
    ['nothing, for an empty field', { got: 'nothing' } as const, 'RSD', 100, { press: 'nothing' }],
    ['nothing, for a refused one', { got: 'refused' } as const, 'RSD', 100, { press: 'nothing' }],
    ['nothing, for money with no way to arrive', { got: 'amount', value: 4800 } as const, 'USD', 0, { press: 'nothing' }],
    [
      'sent, where the money and the balance reach what is expected',
      { got: 'amount', value: 4700 } as const,
      'RSD',
      100,
      { press: 'sends', body: { received: 4700, method: 'ips' } },
    ],
    [
      'asked about, where even the balance does not reach it',
      { got: 'amount', value: 4000 } as const,
      'RSD',
      100,
      { press: 'asksAboutTheShortfall', short: 700, body: { received: 4000, method: 'ips' } },
    ],
  ])('is %s', (_what, typed, currency, balance, press) => {
    expect(recording({ currency, expected: 4800, price: 4500, balance }, typed)).toEqual(press)
  })

  it('answers a payment over the exemption in the words of a payment and of the row, and none about a line or a reference', () => {
    expect(Object.keys(WHEN_PAYING_OVER_THE_EXEMPTION)).toEqual(
      expect.arrayContaining(['theFormIsNotComplete', 'theBasisHasChanged', 'thisChangeIsNotOffered', 'theMethodIsNotKnown']),
    )
    expect(Object.keys(WHEN_PAYING_OVER_THE_EXEMPTION).filter((one) => /Reference|StatementLine|Competitor/.test(one))).toEqual([])
  })

  /* The four reasons, each where the basis takes it (owner, 19.12.2026; the route's `offered`): a balance has
     „Stornirana uplata” and „Greška u evidenciji”, „i oba vraćaju balans”. */
  it('offers „Stornirana uplata” of a payment and of a balance, and a balance two reasons and no other', () => {
    expect(reasonsFor('payment')).toEqual(['paymentReversed', 'recordingError', 'withdrawal', 'other'])
    expect(reasonsFor('feeExempt')).toEqual(['recordingError', 'withdrawal', 'other'])
    expect(reasonsFor('balance')).toEqual(['paymentReversed', 'recordingError'])
    expect(reactivating(2027)).toEqual({ basis: 'payment', season: 2027 })
  })

  it('sends the basis the screen showed, and a change that names both ends', () => {
    for (const basis of MEMBERSHIP_BASES) {
      expect(cancelling(basis, 2027, 'recordingError', '  ')).toEqual({ basis, season: 2027, reason: 'recordingError' })
    }

    expect(TO_THE_EXEMPTION).toEqual({ from: 'payment', to: 'feeExempt' })
    expect(granting(2027)).toEqual({ basis: 'feeExempt', season: 2027 })
    /* The season is the box's, never a constant: a second season says a second number. */
    expect(granting(2028).season).toBe(2028)
    /* „Drugi razlog” of a payment says whether the payment goes, both ways (owner, 19.12.2026), and nothing else
       says it: not another reason, and not „Drugi razlog” of an exemption, which has no payment to undo. */
    for (const undoes of [true, false]) {
      expect(cancelling('payment', 2028, 'other', ' preselio se ', undoes)).toEqual({
        basis: 'payment',
        season: 2028,
        reason: 'other',
        note: 'preselio se',
        undoesThePayment: undoes,
      })
    }
    expect(cancelling('payment', 2028, 'withdrawal', '', true)).toEqual({
      basis: 'payment',
      season: 2028,
      reason: 'withdrawal',
    })
    expect(cancelling('feeExempt', 2028, 'other', 'zato', true)).toEqual({
      basis: 'feeExempt',
      season: 2028,
      reason: 'other',
      note: 'zato',
    })
    expect(
      MEMBERSHIP_BASES.flatMap((basis) =>
        (['paymentReversed', 'recordingError', 'withdrawal', 'other'] as const)
          .filter((reason) => asksAboutThePayment(basis, reason))
          .map((reason) => `${basis} ${reason}`),
      ),
    ).toEqual(['payment other'])
  })

  it('goes to the address of the member it is about', () => {
    expect(membershipOnTheRow('000005')).toBe('/api/members/000005/membership')
  })

  it('answers what each act can meet, and the cancellation never a change it cannot name', () => {
    expect(Object.keys(WHEN_CANCELLING).sort()).toEqual(
      [
        'theBasisHasChanged',
        'theBasisIsNotKnown',
        'theFormIsNotComplete',
        'theSeasonIsNotOffered',
        /* The four only a deactivation meets (owner, 19.12.2026, the four reasons). */
        'theReasonIsNotKnown',
        'theReasonIsNotOffered',
        'theReasonIsNotExplained',
        'theNoteIsTooLong',
      ].sort(),
    )
    expect(Object.keys(WHEN_GRANTING_AN_EXEMPTION).sort()).toEqual(
      [
        'theBasisHasChanged',
        'theBasisIsNotKnown',
        'theFormIsNotComplete',
        'theSeasonIsNotOffered',
        'thisChangeIsNotOffered',
      ].sort(),
    )
    expect(WHEN_CANCELLING.theSeasonIsNotOffered).toBe('admin.membershipRefused.theSeasonIsNotOffered')
    expect(WHEN_GRANTING_AN_EXEMPTION.theSeasonIsNotOffered).toBe('admin.membershipRefused.theSeasonIsNotOffered')
    expect(Object.keys(WHEN_CHANGING_TO_THE_EXEMPTION).sort()).toEqual(
      ['theBasisHasChanged', 'theBasisIsNotKnown', 'theFormIsNotComplete', 'thisChangeIsNotOffered'].sort(),
    )

    /* `PUT` names no season, so the change never meets the season's reason. */
    expect(WHEN_CHANGING_TO_THE_EXEMPTION.theSeasonIsNotOffered).toBeUndefined()
  })
})

/**
 * WHICH BOX ACTS (owner, 22.10.2026 „unazad", and 24.11.2026: „Sezona koja se završila ne dira se od 15.10.
 * do zamrzavanja 1.1. u 16:00: njena kućica je u tom prozoru neaktivna, a posle zamrzavanja se sme
 * štiklirati i odštiklirati."). Three seasons that are three: 2029 on sale, 2028 ended and not frozen,
 * 2027 frozen; and the season on sale is never in the list of frozen seasons, so neither answer can stand
 * on the other.
 */
describe('which box of the column of seasons acts', () => {
  it('acts on the season on sale and on a frozen season, and not on the season that ended and has not frozen', () => {
    expect(actsOn(2029, 2029, [2027])).toBe(true)
    expect(actsOn(2029, 2027, [2027])).toBe(true)
    expect(actsOn(2029, 2028, [2027])).toBe(false)
  })

  it('acts on no earlier season while nothing is known to have frozen', () => {
    expect(actsOn(2029, 2027, [])).toBe(false)
    expect(actsOn(2029, 2029, [])).toBe(true)
  })
})

/**
 * THE PAYMENT OF A SEASON, SPLIT, as the window of a deactivation reads it (owner, 20.12.2026, „Prozor pre potvrde
 * pokazuje oba iznosa”). The four names the screen reads are names the route declares, read off the record itself, so
 * a name renamed on either side fails here and not on QA.
 */
describe('the payment of a season, split into the membership and the credit', () => {
  const ANSWER = {
    season: 2027,
    basis: 'payment',
    received: 9000,
    asMembership: 6000,
    credit: 3000,
    currency: 'RSD',
    takenBack: 1700,
    takenBackCurrency: 'EUR',
    creditToday: 25,
  }

  it('reads the names the route declares', () => {
    expect(componentsOf('ThePaymentOfTheSeason', 'MemberMembershipApi.java')).toEqual(Object.keys(ANSWER).sort())
  })

  it('is read at the address of the row, with the season of the window', () => {
    expect(paymentOfTheSeasonAt('000027', 2028)).toBe('/api/members/000027/membership?season=2028')
  })

  it('takes the four amounts and the money, each from its own name', () => {
    expect(paymentOfTheSeasonIn(ANSWER)).toEqual({
      received: 9000,
      asMembership: 6000,
      credit: 3000,
      currency: 'RSD',
      takenBack: 1700,
      takenBackCurrency: 'EUR',
      creditToday: 25,
    })
    expect(paymentOfTheSeasonIn({ ...ANSWER, currency: 'EUR' })?.currency).toBe('EUR')
  })

  it('is nothing for a season on no payment, and for whatever is not the answer', () => {
    const empty = {
      season: 2027,
      basis: 'feeExempt',
      received: null,
      asMembership: null,
      credit: null,
      currency: null,
      takenBack: null,
      takenBackCurrency: null,
      creditToday: null,
    }

    expect(paymentOfTheSeasonIn(empty)).toBeNull()
    expect(paymentOfTheSeasonIn(null)).toBeNull()
    expect(paymentOfTheSeasonIn('9000')).toBeNull()

    for (const name of ['received', 'asMembership', 'credit', 'takenBack', 'creditToday']) {
      expect(paymentOfTheSeasonIn({ ...ANSWER, [name]: '9000' }), name).toBeNull()
    }

    expect(paymentOfTheSeasonIn({ ...ANSWER, currency: 'USD' })).toBeNull()
    expect(paymentOfTheSeasonIn({ ...ANSWER, takenBackCurrency: 'USD' })).toBeNull()
  })

  it('answers the read with the split, and with nothing when the server refuses or cannot be reached', async () => {
    let answer: () => Response = () => new Response(JSON.stringify(ANSWER), { status: 200 })
    const server = serverThat((path) => (path === '/api/members/000027/membership?season=2027' ? answer() : null))

    expect(await readThePaymentOfTheSeason('000027', 2027)).toEqual({
      received: 9000,
      asMembership: 6000,
      credit: 3000,
      currency: 'RSD',
      takenBack: 1700,
      takenBackCurrency: 'EUR',
      creditToday: 25,
    })

    answer = () => new Response(null, { status: 404 })
    expect(await readThePaymentOfTheSeason('000027', 2027)).toBeNull()

    answer = () => {
      throw new TypeError('the network is down')
    }
    expect(await readThePaymentOfTheSeason('000027', 2027)).toBeNull()

    expect(server.asked.map((one) => one.path)).toEqual(Array(3).fill('/api/members/000027/membership?season=2027'))
    server.stop()
  })
})
