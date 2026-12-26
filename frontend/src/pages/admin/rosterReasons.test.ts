import { afterEach, describe, expect, it, vi } from 'vitest'
import { WHEN_ACTIVATING, WHEN_BOOKING_A_PAYMENT } from './activation'
import { addressIn } from './memberInvitation'
import {
  readThePaymentOfTheSeason,
  WHEN_CANCELLING,
  WHEN_CHANGING_TO_THE_EXEMPTION,
  WHEN_GRANTING_AN_EXEMPTION,
  WHEN_PAYING_OVER_THE_EXEMPTION,
} from './memberMembership'
import {
  STATEMENTS,
  WHEN_CONFIRMING_THE_GROUP,
  WHEN_CREDITING,
  WHEN_SETTING_A_LINE_ASIDE,
  WHEN_TAKING_A_STATEMENT,
  WHEN_UNBINDING,
  WHY_IT_WAITS,
} from './statement'

/**
 * WHAT THE MODULES UNDER THE SCREEN „TAKMIČARI” SAY, measured over the modules themselves.
 *
 * <p>Carried over from the cases of the screens Članovi and Uplate, which go (phase 5d).
 */

describe('the statement of the bank', () => {
  it('is sent to the address the server takes it at', () => {
    expect(STATEMENTS).toBe('/api/statements')
  })
})

describe('a reason the server names', () => {
  /* EVERY ROW OF EVERY MAP, read off the maps: each sentence stands under the name of the very reason it answers, so
     a row that says another reason's sentence is told. `keys.test.ts` only asks that the sentence exists. */
  it.each(
    Object.entries({
      WHEN_ACTIVATING,
      WHEN_BOOKING_A_PAYMENT,
      WHEN_CANCELLING,
      WHEN_CHANGING_TO_THE_EXEMPTION,
      WHEN_GRANTING_AN_EXEMPTION,
      WHEN_PAYING_OVER_THE_EXEMPTION,
      WHEN_CONFIRMING_THE_GROUP,
      WHEN_UNBINDING,
      WHEN_CREDITING,
      WHEN_SETTING_A_LINE_ASIDE,
      WHY_IT_WAITS,
      WHEN_TAKING_A_STATEMENT,
    }),
  )('is answered in %s by the sentence of its own name', (_map, sentences) => {
    const rows = Object.entries(sentences)

    expect(rows.length).toBeGreaterThan(0)
    expect(rows.filter(([reason, key]) => !key.endsWith(`.${reason}`))).toEqual([])
  })
})

describe('the address a new invitation went to', () => {
  it.each([
    [{ email: 'ivana@primer.rs' }, 'ivana@primer.rs'],
    [{ email: 7 }, null],
    [{ email: null }, null],
    [{}, null],
    [null, null],
    ['ivana@primer.rs', null],
  ])('is read from %j as %j', (body, address) => {
    expect(addressIn(body)).toBe(address)
  })
})

describe('the payment of a season, as the window of a cancellation reads it', () => {
  const SHAPED = {
    received: 40,
    asMembership: 40,
    credit: 0,
    currency: 'EUR',
    takenBack: 0,
    takenBackCurrency: 'EUR',
    creditToday: 0,
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  /* The body of a refusal is shaped like the answer on purpose: only the status says it is not one. */
  it.each([
    [200, SHAPED],
    [404, null],
    [500, null],
  ])('says, under the status %i, only what an answer says', async (status, said) => {
    vi.stubGlobal('fetch', () => Promise.resolve(Response.json(SHAPED, { status })))

    expect(await readThePaymentOfTheSeason('000027', 2031)).toEqual(said)
  })
})
