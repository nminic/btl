import { RIGHTS } from '../../src/pages/admin/rights.ts'

/**
 * THE READER WHO STILL MEETS THE QUEUE „NOVI TIMOVI” (`/sr/administracija/verifikacija/timovi`), for the cases that
 * measure the old queue until phase 3 removes it.
 *
 * Since phase 2 of the screen „Timovi” that address sends the superadmin on to the new screen
 * (`TeamsQueueOrTable.tsx`), so a case that opens it as a superadmin measures the new screen and not the queue it is
 * named for. Whoever may not open the new screen (the door is the superadmin's alone, `needs.ts`) still gets the
 * queue. A moderator is not a product of the portal's own wish here: this is only a test role that holds every
 * right, the shape the unit cases took in the same phase (`renderAt(…, 'moderator')`, which holds every right of
 * `RIGHTS`), so the queue is measured as the role that really receives it.
 *
 * The rights are `RIGHTS` itself and not a list, so a right added tomorrow is held by this reader the day it exists.
 */
export const THE_READER_OF_THE_OLD_QUEUE = {
  role: 'moderator',
  account: 11,
  mailLanguage: 'sr',
  seasonsOpenForAReport: [2027],
  mayLeave: false,
  rights: RIGHTS.map((right) => right.key),
}
