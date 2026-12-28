import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { SYMBOL, type ActionSymbol } from '../../app/actionSymbol'
import { useFilterParams } from '../../app/useFilterParams'
import { unnumberedDataPath } from '../../app/routes'
import { ActionSymbolIcon, SearchIcon } from '../../app/icons'
import { useTip } from '../../components/ActionButton'
import { useToday } from '../../clock/useClock'
import { FilterRow } from '../../components/FilterRow'
import { Resource } from '../../components/Resource'
import { Unreadable } from '../../components/Unreadable'
import { Toast } from '../../components/Toast'
import { useToast } from '../../components/useToast'
import { Datum, TwoLinesCell, TwoLinesRow, TwoLinesTable } from '../../components/TwoLines'
import { categoryCodeFor, categoryLabel } from '../../data/categories'
import { countryName } from '../../data/countryName'
import { FIRST_SEASON } from '../../data/season'
import {
  ROSTER_TASKS,
  type Roster as ServedRoster,
  type RosterRow,
  type RosterTaskKind,
} from '../../data/types'
import { dataOr, failed, useFrozenSeasons, useHowManyTimesDropped, useRoster, useRosterNotes, type ResourceState } from '../../data/useResource'
import { formatMoment, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import {
  rememberedRosterAddress,
  rememberedRosterChoice,
  rememberedRosterTerm,
  rememberRosterAddress,
  rememberRosterChoice,
  rememberRosterTerm,
} from '../../session/theRosterChoiceOfTheReader'
import { useSession } from '../../session/useSession'
import { askTheServer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { THE_DATA } from '../profile/whoReadsTheData'
import { WHEN_CORRECTING_A_MEMBER } from '../profile/memberData'
import { GroupReviewOfCompetitors } from './GroupReviewOfCompetitors'
import { profilesInView, scopeOfProfiles, type ProfileReviewTask, type ScopeOfProfiles } from './groupReviewProfiles'
import { nonEmpty, type NonEmpty } from './groupReviewRules'
import { usePending, waitingIn } from './pending'
import {
  addressWithChoice,
  categoryIn,
  choiceInAddress,
  choiceOf,
  COLUMNS,
  countsOf,
  daysBetween,
  inTheOrderOfAction,
  inTheOrderOfAll,
  letterIsDue,
  matches,
  phoneShown,
  seasonsOffered,
  unconfirmed,
  tableColumns,
  type Operational,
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
import { RosterChoiceRow, RosterFiltersButton } from './RosterPanel'
import {
  afterARosterAction,
  deletionOf,
  GONE_WORDS,
  letterOf,
  numbered,
  RosterAllSeasons,
  RosterBalance,
  RosterMembership,
  RosterReferrals,
  RosterWindow,
  type Opened,
} from './RosterRowParts'
import { goneIn } from './rosterGone'
import { RosterShirtBoxes, RosterShirtHeads, RosterShirtSize } from './RosterShirtParts'
import { shirtIn, WHEN_GIVING_A_SHIRT, type ShirtChange } from './rosterShirts'
import { useRole } from '../../roles/useRole'
import { useTheFocusAfterTheReview } from './useTheFocusAfterTheReview'
import '../member/Member.css'
import './Roster.css'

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
 * <p>The old screens Članovi, Uplate and Trkački profil went in phase 5d and their addresses on 23.12.2026. It opens to the
 * superadmin and, since 26.12.2026, to a moderator who holds „Takmičari”, whole: every column and every act is his (`needs.ts`,
 * `rights.ts`).
 */
export function Roster() {
  const { t } = useI18n()
  const today = useToday()
  const [revision, setRevision] = useState(0)
  const { decisions } = useSession()
  const read = useRoster(revision)
  /* THE NOTES ARE THE ADMINISTRATOR'S ALONE (PDL P21, „interne beleške o članu vidljive samo administraciji”): a moderator is
     asked nothing, and his row has no place for them. A read that did not come marks nobody, and the window says it. */
  const administrator = useRole().role === 'superadmin'
  const notesRead = useRosterNotes(administrator)
  const notesOf = new Map(
    notesRead.status === 'ready' ? notesRead.data.competitors.map((one) => [one.competitorId, one.notes]) : [],
  )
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
  const arrived = useLocation().state

  /* „ČLAN JE OBRISAN.” FOR WHOEVER THE PAGE OF A COMPETITOR SENT BACK HERE AFTER A DELETION (owner, 21.12.2026, N6:
     „posle brisanja sa stranice ekran vodi nazad na spisak, uz oblačić”), and nothing for any other arrival. */
  useEffect(() => {
    const gone = goneIn(arrived)

    if (gone !== null) {
      setSaid(t(GONE_WORDS[gone]))
    }
  }, [arrived, setSaid, t])
  const outstanding = useRef(false)

  const head = (column: RosterColumn) => t(`rosterScreen.columns.${column}`)
  /* THE SORT STANDS IN THE ADDRESS, as the filters do (owner, 21.12.2026, (f): „izbor stoji u adresi”), by any detail of
     any column drawn since phase 5a (owner, 21.12.2026, P2). */
  const sort: Sort | null = sortIn(params)
  const filters = filtersIn(params)
  /* AN EMPTY CHOICE IS KEPT AS A CHOICE, the same as a full one: written over the memory before the address moves, so the
     last filter taken off, „Poništi filtere” and the third press on a heading leave the screen as it stands and not as it
     was when the menu was last entered (the address says nothing then, and the memory would answer with what was taken off). */
  const write = (next: URLSearchParams) => {
    rememberRosterAddress(screenParamsOf(next).toString())
    setParams(next, { replace: true })
  }
  const chosenKinds: ReadonlySet<RosterTaskKind> = new Set(ROSTER_TASKS.filter((kind) => kinds.has(kind)))

  /** The list as the choice of the reader leaves it: what is drawn, and what „Odobri sve” takes. */
  function viewOf(roster: ServedRoster) {
    const offeredSeasons = seasonsOffered(FIRST_SEASON, roster.seasonOnSale)
    const shownSeason = seasonIn(params, offeredSeasons) ?? roster.seasonOnSale
    const shown = roster.competitors
    /* THE COUNTS ARE OVER THE WHOLE LIST, never over what the panel leaves: „Broj uz „Svi takmičari”, „Zahteva
       akciju”, uz vrste, uz stavku trake i u zaglavlju je ukupan i ne menja se sa filterom” (the draft; Master
       specification 2.3; owner, 30.07.2026, „pa se tri broja ne mogu razići”). */
    const counts = countsOf(shown)
    const operational: Operational = chosen ?? (counts.action > 0 ? 'action' : 'all')
    const inView = operational === 'action' ? inTheOrderOfAction(shown, chosenKinds) : inTheOrderOfAll(shown)
    const found = inView.filter((row) => matches(row, term) && meetsFilters(row, filters, shownSeason))

    return { roster, offeredSeasons, shownSeason, shown, counts, operational, inView, found }
  }

  const state: ResourceState<ReturnType<typeof viewOf>> = read.status === 'ready' ? { status: 'ready', data: viewOf(read.data) } : read
  const view = state.status === 'ready' ? state.data : null
  const onFilters = (next: Filters) => write(addressWithFilters(params, next))
  const onSort = (next: Sort | null) => write(addressWithSort(params, next))

  /* THE GROUP REVIEW („Odobri sve”, the plan `grupni-pregled-plan-v1.html`): the biographies and the photographs „Zahteva akciju”
     shows at this moment, by the kinds, the search and the panel, frozen when the window opens. A queue that did not come draws no button and says so over the list, which stays, as a
     part that failed does on „Događaji”. */
  const profiles = usePending(useHowManyTimesDropped('verification'))
  const [group, setGroup] = useState<{
    scope: { fit: NonEmpty<ProfileReviewTask>; barred: ScopeOfProfiles['barred'] }
    ids: ReadonlySet<string>
  } | null>(null)
  const inAction =
    view === null || view.operational !== 'action'
      ? []
      : profilesInView(view.found, waitingIn(dataOr(profiles, []), decisions, 'profiles'), chosenKinds)
  const scopeNow = scopeOfProfiles(inAction)
  const fitNow = scopeNow.fit
  const theQueueCame = useTheFocusAfterTheReview(true, t('rosterScreen.filters'))
  const theReviewClosed = useTheFocusAfterTheReview(!nonEmpty(fitNow), t('rosterScreen.filters'))
  /* What came into the work list while the window stood, of the choice it was opened with (the plan, §1). */
  const arrivedMeanwhile = group === null ? 0 : inAction.filter((task) => !group.ids.has(task.item.id)).length

  /** The list, the queue and every number over them, read again. */
  function readTheListAgain() {
    afterARosterAction()
    setRevision((was) => was + 1)
  }

  /** After an action has gone through: the list is read again, and so is everything an active flag moves. */
  function settled(words: ReactNode) {
    setOpened(null)
    readTheListAgain()
    setSaid(words)
  }

  /** An action that asks nothing first (the wish for Viber, the shirt), through one guard. */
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

  /** The shirt of the chosen season, ordered, given or taken back (owner, 27.12.2026: „Evidencija majica moze”, and
   *  28.12.2026: „dva checkboxa”). */
  function shirt(row: RosterRow, season: number, change: ShirtChange) {
    /* The box „Naručena” of a shirt he has: said at once, and the server refuses the same (`theShirtIsGiven`). */
    if ('ordered' in change && !change.ordered && shirtIn(row, season)?.state === 'given') {
      setSaid(t('rosterScreen.shirt.refused.theShirtIsGiven'))

      return
    }

    atOnce(async () => {
      const answer = await askTheServer(`/api/roster/${row.competitorId}/shirt`, { season, ...change }, 'PUT')

      if (answer.got !== 'done') {
        return { refused: <ServerSaid answer={answer} refusals={WHEN_GIVING_A_SHIRT} announce={false} /> }
      }

      return t(`rosterScreen.shirt.said.${'ordered' in change ? (change.ordered ? 'ordered' : 'notOrdered') : change.given ? 'given' : 'notGiven'}`, {
        season,
        name: `${row.firstName} ${row.lastName}`,
      })
    })
  }

  function theWindow(roster: { seasonOnSale: number; competitors: RosterRow[] }): ReactNode {
    return opened === null ? null : (
      <RosterWindow
        opened={opened}
        roster={roster}
        frozen={frozen}
        today={today}
        onOpen={setOpened}
        onClose={() => setOpened(null)}
        onSettled={settled}
        onChanged={readTheListAgain}
        onGone={(gone) => settled(gone === null ? null : t(GONE_WORDS[gone]))}
      />
    )
  }

  return (
    <div className="member roster">
      <h1 className="visually-hidden">{t('rosterScreen.title')}</h1>
      <Resource state={state}>
        {({ roster, offeredSeasons, shownSeason, shown, counts, operational, inView, found }) => {
          /* A SORT CHOSEN TAKES THE PLACE OF THE ORDER OF THE VIEW, in the work list as well (the draft: „U „Zahteva akciju”
             izabran redosled zamenjuje redosled po vrsti zadatka”). */
          const rows = sort === null ? found : inTheOrderOf(found, sort, shownSeason, roster.seasonOnSale)
          const filtered = chosenCount(filters) > 0

          return (
            <>
              {profiles.status === 'error' && operational === 'action' && (
                <Unreadable
                  said={t('rosterScreen.profilesNotRead')}
                  reading={profiles.reading}
                  onRetry={profiles.readAgain}
                  onLeaveWithFocus={theQueueCame}
                />
              )}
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
                    ? ROSTER_TASKS.map((kind) => ({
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
                  filters={filters}
                  sort={sort}
                  shown={rows.length}
                  onFilters={onFilters}
                  onSort={onSort}
                />
                {nonEmpty(fitNow) && (
                  <button
                    type="button"
                    className="button button--secondary roster__group-review"
                    onClick={() =>
                      setGroup({
                        scope: { fit: fitNow, barred: scopeNow.barred },
                        ids: new Set(inAction.map((task) => task.item.id)),
                      })
                    }
                  >
                    {t('groupReview.open')}
                  </button>
                )}
                <button
                  type="button"
                  className="button button--secondary roster__shirts"
                  onClick={() => setOpened({ act: 'shirts', season: shownSeason })}
                >
                  {t('rosterScreen.shirt.button')}
                </button>
                <button
                  type="button"
                  className="button button--secondary roster__import"
                  onClick={() => setOpened({ act: 'statement' })}
                >
                  {t('rosterScreen.importStatement')}
                </button>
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
                    <button
                      type="button"
                      className="roster__action"
                      onClick={() => {
                        /* This button goes with the empty list, and the focus would go with it to the `body`; it is put
                           on „Filteri”, where the row of the choice leaves it when its last control goes (review of PR
                           994, N5). */
                        document.querySelector<HTMLElement>('.roster-panel__button')?.focus()
                        onFilters(NO_FILTERS)
                      }}
                    >
                      {t('rosterScreen.panel.clear')}
                    </button>
                  </p>
                ) : (
                  <p className="roster__empty">{t(operational === 'action' ? 'rosterScreen.emptyAction' : 'rosterScreen.emptyAll')}</p>
                )
              ) : (
                <TwoLinesTable
                  label={t('rosterScreen.table')}
                  columns={tableColumns(COLUMNS).map((column) => {
                    /* THE HEAD SORTS BY THE FIRST DETAIL OF ITS COLUMN, and says by which detail the table stands when it
                       is its column's (owner, 21.12.2026, N3: „izabran redosled se vidi strelicom u zaglavlju i čipom
                       „Poređano: …”"). */
                    const here = sort !== null && columnOf(sort.detail) === column.key ? sort : null
                    const first = DETAILS_OF[column.key][0]

                    return {
                      ...column,
                      head: head(column.key),
                      under: column.key === 'shirt' ? <RosterShirtHeads /> : undefined,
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
                      head={head}
                      season={shownSeason}
                      seasonOnSale={roster.seasonOnSale}
                      today={today}
                      frozen={frozen}
                      onOpen={setOpened}
                      onViber={viber}
                      onShirt={shirt}
                      notes={administrator ? (notesOf.get(row.competitorId) ?? 0) : null}
                    />
                  ))}
                </TwoLinesTable>
              )}
              {theWindow(roster)}
            </>
          )
        }}
      </Resource>
      {/* OUTSIDE OF THE LIST, which is read again after a sending: a list that could not be read then would take the window, and
          what became of each item in it, off the screen. */}
      {group !== null && (
        <GroupReviewOfCompetitors
          scope={group.scope}
          arrived={arrivedMeanwhile}
          onMoved={readTheListAgain}
          onClose={() => {
            setGroup(null)
            theReviewClosed()
          }}
        />
      )}
      <Toast said={said} />
    </div>
  )
}

/** One row. */
function RosterLine({
  row,
  head,
  season,
  seasonOnSale,
  today,
  frozen,
  onOpen,
  onViber,
  onShirt,
  notes,
}: {
  row: RosterRow
  head: (column: RosterColumn) => string
  season: number
  seasonOnSale: number
  today: string
  frozen: readonly number[] | null
  onOpen: (opened: Opened) => void
  onViber: (row: RosterRow, wants: boolean) => void
  onShirt: (row: RosterRow, season: number, change: ShirtChange) => void
  /** How many notes the administration keeps about him, or null where whoever reads is not told. */
  notes: number | null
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
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={
              <RosterMembership
                row={row}
                season={season}
                seasonOnSale={seasonOnSale}
                frozen={frozen}
                onOpen={onOpen}
              />
            }
            second={<RosterAllSeasons row={row} season={season} onOpen={onOpen} />}
          />
        )
      case 'referrals':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={<RosterReferrals row={row} season={season} onOpen={onOpen} />}
            second={<RosterBalance row={row} onOpen={onOpen} />}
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
      case 'shirt':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={<RosterShirtBoxes row={row} season={season} onShirt={onShirt} />}
            second={<RosterShirtSize row={row} season={season} />}
          />
        )
      case 'actions':
        return (
          <TwoLinesCell
            key={column}
            head={head(column)}
            first={actions()}
          />
        )
    }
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

    return (
      <Link className="roster__action roster__action--quiet" to={dataAt}>
        {t(what === 'bio' ? 'rosterScreen.addBio' : 'rosterScreen.addPhoto')}
      </Link>
    )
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
    const letter = letterOf(row)
    const letterAct =
      letter === null ? null : (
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
    const deletion = deletionOf(row)

    return (
      <span className="roster__acts">
        <span className="roster__act">{letterAct}</span>
        <span className="roster__act">{resetAct}</span>
        {notes !== null && (
          <span className="roster__act">
            <RosterIcon
              symbol={SYMBOL.note}
              word={notes === 0 ? t('rosterNotes.action') : t('rosterNotes.actionWith', { count: notes })}
              whose={whose}
              look="plain"
              marked={notes > 0}
              onClick={() => onOpen({ act: 'notes', row })}
            />
          </span>
        )}
        <span className="roster__act">
          {deletion === null ? null : (
            <RosterIcon
              symbol={SYMBOL.cross}
              word={t(deletion.word)}
              whose={whose}
              name={deletion.look === 'held' ? t('rosterScreen.deleteHeldOf', { name: whose }) : undefined}
              look={deletion.look}
              onClick={() => onOpen(deletion.opened)}
            />
          )}
        </span>
      </span>
    )
  }

  return <TwoLinesRow attention={row.tasks.length > 0}>{COLUMNS.map((column) => cell(column))}</TwoLinesRow>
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
  marked = false,
  onClick,
}: {
  symbol: ActionSymbol
  word: string
  whose: string
  name?: string
  look: 'plain' | 'attention' | 'danger' | 'held'
  /** A dot at the corner of the symbol: there is something behind it. The word and the name say it too. */
  marked?: boolean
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
        <span className={marked ? 'roster__face roster__face--marked' : 'roster__face'}>
          <ActionSymbolIcon of={symbol} className="roster__symbol" />
        </span>
        <span className="roster__icon-word" aria-hidden="true">
          {word}
        </span>
      </button>
      {tip}
    </>
  )
}
