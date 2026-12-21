import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { SYMBOL, type ActionSymbol } from '../../app/actionSymbol'
import { useFilterParams } from '../../app/useFilterParams'
import { unnumberedDataPath } from '../../app/routes'
import { ActionSymbolIcon, SearchIcon } from '../../app/icons'
import { useTip } from '../../components/ActionButton'
import { useToday } from '../../clock/useClock'
import { FilterRow } from '../../components/FilterRow'
import { Resource } from '../../components/Resource'
import { Toast } from '../../components/Toast'
import { useToast } from '../../components/useToast'
import { Datum, TwoLinesCell, TwoLinesRow, TwoLinesTable } from '../../components/TwoLines'
import { clearResourceCache } from '../../data/client'
import { categoryCodeFor, categoryLabel } from '../../data/categories'
import { countryName } from '../../data/countryName'
import { FIRST_SEASON } from '../../data/season'
import {
  ROSTER_TASKS,
  type MembershipBasis,
  type MembershipDue,
  type RosterLetterKind,
  type RosterPaid,
  type RosterRow,
  type RosterTask,
  type RosterTaskKind,
} from '../../data/types'
import { dataOr, failed, useFrozenSeasons, useRoster } from '../../data/useResource'
import { formatMoment, formatNumericDate, money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import {
  rememberedRosterAddress,
  rememberedRosterChoice,
  rememberedRosterTerm,
  rememberRosterAddress,
  rememberRosterChoice,
  rememberRosterTerm,
} from '../../session/theRosterChoiceOfTheReader'
import { askTheServer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { THE_DATA } from '../profile/whoReadsTheData'
import { WHEN_CORRECTING_A_MEMBER } from '../profile/memberData'
import { actsOn, basisWordOf } from './memberMembership'
import { useMay } from './rights'
import {
  addressWithChoice,
  categoryIn,
  choiceInAddress,
  choiceOf,
  columnsFor,
  countsOf,
  daysBetween,
  heldIn,
  inTheOrderOfAction,
  inTheOrderOfAll,
  leftIn,
  letterIsDue,
  matches,
  phoneShown,
  seasonsOffered,
  standingIn,
  unconfirmed,
  tableColumns,
  dueOf,
  pairedPaymentsOf,
  type Operational,
  type PairedPayment,
  type RosterColumn,
} from './rosterList'
import {
  addressWithFilters,
  addressWithSort,
  chosenCount,
  columnOf,
  DETAILS_OF,
  filtersIn,
  inTheOrderOf,
  meetsFilters,
  nextSortOf,
  NO_FILTERS,
  screenParamsOf,
  SEASON_PARAM,
  seasonIn,
  sortIn,
  type Filters,
  type Sort,
} from './rosterFilters'
import { RosterBalanceHistoryWindow, RosterReferralsWindow } from './RosterBookWindows'
import { RosterChoiceRow, RosterFiltersButton } from './RosterPanel'
import {
  RosterActivation,
  RosterCredit,
  RosterDeactivate,
  RosterDeleteHeld,
  RosterDeleteProfile,
  RosterDeleteRegistration,
  RosterGrant,
  RosterLetterWindow,
  RosterModeration,
  RosterReactivate,
  RosterSeasons,
  RosterStatement,
  RosterToTheExemption,
} from './RosterWindows'
import { type StatementLine } from './statement'
import { dropWhatActiveMoves } from './whatActiveMoves'
import '../member/Member.css'
import './Roster.css'

/** Which right settles which kind of the work list (`RosterApi.Rights`), so a chip is drawn only to a reader
 *  the server serves its tasks to. */
const RIGHT_OF: Record<RosterTaskKind, string> = {
  payment: 'queue:payments',
  bio: 'queue:profiles',
  photo: 'queue:profiles',
  unconfirmed: 'entity:members',
  reminder: 'entity:members',
}

/** Every window a row can open, one at a time. */
type Opened =
  | {
      act: 'activate'
      row: RosterRow
      due: MembershipDue
      task?: RosterTask & { payer?: string }
      /** Opened from the window of a statement, which it goes back to. */
      fromStatement?: boolean
    }
  | { act: 'statement' }
  | { act: 'credit'; row: RosterRow; line: StatementLine }
  | { act: 'deleteHeld'; row: RosterRow; payments: PairedPayment[] }
  | { act: 'cancel'; row: RosterRow & { memberNumber: string }; season: number; basis: MembershipBasis }
  | { act: 'grant' | 'toTheExemption'; row: RosterRow & { memberNumber: string }; season: number }
  | { act: 'seasons'; row: RosterRow & { memberNumber: string } }
  | { act: 'reactivate'; row: RosterRow & { memberNumber: string }; season: number; standing: RosterPaid }
  | { act: 'moderate'; row: RosterRow & { memberNumber: string } }
  | { act: 'delete'; row: RosterRow }
  | { act: 'deleteProfile'; row: RosterRow & { memberNumber: string } }
  | { act: 'letter'; row: RosterRow; kind: RosterLetterKind }
  | { act: 'referrals'; row: RosterRow; season: number }
  | { act: 'history'; row: RosterRow }

function numbered(row: RosterRow): (RosterRow & { memberNumber: string }) | null {
  return row.memberNumber === undefined ? null : { ...row, memberNumber: row.memberNumber }
}

/**
 * THE SCREEN „TAKMIČARI” OF THE ADMINISTRATION, PHASE 1 OF FIVE (owner, 19.12.2026, PDL „Ekran „Takmičari” u
 * administraciji”; the plan of phases he approved: „Nova ruta jednog reda po takmičaru (polja, filteri, brojači
 * i sortiranje po pravu), tabela od osam kolona i kartice, „Svi takmičari” i „Zahteva akciju” sa pet vrsta,
 * pretraga i sezona; postojeće radnje iz novih prozora preko postojećih ruta.”).
 *
 * <p><b>Phase 2</b> (owner, 19.12.2026): the four reasons of a deactivation and the payment that stays, „Sve
 * sezone” with the history, the reactivation on the payment of a season left, the window of moderation over the
 * table, no reminder drawn or counted until phase 4, and the membership the members' and the payments' alike.
 *
 * <p><b>Phase 4</b> (owner, 19.12.2026 to 21.12.2026): the column Akcije in place of Komunikacija, its three places (a
 * letter, the reset, the deletion), the window before every letter with its last sending, the reminder in the work list,
 * the age of an unconfirmed registration in the second line of „Datum prijave”, and the sort by Akcije.
 *
 * <p>Only the superadmin reaches it until every phase is done (`needs.ts`), and the old screens Članovi, Uplate
 * and Trkački profil stay as they are. The columns are drawn by the reader's rights and the server serves only
 * what they open (`RosterApi`), so the screen is already right for a moderator on the day it opens to one.
 */
export function Roster() {
  const { t } = useI18n()
  const may = useMay()
  const today = useToday()
  const [revision, setRevision] = useState(0)
  const state = useRoster(revision)
  const frozenRead = useFrozenSeasons()
  const frozen = failed(frozenRead) ? null : dataOr(frozenRead, []).map((one) => one.season)
  /* THE CHOICE OF THE FILTERS STANDS IN THE ADDRESS (`prikaz`, `vrsta`), not in the browser: it survives a refresh
     and the button Back, and the page keeps nothing in a browser for it. It is written over the entry the reader
     stands on, so a choice is not a step back. Where the address says nothing, the one the reader made earlier in
     this visit is read (`session/theRosterChoiceOfTheReader.ts`), and what the address says is written into it:
     „Izbor se pamti dok se ne promeni” (owner, PDL). */
  const [address, setParams] = useFilterParams()
  /* SINCE PHASE 5a THE WHOLE CHOICE IS KEPT, the season, the panel and the sort with it (owner, 19.12.2026, „Pamti se”;
     the draft of phase 5: „panel, redosled, pretraga i sezona ostaju posle prozora, posle povratka sa stranice
     takmičara i posle dugmeta Nazad”): where the address says nothing of the screen, the words it said last are read,
     and every choice is written over them, so a return through the menu finds the panel as it was left. */
  const own = screenParamsOf(address)
  const params = own.size > 0 ? address : new URLSearchParams(rememberedRosterAddress() ?? '')
  const paramsText = own.toString()
  const { operational: chosen, kinds } = choiceOf(params, rememberedRosterChoice())

  useEffect(() => {
    const said = new URLSearchParams(paramsText)
    const choice = choiceInAddress(said)

    if (said.size > 0) {
      rememberRosterAddress(paramsText)
    }

    if (choice.operational !== null) {
      rememberRosterChoice({ operational: choice.operational, kinds: choice.kinds })
    }
  }, [paramsText])
  /* THE WORDS SEARCHED FOR ARE KEPT AS LONG AS THE REST, BUT NEVER IN THE ADDRESS: „je to često ime nekoga ko još nije
     član, a adresa se pri osvežavanju šalje serveru i ostaje u njegovom zapisu” (the draft; ADL, 07.11.2026). */
  const [term, setTerm] = useState(rememberedRosterTerm)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [said, setSaid] = useToast()
  const outstanding = useRef(false)

  const rights = {
    members: may('entity:members'),
    payments: may('queue:payments'),
    profiles: may('queue:profiles'),
  }
  const columns = columnsFor(rights)
  const head = (column: RosterColumn) => t(`rosterScreen.columns.${column}`)
  /* THE KINDS DRAWN, the reminder among them since phase 4 (owner, 19.12.2026, „Vrsta „Podsetnici” se ne prikazuje do
     faze 4”), each to the reader whose right settles it; a payment to the members as well (owner, 19.12.2026,
     „Članstvo i uplate menja svako ko ima pravo nad Članovima ili pravo nad Uplatama”). */
  const ownKinds = ROSTER_TASKS.filter((kind) => may(RIGHT_OF[kind]) || (kind === 'payment' && rights.members))
  /* THE SORT STANDS IN THE ADDRESS, as the filters do (owner, 21.12.2026, (f): „izbor stoji u adresi”), by any detail of
     any column drawn since phase 5a (owner, 21.12.2026, P2). */
  const sortSaid = sortIn(params)
  const sort: Sort | null = sortSaid !== null && columns.includes(columnOf(sortSaid.detail)) ? sortSaid : null
  const filters = filtersIn(params)
  /* AN EMPTY CHOICE IS KEPT AS A CHOICE, the same as a full one: written over the memory before the address moves, so the
     last filter taken off, „Poništi filtere” and the third press on a heading leave the screen as it stands and not as it
     was when the menu was last entered (the address says nothing then, and the memory would answer with what was taken off). */
  const write = (next: URLSearchParams) => {
    rememberRosterAddress(screenParamsOf(next).toString())
    setParams(next, { replace: true })
  }
  const onFilters = (next: Filters) => write(addressWithFilters(params, next))
  const onSort = (next: Sort | null) => write(addressWithSort(params, next))

  /** After an action has gone through: the list is read again, and so is everything an active flag moves. */
  function settled(words: ReactNode) {
    setOpened(null)
    dropWhatActiveMoves()
    clearResourceCache('roster')
    clearResourceCache('verification')
    setRevision((was) => was + 1)
    setSaid(words)
  }

  /** An action that asks nothing first (the wish for Viber), through one guard. */
  function atOnce(request: () => Promise<Parameters<typeof settled>[0] | { refused: ReactNode }>) {
    if (outstanding.current) {
      return
    }

    outstanding.current = true

    void request()
      .then((words) => {
        if (typeof words === 'object' && words !== null && 'refused' in words) {
          setSaid(words.refused)

          return
        }

        settled(words)
      })
      .finally(() => {
        outstanding.current = false
      })
  }

  function viber(row: RosterRow, wants: boolean) {
    atOnce(async () => {
      const at =
        row.memberNumber === undefined
          ? `/api/members/unnumbered/${row.competitorId}/data`
          : `/api/members/${row.memberNumber}/data`
      const answer = await askTheServer(at, { viberCommunity: wants }, 'PUT')

      if (answer.got !== 'done') {
        return { refused: <ServerSaid answer={answer} refusals={WHEN_CORRECTING_A_MEMBER} announce={false} /> }
      }

      return t(wants ? 'rosterScreen.viberOn' : 'rosterScreen.viberOff', { name: `${row.firstName} ${row.lastName}` })
    })
  }

  function theWindow(roster: { seasonOnSale: number; competitors: RosterRow[] }): ReactNode {
    if (opened === null) {
      return null
    }

    const close = () => setOpened(null)
    /* Back to the window of a statement after a decision it opened, with the list read again. */
    const back = (words: ReactNode) => {
      settled(words)
      setOpened({ act: 'statement' })
    }

    switch (opened.act) {
      case 'activate':
        /* OPENED FROM A ROW, its line is his, and „Odveži stavku” stands; opened from the window of a statement through
           „Potvrdi” or „Ispravi”, the line is not necessarily his, so it does not, and both ways lead back there. */
        return (
          <RosterActivation
            due={opened.due}
            season={roster.seasonOnSale}
            line={opened.task}
            onDone={() => (opened.fromStatement === true ? back(t('admin.paymentRecorded')) : settled(t('admin.paymentRecorded')))}
            onClose={opened.fromStatement === true ? () => setOpened({ act: 'statement' }) : close}
            onUnbound={opened.fromStatement === true ? undefined : () => settled(t('rosterScreen.unbound'))}
          />
        )
      case 'statement':
        return (
          <RosterStatement
            rows={roster.competitors}
            onDecide={(line, competitorId) => {
              /* THE WINDOW OF THE DECISION: an exempt man's payment goes whole onto his balance (owner, 20.12.2026), any
                 other's is the activation of the season on sale with the line written in. A man who is not on the list
                 (the history of races) is nobody a payment can be booked to, and nothing opens. */
              const row = roster.competitors.find((one) => one.competitorId === competitorId)
              const due = row === undefined ? null : dueOf(row)

              if (row !== undefined && heldIn(row, roster.seasonOnSale)?.basis === 'feeExempt') {
                setOpened({ act: 'credit', row, line })
              } else if (row !== undefined && due !== null) {
                setOpened({
                  act: 'activate',
                  row,
                  due,
                  task: { kind: 'payment', since: line.dated, line: line.id, amount: line.amount, season: line.season, payer: line.payer },
                  fromStatement: true,
                })
              }
            }}
            onClose={(changed) => (changed ? settled(null) : close())}
          />
        )
      case 'credit':
        return (
          <RosterCredit
            row={opened.row}
            line={opened.line}
            season={roster.seasonOnSale}
            onDone={() => back(t('rosterScreen.credited'))}
            onClose={() => setOpened({ act: 'statement' })}
          />
        )
      case 'deleteHeld':
        /* „Pregledaj uplatu” opens the window of a statement, where the paired line stands with „Potvrdi”, „Ispravi” and
           „Nije članarina”; „Odveži stavku” stands on the row's own „Potvrdi uplatu”. */
        return (
          <RosterDeleteHeld
            row={opened.row}
            payments={opened.payments}
            onReview={() => setOpened({ act: 'statement' })}
            onClose={close}
          />
        )
      case 'cancel':
        return (
          <RosterDeactivate
            memberNumber={opened.row.memberNumber}
            whose={`${opened.row.firstName} ${opened.row.lastName}`}
            season={opened.season}
            basis={opened.basis}
            onDone={() => settled(t('rosterScreen.deactivated'))}
            onClose={close}
          />
        )
      case 'reactivate':
        return (
          <RosterReactivate
            row={opened.row}
            season={opened.season}
            standing={opened.standing}
            onDone={() => settled(t('rosterScreen.reactivated'))}
            onClose={close}
          />
        )
      case 'moderate':
        /* The list is read again on the way out: what the window decided moves the work list. */
        return <RosterModeration row={opened.row} onClose={() => settled(null)} />
      case 'grant':
        return (
          <RosterGrant
            row={opened.row}
            season={opened.season}
            onDone={() => settled(t('admin.exemptionGranted'))}
            onClose={close}
          />
        )
      case 'toTheExemption':
        return (
          <RosterToTheExemption
            row={opened.row}
            season={opened.season}
            onDone={() => settled(t('admin.basisChanged'))}
            onClose={close}
          />
        )
      case 'seasons':
        return (
          <RosterSeasons
            row={opened.row}
            seasonOnSale={roster.seasonOnSale}
            frozen={frozen}
            onAsk={(ask) => setOpened({ ...ask, row: opened.row })}
            onClose={close}
          />
        )
      case 'delete':
        return (
          <RosterDeleteRegistration
            row={opened.row}
            onDone={() => settled(t('admin.registrationGone'))}
            onClose={close}
          />
        )
      case 'deleteProfile':
        return (
          <RosterDeleteProfile row={opened.row} onDone={() => settled(t('admin.memberGone'))} onClose={close} />
        )
      case 'referrals':
        /* „PREPORUKE” AND, FROM IT, „ISTORIJA BALANSA” (phase 5b): two readings, nothing written, so nothing is read again
           on the way out. */
        return (
          <RosterReferralsWindow
            row={opened.row}
            season={opened.season}
            onHistory={opened.row.balanceHistory === true ? () => setOpened({ act: 'history', row: opened.row }) : null}
            onClose={close}
          />
        )
      case 'history':
        return <RosterBalanceHistoryWindow row={opened.row} onClose={close} />
      case 'letter':
        return (
          <RosterLetterWindow
            row={opened.row}
            kind={opened.kind}
            seasonOnSale={roster.seasonOnSale}
            today={today}
            onDone={(to) =>
              settled(
                /* THE INVITATION SAYS ITS OWN SENTENCE, the one of the screen Članovi (owner, 25.10.2026), and every other
                   letter where it went. */
                opened.kind === 'invitation'
                  ? to === null
                    ? t('admin.invitationSentSomewhere')
                    : t('admin.invitationSent', { email: to })
                  : to === null
                    ? t('rosterScreen.letterSentSomewhere')
                    : t('rosterScreen.letterSent', { email: to }),
              )
            }
            onClose={close}
          />
        )
    }
  }

  return (
    <div className="member roster">
      <h1 className="visually-hidden">{t('rosterScreen.title')}</h1>
      <Resource state={state}>
        {(roster) => {
          const offeredSeasons = seasonsOffered(FIRST_SEASON, roster.seasonOnSale)
          const shownSeason = seasonIn(params, offeredSeasons) ?? roster.seasonOnSale
          const shown = roster.competitors
          /* THE COUNTS ARE OVER THE WHOLE LIST, never over what the panel leaves: „Broj uz „Svi takmičari”, „Zahteva
             akciju”, uz vrste, uz stavku trake i u zaglavlju je ukupan i ne menja se sa filterom” (the draft; Master
             specification 2.3; owner, 30.07.2026, „pa se tri broja ne mogu razići”). */
          const counts = countsOf(shown)
          const operational: Operational = chosen ?? (counts.action > 0 ? 'action' : 'all')
          const inView =
            operational === 'action'
              ? inTheOrderOfAction(shown, new Set(ownKinds.filter((kind) => kinds.has(kind))))
              : inTheOrderOfAll(shown)
          const found = inView.filter((row) => matches(row, term) && meetsFilters(row, filters, shownSeason))
          /* A SORT CHOSEN TAKES THE PLACE OF THE ORDER OF THE VIEW, in the work list as well (the draft: „U „Zahteva akciju”
             izabran redosled zamenjuje redosled po vrsti zadatka”). */
          const rows = sort === null ? found : inTheOrderOf(found, sort, shownSeason, roster.seasonOnSale)
          const filtered = chosenCount(filters) > 0

          return (
            <>
              <FilterRow
                label={t('rosterScreen.filters')}
                operational={[
                  { key: 'all', label: t('rosterScreen.all'), count: counts.all },
                  { key: 'action', label: t('rosterScreen.action'), count: counts.action },
                ]}
                value={operational}
                onChange={(key: Operational) => setParams(addressWithChoice(params, key, kinds), { replace: true })}
                kinds={
                  operational === 'action'
                    ? ownKinds.map((kind) => ({
                        key: kind,
                        label: t(`rosterScreen.kind.${kind}`),
                        count: counts.kinds[kind],
                        on: kinds.has(kind),
                      }))
                    : undefined
                }
                kindsLabel={t('rosterScreen.kinds')}
                onKind={(kind: RosterTaskKind) => {
                  const now = new Set(kinds)

                  if (now.has(kind)) {
                    now.delete(kind)
                  } else {
                    now.add(kind)
                  }

                  setParams(addressWithChoice(params, operational, now), { replace: true })
                }}
              >
                <label className="roster__search">
                  <span className="visually-hidden">{t('rosterScreen.search')}</span>
                  <SearchIcon className="roster__search-icon" />
                  <input
                    type="search"
                    value={term}
                    placeholder={t('rosterScreen.search')}
                    onChange={(event) => {
                      setTerm(event.target.value)
                      rememberRosterTerm(event.target.value)
                    }}
                  />
                </label>
                <label className="roster__season">
                  <span>{t('rosterScreen.season')}</span>
                  <select
                    value={shownSeason}
                    onChange={(event) => {
                      const next = new URLSearchParams(params)

                      next.set(SEASON_PARAM, event.target.value)
                      write(next)
                    }}
                  >
                    {offeredSeasons.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </label>
                <RosterFiltersButton
                  rows={shown}
                  season={shownSeason}
                  operational={operational}
                  columns={columns}
                  filters={filters}
                  sort={sort}
                  shown={rows.length}
                  onFilters={onFilters}
                  onSort={onSort}
                />
                {rights.payments && (
                  <button
                    type="button"
                    className="button button--secondary roster__import"
                    onClick={() => setOpened({ act: 'statement' })}
                  >
                    {t('rosterScreen.importStatement')}
                  </button>
                )}
              </FilterRow>
              <RosterChoiceRow
                filters={filters}
                sort={sort}
                season={shownSeason}
                searched={term.trim() !== ''}
                shown={rows.length}
                total={inView.length}
                onFilters={onFilters}
                onSort={onSort}
              />
              {rows.length === 0 ? (
                filtered ? (
                  <p className="roster__empty">
                    {t('rosterScreen.panel.empty')}{' '}
                    <button type="button" className="roster__action" onClick={() => onFilters(NO_FILTERS)}>
                      {t('rosterScreen.panel.clear')}
                    </button>
                  </p>
                ) : (
                  <p className="roster__empty">{t(operational === 'action' ? 'rosterScreen.emptyAction' : 'rosterScreen.emptyAll')}</p>
                )
              ) : (
                <TwoLinesTable
                  label={t('rosterScreen.table')}
                  columns={tableColumns(columns).map((column) => {
                    /* THE HEAD SORTS BY THE FIRST DETAIL OF ITS COLUMN, and says by which detail the table stands when it
                       is its column's (owner, 21.12.2026, N3: „izabran redosled se vidi strelicom u zaglavlju i čipom
                       „Poređano: …”"). */
                    const here = sort !== null && columnOf(sort.detail) === column.key ? sort : null
                    const first = DETAILS_OF[column.key][0]

                    return {
                      ...column,
                      head: head(column.key),
                      sort: {
                        order: here?.order ?? 'none',
                        label: t(`rosterScreen.sort.by.${first}`),
                        tip:
                          here === null
                            ? t(`rosterScreen.sort.by.${first}`)
                            : t(`rosterScreen.sort.chip.${here.order}`, { detail: t(`rosterScreen.sort.detail.${here.detail}`) }),
                        onSort: () => onSort(nextSortOf(column.key, sort)),
                      },
                    }
                  })}
                >
                  {rows.map((row) => (
                    <RosterLine
                      key={row.competitorId}
                      row={row}
                      columns={columns}
                      head={head}
                      season={shownSeason}
                      seasonOnSale={roster.seasonOnSale}
                      today={today}
                      rights={rights}
                      frozen={frozen}
                      onOpen={setOpened}
                      onViber={viber}
                    />
                  ))}
                </TwoLinesTable>
              )}
              {theWindow(roster)}
            </>
          )
        }}
      </Resource>
      <Toast said={said} />
    </div>
  )
}

/** One row, in the columns the reader's rights draw. */
function RosterLine({
  row,
  columns,
  head,
  season,
  seasonOnSale,
  today,
  rights,
  frozen,
  onOpen,
  onViber,
}: {
  row: RosterRow
  columns: readonly RosterColumn[]
  head: (column: RosterColumn) => string
  season: number
  seasonOnSale: number
  today: string
  rights: { members: boolean; payments: boolean; profiles: boolean }
  frozen: readonly number[] | null
  onOpen: (opened: Opened) => void
  onViber: (row: RosterRow, wants: boolean) => void
}) {
  const { locale, t } = useI18n()
  const whose = `${row.firstName} ${row.lastName}`
  const hisNumber = numbered(row)
  const category = categoryIn(row, season)
  const categoryWords =
    category === undefined
      ? ''
      : categoryLabel(categoryCodeFor(row.gender, category.ageBand, category.beginner), t)
  const dataAt =
    row.memberNumber === undefined
      ? unnumberedDataPath(locale, row.competitorId)
      : `/${locale}/takmicar/${row.memberNumber}${THE_DATA}`
  const due = dueOf(row)
  /* THE LINES OF A STATEMENT PAIRED WITH HIM, by the season each was taken for: the one of the chosen season is
     „2027 · Potvrdi uplatu” in the first line of the column, the others go in the second, „Uplata 2028” or „Uplate
     (N)”, „svaka uplata u prikazu nosi svoju godinu” (owner, 20.12.2026, „Sezone”). */
  const payments = pairedPaymentsOf(row)
  const paymentHere = payments.find((task) => task.season === season)
  const paymentsElsewhere = payments.filter((task) => task.season !== season)

  function cell(column: RosterColumn): ReactNode {
    switch (column) {
      case 'who':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={
              <Link className="two-lines__datum roster__link" to={dataAt} title={whose}>
                {whose}
              </Link>
            }
            second={
              /* THE NUMBER AND THE CATEGORY, WHETHER OR NOT THE ADDRESS IS CONFIRMED. The owner, 19.12.2026, chosen
                 between the outcomes put to him, with the recommendation: „Član sa nepotvrđenom adresom e-pošte i
                 dalje pokazuje broj i kategoriju u koloni Takmičar („000013 · M 40-54”)”; „Nova potvrda maila” stands in
                 the column Akcije and the age in „Datum prijave” (owner, 20.12.2026). */
              <Datum whole={[row.memberNumber, categoryWords].filter(Boolean).join(' · ')}>
                {[row.memberNumber, categoryWords].filter(Boolean).join(' · ')}
              </Datum>
            }
          />
        )
      case 'registered':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={row.registeredOn === undefined ? <span aria-hidden="true">–</span> : formatNumericDate(row.registeredOn)}
            second={age()}
          />
        )
      case 'location':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={<Datum whole={row.city}>{row.city}</Datum>}
            second={
              row.country === undefined ? null : (
                <Datum whole={countryName(row.country)}>{countryName(row.country)}</Datum>
              )
            }
          />
        )
      case 'phone':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={
              row.phone === undefined ? (
                <span className="roster__none">
                  <span aria-hidden="true">–</span>
                  <span className="visually-hidden">{t('rosterScreen.noPhone')}</span>
                </span>
              ) : (
                <Datum whole={row.phone}>{phoneShown(row.phone, row.country)}</Datum>
              )
            }
            second={
              <label className="roster__box">
                <input
                  type="checkbox"
                  checked={row.viber === true}
                  disabled={row.phone === undefined}
                  aria-label={t('rosterScreen.viberOf', { name: whose })}
                  onChange={(event) => onViber(row, event.target.checked)}
                />
                <span aria-hidden="true">{t('admin.memberColumns.viber')}</span>
              </label>
            }
          />
        )
      case 'membership':
        return <TwoLinesCell key={column} head={head(column)} first={membership()} second={allSeasons()} />
      case 'referrals':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={referrals()}
            second={balance()}
          />
        )
      case 'profile':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={profile(row.bio, 'bio')}
            second={profile(row.photo, 'photo')}
          />
        )
      case 'actions':
        return <TwoLinesCell key={column} head={head(column)} first={actions()} />
    }
  }

  function membership(): ReactNode {
    const held = heldIn(row, season)
    const onSale = season === seasonOnSale
    /* „ČLANSTVO I UPLATE MENJA SVAKO KO IMA PRAVO NAD ČLANOVIMA ILI PRAVO NAD UPLATAMA” (owner, 19.12.2026; review of
       PR 930, S1): every act of this column is the members' and the payments' alike, and so are the routes. */
    const mayChange = rights.members || rights.payments
    /* THE ACTIVATION OF THE SEASON ON SALE goes through `POST /api/payments` and needs what the server answers
       about his money (`dueOf`). */
    const activation = onSale && mayChange ? due : null
    /* A SEASON LEFT ON A PAYMENT THAT STANDS is activated again on that payment and never paid twice (owner,
       19.12.2026, „Ponovno aktiviranje posle odustajanja koristi postojeću uplatu iste sezone kao osnov”). */
    const standing = standingIn(row, season)
    const left = leftIn(row, season)
    const actsHere = onSale || (frozen !== null && actsOn(seasonOnSale, season, frozen))
    /* WHICH WINDOW THE BOX OPENS, and whether it opens one: a held season is deactivated with a reason, a season
       left on a payment that stands is activated again on it, the season on sale is otherwise activated
       (`POST /api/payments`), and a season before it is granted an exemption where the freeze allows it. */
    const act: Opened | null =
      held !== undefined
        ? mayChange && hisNumber !== null && actsHere
          ? { act: 'cancel', row: hisNumber, season, basis: held.basis }
          : null
        : standing !== undefined && mayChange && hisNumber !== null && actsHere
          ? { act: 'reactivate', row: hisNumber, season, standing }
          : onSale
            ? activation === null
              ? null
              : { act: 'activate', row, due: activation }
            : mayChange && hisNumber !== null && frozen !== null && actsOn(seasonOnSale, season, frozen)
              ? { act: 'grant', row: hisNumber, season }
              : null
    /* AN INACTIVE SEASON SAYS WHY (the draft v3: „Stornirano”, „Odustao”, „Deaktiviran”), and the reason itself
       stands in „Sve sezone”. */
    const leftWords =
      left === null
        ? null
        : t(
            left === 'withdrawal' || left === 'other'
              ? `rosterScreen.left.${left}${row.gender}`
              : `rosterScreen.left.${left}`,
          )
    const words =
      held === undefined
        ? leftWords !== null
          ? leftWords
          : onSale && due !== null
            ? `${money(due.expected, locale)} ${due.currency}`
            : null
        : held.paid === undefined
          ? t(basisWordOf(held.basis, row.gender))
          : `${money(held.paid, locale)} ${held.paidCurrency}`

    return (
      <>
        <input
          type="checkbox"
          className="roster__check"
          checked={held !== undefined}
          disabled={act === null}
          aria-label={t('rosterScreen.membershipOf', { season, name: whose })}
          {...(act === null ? { readOnly: true } : { onChange: () => onOpen(act) })}
        />
        <span>{season}</span>
        {mayChange && due !== null && paymentHere !== undefined ? (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className="roster__action roster__action--attention"
              onClick={() => onOpen({ act: 'activate', row, due, task: paymentHere })}
            >
              {t('rosterScreen.confirmPayment')}
            </button>
          </>
        ) : (
          words !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className={held?.basis === 'feeExempt' ? 'roster__settled' : undefined}>{words}</span>
            </>
          )
        )}
      </>
    )
  }

  /* THE NUMBER AND THE BALANCE OPEN THEIR WINDOWS ONLY WHERE THE WINDOW HAS SOMETHING TO SHOW (the draft of phase 5,
     accepted 21.12.2026): „„0 preporuka” je običan tekst, a balans je veza čim knjiga ima bar jednu stavku”, so a balance
     of nought earned and spent opens its history and one that never moved does not. */
  function referrals(): ReactNode {
    if (row.referrals === undefined) {
      return null
    }

    const words = t('rosterScreen.referrals', { count: row.referrals })

    return row.referrals === 0 ? (
      words
    ) : (
      <button
        type="button"
        className="roster__action"
        aria-label={`${words}, ${t('rosterScreen.openReferralsOf', { name: whose })}`}
        onClick={() => onOpen({ act: 'referrals', row, season })}
      >
        {words}
      </button>
    )
  }

  function balance(): ReactNode {
    if (due === null) {
      return null
    }

    const words = `${money(due.balance, locale)} ${due.currency}`

    return row.balanceHistory !== true ? (
      words
    ) : (
      <button
        type="button"
        className="roster__action"
        aria-label={`${words}, ${t('rosterScreen.openHistoryOf', { name: whose })}`}
        onClick={() => onOpen({ act: 'history', row })}
      >
        {words}
      </button>
    )
  }

  function allSeasons(): ReactNode {
    const mayChange = rights.members || rights.payments
    const seasons =
      mayChange && hisNumber !== null ? (
        <button type="button" className="roster__action" onClick={() => onOpen({ act: 'seasons', row: hisNumber })}>
          {t('rosterScreen.allSeasons')}
        </button>
      ) : null
    /* ONE LINE OF ANOTHER SEASON IS „Uplata 2028”, opening his activation with it; MORE ARE „Uplate (N)”, opening the
       window of a statement, where each carries its year. */
    const elsewhere =
      !mayChange || due === null
        ? null
        : paymentsElsewhere.length > 1
          ? (
              <button type="button" className="roster__action roster__action--attention" onClick={() => onOpen({ act: 'statement' })}>
                {t('rosterScreen.paymentsOf', { count: paymentsElsewhere.length })}
              </button>
            )
          : paymentsElsewhere.map((one) => (
              <button
                key={one.line}
                type="button"
                className="roster__action roster__action--attention"
                onClick={() => onOpen({ act: 'activate', row, due, task: one })}
              >
                {t('rosterScreen.paymentOf', { season: one.season })}
              </button>
            ))
    const anyElsewhere = paymentsElsewhere.length > 0 && elsewhere !== null

    return seasons === null && !anyElsewhere ? null : (
      <>
        {seasons}
        {seasons !== null && anyElsewhere && <span aria-hidden="true"> · </span>}
        {elsewhere}
      </>
    )
  }

  function profile(state: RosterRow['bio'], what: 'bio' | 'photo'): ReactNode {
    /* A person with no member number has no bio and no photo, the routes being keyed by the number, so the
       column is empty for him and offers no „Dodaj” (owner's log, 19.12.2026, derived and told). */
    if (hisNumber === null || state === undefined) {
      return null
    }

    /* „ODOBRI” OPENS THE WINDOW OF MODERATION OVER THE TABLE, with this member's items (owner, 19.12.2026, phase 2),
       and no longer the old screen „Trkački profil”. */
    if (state === 'waiting') {
      return (
        <button
          type="button"
          className="roster__action roster__action--attention"
          onClick={() => onOpen({ act: 'moderate', row: hisNumber })}
        >
          {t(what === 'bio' ? 'rosterScreen.approveBio' : 'rosterScreen.approvePhoto')}
        </button>
      )
    }

    if (state === 'approved') {
      return (
        <Link className="roster__action" to={dataAt}>
          {t(what === 'bio' ? 'rosterScreen.bio' : 'rosterScreen.photo')}
        </Link>
      )
    }

    return rights.members ? (
      <Link className="roster__action roster__action--quiet" to={dataAt}>
        {t(what === 'bio' ? 'rosterScreen.addBio' : 'rosterScreen.addPhoto')}
      </Link>
    ) : null
  }

  /**
   * „NEPOTVRĐENA · 9 D.” IN THE SECOND LINE OF „DATUM PRIJAVE” (owner, 20.12.2026, chosen against the recommendation,
   * „Kod nepotvrđene prijave drugi podred kolone „Datum prijave” piše starost”), orange once his link ran out, and the
   * last sending of the link in the box over it („Vreme poslednjeg slanja je u oblačiću i u prozoru pre slanja”).
   */
  function age(): ReactNode {
    if (!unconfirmed(row) || row.registeredOn === undefined) {
      return null
    }

    const last = row.lastSent?.confirmation
    const words = t('rosterScreen.unconfirmedFor', { count: Math.max(daysBetween(row.registeredOn, today), 0) })

    return (
      <span className={row.tasks.some((task) => task.kind === 'unconfirmed') ? 'roster__attention' : undefined}>
        <Datum whole={last === undefined ? undefined : t('rosterScreen.lastSentAt', { moment: formatMoment(last.at) })}>
          {words}
        </Datum>
      </span>
    )
  }

  /**
   * THE COLUMN AKCIJE, ITS THREE PLACES IN THE SAME ORDER ON EVERY ROW (owner, 20.12.2026, „Akcije usvajam”; the plan:
   * „✉ pismo (podsetnik za uplatu, nova potvrda maila ili nova pozivnica), ↻ reset lozinke, × obriši prijavu ili
   * profil. Mesto bez komande ostaje prazno”). Which letter and whether the reset stand is the server's (`WhichLetter`);
   * every one opens its window before anything is sent.
   */
  function actions(): ReactNode {
    const letter = row.letter
    const letterAct =
      letter === undefined || (letter === 'invitation' && hisNumber === null) ? null : (
        <RosterIcon
          symbol={SYMBOL.envelope}
          word={t(`rosterScreen.letter.${letter}`)}
          whose={whose}
          look={letterIsDue(row) ? 'attention' : 'plain'}
          onClick={() => onOpen({ act: 'letter', row, kind: letter })}
        />
      )
    const resetAct =
      row.mayReset === true ? (
        <RosterIcon
          symbol={SYMBOL.again}
          word={t('rosterScreen.letter.newPassword')}
          whose={whose}
          look="plain"
          onClick={() => onOpen({ act: 'letter', row, kind: 'newPassword' })}
        />
      ) : null

    return (
      <span className="roster__acts">
        <span className="roster__act">{letterAct}</span>
        <span className="roster__act">{resetAct}</span>
        <span className="roster__act">{deletion()}</span>
      </span>
    )
  }

  /**
   * × „OBRIŠI PRIJAVU” FOR WHOEVER NEVER BECAME A MEMBER, confirmed or not (owner, 19.12.2026, „„Obriši prijavu” ostaje
   * za svakoga ko nikad nije postao član”; since 20.12.2026 in the column Akcije), only where the route would let it
   * through (`mayBeDeleted`), and dimmed while a paired payment holds it (owner, 20.12.2026, R2). „OBRIŠI PROFIL” for a
   * member with a number, through the deletion of the screen Članovi (the plan: „Kod člana sa brojem ista ikonica znači
   * „Obriši profil” i otvara svoj prozor, po postojećim pravilima brisanja i anonimizacije”).
   */
  function deletion(): ReactNode {
    if (hisNumber !== null) {
      return (
        <RosterIcon
          symbol={SYMBOL.cross}
          word={t('rosterScreen.deleteProfile')}
          whose={whose}
          look="danger"
          onClick={() => onOpen({ act: 'deleteProfile', row: hisNumber })}
        />
      )
    }

    if (row.aPaymentHoldsTheDeletion === true) {
      /* EVERY PAYMENT PAIRED WITH HIM is named in the window, so no one of them has to be chosen here. */
      return (
        <RosterIcon
          symbol={SYMBOL.cross}
          word={t('rosterScreen.deleteRegistration')}
          whose={whose}
          name={t('rosterScreen.deleteHeldOf', { name: whose })}
          look="held"
          onClick={() => onOpen({ act: 'deleteHeld', row, payments })}
        />
      )
    }

    return row.mayBeDeleted === true ? (
      <RosterIcon
        symbol={SYMBOL.cross}
        word={t('rosterScreen.deleteRegistration')}
        whose={whose}
        look="danger"
        onClick={() => onOpen({ act: 'delete', row })}
      />
    ) : null
  }

  return <TwoLinesRow attention={row.tasks.length > 0}>{columns.map((column) => cell(column))}</TwoLinesRow>
}

/**
 * ONE ACTION OF THE COLUMN AKCIJE: on a computer the symbol alone, with its words in the box and in the name a reader
 * hears; in a card the words beside it (owner, 20.12.2026: „Na računaru je akcija samo ikonica, a tekst je u oblačiću
 * (na prelaz mišem i na fokus) i u imenu za čitač ekrana; na telefonu, u kartici, akcija nosi tekst”), the shape of
 * `TeamTable`'s. Orange only for a letter that is due, red for a deletion, dimmed for a deletion a payment holds.
 */
function RosterIcon({
  symbol,
  word,
  whose,
  name,
  look,
  onClick,
}: {
  symbol: ActionSymbol
  word: string
  whose: string
  name?: string
  look: 'plain' | 'attention' | 'danger' | 'held'
  onClick: () => void
}) {
  const { t } = useI18n()
  const { held, tip } = useTip(word)

  return (
    <>
      <button
        type="button"
        className={`roster__icon roster__icon--${look}`}
        aria-label={name ?? t('rosterScreen.actionOf', { action: word, name: whose })}
        onClick={onClick}
        {...held}
      >
        <ActionSymbolIcon of={symbol} className="roster__symbol" />
        <span className="roster__icon-word" aria-hidden="true">
          {word}
        </span>
      </button>
      {tip}
    </>
  )
}
