import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { SYMBOL, type ActionSymbol } from '../../app/actionSymbol'
import { ActionSymbolIcon, SearchIcon } from '../../app/icons'
import { useFilterParams } from '../../app/useFilterParams'
import { useToday } from '../../clock/useClock'
import { useTip } from '../../components/ActionButton'
import { Pager } from '../../components/Pager'
import { pageFrom } from '../../components/pageOf'
import { Toast } from '../../components/Toast'
import { useToast } from '../../components/useToast'
import { countryName } from '../../data/countryName'
import { raceKind } from '../../data/raceKind'
import { raceMeasure } from '../../data/raceLabel'
import type { BtlEvent, EventComment, Race, Result, Runner } from '../../data/types'
import { dataOr, useHowManyTimesDropped, useResource, type ResourceState } from '../../data/useResource'
import { formatDistance, formatDuration, formatNumber, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { dropWhatAnEventTakesWithIt } from '../whatAnEventTakesWithIt'
import { DeleteEvent, DeleteRace, DeleteResult, EventData, type DataWindow } from './EventTableWindows'
import {
  addressWith,
  eventsShown,
  inPeriod,
  onePage,
  PAGE_PARAM,
  periodIn,
  racesOf,
  everyResult,
  resultsAt,
  resultsOf,
  search,
  yearIn,
  yearsOf,
  type Period,
} from './eventTableList'
import { ResultEdit, ResultEntry } from './EventTableEntry'
import '../member/Member.css'
import './EventTable.css'

/** The words of the address that open the window „Podaci događaja”: the old screen's own three
 *  (`AdminEvents.tsx`), so a link of the calendar or of the event's page opens the same form on either screen. */
const WINDOW_WORDS = ['nov', 'izmena', 'kopija'] as const

/** Every window of the table besides „Podaci događaja”, one at a time. */
type Opened =
  | { act: 'deleteEvent'; event: BtlEvent; races: number; results: number | null }
  | { act: 'deleteRace'; race: Race; results: number | null }
  | { act: 'deleteResult'; result: Result; race: Race; who: string; figure: string }

/** A read that follows every drop of its name, so a write anywhere on the page draws the table again. */
function useFollowing<T>(name: 'events' | 'races' | 'results' | 'unscored-results' | 'comments'): ResourceState<T> {
  return useResource<T>(name, { revision: useHowManyTimesDropped(name) })
}

/**
 * THE SCREEN „DOGAĐAJI” OF THE ADMINISTRATION, PHASE 1 OF FOUR (owner, 19.12.2026 and 20.12.2026, PDL „Ekran
 * „Događaji” u administraciji”; the plan of 20.12.2026, „Faza 1: ekran i unos. Tabela sa tri jednoredna nivoa, šest
 * kolona sa Akcijama, i kartica, „Prošli” i „Predstojeći”, „Sve godine”, stranice, pretraga sa članom; unos preko
 * „+ Rezultat” i izmena na mestu; prozor Podaci događaja sa kopiranjem i brisanjem; veze iz kalendara otvaraju prozor.
 * Vidi ga samo superadmin; stari ekrani rade dalje.”).
 *
 * <p><b>What phase 1 does not draw</b>, by the same plan: the work list „Zahteva akciju”, the rows of a report that
 * waits with its „Odobri”, „Upiši trku” and the „· N čeka” beside a count (phase 2), and the window of the comments
 * (phase 3). The counts here are of approved results only, which is all a count ever counts (owner, 20.12.2026, R2).
 *
 * <p><b>The data are the routes of today</b>, as the plan says („Za podatke ne treba nova ruta”): the events, the
 * races, every result (scored and unscored, as the old screen reads them) and the published comments. Each is read
 * again whenever a write anywhere drops it (`useHowManyTimesDropped`), so the table follows the window and the row.
 */
export function EventTable() {
  const { t } = useI18n()
  const today = useToday()
  const [params, setParams] = useFilterParams()
  const period = periodIn(params)
  const year = yearIn(params)
  const [term, setTerm] = useState('')
  const [said, say] = useToast()
  const [opened, setOpened] = useState<Opened | null>(null)
  /* The address the list stood at when the window was opened from it, so closing the window gives the list back its
     period, year and page: the old form empties the whole address when it is done (`AdminEvents.tsx`, `onDone`). */
  const beforeTheWindow = useRef<string | null>(null)
  const paramsText = params.toString()
  /* The window the address asks for, and what it names: the first of the three words the address carries. */
  const asked: DataWindow | undefined = WINDOW_WORDS.flatMap((word) => {
    const value = params.get(word)

    return value === null ? [] : [{ word, value }]
  })[0]

  useEffect(() => {
    const left = new URLSearchParams(paramsText)

    if (WINDOW_WORDS.some((word) => left.has(word)) || beforeTheWindow.current === null) {
      return
    }

    const back = beforeTheWindow.current

    beforeTheWindow.current = null
    setParams(new URLSearchParams(back), { replace: true })
  }, [paramsText, setParams])

  const events = useFollowing<BtlEvent[]>('events')
  const races = useFollowing<Race[]>('races')
  const scored = useFollowing<Result[]>('results')
  const unscored = useFollowing<Result[]>('unscored-results')
  const comments = useFollowing<EventComment[]>('comments')
  const runners = useResource<Runner[]>('results/runners')

  function openTheWindow(word: (typeof WINDOW_WORDS)[number], value: string) {
    beforeTheWindow.current = WINDOW_WORDS.some((one) => params.has(one)) ? beforeTheWindow.current : paramsText
    const next = new URLSearchParams()

    next.set(word, value)
    setParams(next)
  }

  function closeTheWindow() {
    const back = beforeTheWindow.current ?? ''

    beforeTheWindow.current = null
    setParams(new URLSearchParams(back), { replace: true })
  }

  if (events.status !== 'ready' || races.status !== 'ready') {
    return (
      <div className="member event-table">
        <h1 className="visually-hidden">{t('eventTable.title')}</h1>
        {events.status === 'error' || races.status === 'error' ? (
          <p className="event-table__empty" role="alert">
            {t('eventTable.notRead')}{' '}
            <button
              type="button"
              className="button button--secondary"
              onClick={() => {
                for (const read of [events, races]) {
                  if (read.status === 'error') {
                    read.readAgain()
                  }
                }
              }}
            >
              {t('eventTable.again')}
            </button>
          </p>
        ) : (
          <p className="event-table__empty">{t('eventTable.loading')}</p>
        )}
      </div>
    )
  }

  /* Every result, scored and unscored, while both are here, and nothing until then: a count that is not known is not
     written as nought (the plan, „Rezultati događaja se učitavaju: … broj rezultata se ne izmišlja”). */
  const allResults = everyResult(scored, unscored)
  /* A READ BESIDE THE LIST THAT FAILED IS SAID, with the button that asks again (the plan, „Greška pri učitavanju:
     Rečenica šta nije uspelo i dugme „Ponovi”; pretraga, izbor i mesto u spisku ostaju”): the results, without which
     no count is known and no member is found; the comments; and the members, without whom a row names a number and
     the box of a member offers nobody. The table stands, because the events and the races are here. */
  const failedBeside = [scored, unscored, comments, runners].flatMap((read) => (read.status === 'error' ? [read] : []))

  /** „Obriši događaj?”, from the column Akcije or from the window, with what goes with the event as far as it is known. */
  const everyRace = races.data

  function askToDelete(event: BtlEvent) {
    const mine = everyRace.filter((race) => race.eventId === event.id)

    setOpened({ act: 'deleteEvent', event, races: mine.length, results: allResults === null ? null : resultsAt(allResults, mine) })
  }

  return (
    <div className="member event-table">
      <h1 className="visually-hidden">{t('eventTable.title')}</h1>
      {failedBeside.length > 0 && (
        <p className="event-table__failed" role="alert">
          {t('eventTable.partNotRead')}{' '}
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              for (const read of failedBeside) {
                read.readAgain()
              }
            }}
          >
            {t('eventTable.again')}
          </button>
        </p>
      )}
      <TheList
        events={eventsShown(events.data)}
        races={races.data}
        results={allResults}
        resultsFailed={[scored, unscored].some((read) => read.status === 'error')}
        comments={dataOr(comments, null)}
        runners={dataOr(runners, [])}
        today={today}
        period={period}
        year={year}
        term={term}
        page={params.get(PAGE_PARAM)}
        onTerm={setTerm}
        onChoose={(nextPeriod, nextYear) => setParams(addressWith(params, nextPeriod, nextYear), { replace: true })}
        onWindow={openTheWindow}
        onOpen={setOpened}
        onDeleteEvent={askToDelete}
        onSaid={say}
      />
      {asked !== undefined && (
        <EventData
          key={`${asked.word}=${asked.value}`}
          asked={asked}
          events={events.data}
          onCopy={(event) => openTheWindow('kopija', String(event.id))}
          onDelete={(event) => {
            closeTheWindow()
            askToDelete(event)
          }}
          onClose={closeTheWindow}
        />
      )}
      {opened?.act === 'deleteEvent' && (
        <DeleteEvent
          event={opened.event}
          races={opened.races}
          results={opened.results}
          onDone={() => {
            setOpened(null)
            dropWhatAnEventTakesWithIt()
            say(t('admin.eventGone'))
          }}
          onClose={() => setOpened(null)}
        />
      )}
      {opened?.act === 'deleteRace' && (
        <DeleteRace
          race={opened.race}
          results={opened.results}
          onDone={() => {
            setOpened(null)
            dropWhatAnEventTakesWithIt()
            say(t('eventTable.raceGone', { race: opened.race.name }))
          }}
          onClose={() => setOpened(null)}
        />
      )}
      {opened?.act === 'deleteResult' && (
        <DeleteResult
          result={opened.result}
          race={opened.race}
          who={opened.who}
          figure={opened.figure}
          onDone={() => {
            setOpened(null)
            say(t('eventTable.resultGone', { who: opened.who, race: opened.race.name }))
          }}
          onClose={() => setOpened(null)}
        />
      )}
      <Toast said={said} />
    </div>
  )
}

/** The bar over the table and the table itself, over the lists that are here. */
function TheList({
  events,
  races,
  results,
  resultsFailed,
  comments,
  runners,
  today,
  period,
  year,
  term,
  page: pageAsked,
  onTerm,
  onChoose,
  onWindow,
  onOpen,
  onDeleteEvent,
  onSaid,
}: {
  events: BtlEvent[]
  races: Race[]
  results: Result[] | null
  resultsFailed: boolean
  comments: EventComment[] | null
  runners: Runner[]
  today: string
  period: Period
  year: number | null
  term: string
  page: string | null
  onTerm: (term: string) => void
  onChoose: (period: Period, year: number | null) => void
  onWindow: (word: 'nov' | 'izmena' | 'kopija', value: string) => void
  onOpen: (opened: Opened) => void
  onDeleteEvent: (event: BtlEvent) => void
  onSaid: (words: ReactNode) => void
}) {
  const { t } = useI18n()
  const found = useMemo(() => search(events, races, results ?? [], runners, term), [events, races, results, runners, term])
  const kept = (from: BtlEvent[]) => (found === null ? from : from.filter((event) => found.events.has(event.id)))
  const shown = kept(inPeriod(events, period, year, today))
  const page = pageFrom(pageAsked, shown.length)
  const rows = onePage(shown, page)
  const years = yearsOf(events)
  const other: Period = period === 'past' ? 'upcoming' : 'past'
  /* WHERE A SEARCH THAT FOUND NOTHING HERE WOULD FIND SOMETHING (owner, 19.12.2026: „pretraga bez pogotka u izabranom
     delu kaže gde ima pogodaka („U Prošlim nema pogotka; u Predstojećim ima 2”) uz link koji prebacuje izbor”): the
     other period in the same year, then this period in every year, then the other in every year. */
  const elsewhere =
    found === null || shown.length > 0
      ? null
      : ([
          { period: other, year },
          ...(year === null ? [] : [{ period, year: null }, { period: other, year: null }]),
        ]
          .map((place) => ({ ...place, count: kept(inPeriod(events, place.period, place.year, today)).length }))
          .find((place) => place.count > 0) ?? null)

  return (
    <>
      <div className="event-table__tools">
        <label className="event-table__choice">
          <span className="visually-hidden">{t('eventTable.period')}</span>
          <select
            className="dropdown"
            value={period}
            onChange={(chosen) => onChoose(chosen.target.value === 'upcoming' ? 'upcoming' : 'past', year)}
          >
            <option value="past">{t('eventTable.past')}</option>
            <option value="upcoming">{t('eventTable.upcoming')}</option>
          </select>
        </label>
        <label className="event-table__choice">
          <span className="visually-hidden">{t('eventTable.year')}</span>
          <select
            className="dropdown"
            value={year === null ? '' : String(year)}
            onChange={(chosen) => onChoose(period, chosen.target.value === '' ? null : Number(chosen.target.value))}
          >
            <option value="">{t('eventTable.allYears')}</option>
            {years.map((one) => (
              <option key={one} value={String(one)}>
                {one}
              </option>
            ))}
          </select>
        </label>
        <label className="event-table__search">
          <span className="visually-hidden">{t('eventTable.search')}</span>
          <SearchIcon className="event-table__search-icon" />
          <input
            type="search"
            value={term}
            placeholder={t('eventTable.search')}
            onChange={(typed) => onTerm(typed.target.value)}
          />
        </label>
        <button type="button" className="button event-table__new" onClick={() => onWindow('nov', '')}>
          {t('eventTable.newEvent')}
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="event-table__empty" role="status">
          {found === null
            ? t(period === 'past' ? 'eventTable.nonePast' : 'eventTable.noneUpcoming')
            : t(`eventTable.noHit${period === 'past' ? 'Past' : 'Upcoming'}${year === null ? '' : 'Year'}`, {
                term: term.trim(),
                year: year ?? '',
              })}
          {elsewhere !== null && (
            <>
              {' '}
              <button
                type="button"
                className="event-table__link"
                onClick={() => onChoose(elsewhere.period, elsewhere.year)}
              >
                {t(
                  `eventTable.hits${elsewhere.period === 'past' ? 'Past' : 'Upcoming'}${
                    elsewhere.year !== null ? 'Year' : year !== null ? 'All' : ''
                  }`,
                  { count: elsewhere.count, year: elsewhere.year ?? '' },
                )}
              </button>
            </>
          )}
        </p>
      ) : (
        <div className="event-table__frame table-scroll">
          <table className="event-table__table" role="treegrid" aria-label={t('eventTable.table')}>
            <colgroup>
              <col className="event-table__col--date" />
              <col className="event-table__col--name" />
              <col className="event-table__col--place" />
              <col className="event-table__col--results" />
              <col className="event-table__col--comments" />
              <col className="event-table__col--actions" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">{t('eventTable.columns.date')}</th>
                <th scope="col">{t('eventTable.columns.name')}</th>
                <th scope="col">{t('eventTable.columns.place')}</th>
                <th scope="col">{t('eventTable.columns.results')}</th>
                <th scope="col">{t('eventTable.columns.comments')}</th>
                <th scope="col">{t('eventTable.columns.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((event) => (
                <EventLines
                  key={event.id}
                  event={event}
                  races={racesOf(races, event.id)}
                  results={results}
                  counting={t(resultsFailed ? 'eventTable.notCounted' : 'eventTable.counting')}
                  comments={comments === null ? null : comments.filter((one) => one.eventId === event.id).length}
                  runners={runners}
                  unfoldedBySearch={found?.unfold.get(event.id) ?? null}
                  onWindow={onWindow}
                  onOpen={onOpen}
                  onDeleteEvent={onDeleteEvent}
                  onSaid={onSaid}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} rows={shown.length} label={t('eventTable.pages')} />
    </>
  )
}

/**
 * AN ACTION OF THE COLUMN „AKCIJE”: on a computer a symbol, with its words in the box and in the name a reader hears;
 * in a card, the words beside it (owner, 20.12.2026: „Na računaru je akcija samo ikonica, a tekst je u oblačiću i u
 * imenu za čitač ekrana; na telefonu, u kartici, akcija nosi tekst”), the shape of the screen „Timovi” (PR 938).
 */
function IconAction({
  symbol,
  word,
  name,
  danger = false,
  onClick,
}: {
  symbol: ActionSymbol
  word: string
  name: string
  danger?: boolean
  onClick: () => void
}) {
  const { held, tip } = useTip(word)

  return (
    <>
      <button
        type="button"
        className={danger ? 'event-table__icon event-table__icon--danger' : 'event-table__icon'}
        aria-label={name}
        onClick={onClick}
        {...held}
      >
        <ActionSymbolIcon of={symbol} className="event-table__symbol" />
        <span className="event-table__icon-word" aria-hidden="true">
          {word}
        </span>
      </button>
      {tip}
    </>
  )
}

/** The arrow that folds and unfolds a row, named with what it folds. Left and Right fold and unfold as well. */
function Fold({ open, name, onFlip }: { open: boolean; name: string; onFlip: (open: boolean) => void }) {
  const { t } = useI18n()

  return (
    <button
      type="button"
      className="event-table__fold"
      aria-expanded={open}
      aria-label={t(open ? 'eventTable.fold' : 'eventTable.unfold', { name })}
      onClick={() => onFlip(!open)}
      onKeyDown={(pressed: KeyboardEvent<HTMLButtonElement>) => {
        if (pressed.key === 'ArrowRight' && !open) {
          pressed.preventDefault()
          onFlip(true)
        }

        if (pressed.key === 'ArrowLeft' && open) {
          pressed.preventDefault()
          onFlip(false)
        }
      }}
    >
      <span aria-hidden="true">{open ? '▾' : '▸'}</span>
    </button>
  )
}

/** A datum that may be cut to fit its cell, whole on the pointer, on the focus and to a reader. */
function Cut({ whole, children }: { whole: string; children?: ReactNode }) {
  return (
    <span className="event-table__cut" title={whole}>
      {children ?? whole}
    </span>
  )
}

/** Where an event is: its town and its country. */
function placeOf(event: BtlEvent): string {
  return [event.city, countryName(event.country)].filter(Boolean).join(', ')
}

/** What a race measures, in the column „Mesto · mere”: the length and the climb, or that it is run to a time limit. */
function measuresOf(race: Race, locale: string, t: (key: string, params?: Record<string, string | number>) => string): string {
  const kind = raceKind(race.kind)

  if (kind === 'time') {
    return t('eventTable.timed', { limit: raceMeasure(race, locale) })
  }

  if (kind === 'free') {
    return t('eventTable.free')
  }

  return `${formatDistance(race.distanceKm, locale, 2, 0)} · ↑${formatNumber(race.ascentM, locale)} ↓${formatNumber(race.descentM, locale)}`
}

/** What a result says in its row: the time, and on a race to a time limit the distance run. */
function resultShown(result: Result, race: Race, locale: string): string {
  return raceKind(race.kind) === 'time' ? formatDistance(result.distanceKm, locale, 3) : formatDuration(result.seconds)
}

/**
 * Who a result is of, as the row names him: the name the result itself carries (`Result.runner`), then the name off the
 * list of members, and the number where neither is there; a run with no number is the portal's word for a member it
 * cannot name (`event.someMember`), never the word `null`.
 */
function whoseName(result: Result, runners: readonly Runner[], t: (key: string) => string): string {
  const runner = result.runner ?? runners.find((one) => one.memberNumber === result.memberNumber)

  return runner === undefined ? (result.memberNumber ?? t('event.someMember')) : `${runner.firstName} ${runner.lastName}`
}

/** One event and, unfolded, its races and their results, each in one line. */
function EventLines({
  event,
  races,
  results,
  counting,
  comments,
  runners,
  unfoldedBySearch,
  onWindow,
  onOpen,
  onDeleteEvent,
  onSaid,
}: {
  event: BtlEvent
  races: Race[]
  results: Result[] | null
  /** What the column says while the results are not here: on their way, or failed. */
  counting: string
  comments: number | null
  runners: Runner[]
  unfoldedBySearch: ReadonlySet<number> | null
  onWindow: (word: 'nov' | 'izmena' | 'kopija', value: string) => void
  onOpen: (opened: Opened) => void
  onDeleteEvent: (event: BtlEvent) => void
  onSaid: (words: ReactNode) => void
}) {
  const { locale, t } = useI18n()
  /* Unfolded where the reader unfolded it, and otherwise where a search for a member found him on it (owner,
     19.12.2026: „pokazuje događaje na kojima ima rezultat …, raširene do njegovih redova”). */
  const [flipped, setFlipped] = useState<boolean | null>(null)
  const open = flipped ?? unfoldedBySearch !== null
  const [racesFlipped, setRacesFlipped] = useState<ReadonlyMap<number, boolean>>(new Map())
  const [entering, setEntering] = useState<number | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const scored = event.kind !== 'unscored'
  const resultCount = results === null ? null : resultsAt(results, races)

  /* An unfolded event shows every race and every result at once (the plan: „raširen događaj odmah pokazuje sve trke i
     sve rezultate, bez trećeg klika”); under a search for a member, the races he did not run stay folded. */
  const raceOpen = (race: Race) =>
    racesFlipped.get(race.id) ?? (unfoldedBySearch === null || unfoldedBySearch.has(race.id))

  function flipRace(race: Race, to: boolean) {
    setRacesFlipped((was) => new Map(was).set(race.id, to))
  }

  const counts =
    resultCount === null
      ? counting
      : `${t('eventTable.races', { count: races.length })} · ${t('eventTable.results', { count: resultCount })}`

  return (
    <>
      <tr className="event-table__row event-table__row--event" aria-level={1} aria-expanded={open}>
        <td className="event-table__date" data-head={t('eventTable.columns.date')}>
          {formatNumericDate(event.date)}
        </td>
        <td className="event-table__name" data-head={t('eventTable.columns.name')}>
          <Fold open={open} name={event.name} onFlip={setFlipped} />
          <button
            type="button"
            className="event-table__open"
            title={event.name}
            aria-label={t('eventTable.dataOf', { name: event.name })}
            onClick={() => onWindow('izmena', String(event.id))}
          >
            {event.name}
          </button>
        </td>
        <td className="event-table__place" data-head={t('eventTable.columns.place')}>
          <Cut whole={placeOf(event)} />
        </td>
        <td className="event-table__results" data-head={t('eventTable.columns.results')}>
          <span className="event-table__count">{counts}</span>
        </td>
        <td className="event-table__comments" data-head={t('eventTable.columns.comments')}>
          {comments === null ? null : comments === 0 ? (
            <span className="event-table__quiet">{t('eventTable.noComments')}</span>
          ) : (
            <span>{t('eventTable.comments', { count: comments })}</span>
          )}
        </td>
        <td className="event-table__actions" data-head={t('eventTable.columns.actions')}>
          <span className="event-table__icons">
            <IconAction
              symbol={SYMBOL.copy}
              word={t('eventTable.copy')}
              name={t('eventTable.copyNamed', { name: event.name })}
              onClick={() => onWindow('kopija', String(event.id))}
            />
            <IconAction
              symbol={SYMBOL.plus}
              word={t('eventTable.newRace')}
              name={t('eventTable.newRaceNamed', { name: event.name })}
              onClick={() => onWindow('izmena', String(event.id))}
            />
            <IconAction
              symbol={SYMBOL.cross}
              danger
              word={t('eventTable.deleteEvent')}
              name={t('eventTable.deleteEventNamed', { name: event.name })}
              onClick={() => onDeleteEvent(event)}
            />
          </span>
        </td>
      </tr>
      {open &&
        races.map((race) => {
          const ran = results === null ? null : resultsOf(results, race.id, scored)
          const unfolded = raceOpen(race)

          return (
            <Fragment key={race.id}>
              <tr className="event-table__row event-table__row--race" aria-level={2} aria-expanded={unfolded}>
                <td className="event-table__date" data-head={t('eventTable.columns.date')}>
                  {race.date === event.date ? null : formatNumericDate(race.date)}
                </td>
                <td className="event-table__name" data-head={t('eventTable.columns.name')}>
                  <Fold open={unfolded} name={race.name} onFlip={(to) => flipRace(race, to)} />
                  <button
                    type="button"
                    className="event-table__open"
                    title={race.name}
                    aria-label={t('eventTable.dataOfRace', { name: race.name })}
                    onClick={() => onWindow('izmena', String(event.id))}
                  >
                    {race.name}
                  </button>
                </td>
                <td className="event-table__place" data-head={t('eventTable.columns.place')}>
                  <Cut whole={measuresOf(race, locale, t)} />
                </td>
                <td className="event-table__results" data-head={t('eventTable.columns.results')}>
                  <span className="event-table__count">
                    {ran === null ? counting : t('eventTable.results', { count: ran.length })}
                  </span>
                  <button
                    type="button"
                    className="event-table__link"
                    aria-label={t('eventTable.addResultTo', { race: race.name })}
                    onClick={() => {
                      flipRace(race, true)
                      setEditing(null)
                      setEntering(race.id)
                    }}
                  >
                    {t('eventTable.addResult')}
                  </button>
                </td>
                <td className="event-table__comments" aria-hidden="true" />
                <td className="event-table__actions" data-head={t('eventTable.columns.actions')}>
                  <span className="event-table__icons">
                    <IconAction
                      symbol={SYMBOL.cross}
                      danger
                      word={t('eventTable.deleteRace')}
                      name={t('eventTable.deleteRaceNamed', { name: race.name })}
                      onClick={() => onOpen({ act: 'deleteRace', race, results: ran === null ? null : ran.length })}
                    />
                  </span>
                </td>
              </tr>
              {unfolded && entering === race.id && (
                <ResultEntry
                  race={race}
                  scored={scored}
                  runners={runners}
                  onSaved={(words) => onSaid(words)}
                  onClose={() => setEntering(null)}
                />
              )}
              {unfolded &&
                (ran ?? []).map((result) => {
                  const who = whoseName(result, runners, t)

                  return editing === result.id ? (
                    <ResultEdit
                      key={result.id}
                      result={result}
                      race={race}
                      scored={scored}
                      who={who}
                      onSaved={(words) => {
                        setEditing(null)
                        onSaid(words)
                      }}
                      onClose={() => setEditing(null)}
                    />
                  ) : (
                    <tr key={result.id} className="event-table__row event-table__row--result" aria-level={3}>
                      <td className="event-table__date" aria-hidden="true" />
                      <td className="event-table__name" data-head={t('eventTable.columns.member')}>
                        {result.memberNumber === null ? (
                          <span className="event-table__who">{who}</span>
                        ) : (
                          <span className="event-table__who">
                            <Link
                              className="event-table__member"
                              to={`/${locale}/takmicar/${result.memberNumber}`}
                              title={who}
                            >
                              {who}
                            </Link>
                            <span className="event-table__number">· {result.memberNumber}</span>
                          </span>
                        )}
                      </td>
                      <td className="event-table__place" aria-hidden="true" />
                      <td className="event-table__results" data-head={t('eventTable.columns.result')}>
                        <button
                          type="button"
                          className="event-table__time"
                          aria-label={t('eventTable.editResult', {
                            figure: resultShown(result, race, locale),
                            who,
                            race: race.name,
                          })}
                          onClick={() => {
                            setEntering(null)
                            setEditing(result.id)
                          }}
                        >
                          {resultShown(result, race, locale)}
                        </button>
                      </td>
                      <td className="event-table__comments" aria-hidden="true" />
                      <td className="event-table__actions" data-head={t('eventTable.columns.actions')}>
                        <span className="event-table__icons">
                          <IconAction
                            symbol={SYMBOL.cross}
                            danger
                            word={t('eventTable.deleteResult')}
                            name={t('eventTable.deleteResultNamed', { who, race: race.name })}
                            onClick={() =>
                              onOpen({ act: 'deleteResult', result, race, who, figure: resultShown(result, race, locale) })
                            }
                          />
                        </span>
                      </td>
                    </tr>
                  )
                })}
            </Fragment>
          )
        })}
    </>
  )
}
