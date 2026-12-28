import { useId, type ComponentType } from 'react'
import { Link, type LinkProps } from 'react-router'
import { RosterLink } from './RosterLink'
import { useToday } from '../../../clock/useClock'
import { Resource } from '../../../components/Resource'
import { ROSTER_TASKS, type RosterTaskKind } from '../../../data/types'
import { combineResources, type ResourceState } from '../../../data/useResource'
import { formatDayMonth } from '../../../i18n/format'
import { useI18n } from '../../../i18n/useI18n'
import { EVENT_TASKS, type EventTaskKind } from '../eventWork'
import { daysBetween } from '../rosterList'
import { TEAM_TASKS, type TeamTaskKind } from '../teamTableList'
import { useEventTableWork } from '../useEventTableCount'
import { eventsAddress, rosterAddress, teamsAddress } from '../useQueueCounts'
import { useRosterWork } from '../useRosterCount'
import { useTeamTableWork } from '../useTeamTableCount'
import { worked, type WaitingWork } from '../waitingWork'
import { PanelCard } from './PanelCard'
import './WaitingBlock.css'

type Kind = RosterTaskKind | EventTaskKind | TeamTaskKind

/** The gender of the word a kind is said by, which „najstarija” and „najstariji” follow. */
const MASCULINE: readonly Kind[] = ['reminder', 'comment', 'proposal', 'logo']

/**
 * „ČEKA TVOJU ODLUKU”: what waits on the three screens that carry a number, by kind, with how long the oldest of each has
 * waited, every row a link to that screen with that kind chosen.
 *
 * <p>The numbers are the ones of the strip beside it, counted once for both (`waitingWork.ts`), and the number beside the
 * heading is the one of „Administracija” in the header: the three together. It is drawn when all three are known, and a
 * screen whose answer has not come says so in its own column while the other two stand.
 */
export function WaitingBlock() {
  const { t } = useI18n()
  const competitors = useRosterWork()
  const events = useEventTableWork()
  const teams = useTeamTableWork()
  const all = worked(combineResources(competitors, events, teams), (three) => three.reduce((sum, one) => sum + one.total, 0))

  return (
    <PanelCard
      wide
      title={t('panel.waiting.title')}
      beside={all.status === 'ready' && all.data > 0 ? <span className="panel-tally">{all.data}</span> : undefined}
    >
      <div className="panel-waiting">
        <Column
          as={RosterLink}
          title={t('rosterScreen.title')}
          state={competitors}
          every={rosterAddress('action', ROSTER_TASKS)}
          one={(kind) => rosterAddress('action', [kind])}
        />
        <Column
          title={t('eventTable.title')}
          state={events}
          every={eventsAddress(EVENT_TASKS)}
          one={(kind) => eventsAddress([kind])}
        />
        <Column
          title={t('teamTable.title')}
          state={teams}
          every={teamsAddress(TEAM_TASKS)}
          one={(kind) => teamsAddress([kind])}
        />
      </div>
    </PanelCard>
  )
}

function Column<K extends Kind>({
  as: To = Link,
  title,
  state,
  every,
  one,
}: {
  /** The link of the column: the one of „Takmičari” opens a list that shows the number it promised. */
  as?: ComponentType<Omit<LinkProps, 'onClick'>>
  title: string
  state: ResourceState<WaitingWork<K>>
  /** The screen with its whole work list. */
  every: string
  /** The screen with one kind of it chosen. */
  one: (kind: K) => string
}) {
  const { locale, t } = useI18n()
  const heading = useId()

  return (
    <section className="panel-waiting__column" aria-labelledby={heading}>
      <h3 className="panel-waiting__screen" id={heading}>
        <To to={`/${locale}/${every}`}>{title}</To>
      </h3>
      <Resource inline label={title} state={state}>
        {({ kinds }) =>
          kinds.length === 0 ? (
            <p className="panel-waiting__nothing">{t('panel.waiting.nothing')}</p>
          ) : (
            <ul className="panel-waiting__kinds">
              {kinds.map(({ kind, count, since }) => (
                <li className="panel-waiting__kind" key={kind}>
                  <To className="panel-waiting__link" to={`/${locale}/${one(kind)}`}>
                    <span className="panel-waiting__count">{count}</span>{' '}
                    <span className="panel-waiting__what">{t(`panel.waiting.${kind}`, { count })}</span>
                  </To>
                  <Since since={since} among={count === 1 ? 'only' : MASCULINE.includes(kind) ? 'masculine' : 'feminine'} />
                </li>
              ))}
            </ul>
          )
        }
      </Resource>
    </section>
  )
}

function Since({ since, among }: { since: string; among: 'only' | 'masculine' | 'feminine' }) {
  const { t } = useI18n()
  const days = daysBetween(since, useToday())

  return (
    <span className="panel-waiting__since">
      {days <= 0
        ? t(`panel.waiting.since.${among}.today`)
        : days === 1
          ? t(`panel.waiting.since.${among}.yesterday`)
          : t(`panel.waiting.since.${among}.day`, { day: formatDayMonth(since) })}
    </span>
  )
}
