import { useI18n } from '../../i18n/useI18n'
import { ServerSaid } from '../account/ServerSaid'
import { WHEN_IT_IS_GONE } from './pageWrites'
import type { Told } from './useKnownWrite'

/** What became of a write that did not end its window, said in the window. */
export function WriteSaid({ told, refusals }: { told: Told | null; refusals: Record<string, string> }) {
  const { t } = useI18n()

  return (
    <div role="status">
      {told?.at === 'refused' && <ServerSaid answer={told.answer} refusals={refusals} numbers={WHEN_IT_IS_GONE} />}
      {told?.at === 'notDone' && <p className="field__error">{t('pageOutcome.notDone')}</p>}
      {told?.at === 'unknown' && <p className="field__error">{t('pageOutcome.unknown')}</p>}
    </div>
  )
}
