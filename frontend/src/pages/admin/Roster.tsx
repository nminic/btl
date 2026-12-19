import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useFilterParams } from '../../app/useFilterParams'
import { unnumberedDataPath } from '../../app/routes'
import { SearchIcon } from '../../app/icons'
import { useToday } from '../../clock/useClock'
import { FilterRow } from '../../components/FilterRow'
import { Resource } from '../../components/Resource'
import { Datum, TwoLinesCell, TwoLinesRow, TwoLinesTable } from '../../components/TwoLines'
import { clearResourceCache } from '../../data/client'
import { categoryCodeFor, categoryLabel } from '../../data/categories'
import { countryName } from '../../data/countryName'
import { FIRST_SEASON } from '../../data/season'
import { ROSTER_TASKS, type MembershipBasis, type MembershipDue, type RosterRow, type RosterTaskKind } from '../../data/types'
import { dataOr, failed, useFrozenSeasons, useRoster } from '../../data/useResource'
import { formatNumericDate, money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { rememberedRosterChoice, rememberRosterChoice } from '../../session/theRosterChoiceOfTheReader'
import { askTheServer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { THE_DATA } from '../profile/whoReadsTheData'
import { WHEN_CORRECTING_A_MEMBER } from '../profile/memberData'
import { addressIn, invitationOnTheRow, WHEN_SENDING_AN_INVITATION } from './memberInvitation'
import { actsOn, basisWordOf } from './memberMembership'
import { QUEUE } from './queues'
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
  matches,
  phoneShown,
  seasonsOffered,
  unconfirmed,
  tableColumns,
  dueOf,
  type Operational,
  type RosterColumn,
} from './rosterList'
import {
  RosterActivation,
  RosterCancel,
  RosterDeleteRegistration,
  RosterGrant,
  RosterSeasons,
  RosterToTheExemption,
} from './RosterWindows'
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
  | { act: 'activate'; row: RosterRow; due: MembershipDue }
  | { act: 'cancel'; row: RosterRow & { memberNumber: string }; season: number; basis: MembershipBasis }
  | { act: 'grant' | 'toTheExemption'; row: RosterRow & { memberNumber: string }; season: number }
  | { act: 'seasons'; row: RosterRow & { memberNumber: string } }
  | { act: 'delete'; row: RosterRow }

function numbered(row: RosterRow): (RosterRow & { memberNumber: string }) | null {
  return row.memberNumber === undefined ? null : { ...row, memberNumber: row.memberNumber }
}

/**
 * THE SCREEN „TAKMIČARI” OF THE ADMINISTRATION, PHASE 1 OF FIVE (owner, 19.12.2026, PDL „Ekran „Takmičari” u
 * administraciji”; the plan of phases he approved: „Nova ruta jednog reda po takmičaru (polja, filteri, brojači
 * i sortiranje po pravu), tabela od osam kolona i kartice, „Svi takmičari” i „Zahteva akciju” sa pet vrsta,
 * pretraga i sezona; postojeće radnje iz novih prozora preko postojećih ruta.”).
 *
 * <p>Only the superadmin reaches it until every phase is done (`needs.ts`), and the old screens Članovi, Uplate
 * and Trkački profil stay as they are. The columns are drawn by the reader's rights and the server serves only
 * what they open (`RosterApi`), so the screen is already right for a moderator on the day it opens to one.
 */
export function Roster() {
  const { locale, t } = useI18n()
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
  const [params, setParams] = useFilterParams()
  const paramsText = params.toString()
  const { operational: chosen, kinds } = choiceOf(params, rememberedRosterChoice())

  useEffect(() => {
    const said = choiceInAddress(new URLSearchParams(paramsText))

    if (said.operational !== null) {
      rememberRosterChoice({ operational: said.operational, kinds: said.kinds })
    }
  }, [paramsText])
  const [term, setTerm] = useState('')
  const [season, setSeason] = useState<number | null>(null)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [said, setSaid] = useState<ReactNode>(null)
  const outstanding = useRef(false)

  const rights = {
    members: may('entity:members'),
    payments: may('queue:payments'),
    profiles: may('queue:profiles'),
  }
  const columns = columnsFor(rights)
  const head = (column: RosterColumn) => t(`rosterScreen.columns.${column}`)
  const ownKinds = ROSTER_TASKS.filter((kind) => may(RIGHT_OF[kind]))

  /** After an action has gone through: the list is read again, and so is everything an active flag moves. */
  function settled(words: ReactNode) {
    setOpened(null)
    dropWhatActiveMoves()
    clearResourceCache('roster')
    clearResourceCache('verification')
    setRevision((was) => was + 1)
    setSaid(words)
  }

  /** An action that asks nothing first (a new invitation, the wish for Viber), through one guard. */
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

  function invite(row: RosterRow & { memberNumber: string }) {
    atOnce(async () => {
      const answer = await askTheServer(invitationOnTheRow(row.memberNumber), {}, 'POST')

      if (answer.got !== 'done') {
        return { refused: <ServerSaid answer={answer} refusals={WHEN_SENDING_AN_INVITATION} /> }
      }

      const to = addressIn(answer.body)

      return to === null ? t('admin.invitationSentSomewhere') : t('admin.invitationSent', { email: to })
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
        return { refused: <ServerSaid answer={answer} refusals={WHEN_CORRECTING_A_MEMBER} /> }
      }

      return t(wants ? 'rosterScreen.viberOn' : 'rosterScreen.viberOff', { name: `${row.firstName} ${row.lastName}` })
    })
  }

  function theWindow(roster: { seasonOnSale: number }): ReactNode {
    if (opened === null) {
      return null
    }

    const close = () => setOpened(null)

    switch (opened.act) {
      case 'activate':
        return (
          <RosterActivation
            due={opened.due}
            season={roster.seasonOnSale}
            line={opened.row.tasks.find((task) => task.kind === 'payment')}
            onDone={() => settled(t('admin.paymentRecorded'))}
            onClose={close}
          />
        )
      case 'cancel':
        return (
          <RosterCancel
            row={opened.row}
            season={opened.season}
            basis={opened.basis}
            onDone={() => settled(t('admin.membershipCancelled'))}
            onClose={close}
          />
        )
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
    }
  }

  return (
    <div className="member roster">
      <h1 className="visually-hidden">{t('rosterScreen.title')}</h1>
      <Resource state={state}>
        {(roster) => {
          const shownSeason = season ?? roster.seasonOnSale
          const counts = countsOf(roster.competitors)
          const operational: Operational = chosen ?? (counts.action > 0 ? 'action' : 'all')
          const found = roster.competitors.filter((row) => matches(row, term))
          const rows =
            operational === 'action'
              ? inTheOrderOfAction(found, new Set(ownKinds.filter((kind) => kinds.has(kind))))
              : inTheOrderOfAll(found)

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
                    onChange={(event) => setTerm(event.target.value)}
                  />
                </label>
                <label className="roster__season">
                  <span>{t('rosterScreen.season')}</span>
                  <select value={shownSeason} onChange={(event) => setSeason(Number(event.target.value))}>
                    {seasonsOffered(FIRST_SEASON, roster.seasonOnSale).map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </label>
                {rights.payments && (
                  <Link className="button button--secondary roster__import" to={`/${locale}/${QUEUE.payments.path}`}>
                    {t('rosterScreen.importStatement')}
                  </Link>
                )}
              </FilterRow>
              <p role="status" className="roster__said">
                {said}
              </p>
              {rows.length === 0 ? (
                <p className="roster__empty">{t(operational === 'action' ? 'rosterScreen.emptyAction' : 'rosterScreen.emptyAll')}</p>
              ) : (
                <TwoLinesTable
                  label={t('rosterScreen.table')}
                  columns={tableColumns(columns).map((column) => ({ ...column, head: head(column.key) }))}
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
                      onInvite={invite}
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
  onInvite,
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
  onInvite: (row: RosterRow & { memberNumber: string }) => void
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
  const kinds = new Set(row.tasks.map((task) => task.kind))
  const due = dueOf(row)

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
              /* THE PLACE OF „NOVA POTVRDA MAILA” stays empty for a registration that has not confirmed its
                 address: the action is phase 4, and „u fazi 1 te radnje se crtaju samo ako ruta već postoji,
                 inače se ne crtaju, a mesto u podredu ostaje” (the coordinator's brief). */
              unconfirmed(row) ? null : (
                <Datum whole={[row.memberNumber, categoryWords].filter(Boolean).join(' · ')}>
                  {[row.memberNumber, categoryWords].filter(Boolean).join(' · ')}
                </Datum>
              )
            }
          />
        )
      case 'registered':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={row.registeredOn === undefined ? <span aria-hidden="true">–</span> : formatNumericDate(row.registeredOn)}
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
            first={row.referrals === undefined ? null : t('rosterScreen.referrals', { count: row.referrals })}
            second={due === null ? null : `${money(due.balance, locale)} ${due.currency}`}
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
      case 'communication':
        return (
          <TwoLinesCell key={column} head={head(column)} first={communicationFirst()} second={communicationSecond()} />
        )
    }
  }

  function membership(): ReactNode {
    const held = heldIn(row, season)
    const onSale = season === seasonOnSale
    /* THE ACTIVATION OF THE SEASON ON SALE goes through `POST /api/payments`, the route of the payments, and needs
       what the server answers about his money (`dueOf`). */
    const activation = onSale && rights.payments ? due : null
    /* WHICH WINDOW THE BOX OPENS, and whether it opens one: a held season is cancelled (the members), the
       season on sale is activated (the payments, `POST /api/payments`), and a season before it is granted an
       exemption (the members) where the freeze allows it. */
    const act: Opened | null =
      held !== undefined
        ? rights.members && hisNumber !== null && (onSale || (frozen !== null && actsOn(seasonOnSale, season, frozen)))
          ? { act: 'cancel', row: hisNumber, season, basis: held.basis }
          : null
        : onSale
          ? activation === null
            ? null
            : { act: 'activate', row, due: activation }
          : rights.members && hisNumber !== null && frozen !== null && actsOn(seasonOnSale, season, frozen)
            ? { act: 'grant', row: hisNumber, season }
            : null
    const words =
      held === undefined
        ? onSale && due !== null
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
        {activation !== null && kinds.has('payment') ? (
          <>
            <span aria-hidden="true">·</span>
            <button type="button" className="roster__action roster__action--attention" onClick={() => onOpen({ act: 'activate', row, due: activation })}>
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

  function allSeasons(): ReactNode {
    return rights.members && hisNumber !== null ? (
      <button type="button" className="roster__action" onClick={() => onOpen({ act: 'seasons', row: hisNumber })}>
        {t('rosterScreen.allSeasons')}
      </button>
    ) : null
  }

  function profile(state: RosterRow['bio'], what: 'bio' | 'photo'): ReactNode {
    /* A person with no member number has no bio and no photo, the routes being keyed by the number, so the
       column is empty for him and offers no „Dodaj” (owner's log, 19.12.2026, derived and told). */
    if (hisNumber === null || state === undefined) {
      return null
    }

    if (state === 'waiting') {
      return (
        <Link className="roster__action roster__action--attention" to={`/${locale}/${QUEUE.profiles.path}`}>
          {t(what === 'bio' ? 'rosterScreen.approveBio' : 'rosterScreen.approvePhoto')}
        </Link>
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

  function communicationFirst(): ReactNode {
    if (unconfirmed(row) && row.registeredOn !== undefined) {
      return (
        <span className="roster__attention">
          {t('rosterScreen.unconfirmedFor', { count: Math.max(daysBetween(row.registeredOn, today), 0) })}
        </span>
      )
    }

    /* „RESET LOZINKE” IS PHASE 4, and the place stays; a member the administration entered and who has no
       password yet is offered a new invitation in its place (owner, 19.12.2026, „Postojeće funkcije ... ostaju
       ... nova pozivnica u koloni Komunikacija umesto „Reset lozinke” dok član nema lozinku”). */
    return row.invitation === 'due' && hisNumber !== null ? (
      <button type="button" className="roster__action" onClick={() => onInvite(hisNumber)}>
        {t('rosterScreen.sendInvitation')}
      </button>
    ) : null
  }

  function communicationSecond(): ReactNode {
    /* „Obriši prijavu” for a registration that has not confirmed its address stands in the table (owner,
       19.12.2026: „za nepotvrđenu prijavu ostaje u tabeli”), and only where the route would let it through
       (`mayBeDeleted`). „Podsetnik za uplatu” is phase 4, and its place stays. */
    return unconfirmed(row) && row.mayBeDeleted === true ? (
      <button type="button" className="roster__action roster__action--danger" onClick={() => onOpen({ act: 'delete', row })}>
        {t('rosterScreen.deleteRegistration')}
      </button>
    ) : null
  }

  return <TwoLinesRow attention={row.tasks.length > 0}>{columns.map((column) => cell(column))}</TwoLinesRow>
}
