import { cleanup, configure, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../data/client'
import { neverPaidAsServed } from '../../test/neverPaid'
import { renderAt } from '../../test/render'
import { answeringCategory, anInvoice, invoiceAsServed, serverThat, type CategoryAnswered } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'

/**
 * WHAT STANDS UNDER THE TWO OPTIONS OF „MOJA ČLANARINA" ONCE THE DEADLINE HAS PASSED.
 *
 * <p>From 1 January at 10.00 both options are held, and the line under them went on telling a member
 * with the right that the beginners' category was still open to him (PDL 26.12.2026, derived from the
 * decisions on the deadline: the deadline sentence stands there instead).
 *
 * <p><b>The axes, counted:</b> the deadline open or passed, the beginners' right held or lost, and the fee
 * paid or not. Eight readers, each shown one sentence and neither of the other two.
 *
 * <p><b>The day the screen reads is set against the server's answer on purpose:</b> `open` is the server's,
 * because the deadline is an hour and the portal's clock knows days. So the open deadline is read on 1
 * January and the passed one inside the yearly window, and a screen that asked its own calendar is caught.
 */
const ME = '000013'
const OPEN_DAY = '2027-01-01'
const SHUT_DAY = '2026-11-25'

const AVAILABLE = 'Početnička kategorija ti je još uvek dostupna.'
const LOST =
  'Početnička kategorija ti je nedostupna, jer si zvaničnu sezonu završio sa 12 i više bodova.'
const PASSED = 'Rok za izbor kategorije je istekao 1. januara u 10.00.'

configure({ asyncUtilTimeout: SLOW / 2 })

const stops: (() => void)[] = []

afterEach(() => {
  cleanup()

  while (stops.length > 0) {
    stops.pop()?.()
  }
})

function server(said: CategoryAnswered) {
  clearResourceCache()
  stops.push(serverThat((path) => (path === '/api/me/category' ? answeringCategory(said) : null)).stop)
}

const ASKED = [
  { open: true, allowed: true, expected: AVAILABLE },
  { open: true, allowed: false, expected: LOST },
  { open: false, allowed: true, expected: PASSED },
  { open: false, allowed: false, expected: PASSED },
].flatMap((one) => [
  { ...one, paid: true },
  { ...one, paid: false },
])

describe('the sentence under the choice of category', () => {
  it.each(ASKED)(
    'deadline open $open, right held $allowed, fee paid $paid',
    async ({ open, allowed, paid, expected }) => {
      const day = open ? OPEN_DAY : SHUT_DAY

      if (!paid) {
        stops.push(neverPaidAsServed({}).stop)
        stops.push(invoiceAsServed(anInvoice(2027, 'RSD')).stop)
      }

      server({ season: 2027, firstSeason: false, firstSeasonAllowed: allowed, category: 'M40-54', open })

      renderAt('/sr/moja-clanarina', paid ? 'competitor' : 'visitor', paid ? ME : null, undefined, day)

      const box = await screen.findByRole('group', { name: /U kojoj kategoriji se takmičiš 2027/ })

      expect(within(box).getByText(expected)).toBeVisible()

      for (const other of [AVAILABLE, LOST, PASSED].filter((sentence) => sentence !== expected)) {
        expect(within(box).queryByText(other)).not.toBeInTheDocument()
      }

      const [age, beginners] = within(box).getAllByRole('radio')

      expect(age).toHaveProperty('disabled', !open)
      expect(beginners).toHaveProperty('disabled', !open || !allowed)
    },
    SLOW,
  )
})
