import { useCallback, useEffect, useState } from 'react'
import { useToday } from '../../clock/useClock'
import { readAs } from '../../data/shape'
import type { PriceStandingRow } from '../../data/types'
import type { ResourceState } from '../../data/useResource'
import { isPriceStanding } from './priceAnswers'

/** Where the price list is read together with what a change of it would touch. */
export const THE_STANDING = '/api/pricing/standing'

type Heard = { asked: string; failed: boolean }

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
  const [turn, setTurn] = useState(0)
  const [known, setKnown] = useState({ row: inTheTable, season: seasonOfTheTable })
  const [heard, setHeard] = useState<Heard | null>(null)
  const { key } = inTheTable
  const asked = `${today} ${String(turn)}`

  useEffect(() => {
    let stillHere = true

    void readAs(THE_STANDING, isPriceStanding).then((said) => {
      const row = said?.rows.find((one) => one.key === key)

      if (!stillHere) {
        return
      }

      if (said !== null && row !== undefined) {
        setKnown({ row, season: said.seasonOnSale })
      }

      setHeard({ asked, failed: row === undefined })
    })

    return () => {
      stillHere = false
    }
  }, [key, asked])

  const askAgain = useCallback(() => setTurn((one) => one + 1), [])
  const answered = heard?.asked === asked
  const counted: ResourceState<PriceStandingRow> =
    heard?.failed === true
      ? { status: 'error', error: new Error('What a price touches could not be read'), readAgain: askAgain, reading: !answered }
      : answered
        ? { status: 'ready', data: known.row }
        : { status: 'loading' }

  return { ...known, counted, asked, askAgain }
}
