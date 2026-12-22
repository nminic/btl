import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { SYMBOL, type ActionSymbol } from '../../app/actionSymbol'
import { ActionSymbolIcon, SearchIcon } from '../../app/icons'
import { useFilterParams } from '../../app/useFilterParams'
import { useToday } from '../../clock/useClock'
import { useTip } from '../../components/ActionButton'
import { FilterRow } from '../../components/FilterRow'
import { Pager } from '../../components/Pager'
import { pageFrom } from '../../components/pageOf'
import { Toast } from '../../components/Toast'
import { useToast } from '../../components/useToast'
import { countryName } from '../../data/countryName'
import { raceKind } from '../../data/raceKind'
import { raceMeasure } from '../../data/raceLabel'
import type { BtlEvent, EventComment, PendingItem, Race, Result, Runner, WaitingRun } from '../../data/types'
import { dataOr, useFrozenSeasons, useHowManyTimesDropped, useResource, type ResourceState } from '../../data/useResource'
import { formatDistance, formatDuration, formatNumber, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { dropWhatAnEventTakesWithIt } from '../whatAnEventTakesWithIt'
import { CommentsWindow, RunWindow } from './EventTableWork'
import { GroupReview } from './GroupReview'
import { nonEmpty, scopeOf, type GroupTask, type NonEmpty, type Scope } from './groupReviewRules'
import {
  addressWithView,
  byAge,
  commentsWaitingAt,
  correctionsOfResult,
  countedFor,
  countsOf,
  dayUnderItsEvent,
  EVENT_TASKS,
  everyTask,
  figureOf,
  linesOfAction,
  linesOfPeriod,
  measureOfANewRace,
  nameOfANewRace,
  newRacesAt,
  reportsAtRace,
  runsWaitingAt,
  seasonSentenceOf,
  theFreezeIsComing,
  viewInAddress,
  waitingAtRace,
  whatGoesWithAnEvent,
  workOf,
  workOrder,
  type EventTask,
  type EventTaskKind,
  type EventView,
  type EventWork,
  type RunTask,
  type WorkLine,
} from './eventWork'
import { useWorkOfTheEvents, waitingIn } from './pending'
import { DeleteEvent, DeleteRace, DeleteResult, EventData, type DataWindow } from './EventTableWindows'
import {
  addressWith,
  commentsAt,
  publishedAt,
  eventsShown,
  inPeriod,
  onePage,
  PAGE_PARAM,
  periodIn,
  racesOf,
  everyResult,
  folded,
  membersMatching,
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
  | {
      act: 'deleteEvent'
      event: BtlEvent
      races: number
      results: number | null
      reports: number | null
      comments: number | null
    }
  | { act: 'deleteRace'; race: Race; results: number | null; reports: number | null }
  | { act: 'deleteResult'; result: Result; race: Race; who: string; figure: string; corrections: number | null }
  /* A WINDOW OF THE WORK LIST, by the identity of the task it was opened on and the order of the list at that moment, so
     a decision that takes the task away moves the window on to the next one still waiting (the plan: „Posle odluke
     prozor sam prelazi na sledeću stavku radne liste”), the shape of the screen „Timovi” (`TeamTable.tsx`). `event` is
     the event of a window of comments, which holds the comments of that event and so outlives the one it was opened on. */
  | { act: 'work'; id: string; order: readonly string[]; event: number | null }
  /* THE WINDOW OF EVERY COMMENT OF AN EVENT, from the screen „Događaji” (PDL „Događaji faza 3 (komentari)”, (e)): it
     holds what waits and what is published, and stays open when a decision is made, since it goes on to nothing. */
  | { act: 'comments'; event: BtlEvent }

/** A read that follows every drop of its name, so a write anywhere on the page draws the table again. */
function useFollowing<T>(name: 'events' | 'races' | 'results' | 'unscored-results' | 'comments'): ResourceState<T> {
  return useResource<T>(name, { revision: useHowManyTimesDropped(name) })
}

/** What waits, with the session's decisions taken off, or nothing while it is not known. */
type Waiting = { runs: WaitingRun[]; comments: PendingItem[] }

/**
 * THE SCREEN „DOGAĐAJI” OF THE ADMINISTRATION, AT `administracija/dogadjaji` SINCE PHASE 4 (owner, 19.12.2026 and 20.12.2026, PDL „Ekran
 * „Događaji” u administraciji”; the plan of 20.12.2026, „Faza 1: ekran i unos” and „Faza 2: radna lista. „Zahteva
 * akciju” sa četiri vrste, prozori Prijava rezultata, Ispravka i Upiši trku sa svim današnjim radnjama i prečicama, …
 * broj uz „Događaji” bez nule, rečenice zamrznute sezone”).
 *
 * <p><b>The old addresses lead here</b> (phase 4, „Faza 4: prelaz”): those of the queues „Rezultati” and „Komentari” to the work
 * list with their own kinds, that of „Unos rezultata za događaj” and the provisional one to the view „Događaji”
 * (`EventAddressesThatLeadHere.tsx`). The comments of an event open in one window (phase 3): from the screen every comment, what waits and what is published, and from the work list
 * what waits alone (PDL „Događaji faza 3 (komentari)”, (e)). No lock is taken (PDL „Događaji faza 2”, derived
 * 21.12.2026).
 *
 * <p><b>The data are the routes of today</b>, as the plan says („Za podatke ne treba nova ruta”): the events, the
 * races, every result, the published comments, and what waits (`/api/verification`). Each is read again whenever a
 * write anywhere drops it (`useHowManyTimesDropped`), so the table follows the window and the row.
 */
export function EventTable() {
  const { t } = useI18n()
  const today = useToday()
  const { decisions } = useSession()
  const [params, setParams] = useFilterParams()
  const period = periodIn(params)
  const year = yearIn(params)
  const asked = viewInAddress(params)
  const [term, setTerm] = useState('')
  const [said, say] = useToast()
  const [opened, setOpened] = useState<Opened | null>(null)
  /* The address the list stood at when the window was opened from it, so closing the window gives the list back its
     period, year and page: the old form empties the whole address when it is done (`AdminEvents.tsx`, `onDone`). */
  const beforeTheWindow = useRef<string | null>(null)
  const paramsText = params.toString()
  /* The window the address asks for, and what it names: the first of the three words the address carries. */
  const dataAsked: DataWindow | undefined = WINDOW_WORDS.flatMap((word) => {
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
  const work = useWorkOfTheEvents()
  const frozenRead = useFrozenSeasons()
  const frozen = frozenRead.status === 'ready' ? frozenRead.data.map((one) => one.season) : null

  /* WHAT WAITS, with what this visit already decided taken off (`waitingIn`, the one subtraction every count of the
     portal makes), and the work list over the events this screen draws, through the one function the number in the
     navigation counts with (`useEventTableCount`). Nothing while any of the three answers is not here. */
  const waiting: Waiting | null =
    work.status === 'ready'
      ? { runs: waitingIn(work.data.runs, decisions, 'results'), comments: waitingIn(work.data.comments, decisions, 'comments') }
      : null
  const theWork: EventWork | null =
    waiting === null || events.status !== 'ready' || races.status !== 'ready'
      ? null
      : workOf(eventsShown(events.data), races.data, waiting.runs, waiting.comments)
  const counts = theWork === null ? null : countsOf(theWork)
  const allTasks: EventTask[] = theWork === null ? [] : everyTask(theWork)
  /* The tasks by their identity, as one word the effect below can follow, and nothing while they are not known. */
  const tasksKey = theWork === null ? null : allTasks.map((one) => one.item.id).join(',')
  /* The event of each of them, beside it in the same order: of a comment its event, of any other task nothing. */
  const eventsKey = allTasks.map((one) => (one.kind === 'comment' ? String(one.event.id) : '')).join(',')

  /* THE RULE OF OPENING, ONCE (the plan: „Ekran se otvara na „Zahteva akciju” kad nešto čeka, inače na „Događaji”,
     „Prošli””), and only once the number is known: an answer still on its way decides nothing, so the screen does not
     open on one view and jump to the other. A work list that cannot be read opens „Događaji”. */
  const [firstView, setFirstView] = useState<EventView | null>(null)
  const opening: EventView | null =
    firstView ?? (counts !== null ? (counts.action > 0 ? 'action' : 'events') : work.status === 'error' ? 'events' : null)

  useEffect(() => {
    if (firstView === null && opening !== null) {
      setFirstView(opening)
    }
  }, [firstView, opening])

  const view = asked.view ?? opening

  /* AFTER A DECISION THE WINDOW GOES ON TO THE NEXT TASK OF THE WORK LIST, chosen by its identity in the order the
     window was opened with, so a line that moved does not skip a task. The window of the comments of an event stays
     while any comment of that event waits (it holds all of them, so one decided leaves the others in front of the
     reader), and goes on only when the last is decided. */
  useEffect(() => {
    if (opened?.act !== 'work' || tasksKey === null) {
      return
    }

    const ids = tasksKey.split(',')
    const events = eventsKey.split(',')
    const still = new Set(ids)

    if (opened.event === null ? still.has(opened.id) : events.includes(String(opened.event))) {
      return
    }

    const next = opened.order.slice(opened.order.indexOf(opened.id) + 1).find((id) => still.has(id))

    if (next === undefined) {
      setOpened(null)

      return
    }

    /* On a comment the window is the window of its event, on any other task there is no event. */
    const nextEvent = events[ids.indexOf(next)]

    setOpened({ ...opened, id: next, event: nextEvent ? Number(nextEvent) : null })
  }, [opened, tasksKey, eventsKey])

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

  if (events.status !== 'ready' || races.status !== 'ready' || view === null) {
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
     Rečenica šta nije uspelo i dugme „Ponovi”; pretraga, izbor i mesto u spisku ostaju”): the results, the comments,
     the members, and what waits. The table stands, because the events and the races are here. */
  const failedBeside = [scored, unscored, comments, runners, work].flatMap((read) =>
    read.status === 'error' ? [read] : [],
  )

  const everyRace = races.data
  const everyEvent = events.data

  /** „Obriši događaj?”, from the column Akcije or from the window, with what goes with the event as far as it is known. */
  function askToDelete(event: BtlEvent) {
    const mine = everyRace.filter((race) => race.eventId === event.id)
    const goes = whatGoesWithAnEvent(event.id, everyRace, waiting, dataOr(comments, null))

    setOpened({
      act: 'deleteEvent',
      event,
      races: mine.length,
      results: allResults === null ? null : resultsAt(allResults, mine),
      reports: goes.reports,
      comments: goes.comments,
    })
  }

  /** The window of every comment of an event put away. */
  function closeTheComments() {
    setOpened(null)
  }

  /** A window of the work list opened on this task, with the order of the list as it stands now. */
  function openTheTask(task: EventTask, lines: readonly WorkLine[]) {
    setOpened({
      act: 'work',
      id: task.item.id,
      order: workOrder(lines).map((one) => one.item.id),
      event: task.kind === 'comment' ? task.event.id : null,
    })
  }

  /** The window of the work list as it stands: the task it is open on, where it is, and what comes after it. */
  function theWorkWindow(open: { id: string; order: readonly string[]; event: number | null }) {
    const all = allTasks
    /* A window of comments is found by its event, since the comment it was opened on may be decided while another waits.
       Nothing for the one drawing between a decision that took the task and the effect above that moves on. */
    const task =
      open.event === null
        ? all.find((one) => one.item.id === open.id)
        : all.find((one) => one.kind === 'comment' && one.event.id === open.event)

    if (task === undefined) {
      return null
    }

    const close = () => setOpened(null)
    const order = open.order.flatMap((id) => all.filter((one) => one.item.id === id))
    const at = order.findIndex((one) => one.item.id === open.id) + 1
    if (task.kind === 'comment') {
      /* What comes after the comments of this event: the next task of the order it was opened with that is not one of them. */
      const after = open.order
        .slice(open.order.indexOf(open.id) + 1)
        .flatMap((id) => all.filter((one) => one.item.id === id && !(one.kind === 'comment' && one.event.id === open.event)))[0]

      return (
        <CommentsWindow
          key={`comments-${String(task.event.id)}`}
          event={task.event.id}
          name={task.event.name}
          races={everyRace}
          results={allResults}
          next={after}
          onClose={close}
        />
      )
    }

    return (
      <RunWindow
        key={task.item.id}
        task={task}
        counted={allResults === null ? undefined : countedFor(task.item, allResults)}
        at={at}
        count={order.length}
        next={order[at]}
        frozen={frozen}
        events={everyEvent}
        races={everyRace}
        onClose={close}
      />
    )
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
        events={eventsShown(everyEvent)}
        races={everyRace}
        results={allResults}
        resultsFailed={[scored, unscored].some((read) => read.status === 'error')}
        comments={dataOr(comments, null)}
        runners={dataOr(runners, [])}
        work={theWork}
        waiting={waiting}
        frozen={frozen}
        today={today}
        view={view}
        kinds={asked.kinds}
        period={period}
        year={year}
        term={term}
        page={params.get(PAGE_PARAM)}
        onTerm={setTerm}
        onChoose={(nextPeriod, nextYear) => setParams(addressWith(params, nextPeriod, nextYear), { replace: true })}
        onView={(nextView, nextKinds) => setParams(addressWithView(params, nextView, nextKinds), { replace: true })}
        onWindow={openTheWindow}
        onOpen={setOpened}
        onTask={openTheTask}
        onDeleteEvent={askToDelete}
        onSaid={say}
      />
      {/* ONLY ON AN EVENT THE SCREEN HAS, where the address names one: a stale link of the calendar or a bookmark that names
          an event which is not there draws the table and no window, rather than a blank form that would make an event nobody
          meant to make (the old screen's rule, measured 29.09.2026, `event/eventActions.test.tsx`). */}
      {dataAsked !== undefined &&
        (dataAsked.word === 'nov' || everyEvent.some((one) => String(one.id) === dataAsked.value)) && (
        <EventData
          key={`${dataAsked.word}=${dataAsked.value}`}
          asked={dataAsked}
          events={everyEvent}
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
          reports={opened.reports}
          comments={opened.comments}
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
          reports={opened.reports}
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
          corrections={opened.corrections}
          season={seasonSentenceOf(opened.race.date, frozen)}
          onDone={() => {
            setOpened(null)
            say(t('eventTable.resultGone', { who: opened.who, race: opened.race.name }))
          }}
          onClose={() => setOpened(null)}
        />
      )}
      {opened?.act === 'work' && theWorkWindow(opened)}
      {opened?.act === 'comments' && (
        <CommentsWindow
          key={`all-comments-${String(opened.event.id)}`}
          event={opened.event.id}
          name={opened.event.name}
          races={everyRace}
          results={allResults}
          next={undefined}
          published={comments.status === 'ready' ? publishedAt(comments.data, everyEvent, opened.event.id) : null}
          /* The cards of the queue stand while a comment of this event waits, the filter the queue itself applies
             (`PendingQueue`, `onlyAbout`); while what waits is not known they stand too, and say what they find. */
          waiting={waiting === null || waiting.comments.some((one) => one.subjectId === String(opened.event.id))}
          onSaid={say}
          onClose={closeTheComments}
        />
      )}
      <Toast said={said} />
    </div>
  )
}

/** Whether a new race standing on its own answers what was typed: by its names, its town or its member. */
function looseMatches(task: RunTask, runners: readonly Runner[], term: string): boolean {
  const asked = folded(term.trim())

  return (
    asked === '' ||
    folded(`${task.item.subject} ${task.item.eventName ?? ''} ${task.item.city}`).includes(asked) ||
    membersMatching(runners, term).has(task.item.memberNumber)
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
  work,
  waiting,
  frozen,
  today,
  view,
  kinds,
  period,
  year,
  term,
  page: pageAsked,
  onTerm,
  onChoose,
  onView,
  onWindow,
  onOpen,
  onTask,
  onDeleteEvent,
  onSaid,
}: {
  events: BtlEvent[]
  races: Race[]
  results: Result[] | null
  resultsFailed: boolean
  comments: EventComment[] | null
  runners: Runner[]
  /** The work list, or nothing while what waits is not known. */
  work: EventWork | null
  waiting: Waiting | null
  frozen: readonly number[] | null
  today: string
  view: EventView
  kinds: ReadonlySet<EventTaskKind>
  period: Period
  year: number | null
  term: string
  page: string | null
  onTerm: (term: string) => void
  onChoose: (period: Period, year: number | null) => void
  onView: (view: EventView, kinds: ReadonlySet<EventTaskKind>) => void
  onWindow: (word: 'nov' | 'izmena' | 'kopija', value: string) => void
  onOpen: (opened: Opened) => void
  onTask: (task: EventTask, lines: readonly WorkLine[]) => void
  onDeleteEvent: (event: BtlEvent) => void
  onSaid: (words: ReactNode) => void
}) {
  const { t } = useI18n()
  const found = useMemo(
    () => search(events, races, results ?? [], runners, term, waiting?.runs ?? []),
    [events, races, results, runners, term, waiting],
  )
  const kept = (from: BtlEvent[]) => (found === null ? from : from.filter((event) => found.events.has(event.id)))
  const theWork: EventWork = work ?? { byEvent: new Map(), loose: [] }
  /* A new race standing on its own is kept by a search the way an event is: by its names, its town or its member. */
  const searched: EventWork = { byEvent: theWork.byEvent, loose: theWork.loose.filter((task) => looseMatches(task, runners, term)) }
  const counts = work === null ? null : countsOf(work)
  const actionLines = linesOfAction(kept(events), searched, kinds)
  /* THE GROUP REVIEW („Odobri sve”, the plan `grupni-pregled-plan-v1.html`): what „Zahteva akciju” shows at this moment,
     the kinds chosen and the search, over every page and not only the one drawn (the plan, §1), frozen when the window
     opens. The button is drawn only where something of it may go into a group (question 4: „„Odobri sve” se ne crta kad
     nijedna stavka nije podobna”). */
  const [group, setGroup] = useState<{
    scope: { fit: NonEmpty<GroupTask>; barred: Scope['barred'] }
    ids: ReadonlySet<string>
  } | null>(null)
  const inAction = workOrder(actionLines)
  const scopeNow = scopeOf(inAction, races, results)
  const fitNow = scopeNow.fit
  /* WHERE THE FOCUS GOES WHEN THE REVIEW CLOSES AND ITS BUTTON IS NO MORE (owner, 22.12.2026, PDL „grupni pregled, Događaji”, (f):
     „Kad posle zatvaranja prozora dugmeta „Odobri sve” više nema, fokus ide na naslov radne liste „Zahteva akciju”.”): where
     the sheet gave the focus back to the button that opened it, the focus is there and nothing is done; where that button has
     left (everything fit was approved, so nothing of the list may go into a group) the focus is on the body, and the title of
     the work list is the pressed one of the views, which says „Zahteva akciju”. */
  const [justClosed, setJustClosed] = useState(false)
  const buttonGone = !nonEmpty(fitNow)

  useEffect(() => {
    if (!justClosed) {
      return
    }

    setJustClosed(false)

    /* Where the button is still drawn, putting the focus back on it is `Prompt`'s, and is left to it. */
    if (!buttonGone || (document.activeElement !== null && document.activeElement !== document.body)) {
      return
    }

    for (const views of document.querySelectorAll('[role="group"]')) {
      if (views.getAttribute('aria-label') === t('eventTable.work.views')) {
        views.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
      }
    }
  }, [justClosed, buttonGone, t])
  /* What came into the work list while the window stood, of the kinds and the search it was opened with (the plan, §1:
     „Stavka koja stigne dok je prozor otvoren ne ulazi u ovaj pregled”). */
  const arrived = group === null ? 0 : inAction.filter((task) => !group.ids.has(task.item.id)).length
  /* THE ORDER A WINDOW GOES ON IN IS THE WHOLE WORK LIST, every kind, whatever view the window was opened from. */
  const everyLine = linesOfAction(events, theWork, new Set(EVENT_TASKS))
  const shown =
    view === 'action' ? actionLines : linesOfPeriod(kept(inPeriod(events, period, year, today)), searched, period, year, today)
  const page = pageFrom(pageAsked, shown.length)
  const rows = onePage(shown, page)
  const years = yearsOf(events)
  const other: Period = period === 'past' ? 'upcoming' : 'past'
  /* WHERE A SEARCH THAT FOUND NOTHING HERE WOULD FIND SOMETHING (owner, 19.12.2026: „pretraga bez pogotka u izabranom
     delu kaže gde ima pogodaka („U Prošlim nema pogotka; u Predstojećim ima 2”) uz link koji prebacuje izbor”): the
     other period in the same year, then this period in every year, then the other in every year. */
  const elsewhere =
    view === 'action' || found === null || shown.length > 0
      ? null
      : ([
          { period: other, year },
          ...(year === null ? [] : [{ period, year: null }, { period: other, year: null }]),
        ]
          .map((place) => ({ ...place, count: kept(inPeriod(events, place.period, place.year, today)).length }))
          .find((place) => place.count > 0) ?? null)

  /* THE ARROWS WALK THE TASKS OF THE TABLE (the plan: „u tabeli strelice i Enter otvaraju sledeću stavku”): Up and Down
     move between the words that open a task, and Enter is the word's own press, which opens its window. A letter never
     decides from the table (owner, 19.12.2026: „taster O odobrava u njemu, nikad iz tabele”). */
  function walkTheTasks(pressed: KeyboardEvent<HTMLTableElement>) {
    const all = [...pressed.currentTarget.querySelectorAll<HTMLElement>('[data-task]')]
    const from = all.findIndex((one) => one === pressed.target)

    if (from === -1 || (pressed.key !== 'ArrowDown' && pressed.key !== 'ArrowUp')) {
      return
    }

    const to = all[from + (pressed.key === 'ArrowDown' ? 1 : -1)]

    if (to !== undefined) {
      pressed.preventDefault()
      to.focus()
    }
  }

  return (
    <>
      <FilterRow
        label={t('eventTable.work.views')}
        operational={[
          { key: 'events', label: t('eventTable.work.eventsView') },
          { key: 'action', label: t('eventTable.work.action'), ...(counts === null ? {} : { count: counts.action }) },
        ]}
        value={view}
        onChange={(next: EventView) => onView(next, kinds)}
        kinds={
          view === 'action' && counts !== null
            ? EVENT_TASKS.map((kind) => ({
                key: kind,
                label: t(`eventTable.work.kind.${kind}`),
                count: counts.kinds[kind],
                on: kinds.has(kind),
              }))
            : undefined
        }
        kindsLabel={t('eventTable.work.kinds')}
        onKind={(kind: EventTaskKind) => {
          const now = new Set(kinds)

          if (now.has(kind)) {
            now.delete(kind)
          } else {
            now.add(kind)
          }

          onView(view, now)
        }}
      >
        <div className="event-table__tools">
          {/* „Zahteva akciju” knows no period (the plan: „izbor „Prošli” i godine se u tom prikazu ne vide”). */}
          {view === 'events' && (
            <>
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
            </>
          )}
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
          {view === 'action' && nonEmpty(fitNow) && (
            <button
              type="button"
              className="button button--secondary"
              onClick={() =>
                setGroup({ scope: { fit: fitNow, barred: scopeNow.barred }, ids: new Set(inAction.map((task) => task.item.id)) })
              }
            >
              {t('groupReview.open')}
            </button>
          )}
          <button type="button" className="button event-table__new" onClick={() => onWindow('nov', '')}>
            {t('eventTable.newEvent')}
          </button>
        </div>
      </FilterRow>

      {view === 'action' && theFreezeIsComing(today, frozen) && (
        <p className="event-table__season">{t('eventTable.freezeComing')}</p>
      )}

      {view === 'action' && work === null ? (
        <p className="event-table__empty">{t('eventTable.loading')}</p>
      ) : rows.length === 0 ? (
        <p className="event-table__empty" role="status">
          {view === 'action'
            ? found === null
              ? t(counts !== null && counts.action > 0 ? 'eventTable.work.noneOfTheKind' : 'eventTable.work.nothingWaits')
              : t('eventTable.work.noHit', { term: term.trim() })
            : found === null
              ? t(period === 'past' ? 'eventTable.nonePast' : 'eventTable.noneUpcoming')
              : t(`eventTable.noHit${period === 'past' ? 'Past' : 'Upcoming'}${year === null ? '' : 'Year'}`, {
                  term: term.trim(),
                  year: year ?? '',
                })}
          {elsewhere !== null && (
            <>
              {' '}
              <button type="button" className="event-table__link" onClick={() => onChoose(elsewhere.period, elsewhere.year)}>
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
          <table
            className="event-table__table"
            role="treegrid"
            aria-label={t('eventTable.table')}
            onKeyDown={walkTheTasks}
          >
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
              {rows.map((line) =>
                line.sort === 'newRace' ? (
                  <LooseNewRace
                    key={`new-${line.task.item.id}`}
                    task={line.task}
                    onTask={(task) => onTask(task, everyLine)}
                  />
                ) : (
                  <EventLines
                    key={`${view}-${String(line.event.id)}`}
                    event={line.event}
                    races={racesOf(races, line.event.id)}
                    results={results}
                    tasks={work === null ? null : line.tasks}
                    inTheWorkList={view === 'action'}
                    frozen={frozen}
                    waitingRuns={waiting?.runs ?? null}
                    counting={t(resultsFailed ? 'eventTable.notCounted' : 'eventTable.counting')}
                    comments={comments === null ? null : commentsAt(comments, events, line.event.id)}
                    runners={runners}
                    unfoldedBySearch={found?.unfold.get(line.event.id) ?? null}
                    onWindow={onWindow}
                    onOpen={onOpen}
                    onTask={(task) => onTask(task, everyLine)}
                    onDeleteEvent={onDeleteEvent}
                    onSaid={onSaid}
                  />
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      <Pager page={page} rows={shown.length} label={t('eventTable.pages')} />
      {group !== null && (
        <GroupReview
          scope={group.scope}
          arrived={arrived}
          results={results}
          frozen={frozen}
          onClose={() => {
            setGroup(null)
            setJustClosed(true)
          }}
        />
      )}
    </>
  )
}

/**
 * A NEW RACE STANDING ON ITS OWN DAY, before the calendar holds its event (owner, 20.12.2026: „Prijava rezultata sa
 * trke koje nema u kalendaru stoji i u „Prošli”, na svom datumu, sa narandžastom radnjom „Upiši trku”, pre nego što
 * odobrenjem nastanu događaj i trka”). Its name is not a link, because there is no event yet (the plan: „ime u njemu
 * nije link, jer događaja još nema”).
 */
function LooseNewRace({ task, onTask }: { task: RunTask; onTask: (task: EventTask) => void }) {
  const { locale, t } = useI18n()
  const one = task.item
  const name = nameOfANewRace(task)

  return (
    <tr className="event-table__row event-table__row--event event-table__row--attention" aria-level={1}>
      <td className="event-table__date" data-head={t('eventTable.columns.date')}>
        {formatNumericDate(task.day)}
      </td>
      <td className="event-table__name" data-head={t('eventTable.columns.name')}>
        <Cut whole={`${name} · ${t('eventTable.work.outsideCalendar')}`} />
      </td>
      <td className="event-table__place" data-head={t('eventTable.columns.place')}>
        <Cut whole={[one.city, countryName(one.country)].filter(Boolean).join(', ')} />
      </td>
      <td className="event-table__results" data-head={t('eventTable.columns.results')}>
        <span className="event-table__count">
          {`${t('eventTable.work.report')} · ${figureOf(one.raceKind, task.counted, locale)}`}
        </span>
        <TaskButton
          task={task}
          word={t('eventTable.work.placeRace')}
          name={t('eventTable.work.placeRaceNamed', { name, who: one.who })}
          onTask={onTask}
        />
      </td>
      <td className="event-table__comments" aria-hidden="true" />
      <td className="event-table__actions" aria-hidden="true" />
    </tr>
  )
}

/** The orange word that opens a task's window: the task waits, and the word says what the window decides. */
function TaskButton({
  task,
  word,
  name,
  onTask,
}: {
  task: EventTask
  word: string
  name: string
  onTask: (task: EventTask) => void
}) {
  return (
    <button
      type="button"
      className="event-table__link event-table__link--attention"
      data-task={task.item.id}
      aria-label={name}
      onClick={() => onTask(task)}
    >
      {word}
    </button>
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

/** The sentence of the season above a row being entered or changed (the plan: „Ista rečenica iznad reda za unos,
 *  odnosno iznad dugmadi; unos je dozvoljen”), or nothing. */
function SeasonLine({ day, frozen }: { day: string; frozen: readonly number[] | null }) {
  const { t } = useI18n()
  const season = seasonSentenceOf(day, frozen)

  if (season === null) {
    return null
  }

  return (
    <tr className="event-table__row event-table__row--season">
      <td colSpan={6} className="event-table__season">
        {season.said === 'before' ? t('eventTable.season.before') : t('eventTable.season.frozen', { season: season.season })}
      </td>
    </tr>
  )
}

/**
 * A RUN WAITING UNDER ITS RACE: a report with its time and an orange „Odobri”, or a correction with what is counted and
 * what is asked (owner, 19.12.2026: „ako treba da se odobri, može da stoji pored Approve run”; „Red ispravke već
 * uračunatog rezultata pokazuje i uračunatu vrednost”). The column „Akcije” is empty: refusing is in the window, never a
 * deletion (the plan: „kod prijave i ispravke prazno”).
 */
function WaitingRow({
  task,
  race,
  results,
  onTask,
}: {
  task: RunTask
  race: Race
  results: Result[] | null
  onTask: (task: EventTask) => void
}) {
  const { locale, t } = useI18n()
  const one = task.item
  const who = one.who
  const asked = figureOf(one.raceKind, task.counted, locale)
  const counted = results === null ? undefined : countedFor(one, results)
  const correction = task.kind === 'correction'

  return (
    <tr className="event-table__row event-table__row--result event-table__row--attention" aria-level={3}>
      <td className="event-table__date" aria-hidden="true" />
      <td className="event-table__name" data-head={t('eventTable.columns.member')}>
        <span className="event-table__who">
          <Link className="event-table__member" to={`/${locale}/takmicar/${one.memberNumber}`} title={who}>
            {who}
          </Link>
          <span className="event-table__number">· {one.memberNumber}</span>
        </span>
      </td>
      <td className="event-table__place" aria-hidden="true" />
      <td className="event-table__results" data-head={t('eventTable.columns.result')}>
        <span className="event-table__count">
          {correction && counted !== undefined ? `${resultShown(counted, race, locale)} → ${asked}` : asked}
        </span>
        <TaskButton
          task={task}
          word={t(correction ? 'eventTable.work.approveCorrection' : 'review.approve')}
          name={t(correction ? 'eventTable.work.approveCorrectionNamed' : 'eventTable.work.approveNamed', {
            who,
            race: race.name,
          })}
          onTask={onTask}
        />
      </td>
      <td className="event-table__comments" aria-hidden="true" />
      <td className="event-table__actions" aria-hidden="true" />
    </tr>
  )
}

/**
 * A NEW RACE UNDER THE EVENT ITS MEMBER CHOSE, beside the event's races (owner, 21.12.2026, (b): „Prijava nove trke
 * koja je izabrala postojeći događaj stoji kao red ispod tog događaja, uz njegove trke”), with its orange „Upiši trku”.
 */
function NewRaceUnder({ task, event, onTask }: { task: RunTask; event: BtlEvent; onTask: (task: EventTask) => void }) {
  const { locale, t } = useI18n()
  const one = task.item

  return (
    <tr className="event-table__row event-table__row--race event-table__row--attention" aria-level={2}>
      <td className="event-table__date" data-head={t('eventTable.columns.date')}>
        {dayUnderItsEvent(task, event)}
      </td>
      <td className="event-table__name" data-head={t('eventTable.columns.name')}>
        <Cut whole={`${one.subject} · ${t('eventTable.work.outsideCalendar')}`} />
      </td>
      <td className="event-table__place" data-head={t('eventTable.columns.place')}>
        <Cut whole={measureOfANewRace(task, locale)} />
      </td>
      <td className="event-table__results" data-head={t('eventTable.columns.results')}>
        <span className="event-table__count">
          {`${t('eventTable.work.report')} · ${figureOf(one.raceKind, task.counted, locale)}`}
        </span>
        <TaskButton
          task={task}
          word={t('eventTable.work.placeRace')}
          name={t('eventTable.work.placeRaceNamed', { name: one.subject, who: one.who })}
          onTask={onTask}
        />
      </td>
      <td className="event-table__comments" aria-hidden="true" />
      <td className="event-table__actions" aria-hidden="true" />
    </tr>
  )
}

/** One event and, unfolded, its races and their results, each in one line. */
function EventLines({
  event,
  races,
  results,
  tasks,
  inTheWorkList,
  frozen,
  waitingRuns,
  counting,
  comments,
  runners,
  unfoldedBySearch,
  onWindow,
  onOpen,
  onTask,
  onDeleteEvent,
  onSaid,
}: {
  event: BtlEvent
  races: Race[]
  results: Result[] | null
  /** What waits at the event, or nothing while what waits is not known (then nothing is said of it). */
  tasks: readonly EventTask[] | null
  /** Drawn in „Zahteva akciju”: unfolded at once, and only on what waits (the plan: „svaki raširen samo na ono što
   *  čeka”). */
  inTheWorkList: boolean
  frozen: readonly number[] | null
  /** Every run waiting, for what a deletion takes with it, or nothing while not known. */
  waitingRuns: readonly WaitingRun[] | null
  /** What the column says while the results are not here: on their way, or failed. */
  counting: string
  comments: number | null
  runners: Runner[]
  unfoldedBySearch: ReadonlySet<number> | null
  onWindow: (word: 'nov' | 'izmena' | 'kopija', value: string) => void
  onOpen: (opened: Opened) => void
  onTask: (task: EventTask) => void
  onDeleteEvent: (event: BtlEvent) => void
  onSaid: (words: ReactNode) => void
}) {
  const { locale, t } = useI18n()
  /* Unfolded where the reader unfolded it, where a search for a member found him on it (owner, 19.12.2026: „pokazuje
     događaje na kojima ima rezultat …, raširene do njegovih redova”), and in the work list from the start. */
  const [flipped, setFlipped] = useState<boolean | null>(null)
  const open = flipped ?? (inTheWorkList || unfoldedBySearch !== null)
  const [racesFlipped, setRacesFlipped] = useState<ReadonlyMap<number, boolean>>(new Map())
  const [entering, setEntering] = useState<number | null>(null)
  const [editing, setEditing] = useState<number | null>(null)
  const scored = event.kind !== 'unscored'
  const resultCount = results === null ? null : resultsAt(results, races)
  const known = tasks ?? []
  const runsWaiting = runsWaitingAt(known).length
  const commentsWaiting = commentsWaitingAt(known)
  const firstComment = commentsWaiting[0]
  /* „Komentari N · M čeka”; with none published only „M čeka”, never „Komentari 0” (owner, 21.12.2026, faza 2, (c):
     „piše samo „N čeka” (npr. „1 čeka”), bez „Komentari 0””); with nothing waiting „Komentari N”; empty where there is
     neither, or the published are not known and nothing waits. */
  const commentWords = [
    ...(comments === null || comments === 0 ? [] : [t('eventTable.comments', { count: comments })]),
    ...(commentsWaiting.length === 0 ? [] : [t('eventTable.work.waiting', { count: commentsWaiting.length })]),
  ].join(' · ')
  /* In the work list only the races with a run waiting are drawn, and under them only what waits. */
  const drawnRaces = inTheWorkList ? races.filter((race) => waitingAtRace(known, race.id).length > 0) : races

  /* An unfolded event shows every race and every result at once (the plan: „raširen događaj odmah pokazuje sve trke i
     sve rezultate, bez trećeg klika”); under a search for a member, the races he did not run stay folded. */
  const raceOpen = (race: Race) =>
    racesFlipped.get(race.id) ?? (inTheWorkList || unfoldedBySearch === null || unfoldedBySearch.has(race.id))

  function flipRace(race: Race, to: boolean) {
    setRacesFlipped((was) => new Map(was).set(race.id, to))
  }

  const counts =
    resultCount === null
      ? counting
      : `${t('eventTable.races', { count: races.length })} · ${t('eventTable.results', { count: resultCount })}`

  return (
    <>
      <tr
        className={
          known.length > 0
            ? 'event-table__row event-table__row--event event-table__row--attention'
            : 'event-table__row event-table__row--event'
        }
        aria-level={1}
        aria-expanded={open}
      >
        <td className="event-table__date" data-head={t('eventTable.columns.date')}>
          {formatNumericDate(event.date)}
        </td>
        <td className="event-table__name" data-head={t('eventTable.columns.name')}>
          <Fold open={open} name={event.name} onFlip={setFlipped} />
          {/* THE NAME, AND BESIDE IT A SMALL GREY „NEBODOVAN” WHERE THE RACES OF THE EVENT ARE NOT SCORED (owner,
              21.12.2026, PDL „Događaji faza 4 (prelaz)”, (a): „Tabela Događaja nosi sitnu sivu oznaku „nebodovan” uz naziv
              događaja čije se trke ne boduju”), in the word of the owner, lower case, and not the kind's name. Text beside the
              button and not in its name, so a reader of the screen hears it in the cell after the name, and the name is what
              is cut where the row is narrow, never the mark. */}
          <span className="event-table__titled">
            <button
              type="button"
              className="event-table__open"
              title={event.name}
              aria-label={t('eventTable.dataOf', { name: event.name })}
              onClick={() => onWindow('izmena', String(event.id))}
            >
              {event.name}
            </button>
            {event.kind === 'unscored' && <span className="event-table__unscored">{t('eventTable.unscoredMark')}</span>}
          </span>
        </td>
        <td className="event-table__place" data-head={t('eventTable.columns.place')}>
          <Cut whole={placeOf(event)} />
        </td>
        <td className="event-table__results" data-head={t('eventTable.columns.results')}>
          <span className="event-table__count">
            {counts}
            {runsWaiting > 0 && <span className="event-table__waiting"> · {t('eventTable.work.waiting', { count: runsWaiting })}</span>}
          </span>
        </td>
        <td className="event-table__comments" data-head={t('eventTable.columns.comments')}>
          {inTheWorkList && firstComment !== undefined ? (
            /* In the work list, the window of the comments that wait (owner, 21.12.2026, faza 2, (a), and faza 3, (e):
               „Prozor otvoren iz radne liste („Zahteva akciju”) pokazuje samo komentare koji čekaju, kao u fazi 2”). */
            <TaskButton
              task={firstComment}
              word={commentWords}
              name={t('eventTable.work.commentsNamed', { name: event.name, count: commentsWaiting.length })}
              onTask={onTask}
            />
          ) : commentWords !== '' && !inTheWorkList ? (
            /* On the screen „Događaji”, the window of every comment of the event, what waits and what is published
               (faza 3, (e): „pun prozor (čekaju i objavljeni) otvara se sa ekrana „Događaji””), orange while one waits.
               It stays a task the arrows walk to while one waits. */
            <button
              type="button"
              className={
                firstComment === undefined ? 'event-table__link' : 'event-table__link event-table__link--attention'
              }
              data-task={firstComment?.item.id}
              aria-label={t('eventTable.commentsOpenNamed', { words: commentWords, name: event.name })}
              onClick={() => onOpen({ act: 'comments', event })}
            >
              {commentWords}
            </button>
          ) : commentWords !== '' ? (
            /* In the work list a row where no comment waits opens nothing: what is published is not a task, and the
               window of the work list holds only what waits (faza 3, (e)). */
            <span>{commentWords}</span>
          ) : comments === null ? null : (
            <span className="event-table__quiet">{t('eventTable.noComments')}</span>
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
        drawnRaces.map((race) => {
          const ran = results === null ? null : resultsOf(results, race.id, scored)
          const unfolded = raceOpen(race)
          const waitingHere = waitingAtRace(known, race.id).toSorted(byAge)

          return (
            <Fragment key={race.id}>
              <tr
                className={
                  waitingHere.length > 0
                    ? 'event-table__row event-table__row--race event-table__row--attention'
                    : 'event-table__row event-table__row--race'
                }
                aria-level={2}
                aria-expanded={unfolded}
              >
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
                    {waitingHere.length > 0 && (
                      <span className="event-table__waiting"> · {t('eventTable.work.waiting', { count: waitingHere.length })}</span>
                    )}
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
                      onClick={() =>
                        onOpen({
                          act: 'deleteRace',
                          race,
                          results: ran === null ? null : ran.length,
                          reports: reportsAtRace(race.id, waitingRuns),
                        })
                      }
                    />
                  </span>
                </td>
              </tr>
              {unfolded && entering === race.id && <SeasonLine day={race.date} frozen={frozen} />}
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
                !inTheWorkList &&
                (ran ?? []).map((result) => {
                  const who = whoseName(result, runners, t)

                  return editing === result.id ? (
                    <Fragment key={result.id}>
                      <SeasonLine day={race.date} frozen={frozen} />
                      <ResultEdit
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
                    </Fragment>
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
                              onOpen({
                                act: 'deleteResult',
                                result,
                                race,
                                who,
                                figure: resultShown(result, race, locale),
                                corrections: correctionsOfResult(result, waitingRuns),
                              })
                            }
                          />
                        </span>
                      </td>
                    </tr>
                  )
                })}
              {unfolded &&
                waitingHere.map((task) => (
                  <WaitingRow key={task.item.id} task={task} race={race} results={results} onTask={onTask} />
                ))}
            </Fragment>
          )
        })}
      {open &&
        newRacesAt(known)
          .toSorted(byAge)
          .map((task) => <NewRaceUnder key={task.item.id} task={task} event={event} onTask={onTask} />)}
    </>
  )
}
