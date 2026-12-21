import { FIRST_SEASON } from '../../data/season'
import type { BtlEvent, EventComment, PendingItem, Race, Result, WaitingRun } from '../../data/types'
import { raceKind } from '../../data/raceKind'
import { formatDistance, formatDuration, formatNumericDate } from '../../i18n/format'
import { countedOf, onARaceNotInTheCalendar, type Counted } from './runDecision'
import type { Period } from './eventTableList'

/*
 * THE WORK LIST OF THE SCREEN „DOGAĐAJI”, PHASE 2 (the plan of 20.12.2026, „Faza 2: radna lista. „Zahteva akciju” sa
 * četiri vrste, prozori Prijava rezultata, Ispravka i Upiši trku sa svim današnjim radnjama i prečicama, … broj uz
 * „Događaji” bez nule, rečenice zamrznute sezone”), worked out here once, so the table, the number beside the view, the
 * number in the navigation and the question before a deletion are counted off one function and cannot part.
 */

/** The four kinds of a task, in the order the plan lists them: „Prijave”, „Ispravke”, „Nove trke”, „Komentari”. */
export const EVENT_TASKS = ['report', 'correction', 'newRace', 'comment'] as const

export type EventTaskKind = (typeof EVENT_TASKS)[number]

/**
 * A run waiting on the administration, by its kind, with the four figures it would be counted at and the day it was RUN
 * (never the day it was sent): both are there on every run, and a row without them is not a run (`taskOfRun`).
 */
export type RunTask = { kind: 'report' | 'correction' | 'newRace'; item: WaitingRun; counted: Counted; day: string }

/** A comment with its text waiting to be published (a mark alone is published at once and never waits), and the event of
 *  the screen it is about. */
export type CommentTask = { kind: 'comment'; item: PendingItem; event: BtlEvent }

export type EventTask = RunTask | CommentTask

/**
 * WHICH TASK A WAITING RUN IS, or nothing.
 *
 * <p>A correction is what the server says it is (`kind = 'correction'`, read off V32's pointer), and a correction always
 * names its race (`result_submission_a_correction_keeps_the_race_it_corrects`), so the two kinds never meet. A run on a
 * race the calendar does not hold is the one predicate the old queue asks (`onARaceNotInTheCalendar`). A results row
 * naming no run at all (V10 permits it, nothing writes one) is nothing here: it has no figures and no day, so it has no
 * place in the table and is neither drawn nor counted (PDL, „Događaji faza 2”, derived 21.12.2026).
 */
export function taskOfRun(run: WaitingRun): RunTask | null {
  const counted = countedOf(run)

  if (counted === null || run.raceDate === null) {
    return null
  }

  const kind = run.kind === 'correction' ? 'correction' : onARaceNotInTheCalendar(run) ? 'newRace' : 'report'

  return { kind, item: run, counted, day: run.raceDate }
}

/**
 * THE TASKS, WHERE THEY STAND: under the event of the screen they belong to, or on their own.
 *
 * - A report and a correction stand under the event of their race.
 * - A comment stands under the event it is about, by the key (`subjectId`) and never by the name, which two seasons of
 *   one event share (PDL P6).
 * - A new race stands under the event the member chose, as a row beside its races (owner, 21.12.2026, (b): „Prijava nove
 *   trke koja je izabrala postojeći događaj stoji kao red ispod tog događaja”), and on its own day otherwise (owner,
 *   20.12.2026: „stoji i u „Prošli”, na svom datumu”).
 *
 * <p>A task whose event the screen does not draw (a training or a gathering, `eventsShown`) is neither drawn nor counted,
 * so the number never names work the screen cannot show. A new race whose chosen event is not drawn stands on its own.
 */
export type EventWork = {
  byEvent: ReadonlyMap<number, readonly EventTask[]>
  loose: readonly RunTask[]
}

export function workOf(
  shown: readonly BtlEvent[],
  races: readonly Race[],
  runs: readonly WaitingRun[],
  comments: readonly PendingItem[],
): EventWork {
  const drawn = new Map(shown.map((event) => [event.id, event]))
  const eventOfRace = new Map(races.map((race) => [race.id, race.eventId]))
  const byEvent = new Map<number, EventTask[]>()
  const loose: RunTask[] = []

  const under = (event: number, task: EventTask) => {
    byEvent.set(event, [...(byEvent.get(event) ?? []), task])
  }

  for (const item of runs) {
    const task = taskOfRun(item)

    if (task === null) {
      continue
    }

    /* A new race under the event its member chose, where the screen draws that event, and on its own otherwise. */
    const event = task.kind === 'newRace' ? item.eventId : (eventOfRace.get(item.raceId ?? NaN) ?? null)

    if (event !== null && drawn.has(event)) {
      under(event, task)
    } else if (task.kind === 'newRace') {
      loose.push(task)
    }
  }

  for (const item of comments) {
    const event = drawn.get(Number(item.subjectId))

    if (event !== undefined) {
      under(event.id, { kind: 'comment', item, event })
    }
  }

  return { byEvent, loose }
}

/** Every task of the work list, wherever it stands. */
export function everyTask(work: EventWork): EventTask[] {
  return [...[...work.byEvent.values()].flat(), ...work.loose]
}

/**
 * THE NUMBERS: of tasks and never of events (owner, 19.12.2026: „Broj uz „Događaji” i uz „Zahteva akciju” broji stavke
 * (prijave, ispravke, nove trke, komentari), ne događaje”), and of each kind for the choices of the work list.
 */
export function countsOf(work: EventWork): { action: number; kinds: Record<EventTaskKind, number> } {
  const kinds: Record<EventTaskKind, number> = { report: 0, correction: 0, newRace: 0, comment: 0 }

  for (const task of everyTask(work)) {
    kinds[task.kind] += 1
  }

  return { action: EVENT_TASKS.reduce((sum, kind) => sum + kinds[kind], 0), kinds }
}

/** The older of two tasks: by the day it was sent, then by its key, so two of one day keep a fixed order. */
export function byAge(one: { item: PendingItem }, other: { item: PendingItem }): number {
  return (
    one.item.date.localeCompare(other.item.date) ||
    one.item.id.localeCompare(other.item.id, undefined, { numeric: true })
  )
}

/** A line of the table: an event of the screen with its tasks, or a new race standing on its own day. */
export type WorkLine = { sort: 'event'; event: BtlEvent; tasks: readonly EventTask[] } | { sort: 'newRace'; task: RunTask }

/**
 * „ZAHTEVA AKCIJU”: the lines with a task of a kind chosen, the oldest task first whatever its kind (the plan: „najstarija
 * stavka prva bez obzira na vrstu”), an event standing by the oldest of its chosen tasks. „Zahteva akciju” knows no
 * period (the plan: „tamo je sve što čeka, iz bilo koje godine”).
 */
export function linesOfAction(shown: readonly BtlEvent[], work: EventWork, chosen: ReadonlySet<EventTaskKind>): WorkLine[] {
  const lines: { line: WorkLine; oldest: EventTask }[] = []

  for (const event of shown) {
    const tasks = (work.byEvent.get(event.id) ?? []).filter((task) => chosen.has(task.kind)).toSorted(byAge)
    const oldest = tasks[0]

    if (oldest !== undefined) {
      lines.push({ line: { sort: 'event', event, tasks }, oldest })
    }
  }

  for (const task of work.loose) {
    if (chosen.has(task.kind)) {
      lines.push({ line: { sort: 'newRace', task }, oldest: task })
    }
  }

  return lines.toSorted((one, other) => byAge(one.oldest, other.oldest)).map(({ line }) => line)
}

/**
 * THE ORDER A WINDOW GOES ON IN: every task of the work list, line by line as „Zahteva akciju” draws them and within a
 * line the oldest first (the plan: „Posle odluke prozor sam prelazi na sledeću stavku radne liste”).
 */
export function workOrder(lines: readonly WorkLine[]): EventTask[] {
  return lines.flatMap((line) => (line.sort === 'event' ? line.tasks : [line.task]))
}

/**
 * „PROŠLI” AND „PREDSTOJEĆI” WITH THE NEW RACES ON THEIR OWN DAYS among the events (owner, 20.12.2026: „stoji i u
 * „Prošli”, na svom datumu”), in the period's own order, filtered by the period and the year exactly as an event is.
 */
export function linesOfPeriod(
  inPeriod: readonly BtlEvent[],
  work: EventWork,
  period: Period,
  year: number | null,
  today: string,
): WorkLine[] {
  const own = work.loose.filter((task) => {
    const day = task.day

    /* Today's is „Prošli”, as an event of today is (`periodOf`). */
    return (day <= today ? 'past' : 'upcoming') === period && (year === null || Number(day.slice(0, 4)) === year)
  })
  const sign = period === 'past' ? -1 : 1
  const dated: { line: WorkLine; day: string; at: number }[] = [
    ...inPeriod.map((event, at) => ({ line: eventLine(event, work), day: event.date, at })),
    ...own.map((task, at) => ({ line: looseLine(task), day: task.day, at: inPeriod.length + at })),
  ]

  /* The events keep the order `inPeriod` gave them; a new race takes its place by its day, after the events of that day. */
  return dated.toSorted((one, other) => sign * one.day.localeCompare(other.day) || one.at - other.at).map(({ line }) => line)
}

function eventLine(event: BtlEvent, work: EventWork): WorkLine {
  return { sort: 'event', event, tasks: work.byEvent.get(event.id) ?? [] }
}

function looseLine(task: RunTask): WorkLine {
  return { sort: 'newRace', task }
}

/** The runs waiting at one race of the calendar: its reports and its corrections. */
export function waitingAtRace(tasks: readonly EventTask[], race: number): RunTask[] {
  return tasks.filter(
    (task): task is RunTask => (task.kind === 'report' || task.kind === 'correction') && task.item.raceId === race,
  )
}

/** The runs waiting at an event, every kind of run (the plan: „3 trke · 6 rezultata · 2 čekaju”); comments are not runs. */
export function runsWaitingAt(tasks: readonly EventTask[]): RunTask[] {
  return tasks.filter((task): task is RunTask => task.kind !== 'comment')
}

/** The new races under an event, beside its races (owner, 21.12.2026, (b)). */
export function newRacesAt(tasks: readonly EventTask[]): RunTask[] {
  return tasks.filter((task): task is RunTask => task.kind === 'newRace')
}

/** The comments of an event waiting to be published. */
export function commentsWaitingAt(tasks: readonly EventTask[]): CommentTask[] {
  return tasks.filter((task): task is CommentTask => task.kind === 'comment')
}

/**
 * THE COUNTED RESULT A CORRECTION WOULD REPLACE, as the row shows it beside what is asked (owner, 19.12.2026: „Red
 * ispravke već uračunatog rezultata pokazuje i uračunatu vrednost; prozor pokazuje traženo”).
 *
 * <p>Read off the results by the member and the race, with no field of the server's added (PDL, „Događaji faza 2”,
 * derived 21.12.2026): a member has one result at one race (`result_one_per_member_on_a_race`, V65), and the route that
 * writes a correction takes the race off the result it corrects. Nothing where the result is not among those read.
 */
export function countedFor(run: WaitingRun, results: readonly Result[]): Result | undefined {
  return results.find((result) => result.raceId === run.raceId && result.memberNumber === run.memberNumber)
}

/**
 * WHETHER THE AUTHOR OF A WAITING COMMENT STILL HAS AN APPROVED RESULT AT THE EVENT (owner, 20.12.2026, R4, 3: „Kad
 * autor izgubi poslednji rezultat na događaju, komentar na čekanju ostaje u radnoj listi uz upozorenje „Autor više nema
 * odobren rezultat na ovom događaju.” i obe radnje”). At a race of THIS event, not of an earlier edition: the sentence
 * says „na ovom događaju”. Nothing where the results are not known, so no warning is said that may not be true.
 */
export function authorHasAResult(
  comment: PendingItem,
  event: number,
  races: readonly Race[],
  results: readonly Result[] | null,
): boolean | null {
  if (results === null) {
    return null
  }

  const mine = new Set(races.filter((race) => race.eventId === event).map((race) => race.id))

  return results.some((result) => mine.has(result.raceId) && result.memberNumber === comment.memberNumber)
}

/**
 * WHAT GOES WITH AN EVENT BESIDES ITS RACES AND RESULTS (owner, 20.12.2026, (g): „Pitanje pred brisanje događaja broji
 * i prijave na čekanju i komentare tek u fazi 2”; R4, 5: „prijave i ispravke nestaju sa trkom ili rezultatom kao danas,
 * bez poruke članu; prozor potvrde to kaže brojem”). Exactly what the schema takes with it, and nothing more:
 *
 * - every report and correction at one of its races (`result_submission_race_fk … on delete cascade`, V10);
 * - every comment waiting on it (`comment_submission_event_fk … on delete cascade`, V30);
 * - every published comment OF THIS EVENT (`event_comment_event_fk … on delete cascade`, V7), and not those of the
 *   earlier editions the column „Komentari” counts beside them (owner, 20.12.2026, (h)): those stay with their event;
 * - and NOT a new race whose member chose this event: `result_submission_event_fk` is `on delete set null` (V66), so it
 *   stays waiting and only loses the event it named.
 *
 * <p>Each number is nothing where what it is counted from is not known, so nought is never said for unknown.
 */
export function whatGoesWithAnEvent(
  event: number,
  races: readonly Race[],
  waiting: { runs: readonly WaitingRun[]; comments: readonly PendingItem[] } | null,
  published: readonly EventComment[] | null,
): { reports: number | null; comments: number | null } {
  const mine = new Set(races.filter((race) => race.eventId === event).map((race) => race.id))

  return {
    reports: waiting === null ? null : waiting.runs.filter((run) => run.raceId !== null && mine.has(run.raceId)).length,
    comments:
      waiting === null || published === null
        ? null
        : waiting.comments.filter((one) => one.subjectId === String(event)).length +
          published.filter((one) => one.eventId === event).length,
  }
}

/** The reports and corrections that go with a race (`result_submission_race_fk`, V10), or nothing where not known. */
export function reportsAtRace(race: number, runs: readonly WaitingRun[] | null): number | null {
  return runs === null ? null : runs.filter((run) => run.raceId === race).length
}

/**
 * The correction that goes with a result (`result_submission_amends_fk … on delete cascade`, V32): the member's own at
 * that race, since a member has one result at one race (V65). Nothing where not known.
 */
export function correctionsOfResult(result: Result, runs: readonly WaitingRun[] | null): number | null {
  return runs === null
    ? null
    : runs.filter(
        (run) => run.kind === 'correction' && run.raceId === result.raceId && run.memberNumber === result.memberNumber,
      ).length
}

/**
 * WHICH SENTENCE OF THE SEASON A DECISION ABOUT A RUN ON THIS DAY CARRIES (the plan, „Zamrznuta sezona i godine pre
 * lige”), or nothing. The season is the day the race was RUN, never the day it was sent.
 *
 * - Before the first season: „Trka je pre prve sezone lige…”, never „zamrznuta” (the plan: „Nikad „zamrznuta””).
 * - A season the freeze has written down: „Sezona N je zamrznuta…”. The record decides and never the clock
 *   (`useFrozenSeasons`: „the record, never the clock”), so between 16:00 on 1 January and the moment the freeze has run
 *   the season is still live, as `data/frozen.ts` says of every reader.
 *
 * @param frozen the seasons the freeze has written down, or nothing while they are not known (nothing is said then)
 */
export function seasonSentenceOf(day: string, frozen: readonly number[] | null): { said: 'before' } | { said: 'frozen'; season: number } | null {
  const season = Number(day.slice(0, 4))

  if (season < FIRST_SEASON) {
    return { said: 'before' }
  }

  return frozen !== null && frozen.includes(season) ? { said: 'frozen', season } : null
}

/**
 * WHETHER „ZAHTEVA AKCIJU” SAYS WHAT 1 JANUARY BOOKS (the plan: „1. januar od 10:00 do 16:00: „Zahteva akciju” iznad
 * liste: „Do 16:00 se proknjižava sve što je stiglo do 10:00.””).
 *
 * <p>The portal's clock knows the day and not the hour (`clock/useClock.ts`), so this is said on 1 January for as long
 * as the season before is a season of the league and the freeze has not written it down, which is the window the
 * sentence is about (the freeze writes it at 16:00), and before 10:00 as well, where it is equally true. Derived, mine.
 */
export function theFreezeIsComing(today: string, frozen: readonly number[] | null): boolean {
  const season = Number(today.slice(0, 4)) - 1

  return today.slice(5) === '01-01' && frozen !== null && season >= FIRST_SEASON && !frozen.includes(season)
}

/** The words of the address for the two views and the four kinds, Serbian in every language (PDL P18). */
export const VIEW_PARAM = 'prikaz'
export const KINDS_PARAM = 'vrsta'

export type EventView = 'events' | 'action'

const VIEW_IN_ADDRESS = { events: 'dogadjaji', action: 'akcija' } satisfies Record<EventView, string>
const KIND_IN_ADDRESS = {
  report: 'prijave',
  correction: 'ispravke',
  newRace: 'nove-trke',
  comment: 'komentari',
} satisfies Record<EventTaskKind, string>

/** What the address says of the view and the kinds, or nothing where it says nothing (the shape of `teamTableList.ts`). */
export function viewInAddress(params: URLSearchParams): { view: EventView | null; kinds: ReadonlySet<EventTaskKind> } {
  const said = params.get(VIEW_PARAM)
  const kinds = params.get(KINDS_PARAM)

  return {
    view: said === VIEW_IN_ADDRESS.events ? 'events' : said === VIEW_IN_ADDRESS.action ? 'action' : null,
    kinds:
      kinds === null
        ? new Set(EVENT_TASKS)
        : new Set(EVENT_TASKS.filter((kind) => kinds.split(',').includes(KIND_IN_ADDRESS[kind]))),
  }
}

/** The address with a view and kinds written into it, every kind being written as no kind at all. */
export function addressWithView(params: URLSearchParams, view: EventView, kinds: ReadonlySet<EventTaskKind>): URLSearchParams {
  const next = new URLSearchParams(params)

  next.set(VIEW_PARAM, VIEW_IN_ADDRESS[view])

  if (EVENT_TASKS.every((kind) => kinds.has(kind))) {
    next.delete(KINDS_PARAM)
  } else {
    next.set(KINDS_PARAM, EVENT_TASKS.filter((kind) => kinds.has(kind)).map((kind) => KIND_IN_ADDRESS[kind]).join(','))
  }

  return next
}

/** What a run says in a row: the time, or the distance run on a race to a time limit. */
export function figureOf(kind: string, figures: { distanceKm: number; seconds: number }, locale: string): string {
  return raceKind(kind) === 'time' ? formatDistance(figures.distanceKm, locale, 3) : formatDuration(figures.seconds)
}

/** What a new race measures, in the column „Mesto · mere”: its length, and nothing on a race to a time limit, whose
 *  length is what was run. */
export function measureOfANewRace(task: RunTask, locale: string): string {
  return raceKind(task.item.raceKind) === 'time' ? '' : formatDistance(task.counted.distanceKm, locale, 2, 0)
}

/**
 * The day a new race under its event says in the column „Datum”: nothing where it is the event's own day, as a race of
 * the event says nothing then, and the member's day otherwise.
 */
export function dayUnderItsEvent(task: RunTask, event: BtlEvent): string {
  return task.day === event.date ? '' : formatNumericDate(task.day)
}

/** What a new race standing on its own is called: the event its member named, or the race where he named none (a run
 *  sent before V66 named no event). */
export function nameOfANewRace(task: RunTask): string {
  return task.item.eventName ?? task.item.subject
}
