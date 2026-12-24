import { Fragment, useState } from 'react'
import { CutPicture } from '../../components/CutPicture'
import { TeamMark } from '../../components/TeamMark'
import { clearResourceCache } from '../../data/client'
import { countryName } from '../../data/countryName'
import type { PendingItem, Team } from '../../data/types'
import { formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { GroupReviewWindow, type OfItsPicture } from './GroupReview'
import { approvedOf, saysItIsStale, type NonEmpty, type Sent } from './groupReviewRules'
import { approvalOfATeamTask, clashesOf, sentTwice, type ScopeOfTeams, type TeamReviewTask } from './groupReviewTeams'
import { NowAndAsked } from './NowAndAsked'
import { KEY } from './runDecision'
import { proposed } from './teamProposal'
import { TEAM_TASKS, type TeamTask } from './teamTableList'
import { photoPath } from './verificationWrites'

/**
 * THE GROUP REVIEW OF „TIMOVI” (the plan `grupni-pregled-plan-v1.html`, „Šta ulazi”): a proposal shows „naziv, mesto, država, opis,
 * link, podnosilac”, a change „„Sada” i „Traži”, istaknuto ono što se menja”, a logo „sadašnji i novi logo, u krugu”. The window is
 * the one of „Događaji” (`GroupReviewWindow`); what may go into it is `groupReviewTeams.ts`.
 *
 * <p>What a member ASKS FOR is frozen with the scope, since that is what is approved; what the team IS NOW is read off the list as
 * the screen holds it, as a correction of a result reads what is counted. The names an item is called by are the ones of the
 * opening, so an approved change of a name does not rename its line under „Ishod”.
 */
export function GroupReviewOfTeams({
  scope,
  arrived,
  teams,
  outside,
  onClose,
}: {
  scope: { fit: NonEmpty<TeamReviewTask>; barred: ScopeOfTeams['barred'] }
  /** What waited at the opening and is not of this review (`waitingOutside`). */
  outside: readonly TeamTask[]
  arrived: number
  /** The teams as the screen holds them now. */
  teams: readonly Team[]
  onClose: () => void
}) {
  const { t } = useI18n()
  const [then] = useState(teams)
  /* The proposals a member sent twice under one name, among everything that waited at the opening. */
  const [twice] = useState(() => sentTwice([...scope.fit, ...scope.barred.map((one) => one.task), ...outside]))
  const subjectOf = ({ kind, item }: { kind: string; item: PendingItem }): string => {
    if (kind !== 'proposal') {
      return then.find((one) => String(one.id) === item.subjectId)?.name ?? item.subject
    }

    /* Two such lines read the same, so each says the day it was sent, in the warning and in the outcome (owner,
       23.12.2026: „Grupni pregled Timova: kad isti član pošalje dva ista predloga, uz oba stoji dan slanja, u upozorenju i
       u ishodu."). */
    return twice.has(item.id)
      ? t('groupReview.subjectSent', { subject: item.subject, day: formatNumericDate(item.date) })
      : item.subject
  }

  return (
    <GroupReviewWindow
      scope={{ fit: scope.fit, barred: scope.barred.map(({ task, why }) => ({ task, why: t(why) })) }}
      arrived={arrived}
      onClose={onClose}
      screen={{
        title: t('teamTable.title'),
        close: t('teamTable.close'),
        kinds: TEAM_TASKS,
        kindName: (kind) => t(`teamTable.kind.${kind}`),
        subjectOf,
        sentBy: ({ item }) => t('teamTable.sentBy', { who: item.who, number: item.memberNumber, day: formatNumericDate(item.date) }),
        facts: (task, picture) => (
          <div className="group-review__facts">
            <Clashes task={task} fit={scope.fit} outside={outside} teams={teams} nameOf={subjectOf} />
            {task.kind === 'proposal' ? (
              <ProposalFacts item={task.item} />
            ) : task.kind === 'edit' ? (
              <NowAndAsked team={asItIsNow(task.team, teams)} item={task.item} />
            ) : (
              <LogoFacts task={task} team={asItIsNow(task.team, teams)} {...picture} />
            )}
          </div>
        ),
        approval: approvalOfATeamTask,
        forget: forgetOnTheTeams,
      }}
    />
  )
}

/** The team as the screen holds it now, or as it was at the opening where the list no longer has it. */
function asItIsNow(team: Team, teams: readonly Team[]): Team {
  return teams.find((one) => one.id === team.id) ?? team
}

/** What a sending moves on „Timovi”: the work list, and the teams and the members an approval changes. Read again as well where an
    answer says the list is stale, since a refusal here is about a team or a member that moved. */
function forgetOnTheTeams(sent: Sent<TeamReviewTask>): void {
  if (approvedOf(sent).length > 0 || saysItIsStale(sent)) {
    clearResourceCache('verification')
    clearResourceCache('teams')
    clearResourceCache('competitors')
  }
}

/** Which other items cannot pass together with this one (owner, 22.12.2026, (a) and (d)), a line for each ground: what stands
    in the review first, then what waits outside of it. */
function Clashes({
  task,
  fit,
  outside,
  teams,
  nameOf,
}: {
  task: TeamReviewTask
  fit: readonly TeamReviewTask[]
  outside: readonly TeamTask[]
  teams: readonly Team[]
  nameOf: (task: TeamTask) => string
}) {
  const { t } = useI18n()
  const named = (one: TeamTask) =>
    t('groupReview.itemName', { kind: t(`groupReview.kindOne.${one.kind}`), who: one.item.who, subject: nameOf(one) })

  return clashesOf(task, fit, outside, teams).map(({ on, others, first, outside: away }) => {
    const names = others.map(named).join('; ')
    const awayNames = away.map(named).join('; ')

    return (
      <p key={on} className="group-review__clash">
        {others.length > 0 &&
          `${on === 'member' ? t('groupReview.clash.member', { others: names }) : t('groupReview.clash.name', { others: names })} ${
            first === task ? t('groupReview.clash.thisFirst') : t('groupReview.clash.first', { name: named(first) })
          }`}
        {others.length > 0 && away.length > 0 && ' '}
        {away.length > 0 &&
          (on === 'member'
            ? t(away.length === 1 ? 'groupReview.clashOutside.memberOne' : 'groupReview.clashOutside.memberMore', { others: awayNames })
            : t(away.length === 1 ? 'groupReview.clashOutside.nameOne' : 'groupReview.clashOutside.nameMore', { others: awayNames }))}
      </p>
    )
  })
}

/** A proposal, whole, every field said even where the member left it empty. */
function ProposalFacts({ item }: { item: PendingItem }) {
  const { t } = useI18n()
  const asked = proposed(item)
  const fields = [
    { key: 'name', said: asked.name },
    { key: 'city', said: asked.city },
    { key: 'country', said: countryName(asked.country) },
    { key: 'bio', said: asked.bio },
    { key: 'link', said: asked.link },
  ]

  return (
    <dl className="event-work__facts group-review__proposal">
      {fields.map(({ key, said }) => (
        <Fragment key={key}>
          <dt>{t(`teamTable.field.${key}`)}</dt>
          <dd>{said === '' ? t('teamTable.nothing') : said}</dd>
        </Fragment>
      ))}
    </dl>
  )
}

/**
 * THE LOGO OF A TEAM NOW AND THE ONE ASKED FOR, each in its circle. The new one is what the approval waits for, so it alone reports
 * (`cardPicture.ts`) and it is drawn at once and not as it comes near: the items of the other groups stand unseen. The circle is of
 * one size before and after the picture arrives. S and a press open it whole, as a proof on „Događaji”.
 */
function LogoFacts({
  task,
  team,
  broken,
  onPicture,
}: { task: Extract<TeamReviewTask, { kind: 'logo' }>; team: Team } & OfItsPicture) {
  const { t } = useI18n()
  const { item, photoId } = task
  const address = photoPath(item.id, photoId)

  return (
    <>
      <p className="group-review__team">{team.name}</p>
      <dl className="group-review__logos">
        <div>
          <dt>{t('teamTable.now')}</dt>
          <dd>
            <TeamMark team={team} />
            <span className="visually-hidden">{t(team.logo === null ? 'teamTable.nothing' : 'verification.teamLogo')}</span>
          </dd>
        </div>
        <div>
          <dt>{t('teamTable.asked')}</dt>
          <dd>
            {broken ? (
              <span className="group-review__no-picture">{t('verification.pictureUnavailable')}</span>
            ) : (
              <a className="group-review__new-logo" href={address} target="_blank" rel="noopener" data-key={KEY.picture.toLowerCase()}>
                <CutPicture
                  key={photoId}
                  className="face-circle team-mark team-mark--logo"
                  original={address}
                  crop={item.crop}
                  small={null}
                  alt={t('groupReview.newLogo', { team: team.name })}
                  lazy={false}
                  onLoaded={() => onPicture(item.id, photoId, 'loaded')}
                  onFailed={() => onPicture(item.id, photoId, 'failed')}
                />
              </a>
            )}
          </dd>
        </div>
      </dl>
    </>
  )
}
