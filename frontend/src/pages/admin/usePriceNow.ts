import { useCallback, useEffect, useState } from 'react'
import { useToday } from '../../clock/useClock'
import { readAs } from '../../data/shape'
import type { PriceStandingRow } from '../../data/types'
import type { ResourceState } from '../../data/useResource'
import { isPriceStanding } from './priceAnswers'

/** Where the price list is read together with what a change of it would touch. */
export const THE_STANDING = '/api/pricing/standing'

type Heard = { asked: string; failed: boolean }

/** One row of the price list as the server holds it at this moment, with the season on sale, or nothing where it did not
 *  answer with that row. */
export async function theRowNow(key: string): Promise<{ row: PriceStandingRow; season: number } | null> {
  const said = await readAs(THE_STANDING, isPriceStanding)
  const row = said?.rows.find((one) => one.key === key)

  return said === null || row === undefined ? null : { row, season: said.seasonOnSale }
}

/**
 * ONE ROW OF THE PRICE LIST AS IT STANDS NOW, asked for by the window that changes it and not taken from the table under it:
 * the table may have been open for an hour.
 *
 * <p>Two things are kept apart. `row` is the last row there is, the one of the table until the first answer, so what is
 * typed never waits and never goes; `counted` says whether that row was counted for THIS asking, and nothing is saved until
 * it was. It is asked again on a press, after a refusal, and when the day turns while the window is open: another period
 * comes on sale at midnight, and another number of members owes by it.
 */
export function usePriceNow(inTheTable: PriceStandingRow, seasonOfTheTable: number) {
  const today = useToday()
  /* WHICH ASKING THIS IS, a number that only grows: a day that turns and turns back (the clock of the browser put right)
     would otherwise be the same asking again, and a tick given over it would stand (review of PR 984, N1). */
  const [reading, setReading] = useState({ day: today, nth: 0 })
  const [known, setKnown] = useState({ row: inTheTable, season: seasonOfTheTable })
  const [heard, setHeard] = useState<Heard | null>(null)
  const { key } = inTheTable

  if (reading.day !== today) {
    setReading({ day: today, nth: reading.nth + 1 })
  }

  const asked = `${reading.day} ${String(reading.nth)}`

  useEffect(() => {
    let stillHere = true

    void theRowNow(key).then((now) => {
      if (!stillHere) {
        return
      }

      if (now !== null) {
        setKnown(now)
      }

      setHeard({ asked, failed: now === null })
    })

    return () => {
      stillHere = false
    }
  }, [key, asked])

  const askAgain = useCallback(() => setReading((one) => ({ ...one, nth: one.nth + 1 })), [])
  const answered = heard?.asked === asked
  const counted: ResourceState<PriceStandingRow> =
    heard?.failed === true
      ? { status: 'error', error: new Error('What a price touches could not be read'), readAgain: askAgain, reading: !answered }
      : answered
        ? { status: 'ready', data: known.row }
        : { status: 'loading' }

  return { ...known, counted, asked, askAgain }
}
