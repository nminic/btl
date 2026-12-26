import { useCallback, useState } from 'react'
import { RESULTS } from '../../data/useResource'
import { UNSCORED_RESULTS } from '../../data/unscoredResults'
import type { Result } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import type { Answer } from '../account/askTheServer'
import { saysTheResultIsGone, theResultWasTakenBack } from '../member/resultWrites'
import { theLeagueDeleted } from './leagueResultWrites'

export type RunDeletion = {
  /** What the last deletion said, over what is left of the page. */
  said: string
  setSaid: (words: string) => void
  /** Where the last one was pressed, which is where it is said: the box of the only run, or the rows. */
  saidAt: 'box' | 'rows'
  /** Why the last one was refused, beside the run it was pressed on, until the next press. */
  refused: { id: number; answer: Exclude<Answer, { got: 'done' }> } | null
  /** Whoever checks results takes away anybody's; a member his own (PDL P9, 27.08.2026 and 18.10.2026). */
  remove: (result: Result, asTheLeague: boolean, from?: 'box' | 'rows') => Promise<void>
  /** The refusal goes when the reader puts the question away. */
  forget: () => void
  /** Grows when a refusal has shown that the run is no longer on the server, and the list is then read again
   *  (`saysTheResultIsGone`). */
  revision: number
}

/**
 * A RUN TAKEN AWAY ON THE PAGE OF ITS EVENT, asked once for the whole page and not on every place that offers it: the
 * run that is deleted takes with it the row, and where it was the only one the whole box, so what is said about it has to
 * stand outside both. One at a time, which is the question's own doing: it stays open while a deletion is on its way
 * (`admin/DeleteSheet.tsx`).
 */
export function useRunDeletion(unscored: boolean): RunDeletion {
  const { t } = useI18n()
  const { remove } = useSession()
  const [said, setSaid] = useState('')
  const [saidAt, setSaidAt] = useState<'box' | 'rows'>('rows')
  const [refused, setRefused] = useState<RunDeletion['refused']>(null)
  const [revision, setRevision] = useState(0)
  const filedUnder = unscored ? UNSCORED_RESULTS : RESULTS

  return {
    said,
    setSaid,
    saidAt,
    refused,
    revision,
    forget: useCallback(() => setRefused(null), []),
    remove: async (result, asTheLeague, from = 'rows') => {
      /* What the deletion before this one said goes first: said again in the same words it is otherwise no change, so
         neither brought into sight nor read out (`DeletionSaid.tsx`). */
      setSaid('')
      const answer = await (asTheLeague
        ? theLeagueDeleted(result.raceId, result.id)
        : theResultWasTakenBack(result.id))

      if (answer.got === 'done') {
        /* Gone at once rather than on the next read; the served list really has lost it. */
        remove(filedUnder, String(result.id))
        setRefused(null)
        setSaidAt(from)
        setSaid(t('results.deleted'))

        return
      }

      setRefused({ id: result.id, answer })
      setSaid('')

      if (saysTheResultIsGone(answer)) {
        setRevision((were) => were + 1)
      }
    },
  }
}
