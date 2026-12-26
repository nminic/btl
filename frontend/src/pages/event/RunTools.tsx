import { SYMBOL } from '../../app/actionSymbol'
import { ActionLink } from '../../components/ActionButton'
import type { Result } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { isActiveMember } from '../../roles/activeMemberOrAdministration'
import { useSession } from '../../session/useSession'
import { ServerSaid } from '../account/ServerSaid'
import { DeleteSheet } from '../admin/DeleteSheet'
import { useMay } from '../admin/rights'
import { aCorrectionWaitsOn } from '../member/correctionWaits'
import { useMyResultSubmissions } from '../../data/useResource'
import { WHEN_A_RESULT_IS_WRITTEN } from '../member/resultWrites'
import { THE_LEAGUE_ENTERING } from './leagueResultWrites'
import { nameOf } from './RunnerFace'
import type { RunDeletion } from './runDeletion'
import { ENTERS_RESULTS } from './StartLanes'

const LOOK = 'button button--secondary button--compact'

/** Whether the reader checks results, which is also whether he enters, changes and deletes them for others from this page
 *  (PDL P9, 18.10.2026). */
export function useEntersForOthers(): boolean {
  return useMay()(ENTERS_RESULTS)
}

/**
 * THE PENCIL AND THE X OF ONE RUN: on every run for whoever checks results (PDL P9, 18.10.2026, „Na nivou reda
 * takmičara želim dva ekonomična dugmeta za edit (olovka) i brisanje (x)"), and on his own for a member (PDL P9,
 * 27.08.2026: he changes it through a correction a moderator decides, and deletes it himself). Nothing for anybody else.
 *
 * <p>His own only while his fee stands: the server takes a change and a deletion from nobody else
 * (`ResultWriteApi`, `activeMember`, asked first of both; no season of the run is asked), and the owner keeps a member
 * whose fee has lapsed to renewing and to his profile (PDL, 11.10.2026). The league's way does not ask his fee.
 *
 * Each goes the way that action already goes elsewhere on the portal: the league's through the form of the race and the
 * route of the race, the member's through his own form and his own route, and a member who checks results goes the
 * league's way on his own run too.
 */
export function RunTools({ result, slug, me, deletion }: {
  result: Result
  slug: string
  me: string | null
  deletion: RunDeletion
}) {
  const { locale, t } = useI18n()
  const league = useEntersForOthers()
  const { signedIn } = useSession()
  const own = isActiveMember(signedIn) && me !== null && result.memberNumber === me

  if (!league && !own) {
    return null
  }

  const named = result.runner === null ? t('event.someMember') : nameOf(result.runner)
  const { refused } = deletion

  return (
    <div className="run-tools">
      {own && !league ? (
        <OwnPencil result={result.id} named={named} me={me} />
      ) : (
        <Pencil named={named} to={`/${locale}/kalendar/${slug}/rezultati?trka=${String(result.raceId)}&rezultat=${String(result.id)}`} />
      )}
      <DeleteSheet
        name={named}
        asks={t('results.deleteAsk')}
        look={LOOK}
        onDelete={() => deletion.remove(result, league)}
        onKeep={deletion.forget}
      />
      {refused !== null && refused.id === result.id && (
        <ServerSaid answer={refused.answer} refusals={league ? THE_LEAGUE_ENTERING : WHEN_A_RESULT_IS_WRITTEN} />
      )}
    </div>
  )
}

/** While a correction of the run waits for a moderator there is no way to send a second one (PDL, 11.10.2026: „Pred
 *  moderatorom je najviše jedna ispravka po rezultatu"), and until that is known none is offered. */
function OwnPencil({ result, named, me }: { result: number; named: string; me: string }) {
  const { locale } = useI18n()
  const sent = useMyResultSubmissions(me)

  return sent.status === 'ready' && !aCorrectionWaitsOn(sent.data, result) ? (
    <Pencil named={named} to={`/${locale}/rezultat/novi?ispravka=${String(result)}`} />
  ) : null
}

function Pencil({ named, to }: { named: string; to: string }) {
  const { t } = useI18n()

  return (
    <ActionLink
      symbol={SYMBOL.pencil}
      word={t('leagueResults.edit')}
      className={LOOK}
      name={t('leagueResults.editNamed', { name: named })}
      to={to}
    />
  )
}
