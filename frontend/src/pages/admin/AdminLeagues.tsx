import { useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon, LinkIcon, SearchIcon } from '../../app/icons'
import { useFilterParams } from '../../app/useFilterParams'
import { useToday } from '../../clock/useClock'
import { useTip } from '../../components/ActionButton'
import { Resource } from '../../components/Resource'
import { Toast } from '../../components/Toast'
import { useToast } from '../../components/useToast'
import { Datum, TwoLinesCell, TwoLinesRow, TwoLinesTable } from '../../components/TwoLines'
import { clearResourceCache } from '../../data/client'
import type { BtlEvent, League, Race } from '../../data/types'
import { failed, useEvents, useHowManyTimesDropped, useLeagues, useRaces } from '../../data/useResource'
import { formatNumber, formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { LeagueMark } from '../league/LeagueMark'
import { countedDaysOf } from './leagueCounted'
import {
  addressWithYear,
  CHANGE_PARAM,
  elsewhere,
  freezesOn,
  outsideCount,
  publicFrom,
  shown,
  stateOf,
  yearIn,
  yearsOf,
} from './leagueTableList'
import { DeleteLeague, LeagueChange, LeagueNew, type LeaguePart } from './LeagueWindows'
import { WHEN_WRITING_A_LEAGUE } from './leagueWrites'
import '../member/Member.css'
import './LeagueTable.css'

/** Every window of the screen, one at a time. „Izmena lige” is named by the address and not held here (below). */
type Opened = { act: 'new' } | { act: 'delete'; league: League }

/** The widths of the six columns, as shares of the table (the plan, „Nacrt 1280”). */
const COLUMNS = [
  { key: 'league', width: 30 },
  { key: 'season', width: 17 },
  { key: 'events', width: 17 },
  { key: 'text', width: 14 },
  { key: 'show', width: 14 },
  { key: 'actions', width: 8 },
] as const

type Column = (typeof COLUMNS)[number]['key']

/**
 * THE SCREEN „LIGE” OF THE ADMINISTRATION (owner, 21.12.2026: „Potvrdjujem sve, radi dalje bez stajanja”, the plan
 * `predlozi/finalno/lige-plan-v1.html` accepted whole, one phase): „tabela od šest kolona, izbor godine i pretraga,
 * stanje sezone u redu, prozor Izmena lige sa tri dela, prozor Nova liga koji posle prvog čuvanja postaje Izmena, i
 * zaključan prikaz zamrznute lige. Stara forma preko cele strane nestaje u istom potezu, jer ekran koristi samo
 * superadmin.”
 *
 * <p><b>The six answers of 21.12.2026</b> (PDL „[ODLUKE 21.12.2026 …]”, Lige, and „[IZMENA 21.12.2026 …]”): the screen
 * opens on „Sve godine”, the newest first; a race of an event the league counts that the league does not count is a
 * grey „· N trka nije u ligi” in the row and „2 od 3 trke” in the window, and not a task; „Istakni događaje” in the row
 * acts at once, with the bubble; races are added only here, in the change of a league; no copy of a league for the
 * next season; no „Zahteva akciju” and no number beside „Lige”. The icon of the column „Akcije” opens the league on
 * the page „Lige” (P2 (b)), and the address in the row its table.
 *
 * <p><b>Every write is the route the old screen called</b> (`LeagueWriteApi`, `LeagueMarkApi`), and the list is read
 * again after each one (`useHowManyTimesDropped`), so the row and the window never say two things about a league.
 */
export function AdminLeagues() {
  const { locale, t } = useI18n()
  const state = useLeagues(useHowManyTimesDropped('leagues'))
  const events = useEvents()
  const races = useRaces()
  const [params, setParams] = useFilterParams()
  const year = yearIn(params)
  const [term, setTerm] = useState('')
  const [said, say] = useToast()
  const [opened, setOpened] = useState<Opened | null>(null)
  /* The part „Izmena lige” is opened at: the address names the league (`?izmena=`, the pencil on the page of a league
     has always sent it, owner 21.11.2026) and the press names the part. A fresh address opens it at „Podaci”. */
  const [part, setPart] = useState<LeaguePart>('data')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const changing = params.get(CHANGE_PARAM)

  function openChange(league: League, at: LeaguePart) {
    setPart(at)
    const next = new URLSearchParams(params)

    next.set(CHANGE_PARAM, String(league.id))
    setParams(next)
  }

  function closeChange() {
    const next = new URLSearchParams(params)

    next.delete(CHANGE_PARAM)
    setPart('data')
    setParams(next, { replace: true })
  }

  function chooseYear(chosen: number | null) {
    setParams(addressWithYear(params, chosen), { replace: true })
  }

  const active = (year === null ? 0 : 1) + (term.trim() === '' ? 0 : 1)

  return (
    <div className="member league-table">
      <h1 className="visually-hidden">{t('leagueTable.title')}</h1>
      <Resource state={state}>
        {(leagues) => {
          const rows = shown(leagues, year, term, locale)
          const years = yearsOf(leagues)
          const other = elsewhere(leagues, year, term)
          const asked = changing === null ? undefined : leagues.find((one) => String(one.id) === changing)
          const eventsHere = events.status === 'ready' ? events.data : null
          const racesHere = races.status === 'ready' ? races.data : null

          return (
            <>
              <div className="league-table__bar">
                <button
                  type="button"
                  className="league-table__filters-toggle"
                  aria-expanded={filtersOpen}
                  aria-controls="league-table-filters"
                  onClick={() => setFiltersOpen((was) => !was)}
                >
                  {t('leagueTable.filters', { count: active })}
                </button>
                <div
                  id="league-table-filters"
                  className={filtersOpen ? 'league-table__tools league-table__tools--open' : 'league-table__tools'}
                >
                  <label className="league-table__choice">
                    <span className="visually-hidden">{t('leagueTable.year')}</span>
                    <select
                      className="dropdown"
                      value={year === null ? '' : String(year)}
                      onChange={(chosen) => chooseYear(chosen.target.value === '' ? null : Number(chosen.target.value))}
                    >
                      <option value="">{t('leagueTable.allYears')}</option>
                      {years.map((one) => (
                        <option key={one} value={String(one)}>
                          {one}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="league-table__search">
                    <span className="visually-hidden">{t('leagueTable.searchLabel')}</span>
                    <SearchIcon className="league-table__search-icon" />
                    <input
                      type="search"
                      value={term}
                      placeholder={t('leagueTable.search')}
                      onChange={(typed) => setTerm(typed.target.value)}
                    />
                  </label>
                </div>
                <button type="button" className="button league-table__new" onClick={() => setOpened({ act: 'new' })}>
                  {t('leagueTable.newLeague')}
                </button>
              </div>

              {/* WHAT IS CHOSEN, ON A TELEPHONE, while the filters are put away behind their button (owner, 18.12.2026:
                  „Na telefonu su filteri iza dugmeta „Filteri (N)”, sa čipom za svaki izabran filter”): each a button
                  that takes its own filter away. */}
              {active > 0 && !filtersOpen && (
                <p className="league-table__chips">
                  {year !== null && (
                    <button
                      type="button"
                      className="league-table__chip"
                      aria-label={t('leagueTable.removeFilter', { filter: String(year) })}
                      onClick={() => chooseYear(null)}
                    >
                      {year} ×
                    </button>
                  )}
                  {term.trim() !== '' && (
                    <button
                      type="button"
                      className="league-table__chip"
                      aria-label={t('leagueTable.removeFilter', { filter: term.trim() })}
                      onClick={() => setTerm('')}
                    >
                      "{term.trim()}" ×
                    </button>
                  )}
                </p>
              )}

              {rows.length === 0 ? (
                <Empty
                  any={leagues.length > 0}
                  year={year}
                  term={term}
                  elsewhere={other}
                  onAllYears={() => chooseYear(null)}
                  onClear={() => setTerm('')}
                />
              ) : (
                <TwoLinesTable
                  label={t('leagueTable.table')}
                  columns={COLUMNS.map((column) => ({ ...column, head: t(`leagueTable.columns.${column.key}`) }))}
                >
                  {rows.map((league) => (
                    <LeagueRow
                      key={league.id}
                      league={league}
                      races={racesHere}
                      events={eventsHere}
                      countsFailed={failed(events, races)}
                      onChange={openChange}
                      onDelete={(one) => setOpened({ act: 'delete', league: one })}
                      onSaid={say}
                    />
                  ))}
                </TwoLinesTable>
              )}

              {asked !== undefined && eventsHere !== null && racesHere !== null && (
                <LeagueChange
                  key={asked.id}
                  league={asked}
                  races={racesHere}
                  events={eventsHere}
                  part={part}
                  onSaid={say}
                  onClose={closeChange}
                />
              )}
              {opened?.act === 'new' && (
                <LeagueNew
                  onMade={(id) => {
                    setOpened(null)
                    setPart('races')
                    const next = new URLSearchParams(params)

                    next.set(CHANGE_PARAM, String(id))
                    setParams(next)
                  }}
                  onClose={() => setOpened(null)}
                />
              )}
              {opened?.act === 'delete' && (
                <DeleteLeague
                  league={opened.league}
                  onDone={() => {
                    setOpened(null)
                    say(t('admin.leagueGone'))
                  }}
                  onClose={() => setOpened(null)}
                />
              )}
            </>
          )
        }}
      </Resource>
      <Toast said={said} />
    </div>
  )
}

/** The words of an empty list, each for its own reason (the plan, „Stanja ekrana”). */
function Empty({
  any,
  year,
  term,
  elsewhere: found,
  onAllYears,
  onClear,
}: {
  any: boolean
  year: number | null
  term: string
  elsewhere: number | null
  onAllYears: () => void
  onClear: () => void
}) {
  const { t } = useI18n()
  const asked = term.trim()

  if (!any) {
    return <p className="league-table__empty">{t('leagueTable.none')}</p>
  }

  if (asked === '') {
    return (
      <p className="league-table__empty">
        {t('leagueTable.noneInYear', { year: String(year) })}{' '}
        <button type="button" className="league-table__action" onClick={onAllYears}>
          {t('leagueTable.allYears')}
        </button>
      </p>
    )
  }

  return (
    <p className="league-table__empty" role="status">
      {t(year === null ? 'leagueTable.noHit' : 'leagueTable.noHitYear', { term: asked, year: String(year) })}{' '}
      {found !== null && (
        <>
          <button type="button" className="league-table__action" onClick={onAllYears}>
            {t('leagueTable.hitsElsewhere', { count: found })}
          </button>{' '}
        </>
      )}
      <button type="button" className="league-table__action" onClick={onClear}>
        {t('leagueTable.clearSearch')}
      </button>
    </p>
  )
}

/**
 * AN ACTION OF THE COLUMN „AKCIJE”: on a computer a symbol, with its words in the box and in the name a reader hears;
 * in a card, the words beside it (owner, 20.12.2026). The shape of `TeamTable.tsx`, copied and not shared, so the
 * screens can move apart.
 */
function IconAction({
  icon,
  word,
  name,
  onClick,
  to,
}: {
  icon: ReactNode
  word: string
  name: string
  onClick?: () => void
  to?: string
}) {
  const { held, tip } = useTip(word)
  const inside = (
    <>
      {icon}
      <span className="league-table__icon-word" aria-hidden="true">
        {word}
      </span>
    </>
  )

  return (
    <>
      {to === undefined ? (
        <button type="button" className="league-table__icon league-table__icon--danger" aria-label={name} onClick={onClick} {...held}>
          {inside}
        </button>
      ) : (
        <a className="league-table__icon" href={to} target="_blank" rel="noopener noreferrer" aria-label={name} {...held}>
          {inside}
        </a>
      )}
      {tip}
    </>
  )
}

/** The words of the state of the season of a league, in the second line of the column „Sezona” (the plan). */
function seasonWords(league: League, today: string, locale: string, t: ReturnType<typeof useI18n>['t']): string {
  switch (stateOf(league, today)) {
    case 'frozen':
      return t('leagueTable.frozenOn', { day: formatShortDate(freezesOn(league.season), locale) })
    case 'hidden':
      return t('leagueTable.hiddenUntil', { day: formatShortDate(publicFrom(league.season), locale) })
    case 'public':
      return t('leagueTable.publicFrom', { day: formatShortDate(publicFrom(league.season), locale) })
  }
}

/** One league: two lines in six columns (the plan, „Kolone”). */
function LeagueRow({
  league,
  races,
  events,
  countsFailed,
  onChange,
  onDelete,
  onSaid,
}: {
  league: League
  races: readonly Race[] | null
  events: readonly BtlEvent[] | null
  countsFailed: boolean
  onChange: (league: League, part: LeaguePart) => void
  onDelete: (league: League) => void
  onSaid: (words: ReactNode) => void
}) {
  const { locale, t } = useI18n()
  const today = useToday()
  const head = (column: Column) => t(`leagueTable.columns.${column}`)
  const frozen = league.frozen
  /* The box as the reader last set it, while its write is out: it goes back to the server's word whatever the answer
     is, so a refused write leaves it as it stood before the press (the plan: „kućica „Istakni događaje” se vraća u
     stanje pre klika”). */
  const [pressing, setPressing] = useState<boolean | null>(null)
  const ticked = pressing ?? league.highlightsEvents

  async function highlight(next: boolean) {
    setPressing(next)

    const answer = await askTheServer(
      `/api/leagues/${String(league.id)}`,
      {
        name: league.name,
        slug: league.slug,
        season: league.season,
        rules: league.rules,
        prizes: league.prizes,
        highlightsEvents: next,
      },
      'PUT',
    )

    if (answer.got === 'done') {
      clearResourceCache('leagues')
      clearResourceCache('events')
      onSaid(
        !next
          ? t('leagueTable.notHighlighted', { league: league.name })
          : stateOf(league, today) === 'hidden'
            ? t('leagueTable.highlightedLater', {
                league: league.name,
                day: formatShortDate(publicFrom(league.season), locale),
              })
            : t('leagueTable.highlighted', { league: league.name }),
      )
    } else {
      onSaid(<ServerSaid answer={answer} refusals={WHEN_WRITING_A_LEAGUE} />)
    }

    setPressing(null)
  }

  /** The count of the column „Događaja”: the days of the races it counts, as the old screen counted them. */
  function counted(): ReactNode {
    if (countsFailed) {
      return t('leagues.unknown')
    }

    if (races === null || events === null) {
      return null
    }

    const days = countedDaysOf(league.raceIds, [...races], [...events]).length
    const outside = outsideCount(league, races, events)

    return (
      <>
        <button type="button" className="league-table__action" onClick={() => onChange(league, 'races')}>
          {days === 0 ? t('admin.noEvents') : formatNumber(days, locale)}
        </button>
        {outside > 0 && <span className="league-table__outside">{t('leagueTable.outside', { count: outside })}</span>}
      </>
    )
  }

  /** „Propozicije” and „Nagrade”, or the grey invitation to write them, or, frozen, that there are none. */
  function text(filled: boolean, at: 'rules' | 'prizes'): ReactNode {
    if (filled) {
      return (
        <button type="button" className="league-table__action" onClick={() => onChange(league, at)}>
          {t(`leagueTable.${at}`)}
        </button>
      )
    }

    if (frozen) {
      return <span className="league-table__none">{t(at === 'rules' ? 'leagueTable.noRules' : 'leagueTable.noPrizes')}</span>
    }

    return (
      <button type="button" className="league-table__action league-table__action--quiet" onClick={() => onChange(league, at)}>
        {t(at === 'rules' ? 'leagueTable.addRules' : 'leagueTable.addPrizes')}
      </button>
    )
  }

  function mark(): ReactNode {
    if (league.logo !== null) {
      return (
        <button type="button" className="league-table__action" onClick={() => onChange(league, 'mark')}>
          {t('leagueTable.mark')}
        </button>
      )
    }

    if (frozen) {
      return <span className="league-table__none">{t('leagueTable.noMark')}</span>
    }

    return (
      <button type="button" className="league-table__action league-table__action--quiet" onClick={() => onChange(league, 'mark')}>
        {t('leagueTable.addMark')}
      </button>
    )
  }

  return (
    <TwoLinesRow attention={false}>
      <TwoLinesCell
        head={head('league')}
        first={
          <>
            <span className="league-table__mark" aria-hidden="true">
              <LeagueMark league={league} />
            </span>
            <button
              type="button"
              className="league-table__link two-lines__datum"
              title={league.name}
              onClick={() => onChange(league, 'data')}
            >
              {league.name}
            </button>
          </>
        }
        second={
          <Datum whole={`/liga/${league.slug}`}>
            <a href={`/${locale}/liga/${league.slug}`} target="_blank" rel="noopener noreferrer">
              /liga/{league.slug}
            </a>
          </Datum>
        }
      />
      <TwoLinesCell head={head('season')} first={String(league.season)} second={seasonWords(league, today, locale, t)} />
      <TwoLinesCell
        head={head('events')}
        first={counted()}
        second={
          frozen ? (
            <span className="league-table__none">{t('leagueTable.onlyDropping')}</span>
          ) : (
            <button type="button" className="league-table__action" onClick={() => onChange(league, 'races')}>
              {t('leagueTable.addRace')}
            </button>
          )
        }
      />
      <TwoLinesCell head={head('text')} first={text(league.rules !== '', 'rules')} second={text(league.prizes !== '', 'prizes')} />
      <TwoLinesCell
        head={head('show')}
        first={mark()}
        second={
          <label className={frozen ? 'league-table__box league-table__box--locked' : 'league-table__box'}>
            <input
              type="checkbox"
              checked={ticked}
              disabled={frozen || pressing !== null}
              aria-label={t('leagueTable.highlightNamed', { league: league.name })}
              onChange={(changed) => void highlight(changed.target.checked)}
            />
            <span aria-hidden="true">{t('leagueTable.highlight')}</span>
          </label>
        }
      />
      <TwoLinesCell
        head={head('actions')}
        first={
          <span className="league-table__icons">
            <IconAction
              icon={<LinkIcon className="league-table__symbol" />}
              word={t('leagueTable.view')}
              name={t('leagueTable.viewNamed', { league: league.name })}
              to={`/${locale}/lige?liga=${encodeURIComponent(league.slug)}`}
            />
            <IconAction
              icon={<ActionSymbolIcon of={SYMBOL.cross} className="league-table__symbol" />}
              word={t('leagueTable.delete')}
              name={t('leagueTable.deleteNamed', { league: league.name })}
              onClick={() => onDelete(league)}
            />
          </span>
        }
      />
    </TwoLinesRow>
  )
}
