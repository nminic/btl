import { useState } from 'react'
import { PassportIcon } from '../../app/icons'
import type { Competitor } from '../../data/types'
import { useHisResults, useHisUnscoredResults } from '../../data/hisResults'
import { useI18n } from '../../i18n/useI18n'
import { isActiveMember } from '../../roles/activeMemberOrAdministration'
import { useSession } from '../../session/useSession'
import { PassportWindow } from './PassportWindow'
import './Passport.css'

/**
 * „TRKAČKI PASOŠ" ON HIS OWN PROFILE: the button that opens the picture of his passport, on both parts of the profile he sees.
 *
 * <p><b>Only where the server has a passport to draw</b>: on the page of the member the session names, whose fee stands and
 * whose profile is not hidden, and who has run at least one race, scored or not. The route answers 404 to everybody else, so a
 * button drawn for them would open on a refusal. The first three are the reading of the mark of his card
 * (`CompetitorProfile.tsx`, `CardMarkInTheAddress`), whose visibility the passport shares.
 */
export function Passport({ competitor }: { competitor: Competitor }) {
  const { memberNumber, signedIn } = useSession()

  return memberNumber === competitor.memberNumber && !competitor.profileHidden && isActiveMember(signedIn) ? (
    <OfAMember competitor={competitor} />
  ) : null
}

/** The button itself, once he has a run. Apart from the above so that nobody else's page asks for the runs. */
function OfAMember({ competitor }: { competitor: Competitor }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const scored = useHisResults(competitor.memberNumber)
  const unscored = useHisUnscoredResults(competitor.memberNumber)

  if (![scored, unscored].some((runs) => runs.status === 'ready' && runs.data.length > 0)) {
    return null
  }

  return (
    <>
      <button type="button" className="button passport-open" onClick={() => setOpen(true)}>
        <PassportIcon className="passport-open__symbol" />
        {t('passport.open')}
      </button>
      {open && <PassportWindow competitor={competitor} onClose={() => setOpen(false)} />}
    </>
  )
}
