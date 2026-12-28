import { holds } from '../../data/places'
import { nextSeasonOnOffer, seasonShown } from '../../data/season'
import { byStart } from '../../data/startOrder'
import type { BtlEvent, League, Race } from '../../data/types'

/**
 * WHAT THE SCREEN „LIGE” OF THE ADMINISTRATION WORKS OUT OF THE LISTS IT IS SERVED, and nothing it draws (owner,
 * 21.12.2026: „Potvrdjujem sve, radi dalje bez stajanja”, the plan `predlozi/finalno/lige-plan-v1.html` accepted
 * whole, with the six answers of PDL „[ODLUKE 21.12.2026 …] Planovi ekrana Sponzori, Lige i Moderatori”, Lige, and
 * the two of „[IZMENA 21.12.2026 …]”).
 *
 * <p>Pure, so that every rule here is measured without a screen: which leagues a year and a search keep and in what
 * order, which state of its season a league is in, and how many races of the events a league counts it does not.
 */

/** The word of the address that holds the year chosen: the one the screen „Događaji” uses (`eventTableList.ts`). */
export const YEAR_PARAM = 'godina'

/** The word of the address that opens the window „Izmena lige” on one league: the one the pencil on the page of a
 *  league has always sent (`pages/Leagues.tsx`, owner 21.11.2026). */
export const CHANGE_PARAM = 'izmena'

/** The year the address asks for, or nothing for „Sve godine”, which is what the screen opens on (owner, 21.12.2026,
 *  Lige (1): „ekran se otvara na „Sve godine”, novije prvo”). A word that is not a year is „Sve godine”. */
export function yearIn(params: URLSearchParams): number | null {
  const said = params.get(YEAR_PARAM)

  return said !== null && /^\d{4}$/.test(said) ? Number(said) : null
}

/** The address with a year chosen, or with none for „Sve godine”; every other word of it is kept. */
export function addressWithYear(params: URLSearchParams, year: number | null): URLSearchParams {
  const next = new URLSearchParams(params)

  if (year === null) {
    next.delete(YEAR_PARAM)
  } else {
    next.set(YEAR_PARAM, String(year))
  }

  return next
}

/** The years the choice offers: those of which at least one league stands, the newest first (the plan). */
export function yearsOf(leagues: readonly League[]): number[] {
  return [...new Set(leagues.map((one) => one.season))].sort((one, other) => other - one)
}

/** By season, the newest first, then by name (the plan: „Redovi idu po sezoni, novija prva, pa po nazivu”). */
export function inOrder(leagues: readonly League[], locale: string): League[] {
  return [...leagues].sort(
    (one, other) => other.season - one.season || one.name.localeCompare(other.name, locale) || one.id - other.id,
  )
}

/** Whether a league answers the search, which is by its name (the plan: „polje za pretragu po nazivu lige”). */
export function matches(league: League, term: string): boolean {
  const asked = term.trim().toLocaleLowerCase()

  return asked === '' || holds(league.name, asked)
}

/** The leagues of the year chosen that answer the search, in the order of the table. */
export function shown(leagues: readonly League[], year: number | null, term: string, locale: string): League[] {
  return inOrder(
    leagues.filter((one) => (year === null || one.season === year) && matches(one, term)),
    locale,
  )
}

/**
 * WHERE A SEARCH THAT FOUND NOTHING IN THE YEAR CHOSEN FINDS SOMETHING (the plan: „Pretraga bez pogotka u izabranoj
 * godini kaže gde ima pogodaka, istim obrascem kao ekran Događaji”): every year at once, with how many it finds.
 * Nothing where the search is empty, where „Sve godine” is already chosen, or where nothing anywhere answers it.
 */
export function elsewhere(leagues: readonly League[], year: number | null, term: string): number | null {
  if (term.trim() === '' || year === null) {
    return null
  }

  const found = leagues.filter((one) => matches(one, term)).length

  return found === 0 ? null : found
}

/**
 * THE LAST SEASON WHOSE LEAGUES A VISITOR IS SHOWN ON THIS DAY: the season on sale, which is the next one from 21
 * November and the running one before it, and never one before 2027. The server's own rule, read off the same two
 * functions of the portal's calendar the price list and the table of the next season read
 * (`SeasonClock.theLatestSeasonOfAPublicLeague`, PDL „Liga za narednu godinu se ne prikazuje javnosti pre … 21.11”).
 * The boundary is midnight in Belgrade, which is the day the portal's clock hands every screen, so the day is
 * enough here where it is not for a freeze.
 */
export function lastPublicSeason(today: string): number {
  return nextSeasonOnOffer(today) ?? seasonShown(today)
}

/** The three states of the season of a league the column „Sezona” says (the plan, „Kolone”). */
export type LeagueState = 'public' | 'hidden' | 'frozen'

/** Which of them a league is in on this day: frozen by the server's answer, hidden by the day, public otherwise. */
export function stateOf(league: League, today: string): LeagueState {
  if (league.frozen) {
    return 'frozen'
  }

  return league.season > lastPublicSeason(today) ? 'hidden' : 'public'
}

/** The day the leagues of a season became public, which is 21 November of the year before it (PDL, the rule above). */
export function publicFrom(season: number): string {
  return `${String(season - 1)}-11-21`
}

/** The day the season of a league freezes, 1 January of the year after it (at 16:00, PDL P9). */
export function freezesOn(season: number): string {
  return `${String(season + 1)}-01-01`
}

/**
 * WHETHER A RACE MAY STAND IN A LEAGUE AT ALL: of the league's season, and of an event that is scored. The same two
 * questions the old box of races asked of what it offered (`event.kind === 'race'`, the year of the race), and the two
 * the route refuses on (`theRaceIsNotOfTheLeaguesSeason`, `anUnscoredRaceIsNotInALeague`).
 */
export function mayCount(race: Race, events: readonly BtlEvent[], season: number): boolean {
  return race.date.startsWith(String(season)) && events.some((event) => event.id === race.eventId && event.kind === 'race')
}

/** One event a league counts a race of, with how many of its races it counts and how many it could. */
export type EventInTheLeague = {
  event: BtlEvent
  counted: Race[]
  outside: Race[]
}

/**
 * THE EVENTS A LEAGUE COUNTS AT LEAST ONE RACE OF, each with the races it counts and those of it that it does not
 * though it could: „2 od 3 trke” in the window (owner, 21.12.2026, Lige (2)). In the order of the calendar
 * (`data/startOrder.ts`); a race the league counts is listed however the questions above answer for it now, because a race
 * that counts is a fact of the record and the window offers to take it out.
 */
export function eventsInTheLeague(
  league: League,
  races: readonly Race[],
  events: readonly BtlEvent[],
): EventInTheLeague[] {
  const counted = new Set(league.raceIds)
  const ids = new Set(races.filter((race) => counted.has(race.id)).map((race) => race.eventId))

  return events
    .filter((event) => ids.has(event.id))
    .sort((one, other) => byStart(one, other) || one.id - other.id)
    .map((event) => {
      const its = races.filter((race) => race.eventId === event.id)

      return {
        event,
        counted: its.filter((race) => counted.has(race.id)),
        outside: its.filter((race) => !counted.has(race.id) && mayCount(race, events, league.season)),
      }
    })
}

/**
 * HOW MANY RACES OF THE EVENTS A LEAGUE COUNTS IT DOES NOT COUNT, the grey „· N trka nije u ligi” of its row (owner,
 * 21.12.2026, „[IZMENA 21.12.2026 …]” P1 (b): the same place and the same grey as „· 1 nova trka”, in words true both of
 * a race added to the event later and of one left out on purpose, since the portal remembers neither). Not a task:
 * it is counted nowhere and drawn in no orange. Nothing for a frozen league, which can no longer take a race in.
 */
export function outsideCount(
  league: League,
  races: readonly Race[],
  events: readonly BtlEvent[],
): number {
  if (league.frozen) {
    return 0
  }

  return eventsInTheLeague(league, races, events).reduce((sum, one) => sum + one.outside.length, 0)
}

/** What the box of a race offers: an event of the league's season with a scored race, whole, or one race of it. */
export type Offer = { id: string; event: BtlEvent; race: Race | null; label: string }

/**
 * WHAT THE ONE BOX OF THE PART „TRKE U LIGI” OFFERS (the plan: „Jedno polje sa predlozima iz sezone lige; izbor
 * događaja dodaje sve njegove trke, izbor trke samo nju”): every event of the season that has a race the league may
 * still take, as a whole, and under it every such race of it on its own. A race already counted is not offered again.
 *
 * <p>The event as a whole only where EVERY race of it is one the league may count: the route takes all the races of
 * the event or none, and refuses the whole where one is of another year (`theRaceIsNotOfTheLeaguesSeason`).
 */
export function offersFor(
  league: League,
  races: readonly Race[],
  events: readonly BtlEvent[],
  eventLabel: (event: BtlEvent) => string,
  raceLabel: (race: Race, of: readonly Race[]) => string,
): Offer[] {
  const counted = new Set(league.raceIds)

  return [...events]
    .sort((one, other) => byStart(one, other) || one.id - other.id)
    .flatMap((event) => {
      const free = races.filter(
        (race) => race.eventId === event.id && !counted.has(race.id) && mayCount(race, events, league.season),
      )

      if (free.length === 0) {
        return []
      }

      const all = races.filter((race) => race.eventId === event.id)
      const whole: Offer[] = all.every((race) => mayCount(race, events, league.season))
        ? [{ id: `e${String(event.id)}`, event, race: null, label: eventLabel(event) }]
        : []

      return [
        ...whole,
        ...free.map((race) => ({
          id: `r${String(race.id)}`,
          event,
          race,
          label: `${event.name} · ${raceLabel(race, all)}`,
        })),
      ]
    })
}
