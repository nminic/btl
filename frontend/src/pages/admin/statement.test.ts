import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import en from '../../i18n/en.json'
import sr from '../../i18n/sr.json'
import { must } from '../../test/at'
import { serverThat } from '../../test/serverAnswers'
import {
  CONFIRM_RELIABLE,
  groupOf,
  linesIn,
  outcomesIn,
  toTheBalanceAt,
  unbindAt,
  whomItIsAbout,
  originOf,
  lineToFocusAfter,
  setAsideAt,
  STATEMENT_LINES,
  statementToSend,
  takenIn,
  whatWaits,
  WHY_IT_WAITS,
} from './statement'

/**
 * WHAT THE PAYMENTS SCREEN READS OFF `StatementApi`, narrowed by looking at it (ADL A14), and the one
 * map that has a second home on the server.
 */

const WEB = join(process.cwd(), '..', 'backend', 'src', 'main', 'java', 'com', 'btl', 'portal', 'web')

/** A line as the route answers it, every field present. */
function aLine(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 7,
    dated: '2027-10-23',
    statement: 1,
    position: 1,
    payer: 'DUŠKO KUNIĆ, ULICA 1, BEOGRAD',
    payerAccount: '200-0000000000001-11',
    amount: 4200.0,
    currency: 'RSD',
    paymentCode: '289',
    purpose: 'Članarina za 2027. godinu',
    reference: null,
    season: 2028,
    state: 'waiting',
    member: null,
    candidates: [
      { competitorId: 4, memberNumber: '000004', firstName: 'Duško', lastName: 'Kunić', city: 'Beograd' },
      { competitorId: 5, memberNumber: null, firstName: 'Duško', lastName: 'Kunić', city: null },
    ],
    waitsBecause: 'noReference',
    ...overrides,
  }
}

function resolve(dictionary: unknown, key: string): unknown {
  return key.split('.').reduce<unknown>(
    (node, part) => (typeof node === 'object' && node !== null ? Reflect.get(node, part) : undefined),
    dictionary,
  )
}

describe('why a payment on a statement waits', () => {
  it('is answered for every word WhyALineWaits.java declares, and for no other', () => {
    const java = readFileSync(join(WEB, 'WhyALineWaits.java'), 'utf-8')
    const declared = [...java.matchAll(/static final String \w+\s*=\s*"([^"]+)";/g)].map(
      (one) => one[1] ?? '',
    )

    expect(declared, 'the class names no reason, so this measures nothing').toHaveLength(14)
    expect(Object.keys(WHY_IT_WAITS).sort()).toEqual([...declared].sort())
  })

  it('with a sentence in both dictionaries', () => {
    for (const key of Object.values(WHY_IT_WAITS)) {
      expect(typeof resolve(sr, key), key).toBe('string')
      expect(typeof resolve(en, key), key).toBe('string')
    }
  })
})

describe('a line of a statement', () => {
  it('is read whole, with what the statement left out read as nothing', () => {
    expect(linesIn([aLine()])).toEqual([
      {
        id: 7,
        dated: '2027-10-23',
        statement: 1,
        payer: 'DUŠKO KUNIĆ, ULICA 1, BEOGRAD',
        payerAccount: '200-0000000000001-11',
        amount: 4200,
        currency: 'RSD',
        paymentCode: '289',
        purpose: 'Članarina za 2027. godinu',
        reference: '',
        season: 2028,
        state: 'waiting',
        member: null,
        candidates: [
          { competitorId: 4, memberNumber: '000004', firstName: 'Duško', lastName: 'Kunić', city: 'Beograd' },
          { competitorId: 5, memberNumber: '', firstName: 'Duško', lastName: 'Kunić', city: '' },
        ],
        waitsBecause: 'noReference',
      },
    ])
  })

  it('may be set aside, at an address of its own', () => {
    expect(linesIn([aLine({ state: 'setAside', candidates: [], waitsBecause: null })])?.[0]?.state).toBe('setAside')
    expect(setAsideAt(7)).toBe('/api/statements/lines/7/set-aside')
  })

  it('carries the member it was booked to', () => {
    const booked = linesIn([
      aLine({
        state: 'booked',
        candidates: [],
        waitsBecause: null,
        member: { competitorId: 4, memberNumber: '000004', firstName: 'D', lastName: 'K', city: 'B' },
      }),
    ])

    expect(booked?.[0]?.member?.competitorId).toBe(4)
    expect(booked?.[0]?.state).toBe('booked')
  })

  it.each([
    ['an id that is not a number', { id: '7' }],
    ['a state nobody named', { state: 'lost' }],
    ['an amount that is text', { amount: '4200.00' }],
    ['no payer', { payer: undefined }],
    ['a payer that is not text', { payer: 5 }],
    ['a reference that is a number', { reference: 2028000004 }],
    ['candidates that are not a list', { candidates: {} }],
    ['a candidate that is not one', { candidates: [{ competitorId: 'x' }] }],
    ['a member that is not one', { member: { competitorId: 4 } }],
    ['no season', { season: undefined }],
    ['no statement number', { statement: null }],
  ])('is not a line with %s, and nor is the list it stands in', (_what, broken) => {
    expect(linesIn([aLine(), aLine(broken)])).toBeNull()
  })

  it('is not a list when the answer is not one', () => {
    expect(linesIn({ lines: [] })).toBeNull()
    expect(linesIn(null)).toBeNull()
    expect(linesIn([null])).toBeNull()
  })
})

describe('what taking a statement answered', () => {
  it('is its number, its day and its lines, and nothing booked by itself (owner, 19.12.2026)', () => {
    expect(takenIn({ number: 12, dated: '2027-10-23', lines: [aLine()] })).toEqual({
      number: 12,
      dated: '2027-10-23',
      lines: linesIn([aLine()]),
    })
  })

  it.each([
    ['nothing', null],
    ['a text', 'izvod'],
    ['no number', { dated: '2027-10-23', lines: [] }],
    ['no day', { number: 1, lines: [] }],
    ['lines that are not', { number: 1, dated: '2027-10-23', lines: [{}] }],
  ])('is nothing for %s', (_what, body) => {
    expect(takenIn(body)).toBeNull()
  })
})

describe('the four groups of the window of a statement', () => {
  /* READ OFF THE SERVER'S WORDS, never worked out on the screen: a line with exactly the expected amount that the
     server sends to a person (an exempt man, two lines, a cancelled payment) is NOT reliable here, and only the word
     `reliable` makes it so. Each case swaps the source: the same line with another word lands in another group. */
  it.each([
    ['reliable', 'waiting', 'reliable'],
    ['nobodyNamed', 'waiting', 'notAFee'],
    ['twoLines', 'waiting', 'manual'],
    ['aCancelledPayment', 'waiting', 'manual'],
    ['noNumber', 'waiting', 'manual'],
    ['pairedMemberLeft', 'waiting', 'manual'],
    ['reliable', 'alreadyRecorded', 'already'],
  ])('the word %s on a line %s is the group %s', (word, state, group) => {
    const line = linesIn([aLine({ waitsBecause: word, state })])?.[0]

    expect(line === undefined ? null : groupOf(line)).toBe(group)
  })
})

describe('what the group confirmation answered', () => {
  it('is an outcome for each line, with the booking\'s own word on a refusal', () => {
    expect(
      outcomesIn([
        { line: 1, outcome: 'booked', reason: null },
        { line: 2, outcome: 'refused', reason: 'theReferenceIsTaken' },
      ]),
    ).toEqual([
      { line: 1, outcome: 'booked', reason: null },
      { line: 2, outcome: 'refused', reason: 'theReferenceIsTaken' },
    ])
  })

  it.each([
    ['nothing', null],
    ['not a record', [7]],
    ['no line', [{ outcome: 'booked', reason: null }]],
    ['an outcome nobody knows', [{ line: 1, outcome: 'maybe', reason: null }]],
    ['a reason that is not words', [{ line: 1, outcome: 'refused', reason: 7 }]],
  ])('is nothing for %s', (_what, body) => {
    expect(outcomesIn(body)).toBeNull()
  })

  it('and the routes of a line are its own', () => {
    expect(unbindAt(7)).toBe('/api/statements/lines/7/unbind')
    expect(toTheBalanceAt(7)).toBe('/api/statements/lines/7/to-the-balance')
    expect(CONFIRM_RELIABLE).toBe('/api/statements/lines/confirm-reliable')
  })

  it('and a line credited to a balance is read', () => {
    expect(linesIn([aLine({ state: 'credited', candidates: [], waitsBecause: null })])?.[0]?.state).toBe('credited')
  })
})

describe('the payments that wait', () => {
  let stop = (): void => {}

  afterEach(() => {
    stop()
  })

  it('are read off the route', async () => {
    const server = serverThat((path) =>
      path === STATEMENT_LINES
        ? new Response(JSON.stringify([aLine()]), { headers: { 'content-type': 'application/json' } })
        : null,
    )
    stop = server.stop

    expect((await whatWaits())?.map((one) => one.id)).toEqual([7])
    expect(server.asked.map((one) => one.path)).toContain(STATEMENT_LINES)
  })

  it.each([
    ['a refusal', () => new Response(null, { status: 404 })],
    ['a body that is not JSON', () => new Response('nije JSON', { status: 200 })],
    ['a body that is not lines', () => new Response(JSON.stringify({}), { status: 200 })],
  ])('are nothing at all for %s', async (_what, answer) => {
    stop = serverThat((path) => (path === STATEMENT_LINES ? answer() : null)).stop

    expect(await whatWaits()).toBeNull()
  })

  it('are nothing at all when the server cannot be reached', async () => {
    stop = serverThat((path) => (path === STATEMENT_LINES ? Promise.reject(new Error('down')) : null)).stop

    expect(await whatWaits()).toBeNull()
  })
})

describe('the file sent', () => {
  it('is one part named statement, the name the route reads', () => {
    const file = new File(['%PDF-1.4'], 'izvod.pdf', { type: 'application/pdf' })
    const sent = statementToSend(file)

    const part = sent.get('statement')

    expect([...sent.keys()]).toEqual(['statement'])
    expect(part instanceof File ? part.name : null).toBe(file.name)
  })
})

describe('whom a line that waits is about', () => {
  const ana = { competitorId: 4, memberNumber: '000004', firstName: 'Ana', lastName: 'A', city: 'B' }
  const ivo = { competitorId: 5, memberNumber: '', firstName: 'Ivo', lastName: 'I', city: '' }

  it.each([
    ['the member of a line already recorded', { state: 'alreadyRecorded', member: ana, candidates: [] }, [5], 4],
    ['its one candidate, owing or not', { candidates: [ana] }, [], 4],
    ['nobody, for no candidate', { candidates: [] }, [4], null],
    ['nobody, for two who owe', { candidates: [ana, ivo] }, [4, 5], null],
    ['nobody, for two of whom none owes', { candidates: [ana, ivo] }, [], null],
    ['the one of two who owes, the second', { candidates: [ana, ivo] }, [5], 5],
    ['the one of two who owes, the first', { candidates: [ana, ivo] }, [4], 4],
  ])('is %s', (_what, overrides, owing: number[], expected) => {
    const line = must(linesIn([aLine(overrides)])?.[0], 'a line')

    expect(whomItIsAbout(line, (one) => owing.includes(one.competitorId))?.competitorId ?? null).toBe(expected)
  })

  /* „Predlog po pozivu na broj” only where the reference names the man chosen, by the six digits after the year. */
  it.each([
    ['by the reference, which names him', { candidates: [ana], reference: '2027000004' }, [], { said: 'byReference' }],
    ['by the name, where the reference names another', { candidates: [ana], reference: '2027000005' }, [], { said: 'byName' }],
    ['by the name, where there is no reference', { candidates: [ana] }, [], { said: 'byName' }],
    ['by the name, for a man with no number', { candidates: [ivo], reference: '2027' }, [], { said: 'byName' }],
    ['several and none chosen, for two who owe', { candidates: [ana, ivo] }, [4, 5], { said: 'severalNotChosen', count: 2 }],
    ['nothing, for two of whom none owes', { candidates: [ana, ivo] }, [], null],
    ['nothing, for no candidate', { candidates: [] }, [], null],
    ['nothing, for a line already recorded', { state: 'alreadyRecorded', member: ana, candidates: [ana] }, [], null],
  ])('says the suggestion came %s', (_what, overrides, owing: number[], expected) => {
    const line = must(linesIn([aLine(overrides)])?.[0], 'a line')
    const owes = (one: { competitorId: number }) => owing.includes(one.competitorId)

    expect(originOf(line, whomItIsAbout(line, owes), owes)).toEqual(expected)
  })
})

describe('the line the focus goes to when some leave', () => {
  it.each([
    ['the next one', [2], 3],
    ['the one before, for the last', [4], 3],
    ['the first that stays after a group', [1, 2, 4], 3],
    ['the one after the first that left', [2, 3], 4],
    ['none, where all left', [1, 2, 3, 4], null],
  ])('is %s', (_what, left, expected) => {
    expect(lineToFocusAfter([1, 2, 3, 4], left)).toBe(expected)
  })
})
