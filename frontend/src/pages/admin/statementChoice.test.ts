import { describe, expect, it } from 'vitest'
import type { MembershipDue } from '../../data/types'
import type { Candidate, StatementLine } from './statement'
import { choiceOf, choiceSaid } from './statementChoice'

/**
 * THE ONE CHOICE OF A MEMBER ON A LINE OF A STATEMENT, asked without a screen (owner, 28.11.2026, O9). The screen's
 * cases are in `statementScreen.test.tsx`; these hold the edges a screen would need a dozen answers for.
 */

const DUSKO: Candidate = { competitorId: 4, memberNumber: '000004', firstName: 'Duško', lastName: 'Kunić', city: 'Beograd' }
const ANA: Candidate = { competitorId: 6, memberNumber: '000006', firstName: 'Ana', lastName: 'Anić', city: 'Zagreb' }
const NOBODY_YET: Candidate = { competitorId: 9, memberNumber: '', firstName: 'Nikola', lastName: 'Nikolić', city: 'Niš' }
const MARKO: Candidate = { competitorId: 27, memberNumber: '000027', firstName: 'Marko', lastName: 'Marković', city: 'Niš' }

const owes = (one: Candidate, currency = 'RSD'): MembershipDue => ({
  ...one,
  currency,
  expected: 4200,
  price: 4200,
  balance: 0,
  mayBeDeleted: false,
})

const DUE = [owes(DUSKO), owes(ANA, 'EUR'), owes(NOBODY_YET), owes(MARKO)]

const whose = (one: Candidate) => `${one.firstName} ${one.lastName}`

const aLine = (more: Partial<StatementLine>): StatementLine => ({
  id: 1,
  dated: '2026-11-20',
  statement: 10,
  payer: 'NEKO',
  payerAccount: '',
  amount: 4200,
  currency: 'RSD',
  paymentCode: '',
  purpose: '',
  reference: '',
  season: 2027,
  state: 'waiting',
  member: null,
  candidates: [],
  waitsBecause: 'noReference',
  ...more,
})

describe('the choice of a line', () => {
  it('offers the suggested members who owe in the line’s money first, then everybody else who does, each once', () => {
    const choice = choiceOf(aLine({ candidates: [MARKO, ANA] }), DUE, whose)

    expect(choice.offered.map((one) => one.said)).toEqual(['Marko Marković', 'Duško Kunić', 'Nikola Nikolić'])
    expect(choice.offered.map((one) => one.id)).toEqual(['27', '4', '9'])
    expect(choice.suggested).toEqual([MARKO])
    expect(choice.unoffered).toEqual([ANA])
    expect(choice.first).toEqual(MARKO)
  })

  it('fills in nobody where two suggested members can be chosen, or none', () => {
    expect(choiceOf(aLine({ candidates: [DUSKO, MARKO] }), DUE, whose).first).toBeNull()
    expect(choiceOf(aLine({ candidates: [ANA] }), DUE, whose).first).toBeNull()
    expect(choiceOf(aLine({}), DUE, whose).first).toBeNull()
  })
})

describe('the words under the box', () => {
  const said = (line: StatementLine, chosen: number | null) => choiceSaid(line, choiceOf(line, DUE, whose), chosen)

  it('names the reference where it names the member chosen, and the payer’s name otherwise', () => {
    expect(said(aLine({ reference: '2027000004', candidates: [DUSKO] }), 4)).toEqual({ said: 'byReference' })
    expect(said(aLine({ reference: '2027999999', candidates: [DUSKO] }), 4)).toEqual({ said: 'byName' })
    expect(said(aLine({ reference: '', candidates: [DUSKO] }), 4)).toEqual({ said: 'byName' })
    /* A reference of the wrong length is no reference of a member, even where its end is his number. */
    expect(said(aLine({ reference: '9992027000004', candidates: [DUSKO] }), 4)).toEqual({ said: 'byName' })
    /* And somebody with no number is never named by a reference, whose end can be nothing of his. */
    expect(said(aLine({ reference: '2027', candidates: [NOBODY_YET] }), 9)).toEqual({ said: 'byName' })
  })

  it('says „drugi član" for a member chosen who is not suggested', () => {
    expect(said(aLine({ candidates: [DUSKO] }), 27)).toEqual({ said: 'another' })
  })

  it('says what is suggested while nobody is chosen', () => {
    expect(said(aLine({}), null)).toEqual({ said: 'none' })
    expect(said(aLine({ candidates: [ANA] }), null)).toEqual({ said: 'onlyUnoffered' })
    expect(said(aLine({ candidates: [DUSKO] }), null)).toEqual({ said: 'notChosen', source: 'byName' })
    expect(said(aLine({ reference: '2027000004', candidates: [DUSKO] }), null)).toEqual({
      said: 'notChosen',
      source: 'byReference',
    })
    expect(said(aLine({ candidates: [DUSKO, MARKO] }), null)).toEqual({ said: 'severalNotChosen', count: 2 })
  })
})
