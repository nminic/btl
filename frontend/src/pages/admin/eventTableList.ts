import { PER_PAGE } from '../../components/pageOf'
import { inEventOrder } from '../../data/raceOrder'
import { kindHasRaces, type BtlEvent, type Race, type Result, type Runner } from '../../data/types'
import type { ResourceState } from '../../data/useResource'

/**
 * THE SCREEN „DOGAĐAJI” OF THE ADMINISTRATION, PHASE 1 (owner, 19.12.2026 and 20.12.2026, PDL „Ekran „Događaji” u
 * administraciji”; the plan `predlozi/finalno/dogadjaji-finalno.html`, „Faza 1: ekran i unos”), at a provisional
 * address while the old „Događaji” holds its own, the way the screen „Timovi” stands at `timovi-pregled` until its
 * phase 3 (owner, 20.12.2026, PDL „Timovi faza 1, PR 938”, (a)). Derived from that decision, and asked again in the
 * report of this phase.
 */
export const EVENT_TABLE_PATH = 'administracija/dogadjaji-pregled'

/** „Prošli” or „Predstojeći”, never both at once (owner, 19.12.2026: „ne mogu da se vide istovremeno i jedni i drugi”). */
export type Period = 'past' | 'upcoming'

/** The words of the address for the two periods, and for the year and the page. Serbian in every language (PDL P18). */
const UPCOMING_IN_THE_ADDRESS = 'predstojeci'

export const PERIOD_PARAM = 'period'
export const YEAR_PARAM = 'godina'
export const PAGE_PARAM = 'strana'

/** The period the address asks for: „Prošli” unless it says otherwise (owner, 19.12.2026: „Prosli (default)”). */
export function periodIn(params: URLSearchParams): Period {
  return params.get(PERIOD_PARAM) === UPCOMING_IN_THE_ADDRESS ? 'upcoming' : 'past'
}

/** The year the address asks for, or nothing for „Sve godine”. A word that is not a year is „Sve godine”. */
export function yearIn(params: URLSearchParams): number | null {
  const said = params.get(YEAR_PARAM)

  return said !== null && /^\d{4}$/.test(said) ? Number(said) : null
}

/**
 * The address with a period and a year chosen, from the first page: a list cut another way starts again at its top.
 * Every other word of the address is kept.
 */
export function addressWith(params: URLSearchParams, period: Period, year: number | null): URLSearchParams {
  const next = new URLSearchParams(params)

  if (period === 'upcoming') {
    next.set(PERIOD_PARAM, UPCOMING_IN_THE_ADDRESS)
  } else {
    next.delete(PERIOD_PARAM)
  }

  if (year === null) {
    next.delete(YEAR_PARAM)
  } else {
    next.set(YEAR_PARAM, String(year))
  }

  next.delete(PAGE_PARAM)

  return next
}

/**
 * THE EVENTS THIS SCREEN DRAWS: the scored and the unscored races, and never a training or a gathering (owner,
 * 19.12.2026: „Treninzi i skupovi se ne prikazuju na ovom ekranu; uređuju se samo iz kalendara”).
 */
export function eventsShown(events: readonly BtlEvent[]): BtlEvent[] {
  return events.filter((event) => kindHasRaces(event.kind))
}

/**
 * Which period an event is in. TODAY'S IS „PROŠLI” (owner, 19.12.2026: „današnji događaj je u „Prošli” (rezultati se
 * primaju od dana trke)”), so a day equal to today is past and only a later one is upcoming.
 */
export function periodOf(event: BtlEvent, today: string): Period {
  return event.date <= today ? 'past' : 'upcoming'
}

/** The year of an event, off its own day. */
export function yearOf(event: BtlEvent): number {
  return Number(event.date.slice(0, 4))
}

/**
 * The events of one period and one year (or of every year), in the period's own order: „Prošli” from the newest,
 * „Predstojeći” from the nearest (owner, 19.12.2026: „Prethodni sortirani po datumu DESC, a nakon toga buduci po datumu
 * ASC”). Two events of one day keep a fixed order by their name, then by their key, so a page never shuffles.
 */
export function inPeriod(events: readonly BtlEvent[], period: Period, year: number | null, today: string): BtlEvent[] {
  const chosen = events.filter(
    (event) => periodOf(event, today) === period && (year === null || yearOf(event) === year),
  )
  const sign = period === 'past' ? -1 : 1

  return chosen.toSorted(
    (left, right) =>
      sign * left.date.localeCompare(right.date) || left.name.localeCompare(right.name) || left.id - right.id,
  )
}

/** Every year an event of the screen stands in, the newest first: the choices of „Sve godine ▾”. */
export function yearsOf(events: readonly BtlEvent[]): number[] {
  return [...new Set(events.map(yearOf))].toSorted((left, right) => right - left)
}

/** Text as it is compared: no case and no letters with marks told apart from the plain ones („Đorđe” is „djordje” too). */
export function folded(text: string): string {
  return text
    .toLocaleLowerCase('sr')
    .replaceAll('đ', 'dj')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/**
 * WHAT A SEARCH FOUND: the events, and of each the races to unfold because the member asked for ran there.
 *
 * <p>The box searches the event, its town and the member (owner, 19.12.2026: „Pretraga nalazi i člana (ime ili broj):
 * pokazuje događaje na kojima ima rezultat ili prijavu, raširene do njegovih redova”). An event found by its name or
 * town unfolds nothing; an event found through a member unfolds the races he ran at. Phase 1 knows only the results
 * that are in: a report waiting is phase 2's (the plan, „Faza 2: radna lista”).
 *
 * <p><b>Answered here and not by the server</b>, and that is measured, not assumed: the plan expected a question to
 * the server because it took the results to arrive event by event, but no route answers one event's results, and the
 * screen reads every result at once as the old screen does (`useEveryResult`, 3954 rows and 135 KB over the wire on
 * production, 20.12.2026), because the number of results beside every folded event needs them all anyway.
 */
export type Found = {
  events: Set<number>
  /** The races to unfold, by event, for the member asked for. */
  unfold: Map<number, Set<number>>
}

/** Every member whose name or number holds what was typed. */
export function membersMatching(runners: readonly Runner[], needle: string): Set<string> {
  const asked = folded(needle.trim())

  if (asked === '') {
    return new Set()
  }

  return new Set(
    runners
      .filter((runner) => folded(`${runner.firstName} ${runner.lastName} ${runner.memberNumber}`).includes(asked))
      .map((runner) => runner.memberNumber),
  )
}

export function search(
  events: readonly BtlEvent[],
  races: readonly Race[],
  results: readonly Result[],
  runners: readonly Runner[],
  term: string,
): Found | null {
  const asked = folded(term.trim())

  if (asked === '') {
    return null
  }

  const found: Found = { events: new Set(), unfold: new Map() }

  for (const event of events) {
    if (folded(`${event.name} ${event.city}`).includes(asked)) {
      found.events.add(event.id)
    }
  }

  const members = membersMatching(runners, term)
  const eventOfRace = new Map(races.map((race) => [race.id, race.eventId]))

  for (const result of results) {
    const event = eventOfRace.get(result.raceId)

    if (event === undefined || result.memberNumber === null || !members.has(result.memberNumber)) {
      continue
    }

    found.events.add(event)

    const unfolded = found.unfold.get(event) ?? new Set<number>()

    unfolded.add(result.raceId)
    found.unfold.set(event, unfolded)
  }

  return found
}

/** The events of one page of fifty (the owner's number, PDL P24; „Stranice po 50”), counting from one. */
export function onePage<T>(rows: readonly T[], page: number): T[] {
  return rows.slice((page - 1) * PER_PAGE, page * PER_PAGE)
}

/** The races of an event in the order the calendar puts them (`inEventOrder`, PDL 18.10.2026). */
export function racesOf(races: readonly Race[], event: number): Race[] {
  return inEventOrder(races.filter((race) => race.eventId === event))
}

/**
 * THE RESULTS OF A RACE FROM THE BEST (the plan, „ispod svake njeni rezultati od najboljeg”), in the order the page of
 * the event draws them: by points at a scored race, and by time at an unscored one (PDL, 15.11.2026, „unutar trke od
 * najbržeg vremena”). Ties keep a fixed order by key.
 */
export function resultsOf(results: readonly Result[], race: number, scored: boolean): Result[] {
  const ran = results.filter((result) => result.raceId === race)

  return ran.toSorted((left, right) =>
    scored
      ? right.points - left.points || left.id - right.id
      : left.seconds - right.seconds || left.id - right.id,
  )
}

/**
 * HOW MANY RESULTS STAND AT AN EVENT'S RACES. Only approved ones are counted, which is every row of `result`: a report
 * waiting is a task of its own (owner, 20.12.2026, R2: „broje se samo odobreni rezultati; nove prijave i ispravke su
 * zasebni zadaci”).
 */
export function resultsAt(results: readonly Result[], races: readonly Race[]): number {
  const mine = new Set(races.map((race) => race.id))

  return results.filter((result) => mine.has(result.raceId)).length
}

/**
 * A TIME AS IT IS TYPED INTO THE ROW: h:mm:ss, with all three parts (the plan, „vreme je h:mm:ss sa sva tri dela, kao
 * svuda na portalu, pa se „14:05” odbija uz primer”). The minutes and the seconds are two digits each and under sixty;
 * the hours are one to three digits. Anything else, „14:05” included, is nothing rather than a guess, and so is a time
 * of nought (owner, 31.08.2026: „Ne sme da se popuni 0:0:0!”).
 *
 * @returns the seconds, or `null` where the text is not a time in that shape
 */
export function secondsIn(typed: string): number | null {
  const parts = /^\s*(\d{1,3}):([0-5]\d):([0-5]\d)\s*$/.exec(typed)

  if (parts === null) {
    return null
  }

  const seconds = Number(parts[1]) * 3600 + Number(parts[2]) * 60 + Number(parts[3])

  return seconds > 0 ? seconds : null
}

/** Seconds written back into the shape the row takes, so the edit of a result opens on what it can save again. */
export function clockOf(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds))
  const two = (value: number) => String(value).padStart(2, '0')

  return `${String(Math.floor(seconds / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`
}

/**
 * EVERY RESULT, SCORED AND UNSCORED, ONCE BOTH ARE HERE, and nothing until then (the plan, „Rezultati događaja se
 * učitavaju: … broj rezultata se ne izmišlja”): an event of either list is counted, and a count from one of the two is
 * not the count.
 */
export function everyResult(scored: ResourceState<Result[]>, unscored: ResourceState<Result[]>): Result[] | null {
  if (scored.status !== 'ready' || unscored.status !== 'ready') {
    return null
  }

  return [...scored.data, ...unscored.data]
}
