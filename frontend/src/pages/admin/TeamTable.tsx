import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SYMBOL, type ActionSymbol } from '../../app/actionSymbol'
import { ActionSymbolIcon, SearchIcon } from '../../app/icons'
import { useFilterParams } from '../../app/useFilterParams'
import { useTip } from '../../components/ActionButton'
import { FilterRow } from '../../components/FilterRow'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { Toast } from '../../components/Toast'
import { Datum, TwoLinesCell, TwoLinesRow, TwoLinesTable } from '../../components/TwoLines'
import { useToast } from '../../components/useToast'
import { useToday } from '../../clock/useClock'
import { clearResourceCache } from '../../data/client'
import { countryName } from '../../data/countryName'
import { seasonATeamIsEnteredFor } from '../../data/season'
import type { Competitor, LeadingGround, PendingItem, Team } from '../../data/types'
import { combineResources, useCompetitors, useHowManyTimesDropped, useTeams } from '../../data/useResource'
import type { FieldError, FieldOption, FormValues } from '../../forms/types'
import { formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { rememberedTeamTableChoice, rememberTeamTableChoice } from '../../session/theTeamTableChoiceOfTheReader'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { EntityEditor, type Saving } from './EntityEditor'
import { recordsOf, TEAMS, type Overlay } from './entityForms'
import { GroupReviewOfTeams } from './GroupReviewOfTeams'
import { nonEmpty, type NonEmpty } from './groupReviewRules'
import { scopeOfTeams, tasksInView, waitingOutside, type ScopeOfTeams, type TeamReviewTask } from './groupReviewTeams'
import { NowAndAsked } from './NowAndAsked'
import { PendingQueue } from './PendingQueue'
import { usePending, waitingIn } from './pending'
import { QUEUE } from './queues'
import { addressesIn, nameError } from './teamProposal'
import { TeamLogoModeration } from './TeamLogoModeration'
import { useTheFocusAfterTheReview } from './useTheFocusAfterTheReview'
import { useTheLettersOfAQueue } from './useTheLettersOfAQueue'
import { TeamMembers } from './TeamMembers'
import {
  addressWithChoice,
  choiceInAddress,
  countsOf,
  inTheOrderOfAction,
  inTheOrderOfAll,
  linesOf,
  matches,
  kindOf,
  nameOfMember,
  organizerOf,
  tableColumns,
  TEAM_TASKS,
  type Operational,
  type TeamColumn,
  type TeamLine,
  type TeamTask,
  type TeamTaskKind,
} from './teamTableList'
import { theTeamAsWritten, WHEN_DELETING_A_TEAM, WHEN_THE_ADMINISTRATION_WRITES_A_TEAM, whereTheTeamGoes } from './teamWrites'
import '../member/Member.css'
import './TeamTable.css'

/** Nothing of a team is held beside the server's answer (the old screen's `NOTHING`, `AdminTeams.tsx`). */
const NOTHING: Overlay = { edits: {}, creations: {}, deletions: {} }

/** Every window a row can open, one at a time. */
type Opened =
  | { act: 'data'; team: Team | null }
  | { act: 'members'; team: Team }
  | { act: 'logo'; team: Team }
  | { act: 'delete'; team: Team; members: number }
  | { act: 'moderate'; item: string; order: readonly string[]; before: string | null }

/**
 * THE SCREEN „TIMOVI” OF THE ADMINISTRATION, PHASE 1 (owner, 19.12.2026 and 20.12.2026, „Timovi: konačan plan
 * administrativnog ekrana”, runda 4): „Tabela od šest kolona (pet sa podacima i Akcije) sa dva podreda i kartica,
 * „Svi timovi” i „Zahteva akciju” sa tri vrste, pretraga, prozori Podaci tima, Članovi tima i Logo tima preko
 * postojećih pravila, prozori moderacije za predlog, izmenu i logo sa svim današnjim radnjama, prečicama i
 * proverama. Vidi ga samo superadmin; stari ekrani rade dalje.”
 *
 * <p>Every write goes through the route the old screens already call, and every window is the old screens' own
 * component over the table: the form of a team (`EntityEditor`), its members (`TeamMembers`), its logo
 * (`TeamLogoModeration`) and the card of the queue of teams (`PendingQueue`, one item), so the rules, the keys and
 * the checks are one code with „Timovi” and „Novi timovi”, which stay as they are.
 *
 * <p><b>THE SENTENCE OF AN OUTCOME</b> is said in the bubble at the foot of the screen, as on „Takmičari” (owner, 28.12.2026,
 * „Poruke o ishodu na strani Timovi u administraciji”: under a table longer than the screen it was out of sight), and `say`
 * is the one door it is said through. What the server refuses stays in the window or on the card it is about.
 */
export function TeamTable() {
  const { t } = useI18n()
  const today = useToday()
  const { decisions } = useSession()
  const state = combineResources(
    useTeams(useHowManyTimesDropped('teams')),
    useCompetitors(useHowManyTimesDropped('competitors')),
    usePending(useHowManyTimesDropped('verification')),
  )
  const [params, setParams] = useFilterParams()
  const paramsText = params.toString()
  const said = choiceInAddress(params)
  const remembered = rememberedTeamTableChoice()
  const own = said.operational === null ? remembered : said
  const kinds: ReadonlySet<TeamTaskKind> = own?.kinds ?? new Set(TEAM_TASKS)
  const [term, setTerm] = useState('')
  const [opened, setOpened] = useState<Opened | null>(null)
  const [outcome, say] = useToast()
  /** The view the screen first opened on, so the rule of opening holds only at the first entry (the plan). */
  const [firstView, setFirstView] = useState<Operational | null>(null)

  const ready = state.status === 'ready' ? state.data : null
  /* The key of a team just deleted, until the list read again no longer holds it. */
  const [deleted, setDeleted] = useState<number | null>(null)
  const lines = ready === null ? [] : linesOf(ready[0], ready[1], waitingIn(ready[2], decisions, 'teams'))
  const counts = countsOf(lines)
  const waitingIds = lines.flatMap((line) => line.tasks.map((task) => task.item.id))

  /* THE RULE OF OPENING, ONCE: „Ekran se otvara na „Zahteva akciju” kad nešto čeka, inače na „Svi timovi”” and „važi
     samo pri prvom ulasku na ekran” (the plan), so the last request settled leaves „Zahteva akciju” chosen. */
  useEffect(() => {
    if (ready !== null && firstView === null) {
      setFirstView(counts.action > 0 ? 'action' : 'all')
    }
  }, [ready, firstView, counts.action])

  /* Read in the render too, so the first drawing is already the view the rule opens on and nothing flashes. */
  const opening: Operational | null = firstView ?? (ready === null ? null : counts.action > 0 ? 'action' : 'all')
  const operational: Operational = own?.operational ?? opening ?? 'all'

  /* THE GROUP REVIEW („Odobri sve”, the plan `grupni-pregled-plan-v1.html`): what „Zahteva akciju” shows at this moment, the kinds
     chosen and the search, frozen when the window opens. The button is drawn only where something of it may go into a group. */
  const [group, setGroup] = useState<{
    scope: { fit: NonEmpty<TeamReviewTask>; barred: ScopeOfTeams['barred'] }
    ids: ReadonlySet<string>
    outside: readonly TeamTask[]
  } | null>(null)
  const inAction = ready === null || operational !== 'action' ? [] : tasksInView(lines, ready[1], term, kinds)
  const scopeNow: ScopeOfTeams = ready === null ? { fit: [], barred: [] } : scopeOfTeams(inAction, ready[0], ready[1])
  const fitNow = scopeNow.fit
  const theReviewClosed = useTheFocusAfterTheReview(!nonEmpty(fitNow), t('teamTable.views'))
  /* What came into the work list while the window stood, of the kinds and the search it was opened with (the plan, §1). */
  const arrived = group === null ? 0 : inAction.filter((task) => !group.ids.has(task.item.id)).length

  useEffect(() => {
    const now = choiceInAddress(new URLSearchParams(paramsText))

    if (now.operational !== null) {
      rememberTeamTableChoice({ operational: now.operational, kinds: now.kinds })
    }
  }, [paramsText])

  /* THE ROW GOES WITH ITS TEAM, AND THE FOCUS GOES WITH THE ROW to the `body`: the window had put it back on the button
     it was opened with, which stands until the list is read again. It is put on the view in force, as after a group
     review whose button is gone (WCAG 2.2, 2.4.3). A focus the reader has moved since is left where it is. */
  const views = t('teamTable.views')

  useEffect(() => {
    if (deleted === null || ready === null || ready[0].some((one) => one.id === deleted)) {
      return
    }

    setDeleted(null)

    if (document.activeElement === document.body) {
      const group = [...document.querySelectorAll('[role="group"]')].find((one) => one.getAttribute('aria-label') === views)

      group?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
    }
  }, [deleted, ready, views])

  /* A LIST THAT WAS ON THE SCREEN AND THEN CANNOT BE READ AGAIN, as after a member is taken out, takes the table and its
     window with it, and the focus to the `body`: it is put on „Pokušaj ponovo” (WCAG 2.2, 2.4.3; review of PR 1008, Z2).
     A screen that could not be read in the first place took nothing from anybody, and moves no focus. */
  const screen = useRef<HTMLDivElement>(null)
  const wasRead = useRef(false)

  useEffect(() => {
    if (state.status === 'ready') {
      wasRead.current = true
    } else if (state.status === 'error' && wasRead.current && document.activeElement === document.body) {
      screen.current?.querySelector<HTMLElement>('.unreadable button')?.focus()
    }
  }, [state.status])

  /* A TEAM THAT GOES WITH ITS LAST MEMBER TAKES THE WINDOW „ČLANOVI TIMA” WITH IT, and ends as a deletion does: said in
     the same words, and the focus, which the window can only hand back to a row that went too, on the view in force
     (review of PR 938, N-k2-1). The team last written from that window is asked about too, because the window may be put
     away before the list without the team arrives (review of PR 1004, N2). */
  const [written, setWritten] = useState<number | null>(null)
  const emptied =
    [opened?.act === 'members' ? opened.team.id : null, written].find(
      (id) => id !== null && ready !== null && !ready[0].some((one) => one.id === id),
    ) ?? null

  useEffect(() => {
    if (emptied !== null) {
      setOpened((now) => (now?.act === 'members' && now.team.id === emptied ? null : now))
      setWritten(null)
      setDeleted(emptied)
      say(t('admin.teamGone'))
    }
  }, [emptied, say, t])

  /* AFTER A DECISION THE WINDOW GOES ON TO THE NEXT ITEM OF THE WORK LIST (the plan: „Posle odluke prozor sam prelazi
     na sledeću stavku radne liste”), chosen by its identity in the order the window was opened with, so a row that
     moved does not skip a task („Sledeća stavka se bira po stabilnom identifikatoru zadatka”). */
  const waitingKey = waitingIds.join(',')
  /* WHAT THE SERVER SAID OF THE ITEM THE WINDOW STOOD ON goes on with the window, because the card that would have said it
     has gone: that an item was decided meanwhile by somebody else (review of PR 1130, S4). In the bubble
     of the next window, or where every outcome of this screen is said when there is no next. The two bubbles stand at one
     place, so what is said in the window takes away what stood in the bubble of the screen, as in one bubble (`Toast`). */
  const lastSaid = useRef<string | null>(null)

  useEffect(() => {
    if (opened?.act !== 'moderate' || ready === null || waitingKey.split(',').includes(opened.item)) {
      return
    }

    const still = new Set(waitingKey.split(','))
    const next = opened.order.slice(opened.order.indexOf(opened.item) + 1).find((id) => still.has(id))

    const before = lastSaid.current

    setOpened(next === undefined ? null : { ...opened, item: next, before })

    if (before !== null) {
      say(next === undefined ? before : null)
    }
  }, [opened, ready, say, waitingKey])

  /** Both resources a write of a team moves, read again: the team, and its members' `teamId`. */
  function readAgain() {
    clearResourceCache('teams')
    clearResourceCache('competitors')
  }

  function choose(next: Operational, chosen: ReadonlySet<TeamTaskKind>) {
    setParams(addressWithChoice(params, next, chosen), { replace: true })
  }

  /** The work list as it stands, oldest first, for the order a window of moderation goes on in. */
  function workOrder(): string[] {
    return inTheOrderOfAction(lines, new Set(TEAM_TASKS)).flatMap((line) =>
      [...line.tasks].sort((one, other) => one.item.date.localeCompare(other.item.date)).map((task) => task.item.id),
    )
  }

  /* A NEW ANSWER STARTS WITH NOTHING SAID: that an item had been decided by somebody else, said after the last one and still
     standing, read as the outcome of the next answer where that one is given within its four seconds (review of PR 1131, S1),
     and it would stand over the bubble of the window. Every answer of this screen about a
     waiting item is sent from one of the two windows that start here: of one item, and of the group review. */
  function moderate(task: TeamTask) {
    say(null)
    setOpened({ act: 'moderate', item: task.item.id, order: workOrder(), before: null })
  }

  function theWindow(teams: readonly Team[], competitors: readonly Competitor[], items: readonly PendingItem[]): ReactNode {
    if (opened === null) {
      return null
    }

    const close = () => setOpened(null)

    switch (opened.act) {
      case 'data':
        return (
          <TeamData
            team={opened.team}
            teams={teams}
            competitors={competitors}
            onSaved={() => {
              readAgain()
              close()
            }}
            onDelete={(team) => setOpened({ act: 'delete', team, members: competitors.filter((one) => one.teamId === team.id).length })}
            onClose={close}
          />
        )
      case 'members':
        /* THE TEAM AS THE LIST HOLDS IT NOW, read again after every write, never the one the window was opened with
           (review of PR 938, V1): who leads it and who would after him move with each member taken out, and the
           question before the next one names them by the same rule as the table (owner, R2: „Isti obračun važi u
           tabeli, prozorima …”). A team gone with its last member takes its window with it. */
        return teams
          .filter((one) => one.id === opened.team.id)
          .map((team) => (
            <Prompt
              key={team.id}
              title={t('teamTable.membersTitle', { team: team.name, count: competitors.filter((one) => one.teamId === team.id).length })}
              choices={[]}
              decline={t('teamTable.close')}
              onDecline={close}
            >
              <TeamMembers
                team={team}
                members={competitors.filter((one) => one.teamId === team.id)}
                free={competitors.filter((one) => one.teamId === null)}
                list={competitors}
                season={seasonATeamIsEnteredFor(today)}
                onWritten={() => {
                  setWritten(team.id)
                  readAgain()
                }}
                afterHim={(one) => afterHim(team, competitors, one, t)}
              />
            </Prompt>
          ))
      case 'logo':
        return (
          <Prompt title={t('teamTable.logoTitle', { team: opened.team.name })} choices={[]} decline={t('teamTable.close')} onDecline={() => { readAgain(); close() }}>
            <TeamLogoModeration team={opened.team} />
          </Prompt>
        )
      case 'delete':
        return (
          <DeleteTeam
            team={opened.team}
            members={opened.members}
            onDone={() => {
              setDeleted(opened.team.id)
              readAgain()
              close()
              say(t('admin.teamGone'))
            }}
            onClose={close}
          />
        )
      case 'moderate': {
        /* Drawn for the item opened while the list holds it: once a decision drops it the window goes on (above). */
        return items
          .filter((one) => one.id === opened.item)
          .map((item) => (
            <Moderation
              key={item.id}
              item={item}
              team={teams.find((one) => String(one.id) === item.subjectId)}
              lastSaid={lastSaid}
              saidBefore={opened.before}
              onClose={close}
            />
          ))
      }
    }
  }

  const head = (column: TeamColumn) => t(`teamTable.columns.${column}`)

  return (
    <div className="member team-table" ref={screen}>
      <h1 className="visually-hidden">{t('teamTable.title')}</h1>
      <Resource state={state}>
        {([teams, competitors, items]) => {
          const found = lines.filter((line) => matches(line, competitors, term))
          const chosen = new Set(TEAM_TASKS.filter((kind) => kinds.has(kind)))
          const rows = operational === 'action' ? inTheOrderOfAction(found, chosen) : inTheOrderOfAll(found)

          return (
            <>
              <FilterRow
                label={t('teamTable.views')}
                operational={[
                  { key: 'all', label: t('teamTable.all'), count: counts.all },
                  { key: 'action', label: t('teamTable.action'), count: counts.action },
                ]}
                value={operational}
                onChange={(key: Operational) => choose(key, kinds)}
                kinds={
                  operational === 'action'
                    ? TEAM_TASKS.map((kind) => ({
                        key: kind,
                        label: t(`teamTable.kind.${kind}`),
                        count: counts.kinds[kind],
                        on: kinds.has(kind),
                      }))
                    : undefined
                }
                kindsLabel={t('teamTable.kinds')}
                onKind={(kind: TeamTaskKind) => {
                  const now = new Set(kinds)

                  if (now.has(kind)) {
                    now.delete(kind)
                  } else {
                    now.add(kind)
                  }

                  choose(operational, now)
                }}
              >
                <label className="team-table__search">
                  <span className="visually-hidden">{t('teamTable.search')}</span>
                  <SearchIcon className="team-table__search-icon" />
                  <input type="search" value={term} placeholder={t('teamTable.search')} onChange={(event) => setTerm(event.target.value)} />
                </label>
                {nonEmpty(fitNow) && (
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() => {
                      const ids = new Set(inAction.map((task) => task.item.id))

                      say(null)
                      setGroup({
                        scope: { fit: fitNow, barred: scopeNow.barred },
                        ids,
                        outside: waitingOutside(
                          lines.flatMap((line) => line.tasks),
                          ids,
                        ),
                      })
                    }}
                  >
                    {t('groupReview.open')}
                  </button>
                )}
                <button type="button" className="button team-table__new" onClick={() => setOpened({ act: 'data', team: null })}>
                  {t('teamTable.newTeam')}
                </button>
              </FilterRow>
              {rows.length === 0 ? (
                <Empty
                  operational={operational}
                  term={term}
                  anyAction={counts.action > 0}
                  firstView={opening}
                  onClear={() => setTerm('')}
                />
              ) : (
                <TwoLinesTable
                  label={t('teamTable.table')}
                  columns={tableColumns().map((column) => ({ ...column, head: head(column.key) }))}
                >
                  {rows.map((line) => (
                    <TeamRow
                      key={line.key}
                      line={line}
                      competitors={competitors}
                      head={head}
                      onOpen={setOpened}
                      onModerate={moderate}
                    />
                  ))}
                </TwoLinesTable>
              )}
              {theWindow(teams, competitors, items)}
            </>
          )
        }}
      </Resource>
      {/* OUTSIDE OF THE THREE LISTS, which are read again after a sending: a list that could not be read then would take the window,
          and what became of each item in it, off the screen. Each item holds its team as it was at the opening, for a list that is not there. */}
      {group !== null && (
        <GroupReviewOfTeams
          scope={group.scope}
          arrived={arrived}
          teams={ready === null ? [] : ready[0]}
          outside={group.outside}
          onClose={() => {
            setGroup(null)
            theReviewClosed()
          }}
        />
      )}
      <Toast said={outcome} />
    </div>
  )
}

/** The words of an empty list, each for its own reason (the plan, „Stanja ekrana”). */
function Empty({
  operational,
  term,
  anyAction,
  firstView,
  onClear,
}: {
  operational: Operational
  term: string
  anyAction: boolean
  firstView: Operational | null
  onClear: () => void
}) {
  const { t } = useI18n()

  if (term.trim() !== '') {
    return (
      <p className="team-table__empty">
        {t('teamTable.noneFound', { term: term.trim() })}{' '}
        <button type="button" className="team-table__action" onClick={onClear}>
          {t('teamTable.clearSearch')}
        </button>
      </p>
    )
  }

  if (operational === 'all') {
    return <p className="team-table__empty">{t('teamTable.noTeams')}</p>
  }

  return (
    <p className="team-table__empty">
      {t(anyAction ? 'teamTable.noneOfTheKind' : firstView === 'action' ? 'teamTable.noMore' : 'teamTable.noAction')}
    </p>
  )
}

/** The words of a ground, in the second line of the column Organizator. */
function groundWord(ground: LeadingGround | 'proposes', t: ReturnType<typeof useI18n>['t']): string {
  return t(`teamTable.ground.${ground}`)
}

/**
 * WHAT BECOMES OF THE TEAM WHEN THIS MEMBER GOES, as the window that takes him out says it (owner, PDL 20.12.2026,
 * R2): who leads it after him, by the server's own answer (`leading.next…`), or that the team goes with its last
 * member. Nothing where the one going does not lead it.
 */
function afterHim(team: Team, competitors: readonly Competitor[], one: Competitor, t: ReturnType<typeof useI18n>['t']): string | null {
  if (competitors.filter((each) => each.teamId === team.id).length === 1) {
    return t('teamTable.lastMemberGoes', { team: team.name })
  }

  const leading = team.leading

  if (leading === undefined || leading === null || leading.memberNumber !== one.memberNumber) {
    return null
  }

  return leading.nextMemberNumber === null || leading.nextGround === null
    ? null
    : t('teamTable.nextLeads', {
        member: `${one.firstName} ${one.lastName}`,
        next: `${nameOfMember(competitors, leading.nextMemberNumber)} · ${leading.nextMemberNumber}`,
        ground: groundWord(leading.nextGround, t),
      })
}

/**
 * AN ACTION OF THE COLUMN „AKCIJE”: on a computer a symbol, with its words in the box and in the name a reader hears;
 * in a card, the words beside it (owner, 20.12.2026: „Na računaru je akcija samo ikonica, a tekst je u oblačiću i u
 * imenu za čitač ekrana; na telefonu, u kartici, akcija nosi tekst”).
 */
function IconAction({ symbol, word, name, onClick }: { symbol: ActionSymbol; word: string; name: string; onClick: () => void }) {
  const { held, tip } = useTip(word)

  return (
    <>
      <button type="button" className="team-table__icon" aria-label={name} onClick={onClick} {...held}>
        <ActionSymbolIcon of={symbol} className="team-table__symbol" />
        <span className="team-table__icon-word" aria-hidden="true">
          {word}
        </span>
      </button>
      {tip}
    </>
  )
}

/** The words of the action of each kind of waiting item, in the line of its row. */
const APPROVE: Record<TeamTaskKind, string> = {
  proposal: 'teamTable.approveProposal',
  edit: 'teamTable.approveEdit',
  logo: 'teamTable.approveLogo',
}

/** One row: a team, or a proposal of one (or an item whose team is gone, which is drawn the same way). */
function TeamRow({
  line,
  competitors,
  head,
  onOpen,
  onModerate,
}: {
  line: TeamLine
  competitors: readonly Competitor[]
  head: (column: TeamColumn) => string
  onOpen: (opened: Opened) => void
  onModerate: (task: TeamTask) => void
}) {
  const { t } = useI18n()
  const organizer = organizerOf(line, competitors)
  const town = line.sort === 'team' ? line.team.city : line.item.city
  const country = line.sort === 'team' ? line.team.country : line.item.country
  const edit = line.tasks.find((one) => one.kind === 'edit')
  const logo = line.tasks.find((one) => one.kind === 'logo')

  function waiting(one: TeamTask): ReactNode {
    return (
      <button type="button" className="team-table__action team-table__action--attention" onClick={() => onModerate(one)}>
        {t(APPROVE[one.kind])} · {formatNumericDate(one.item.date)}
      </button>
    )
  }

  /* THE COLUMN TIM: the name opens „Podaci tima”, and a proposal's name opens its own window (the plan, R2 13); the
     second line is what waits about it, or the first season it scores in. */
  function teamCell(): ReactNode {
    if (line.sort === 'proposal') {
      const own = { kind: kindOf(line.item), item: line.item }

      return (
        <TwoLinesCell
          head={head('team')}
          first={
            <button type="button" className="team-table__link two-lines__datum" onClick={() => onModerate(own)}>
              {line.item.subject}
            </button>
          }
          second={waiting(own)}
        />
      )
    }

    const team = line.team

    return (
      <TwoLinesCell
        head={head('team')}
        first={
          <button
            type="button"
            className="team-table__link two-lines__datum"
            title={t('teamTable.dataTip')}
            onClick={() => onOpen({ act: 'data', team })}
          >
            {team.name}
          </button>
        }
        second={
          edit !== undefined
            ? waiting(edit)
            : team.firstSeason === undefined
              ? null
              : t('teamTable.scoresFrom', { season: team.firstSeason })
        }
      />
    )
  }

  /* THE COLUMNS ČLANOVI, PROFIL AND AKCIJE: a proposal has no command of a real team (the plan), and its „Opis” opens
     its own window. */
  function teamOnly(column: 'members' | 'profile' | 'actions'): ReactNode {
    if (line.sort === 'proposal') {
      return column === 'profile' ? (
        <TwoLinesCell
          head={head(column)}
          first={
            <button
              type="button"
              className="team-table__action"
              onClick={() => onModerate({ kind: kindOf(line.item), item: line.item })}
            >
              {t('teamTable.bio')}
            </button>
          }
        />
      ) : (
        <TwoLinesCell head={head(column)} first={column === 'members' ? <span aria-hidden="true">–</span> : null} />
      )
    }

    const team = line.team
    const members = line.members.length

    switch (column) {
      case 'members':
        return (
          <TwoLinesCell
            head={head(column)}
            first={
              <button type="button" className="team-table__action" onClick={() => onOpen({ act: 'members', team })}>
                {t('teamTable.members', { count: members })}
              </button>
            }
            second={
              <button
                type="button"
                className="team-table__action team-table__action--quiet"
                onClick={() => onOpen({ act: 'members', team })}
              >
                {t('teamTable.addMember')}
              </button>
            }
          />
        )
      case 'profile':
        return (
          <TwoLinesCell
            head={head(column)}
            first={
              <button
                type="button"
                className={team.bio === '' ? 'team-table__action team-table__action--quiet' : 'team-table__action'}
                onClick={() => onOpen({ act: 'data', team })}
              >
                {t(team.bio === '' ? 'teamTable.addBio' : 'teamTable.bio')}
              </button>
            }
            second={
              logo !== undefined ? (
                <button
                  type="button"
                  className="team-table__action team-table__action--attention"
                  onClick={() => onModerate(logo)}
                >
                  {t('teamTable.approveLogo')}
                </button>
              ) : (
                <button
                  type="button"
                  className={team.logo === null ? 'team-table__action team-table__action--quiet' : 'team-table__action'}
                  onClick={() => onOpen({ act: 'logo', team })}
                >
                  {t(team.logo === null ? 'teamTable.addLogo' : 'teamTable.logo')}
                </button>
              )
            }
          />
        )
      case 'actions':
        return (
          <TwoLinesCell
            head={head(column)}
            first={
              <IconAction
                symbol={SYMBOL.cross}
                word={t('teamTable.delete')}
                name={t('teamTable.deleteNamed', { team: team.name })}
                onClick={() => onOpen({ act: 'delete', team, members })}
              />
            }
          />
        )
    }
  }

  return (
    <TwoLinesRow attention={line.tasks.length > 0}>
      {teamCell()}
      <TwoLinesCell
        head={head('place')}
        first={<Datum whole={town}>{town}</Datum>}
        second={country === '' ? null : <Datum whole={countryName(country)}>{countryName(country)}</Datum>}
      />
      <TwoLinesCell
        head={head('organizer')}
        first={organizer === null ? <span aria-hidden="true">–</span> : <Datum whole={organizer.name}>{organizer.name}</Datum>}
        second={organizer === null ? null : `${organizer.memberNumber} · ${groundWord(organizer.ground, t)}`}
      />
      {teamOnly('members')}
      {teamOnly('profile')}
      {teamOnly('actions')}
    </TwoLinesRow>
  )
}


/** One request out of a window at a time, and the refusal it met (the shape of `RosterWindows.useOneAtATime`). */
function useOneRequest() {
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)

  /* No second guard of its own: the window tells off every press while `working` stands (`components/Prompt.tsx`),
     the shape `TeamMembers.tsx` writes out for its „Da”. */
  async function send(request: () => Promise<Answer>, done: () => void) {
    setWorking(true)

    try {
      const answer = await request()

      if (answer.got === 'done') {
        setRefused(null)
        done()
      } else {
        setRefused(answer)
      }
    } finally {
      setWorking(false)
    }
  }

  return { working, refused, send }
}

/**
 * „OBRIŠI TIM?” (owner, 19.12.2026: „uvek pita „Obriši tim?””; 20.12.2026: the same window from the column Akcije),
 * over the route the old screen calls; out of the window of 21 November to 31 December the route refuses and the
 * window says the route's sentence (`WHEN_DELETING_A_TEAM`).
 */
function DeleteTeam({ team, members, onDone, onClose }: { team: Team; members: number; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const { working, refused, send } = useOneRequest()

  return (
    <Prompt
      title={t('teamTable.deleteAsk')}
      choices={[{ label: t('teamTable.deleteYes'), onChoose: () => void send(() => askTheServer(`/api/teams/${String(team.id)}`, {}, 'DELETE'), onDone) }]}
      decline={t('teamTable.cancel')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('teamTable.deleteWho', { team: team.name, count: members })}</p>
      <p>{t('teamTable.deleteSays', { team: team.name, count: members })}</p>
      <div role="status">{refused === null ? null : <ServerSaid answer={refused} refusals={WHEN_DELETING_A_TEAM} />}</div>
    </Prompt>
  )
}

/**
 * „PODACI TIMA” AND „NOVI TIM”: the administration's form of a team, the old screen's own (`EntityEditor` over
 * `admin-tim.form.json`), in a window. The town and the country change only here (owner, 19.12.2026). The organizer
 * is chosen among the team's members alone (the plan), and left as it is („po pravilu”) where nobody was chosen, so
 * a save of another field never turns the one who leads by the rule into one chosen by hand: the route keeps the
 * seat when it is sent nothing (`TeamAdministrationWriteApi`, `coalesce(?, admin_id)`).
 */
function TeamData({
  team,
  teams,
  competitors,
  onSaved,
  onDelete,
  onClose,
}: {
  team: Team | null
  teams: readonly Team[]
  competitors: readonly Competitor[]
  onSaved: () => void
  onDelete: (team: Team) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const today = useToday()
  const members = team === null ? competitors.filter((one) => one.teamId === null) : competitors.filter((one) => one.teamId === team.id)
  const record = team === null ? null : recordsOf(TEAMS, [team], NOTHING)[0]
  const seat = team?.organizerMemberNumber ?? ''
  const seatStands = members.some((one) => one.memberNumber === seat)
  const leading = team?.leading
  /* WHO THE FORM SHOWS: the seat while its member stands, otherwise whoever leads by the rule; and sent only when it
     was changed, so a save of another field never makes the one who leads by the rule the one chosen by hand. */
  const shown = seatStands ? seat : (leading?.memberNumber ?? '')
  const label = (one: Competitor) =>
    leading?.memberNumber === one.memberNumber
      ? `${one.firstName} ${one.lastName} · ${one.memberNumber} (${groundWord(leading.ground, t)})`
      : `${one.firstName} ${one.lastName} · ${one.memberNumber}`
  const options: FieldOption[] = members.map((one) => ({ value: one.memberNumber, labelKey: label(one) }))
  const others = teams.filter((one) => team === null || one.id !== team.id)

  async function save(values: FormValues): Promise<Saving> {
    const where = whereTheTeamGoes(team === null ? null : team.id)
    const chosen = String(values.organizerMemberNumber)
    const answer = await askTheServer(
      where.path,
      { ...theTeamAsWritten(values), organizerMemberNumber: !seatStands && chosen === shown ? '' : chosen },
      where.method,
    )

    if (answer.got !== 'done') {
      return { said: <ServerSaid answer={answer} refusals={WHEN_THE_ADMINISTRATION_WRITES_A_TEAM} params={{ season: seasonATeamIsEnteredFor(today) }} /> }
    }

    return { written: team === null ? '' : String(team.id) }
  }

  return (
    <Prompt title={team === null ? t('teamTable.newTeam') : t('teamTable.dataTitle', { team: team.name })} choices={[]} decline={t('teamTable.close')} onDecline={onClose}>
      <EntityEditor
        entity={TEAMS}
        editing={record === null || record === undefined ? { mode: 'new' } : { mode: 'one', record: { ...record, organizerMemberNumber: shown } }}
        options={{ organizerMemberNumber: options }}
        also={(values): Record<string, FieldError> => nameError(String(values.name), addressesIn([...others]))}
        save={save}
        /* The form says what it saved itself and offers „Nazad”; the window closes on it, and the lists are read
           again whether or not anything was written, which costs one request and answers both. */
        onDone={onSaved}
      />
      {team !== null && (
        <p className="team-table__danger-row">
          <button type="button" className="button button--secondary team-table__danger" onClick={() => onDelete(team)}>
            {t('teamTable.delete')}
          </button>
        </p>
      )}
    </Prompt>
  )
}

/**
 * THE WINDOW OF MODERATION OF ONE ITEM: the card of the queue of teams itself (`PendingQueue`, one item), so „Odobri”,
 * „Ispravi”, „Odbij uz razlog”, the circle of a logo, the keys O, V, I, S and the checks before approving are the old
 * screen's own (the plan: „sa svim današnjim radnjama, prečicama i proverama”). A change shows the team as it is now
 * beside what it asks („Sada” and „Traži”, all five fields, the country a row of its own, R2 09).
 */
function Moderation({
  item,
  team,
  lastSaid,
  saidBefore,
  onClose,
}: {
  item: PendingItem
  team: Team | undefined
  /** What was said of this item, and of the one the window stood on before it (`PendingQueue`). */
  lastSaid: { current: string | null }
  saidBefore: string | null
  onClose: () => void
}) {
  const { t } = useI18n()
  /* WHAT IS TYPED IN A CORRECTION AND NOT SENT is asked before the window closes (owner, 21.12.2026, PDL „ODLUKE 21.12.2026 … Timovi
     faza 3 (PR 946)", (a): „Ispravka otkucana u prozoru stavke koja nije poslata se pre zatvaranja prozora pita „Odbaciti
     ispravku?”, kao ostale forme portala; posle odbacivanja se gubi”). The card says whether it holds one (`unsent`), and the
     one question is the shape of the others on this screen: a sheet with a way of saying yes and a way of declining (`DeleteTeam`),
     drawn BESIDE this window and not instead of it, so the card, with the correction as it was typed, stays under it for „Nastavi”.
     A closing by any road asks (the cross, Escape): all of them reach `onDecline`. Nothing is kept after „Odbaci”: the window is
     gone, and a correction opened again starts from the member's own words (`openTheCorrection`). */
  const unsent = useRef(false)
  const letters = useTheLettersOfAQueue()
  const [asking, setAsking] = useState(false)
  const kind = item.kind === 'teamEdit' ? 'edit' : item.kind === 'teamLogo' ? 'logo' : 'proposal'
  const title = t(`teamTable.moderate.${kind}`, { team: kind === 'proposal' ? item.subject : (team?.name ?? item.subject) })

  return (
    <>
      <Prompt title={title} choices={[]} decline={t('teamTable.close')} onDecline={() => (unsent.current ? setAsking(true) : onClose())}>
        <p className="team-table__who">{t('teamTable.sentBy', { who: item.who, number: item.memberNumber, day: formatNumericDate(item.date) })}</p>
        {kind === 'edit' && team !== undefined && <NowAndAsked team={team} item={item} />}
        <div {...letters} className="team-moderation">
          <PendingQueue
            queue={QUEUE.teams}
            onlyItem={item.id}
            unsent={unsent}
            lastSaid={lastSaid}
            /* The proposal is named, because the sentence stands over the next one (owner, 28.12.2026). */
            decidedElsewhere={kind === 'proposal' ? t('verification.decidedProposalNamed', { name: item.subject }) : null}
            saidBefore={saidBefore}
          />
        </div>
      </Prompt>
      {asking && (
        <Prompt
          title={t('teamTable.discardAsk')}
          choices={[{ label: t('teamTable.discardYes'), onChoose: onClose }]}
          decline={t('teamTable.discardKeep')}
          onDecline={() => setAsking(false)}
        >
          <p>{t('teamTable.discardSays')}</p>
        </Prompt>
      )}
    </>
  )
}
