import { categoryCodeFor, categoryLabel } from './categories'
import {
  boardsAreToppedUp,
  FIRST_SEASON,
  nextSeasonOnOffer,
  seasonHasBegun,
  seasonShown,
  WARM_UP,
  type SeasonView,
} from './season'
import { byStart, onTheDay } from './startOrder'
import { DOTS } from './types'
import type {
  BtlEvent,
  Competitor,
  Dot,
  Gender,
  Race,
  RaceCategory,
  RacingPair,
  Result,
  Team,
  SeasonCategory,
} from './types'

/* Everything the screens compute out of raw results. Pure functions, so the
 * rules can be tested without a screen, and so the same rule is not written
 * twice on two pages.
 *
 * The rules themselves come from PDL P12:
 * - the general standing is the sum of ALL races, never the best N,
 * - there is a men's list and a women's list, never one combined,
 * - every tie is broken in favour of the larger volume, never efficiency.
 */

/** The five length categories, in the order they are always shown. */
/* Shortest to longest, and that is the whole rule (owner, 01.08.2026). It read
   short, long, half, marathon, ultra, which put the long races between the short
   ones and the half marathons; a reader scanning the ring, the legend or the row
   of buttons on a profile met them out of order and had no way to know it was
   deliberate, because it was not. This one array is where the ring, the legend,
   the turning chart and the profile's filter row all take their order from. */
export const CATEGORIES: RaceCategory[] = ['short', 'half', 'long', 'marathon', 'ultra']

export type Totals = {
  races: number
  kilometers: number
  ascent: number
  descent: number
  seconds: number
  points: number
}

/** One competitor with the totals a list is ordering them by. */
export type TotalsRow = Totals & { competitor: Competitor }

export const EMPTY_TOTALS: Totals = {
  races: 0,
  kilometers: 0,
  ascent: 0,
  descent: 0,
  seconds: 0,
  points: 0,
}

/**
 * THE SEASON A RESULT COUNTS IN, OR NONE, AND THE ONE PLACE THAT QUESTION IS ANSWERED.
 *
 * PDL P9, the owner's choice of 18.10.2026 on the recommendation put to him: „Rezultat za datum pre
 * 2027 ili za godinu kad čovek nije bio član vidi se na profilu člana (istorija, krugovi po tipu
 * trke) i na strani događaja, a ne ulazi ni u jednu sezonsku tabelu, Top listu ni nagradu." Whether
 * he was a member of that year is the server's to say (`Result.inItsSeason`); the season is the
 * year the race was run in.
 *
 * **`null` is the answer for a result no season counts**, and that is the shape that cannot be
 * forgotten: every table, board and standing asks `seasonOf(result) === season`, and nothing is
 * equal to a season but a season, so the result falls out of all of them without any of them
 * asking a second question. A caller that does arithmetic with the answer is stopped by the
 * compiler until it says what a result with no season does.
 *
 * **A view of a member's own history does not ask this**, and asks `yearOf` instead: the profile,
 * the page of an event and the ducats count what was run, whether or not a season counts it.
 *
 * **Since 12.11.2026 a run before 2027 is on a Top list in one place: the warm-up** (`inWarmUp`, PDL
 * „Zagrevanje"), which the owner set apart from every season: „Ne ulazi ni u top listu tokom zvanične
 * sezone." So the quotation above still holds for every season, its tables, its Top lists and its awards.
 */
export function seasonOf(result: Result): number | null {
  return result.inItsSeason ? yearOf(result) : null
}

/**
 * THE SEASON WHOSE STANDINGS COUNT A RESULT, OR NONE, AND THE ONE PLACE THAT QUESTION IS ANSWERED.
 *
 * `seasonOf`, narrowed to the runs whose member holds that season WITH the right to rank: its
 * membership was activated by 31 March (`Result.inItsStanding`, which the server works out, because
 * the day of activation is the whole rule and this side does not have it). PDL, 28.10.2026: a member
 * without the right „ne pojavljuje se u tabelama lige, rang listama ni u kategoriji, a bodovi mu ne
 * ulaze u zbir tima ni para".
 *
 * **Every table, board and sum asks this**: the general standing, the boards of ten, the top boards,
 * the board of pairs, the standing of teams and a team's own page, the table of a competition and
 * the awards. **And four things deliberately do not**, each by a decision of 30.10.2026, and they ask
 * `seasonOf` or `yearOf` as before: his profile („vidi svoje bodove i statistiku na profilu"), his
 * ducats („osvaja dukate"), the threshold of the beginners' category („računaju u prag od 12") and
 * the season BEFORE on the board of best progress („prethodna sezona bez prava rangiranja se računa
 * kao prethodna"). The list of a race draws every result, as it always has.
 */
export function standingSeasonOf(result: Result): number | null {
  return result.inItsStanding ? seasonOf(result) : null
}

/**
 * WHAT HE CHOSE IN THIS VISIT, read off the overlay (`Competitor.chosenCategory`): the season it is FOR
 * and whether it is the beginners' category, or nothing.
 */
function chosenThisVisit(competitor: Competitor): { season: number; beginner: boolean } | null {
  const said = competitor.chosenCategory?.match(/^(\d{4}):(yes|no)$/)

  return said === null || said === undefined ? null : { season: Number(said[1]), beginner: said[2] === 'yes' }
}

/** One season's category as the server answered it, with this visit's choice folded over that season. */
function folded(competitor: Competitor, category: SeasonCategory): SeasonCategory {
  const chosen = chosenThisVisit(competitor)

  return chosen !== null && chosen.season === category.season ? { ...category, beginner: chosen.beginner } : category
}

function codeOf(competitor: Competitor, category: SeasonCategory): string {
  return categoryCodeFor(competitor.gender, category.ageBand, folded(competitor, category).beginner)
}

/**
 * THE CATEGORY ON HIS CARD AND IN THE HEAD OF HIS PROFILE, OR NONE: the places that are not tied to a
 * season.
 *
 * PDL, owner, 30.10.2026: „dok traje trenutna sezona, prikazuje se kategorija u trenutnoj sezoni.
 * Ukoliko clan nije clan trenutne sezone nego naredne, prikazuje se na njegovom profilu da je clan te
 * buduce kategorije". Which season that is the server decides (`CategoryOfASeason`), and none where he
 * holds it without the right to rank: „ne prikazuje se javno nigde njegov odabir".
 */
export function cardCategoryOf(competitor: Competitor): string | null {
  return competitor.category === null ? null : codeOf(competitor, competitor.category)
}

/** The words a card or a profile draws for `cardCategoryOf`, and nothing where it is none. */
export function cardCategoryLabel(competitor: Competitor, t: (key: string) => string): string {
  const shown = cardCategoryOf(competitor)

  return shown === null ? '' : categoryLabel(shown, t)
}

/**
 * THE CATEGORY HE STANDS IN THE TABLE OF ONE SEASON UNDER, OR NONE: the category of THAT season.
 *
 * PDL, owner, 30.10.2026: „poredak svake sezone prikazuje kategoriju te sezone", and of the frozen ones,
 * „Prikazuj u proslim, svakako se to zamrzava". None where he does not stand in that table: a season he
 * holds without the right to rank, or holds no membership of (`Competitor.categories`).
 */
export function categoryIn(competitor: Competitor, season: number): string | null {
  const that = competitor.categories.find((one) => one.season === season)

  return that === undefined ? null : codeOf(competitor, that)
}

/** The words a column of the table of one season draws for `categoryIn`, and nothing where it is none. */
export function categoryLabelIn(competitor: Competitor, season: number, t: (key: string) => string): string {
  const shown = categoryIn(competitor, season)

  return shown === null ? '' : categoryLabel(shown, t)
}

/**
 * WHETHER HE STANDS IN THE TABLE OF ONE SEASON: a membership of it with the right to rank, which is
 * exactly a category of that season on his record. PDL P7, 18.10.2026: „tabela sezone prikazuje svakog
 * člana sa važećom članarinom za tu sezonu", and 28.10.2026, of a member without the right to rank:
 * „ne pojavljuje se u tabelama lige, rang listama ni u kategoriji".
 */
export function standsIn(competitor: Competitor, season: number): boolean {
  return competitor.categories.some((one) => one.season === season)
}

/** The year a result was run in, which is what a history is read by (see `seasonOf`). */
export function yearOf(result: Result): number {
  return Number(result.date.slice(0, 4))
}

/**
 * WHETHER THE WARM-UP COUNTS A RESULT (`WARM_UP` in `data/season.ts`): every result run before the
 * league's first season, of every year the portal has and whoever ran it, which is the content the
 * owner chose on 12.11.2026 („prikaz obuhvata sve rezultate do danas"). A view of history, so it asks
 * `yearOf` and not `seasonOf`: no season counts any of these runs, and none ever will.
 */
export function inWarmUp(result: Result): boolean {
  return yearOf(result) < FIRST_SEASON
}

/**
 * WHETHER A BOARD OF THIS VIEW COUNTS A RESULT, and the one place the Top lists and the turning chart
 * of the front page ask it. A season counts what its standings count (`standingSeasonOf`), the warm-up
 * counts what was run before the first season (`inWarmUp`), and **the two never meet**: no result before
 * 2027 is in a season (`seasonOf`), and no result of a season is before 2027. Owner, 12.11.2026: „Ne
 * ulazi ni u top listu tokom zvanične sezone."
 */
export function onTheBoardsOf(result: Result, view: SeasonView): boolean {
  return view === WARM_UP ? inWarmUp(result) : standingSeasonOf(result) === view
}

/** The same question for the counters of the front page, which count a season the way the season counts
 *  (`seasonOf`, not its standings), and the warm-up as above. */
export function countedIn(result: Result, view: SeasonView): boolean {
  return view === WARM_UP ? inWarmUp(result) : seasonOf(result) === view
}

/** A result that names the member it belongs to. */
export type NumberedResult = Result & { memberNumber: string }

/**
 * THE RESULTS THAT NAME A MEMBER, which is every result a per-member figure on
 * this portal is worked out from.
 *
 * **A result with no member number does not enter an aggregation** (20.09.2026),
 * and that is not a new rule but the reading side of one the owner has already
 * taken and paid for. `member_number` is optional on `competitor` since ADL A44,
 * 11.09.2026: „Osoba je `competitor` od registracije, a **clan** postaje kad
 * dobije broj." The cost he accepted in the same breath was „svaki upit koji
 * racuna da broj postoji mora da kaze `member_number is not null`", and this is
 * that sentence said on the screens instead of in the database. It agrees with
 * what the standings are: a table of MEMBERS (PDL P11, section 3 of the privacy policy), fed from
 * `/api/competitors`, whose every row carries a number.
 *
 * **What it prevents is not a type error but many people made into one.** Every
 * figure below gathers results into a map keyed by the number, so left in,
 * everybody who has raced without one is a single „member" carrying the sum of
 * all of them. Measured on two results of two different people: one entry,
 * `{ races: 2, kilometers: 20, points: 30 }`. The table of a season is where it
 * would show first, as one row carrying everybody's points.
 *
 * **Written the day before it could bite, and biting since 21.09.2026.** It went
 * in while the portal still read the generated file, where nothing is missing a
 * number; on QA all 264 rows of `/api/results` answer with `null`, so the day
 * `BASE` moved to `/api` was the day the table would have summed strangers into one
 * line without this.
 *
 * **Where the rule stops, said here rather than left for somebody to find.** This
 * is about COUNTING and not about showing. A screen that draws one result
 * unchanged draws it unchanged (`EventDetail`), and what it puts in the name
 * column where there is no member to look up is that screen's own question.
 *
 * **And the floor under it is the compiler.** Nothing in the portal is keyed by a
 * member number that might be nothing any more: every map and set of them is
 * `string`, so a figure written tomorrow that gathers raw results either calls
 * this or widens its own key, and widening it is a visible act rather than an
 * oversight.
 */
export function numbered(results: Result[]): NumberedResult[] {
  return results.filter(
    (result): result is NumberedResult => result.memberNumber !== null,
  )
}

/**
 * And the other half of the same rule, for a screen that DRAWS a result rather
 * than counting it: whose run it was, where it says.
 *
 * A table of runs draws the run either way, so it cannot take `numbered` and
 * throw the row away; what it needs is the member or nothing. Here rather than at
 * the table, for the reason the rule has one home at all, and because a screen
 * that asked it for itself would be a second answer to a question that has one.
 *
 * Nothing is asked for before the map is, and not let through it: the map is
 * built out of members, whose numbers are never nothing, so a nothing handed to
 * it could only ever miss. Written out, the miss is a statement instead of a
 * coincidence, and it is the same statement `numbered` makes.
 */
export function memberOf<T>(byNumber: Map<string, T>, result: Result): T | undefined {
  return result.memberNumber === null ? undefined : byNumber.get(result.memberNumber)
}

/** Newest first, and only years that actually have results: the years of a history, which is a
 *  profile's own view and counts every run (`yearOf`). A seasonal view asks `seasonsCounted`. */
export function seasonsWithResults(results: Result[]): number[] {
  return [...new Set(results.map(yearOf))].sort((left, right) => right - left)
}

/** Newest first, the seasons some result counts in (`seasonOf`), which is what a seasonal view
 *  offers: a year whose every run counts in no season is no season of the league's. */
export function seasonsCounted(results: Result[]): number[] {
  return [
    ...new Set(results.flatMap((result) => {
      const season = seasonOf(result)

      return season === null ? [] : [season]
    })),
  ].sort((left, right) => right - left)
}

/**
 * The seasons a seasonal view offers: the one it shows (`seasonShown`) and every
 * season of the league anybody has raced in, newest first.
 *
 * **Never a season before the first one.** Owner, 10.10.2026: „Ne postoje obracuni
 * liga" before 2027, so a table, a top board or a standing of teams for 2019 is a
 * standing the league never had. The results stay where they are read whole: on
 * the page of the event they were run at, and on a profile, which asks
 * `seasonsWithResults` and is a career view (chosen by the owner on 16.10.2026,
 * between the options put to him: the counters on a profile stay career figures).
 *
 * **And always the one shown, empty or not**, because a select cannot open on an
 * option it does not have, and the shown season is what these screens open on.
 */
export function seasonsOnOffer(results: Result[], today: string): number[] {
  return [
    ...new Set([
      seasonShown(today),
      ...seasonsCounted(results).filter((season) => season >= FIRST_SEASON),
    ]),
  ].sort((left, right) => right - left)
}

/**
 * The seasons the TABLE offers: those of `seasonsOnOffer`, and from the day the window opens the one
 * that has not begun (`nextSeasonOnOffer`), newest first.
 *
 * **A function of its own and not a change to `seasonsOnOffer`, and that is a decision.** The top
 * boards read `seasonsOnOffer` too, and from 1 January 2027 they hold only members with points (PDL,
 * 17.10.2026), so a board of a season that has not begun is empty by construction; and the page of a
 * team and the list of teams put the next season on their own lists their own way. Only the table is
 * drawn for members who have not raced (`rankingWithEverybody`), which is what makes the season worth
 * offering before its first result (PDL, 26.09.2026 and 18.10.2026).
 */
export function seasonsOfTheTable(results: Result[], today: string): number[] {
  const next = nextSeasonOnOffer(today)

  return [...new Set([...(next === null ? [] : [next]), ...seasonsOnOffer(results, today)])].sort(
    (left, right) => right - left,
  )
}

/**
 * A SUM OF TWO FIGURES THE DATABASE KEEPS TO THE HUNDREDTH, which is what the server adds (`numeric(8,2)`
 * for points and `numeric(6,2)` for kilometres, added as `BigDecimal`) and a `number` does not: 0.01 +
 * 0.05 is 0.060000000000000005 and 0.01 + 0.01 + 0.04 is 0.06, so two members level to the hundredth
 * were apart on the screen and level in the table the freeze writes down at 16:00 on 1 January, and the
 * rung under the points never got asked (PENDING „Živi ekran sabira bodove kao `number`"). Rounded back to
 * the hundredth after every addition, a sum of figures of two decimals is the nearest `number` to the
 * exact one, and two sums that are equal to the hundredth are the same `number`.
 */
export function plusHundredths(left: number, right: number): number {
  return Math.round((left + right) * 100) / 100
}

export function addToTotals(totals: Totals, result: Result): Totals {
  return {
    races: totals.races + 1,
    kilometers: plusHundredths(totals.kilometers, result.distanceKm),
    ascent: totals.ascent + result.ascentM,
    descent: totals.descent + result.descentM,
    seconds: totals.seconds + result.seconds,
    points: plusHundredths(totals.points, result.points),
  }
}

export function totalsOf(results: Result[]): Totals {
  return results.reduce(addToTotals, EMPTY_TOTALS)
}

/**
 * WHEN TWO TOWNS ARE THE SAME ONE: capitals and the spaces around the name make no second town, and nothing else is
 * folded. The one home of that rule, for the count on the front page ({@link citiesOf}) and for the filter „Mesto” of
 * „Takmičari” (review of PR 1062, N3).
 */
export function townKey(city: string): string {
  return city.trim().toLocaleLowerCase('sr')
}

/**
 * HOW MANY PLACES THE MEMBERS COME FROM, the eighth tile of the figures on the front page, second after
 * the number of members (PDL, owner, 20.11.2026).
 *
 * **As the member wrote it** (PDL, same day, the plan's question about Zemun and Beograd, chosen with
 * the recommendation: „Gradovi se broje kako ih je član upisao (Zemun odvojeno od Beograda)"): no
 * merging of a town into the city around it, and no reading of what is a city. What is counted is the
 * distinct pairs of town and country on the records, so one town name in two countries is two, and
 * nothing is counted where no town was written. One town is one however it was typed: capitals and the
 * spaces around the name make no second one, and nothing else is folded („Niš” and „Nis” stay two).
 *
 * It takes the list the tile of members counts and no other (`members` and `cities` are two readings
 * of one list), so the two tiles cannot disagree about who is in the league.
 */
export function citiesOf(competitors: readonly Pick<Competitor, 'city' | 'country'>[]): number {
  const places = new Set<string>()

  for (const one of competitors) {
    const town = townKey(one.city)

    if (town !== '') {
      places.add(`${town}\u0000${one.country}`)
    }
  }

  return places.size
}

export function resultsOf(results: Result[], memberNumber: string, season?: number): Result[] {
  return results
    .filter((result) => result.memberNumber === memberNumber)
    .filter((result) => season === undefined || seasonOf(result) === season)
    .sort((left, right) => right.date.localeCompare(left.date))
}

/* How every list is ordered, and what happens when the order runs out of
 * measures. Both come from PDL P12: volume decides first, efficiency may only
 * settle a complete tie, and a tie that survives the whole ladder is broken by
 * the member number, because there is no shared place (owner, 31.07.2026).
 */

/** One rung of a ladder: the number a list compares two rows by. */
type Measure<T> = (row: T) => number

/**
 * Orders by the given measures in turn, highest first, taking the next one only
 * when the one before it leaves the two rows level. Written once because every
 * list has a ladder and none of them has the same one.
 */
function byLadder<T>(measures: Measure<T>[]): (left: T, right: T) => number {
  return (left, right) => {
    for (const measure of measures) {
      const difference = measure(right) - measure(left)

      if (difference !== 0) {
        return difference
      }
    }

    return 0
  }
}

const VERTICAL: Measure<TotalsRow> = (row) => row.ascent + row.descent

/** A row of a list once it knows which place it holds. */
export type Placed<T> = T & { position: number }

/**
 * Numbers an ordered list: 1, 2, 3. No number is skipped and none is given
 * twice.
 *
 * **There is no shared place** (PDL P12, owner 31.07.2026, confirmed
 * 11.08.2026). Every ladder ends in the member number, so where two rows belong
 * to two members the ladder always ends: the one who joined the league first
 * goes ahead. Written this way the trophy for second place is always handed to
 * somebody, and the table and the award list can never disagree in public.
 *
 * Not that two rows can never be level all the way down, which is what this said
 * until 15.08.2026. The last rung is a tie-break between **people**, and one
 * board does not list people: `bestSingleRaces` lists races, and one member may
 * hold two rows of it. Two races of one member, level on points and distance,
 * are level on the member number as well, so the order between them is the order
 * the results happened to arrive in. That is the one thing this function is
 * written to avoid, and on that board it is not avoided; the date is not a rung
 * there on purpose (see `bestSingleRaces`), so adding one would be a decision and
 * not a repair.
 *
 * The owner made that decision on 16.08.2026, and it is that no rung is wanted:
 * „to je zapravo lista najbolje ostvarenih pojedinačnih rezultata na trkama, a
 * pobednik (dobitnik figure) će biti onaj koji je postigao najbolji rezultat."
 * The board ranks races and the award goes to the first row, so which of two
 * equally good races of one member is fifth and which sixth decides nothing.
 * Level at the top, one of them is drawn first and the award is still one and
 * still that member's.
 *
 * Until 11.08.2026 rows the ladder left level shared one number and the numbers
 * after them were skipped, so a shared first place read 1, 1, 3 and the award
 * was doubled. The owner's answer of that day settled which of the two records
 * was current, and this is the other half of it.
 *
 * The member number is added **under** the given ladder rather than left to the
 * order the rows happened to arrive in, so the table does not shuffle on every
 * recount. Callers therefore hand the rows in unsorted: sorting them first by
 * the same ladder is a second pass for the same answer, and it reorders the
 * caller's own array on the way (three of them did until 16.08.2026). `compare` is that ladder, and two rows reach the last rung only when
 * every rung above it leaves them equal.
 *
 * What identifies the row is passed in, because not every list is a list of
 * people: the team standing hands in the team's own id. What that promises is
 * one row, one value, and the same value tomorrow, which is all a last rung has
 * to do. It promises nothing about when the team joined (see `rankTeams`).
 */
export function withPlaces<T extends object>(
  rows: T[],
  compare: (left: T, right: T) => number,
  memberNumberOf: (row: T) => string,
): Placed<T>[] {
  /* A copy, because a caller that hands in a list it still uses would find it
   * reordered under it. */
  return [...rows]
    .sort((left, right) => {
      const byLadder = compare(left, right)

      /* Written out rather than `||`, which is what `byLadder` above does as
         well and for the same reason (ADL A14): a rung that measures a date
         gives `NaN` when the date is not one, and `||` would read that as „these
         two are level" and quietly fall through to the member number. Asked
         about zero, `NaN` is not zero, and a wrong date shows itself. */
      return byLadder !== 0
        ? byLadder
        : memberNumberOf(left).localeCompare(memberNumberOf(right))
    })
    .map((row, index) => ({ ...row, position: index + 1 }))
}

export type RankingRow = Placed<TotalsRow>

export type RankingFilter = {
  season: number
  gender: Gender
  categoryCode?: string
}

/**
 * WHO A TABLE OF ONE SEASON IS DRAWN FROM: the list, and a member it does not carry who has a run that the
 * standings of that season count, stood in for out of that run's `runner`.
 *
 * PDL P11, the owner's choice of 03.10.2026: „Ime ide uz stari rezultat člana kome je istekla članarina.”
 * The list is the members whose fee is standing (owner, 13.09.2026), so a member whose fee has lapsed is not
 * on it, and the server still serves his runs of an earlier season with his name (`ResultApi.Runner`). Read
 * off the list alone, his row was missing from the live table of an earlier season, and the places of
 * everybody under him moved up, the awards of that season with them (`profile/awards.ts`). The window is
 * real and short: the server puts him out at 16:00:00 on 1 January (owner, 06.11.2026), and a screen reads
 * the season from its snapshot only once the freeze has written it (`/api/frozen-seasons`), which carries
 * his name itself (`data/frozen.ts`, `standIn`, the shape this record is written in).
 *
 * - **The season of the table and no other**: the band and the beginner's mark are those the `runner` of
 *   a run of THAT season carries (owner, 10.10.2026: „Uz stari rezultat stoji uzrasni pojas koji je član
 *   imao u sezoni tog rezultata."), so the same man is under two categories in two seasons.
 * - **Only a run its standings count** (`standingSeasonOf`): a run of a season he held without the right to
 *   rank stands him in nowhere (owner, 28.10.2026), and a run with no number names nobody (`numbered`).
 * - **The list wins**: a member it carries is drawn as it carries him, never out of his results.
 * - **Never in the warm-up** (PDL, owner, 11.12.2026, chosen between offered outcomes: „Na „Zagrevanju”
 *   [...] stari rezultat člana kome je istekla članarina NE stoji.”), which is no season of membership: a run
 *   the warm-up counts is a run before 2027, which the standings of no season count, so the first condition
 *   below is the whole of that rule and it has no second home here.
 * - **Nothing about the season running is decided here**: the server serves none of its runs of a member
 *   whose fee has lapsed (`ResultApi.aRunIsServed`), so there is nobody to stand in for, and the rule keeps
 *   its one home.
 *
 * His name is plain text to every reader (`onlyAsARunner`, read by `reachable`). **Teams and pairs are a
 * boundary**: nothing he is served says which team or pair he was in, so `rankTeams` and `topPairs` go on
 * without him in this window, and the snapshot is what carries them (PDL, derived 11.12.2026).
 */
export function theFieldOf(competitors: Competitor[], results: Result[], season: SeasonView): Competitor[] {
  const listed = new Set(competitors.map((one) => one.memberNumber))
  const standIns = new Map<string, Competitor>()

  for (const result of numbered(results)) {
    const runner = result.runner
    /* The year of a run its standings count IS the season it counts in (`standingSeasonOf`), so this is
       that season, and a number where the view is the warm-up's word. */
    const ofTheRun = yearOf(result)

    if (
      standingSeasonOf(result) !== season ||
      listed.has(result.memberNumber) ||
      standIns.has(result.memberNumber) ||
      runner?.ageBand == null
    ) {
      continue
    }

    standIns.set(result.memberNumber, {
      memberNumber: result.memberNumber,
      firstName: runner.firstName,
      lastName: runner.lastName,
      gender: runner.gender,
      city: '',
      country: '',
      category: null,
      categories: [{ season: ofTheRun, ageBand: runner.ageBand, beginner: runner.beginner === true }],
      firstSeason: ofTheRun,
      onlyAsARunner: true,
      profileHidden: true,
      birthdayShown: 'none',
      birthday: null,
      teamId: null,
      teamSince: null,
      bio: null,
      photo: null,
      crop: null,
      smallPhoto: null,
    })
  }

  return standIns.size === 0 ? competitors : [...competitors, ...standIns.values()]
}

/** The ladder of the general standing (PDL P12): points, kilometres, more
 *  races, vertical, and then the member number, which `withPlaces` adds. */
const STANDING = byLadder<TotalsRow>([
  (row) => row.points,
  (row) => row.kilometers,
  (row) => row.races,
  VERTICAL,
])

/**
 * The standing for one season and one gender, ordered down the ladder above:
 * volume wins, never efficiency, and a tie nothing separates goes to the lower
 * member number.
 */
export function rankingFor(
  competitors: Competitor[],
  results: Result[],
  filter: RankingFilter,
): RankingRow[] {
  const totals = new Map<string, Totals>()

  for (const result of numbered(results)) {
    if (standingSeasonOf(result) !== filter.season) {
      continue
    }

    totals.set(result.memberNumber, addToTotals(totals.get(result.memberNumber) ?? EMPTY_TOTALS, result))
  }

  /* The list and whoever it does not carry who ran this season (`theFieldOf`). */
  const ranked = theFieldOf(competitors, results, filter.season)
    .filter((competitor) => competitor.gender === filter.gender)
    .filter(
      (competitor) =>
        filter.categoryCode === undefined || categoryIn(competitor, filter.season) === filter.categoryCode,
    )
    .map((competitor) => ({
      competitor,
      ...(totals.get(competitor.memberNumber) ?? EMPTY_TOTALS),
    }))
    .filter((row) => row.races > 0)

  return withPlaces(ranked, STANDING, (row) => row.competitor.memberNumber)
}

/**
 * WHO COMES FIRST AMONG THE MEMBERS WHO HAVE NO POINTS IN THE SEASON SHOWN, which is everybody in the
 * pre-season (PDL, 12.11.2026, owner: „Primeni za top 10 liste na naslovnoj strani i na strani BTL
 * tabele sortiranje po istorijskim BTL poenima kao prvom parametru, a tek kao drugi parametar članski
 * broj"; scope chosen: „Među članovima bez bodova sezone", and „Ovo se odnosi samo na predsezonu").
 *
 * The history is every result the portal holds for the member, **also before 2027** and whether or
 * not any season counts it (`numbered`, never `standingSeasonOf`): it is the one list that is about
 * the member and not about a season. Summed by member NUMBER, the key a result carries, in
 * hundredths (`plusHundredths`). Higher first, then the lower member number. The two boards that
 * order members who HAVE season points never call this, so the season ordering is untouched.
 */
function byNumber(left: Competitor, right: Competitor): number {
  return left.memberNumber.localeCompare(right.memberNumber)
}

/**
 * THE BTL POINTS OF ALL THE HISTORY OF A MEMBER, as one function, so that the order a board is drawn in
 * and the figure it prints are the same figure and never two sums that agree by coincidence (owner,
 * 21.11.2026: „Dok je zagrevanje ... BTL bodovi ukupni kroz istoriju"). Read by `byHistoryThenNumber`
 * (the order) and by `boardOfTen` (the figure of the front page). A member with no result has 0.
 */
function historyOf(results: Result[]): (competitor: Competitor) => number {
  const history = new Map<string, number>()

  for (const result of numbered(results)) {
    history.set(result.memberNumber, plusHundredths(history.get(result.memberNumber) ?? 0, result.points))
  }

  return (competitor) => history.get(competitor.memberNumber) ?? 0
}

function byHistoryThenNumber(results: Result[]): (left: Competitor, right: Competitor) => number {
  const of = historyOf(results)

  return (left, right) => of(right) - of(left) || left.memberNumber.localeCompare(right.memberNumber)
}

/**
 * THE STANDING OF THE SEASON BEING SHOWN AS THE RUNNING ONE, WITH EVERY MEMBER ON IT, raced or not.
 *
 * PDL P7, owner, 18.10.2026 („Izbor kategorije se vidi odmah i svuda, u oba smera"): „tabela sezone
 * prikazuje svakog člana sa važećom članarinom za tu sezonu, i bez ijedne trke, ispod onih koji imaju
 * bodove, sa 0 bodova i 0 trka, uvek", and the same day, of which season: „Ovo je samo sada bitno"
 * - the season shown as the running one. So the members `rankingFor` leaves out because they have no
 * race stand UNDER everybody it placed, with empty totals, by the points of their whole history and then by member number
 * (`byHistoryThenNumber`), and they are numbered on from there: „Red bez trke ima
 * redni broj, ali nikad boju postolja" (same entry), which is the screen's half.
 *
 * **A function of its own and not a change to `rankingFor`, and that is the point of it.** Two other
 * readers stand on `rankingFor`: `boardOfTen`, whose boards hold only members with points from
 * 1 January 2027 (owner, 17.10.2026), and the awards (`profile/awards.ts`), where a member with no
 * race placed third would be handed a medal. Neither may see these rows.
 *
 * **The unraced are ordered by the BTL points of their whole history, then by member number** (PDL,
 * 12.11.2026, `byHistoryThenNumber`); the ranked above them keep the season ordering.
 *
 * **Who „has a fee for that season" is asked of the season itself** (`standsIn`): the categories the
 * server answers per season, one for each season he holds with the right to rank. Until 30.10.2026 it
 * was the list as a whole, which stopped being the same set the day a member paid for the next season
 * while this one was still shown.
 */
export function rankingWithEverybody(
  competitors: Competitor[],
  results: Result[],
  filter: RankingFilter,
  today: string,
): RankingRow[] {
  const ranked = rankingFor(competitors, results, filter)
  const placed = new Set(ranked.map((row) => row.competitor.memberNumber))
  const unraced = competitors
    .filter((competitor) => competitor.gender === filter.gender)
    .filter(
      (competitor) =>
        filter.categoryCode === undefined || categoryIn(competitor, filter.season) === filter.categoryCode,
    )
    .filter((competitor) => !placed.has(competitor.memberNumber))
    /* EVERY MEMBER WITH A FEE FOR THIS SEASON AND THE RIGHT TO RANK IN IT, and nobody else (`standsIn`):
       a fee for the season is not the right to rank in it (PDL, 28.10.2026), and a member who paid only
       for the next season holds no fee for this one, which is the debt this function used to name. */
    .filter((competitor) => standsIn(competitor, filter.season))
    /* The history order is the order of the PRE-season only (owner, 12.11.2026: „Kad počne sezona biće po
       sezonskim poenima i kriterijumima kako smo dogovorili. Ovo se odnosi samo na predsezonu"); once the
       season shown has begun the unraced stand by member number again. */
    .sort(seasonHasBegun(filter.season, today) ? byNumber : byHistoryThenNumber(results))
    .map((competitor, index) => ({
      competitor,
      ...EMPTY_TOTALS,
      position: ranked.length + index + 1,
    }))

  return [...ranked, ...unraced]
}

/**
 * The members of one team, ordered by what each of them brought to it, down the
 * ladder of the general standing and with a tie nothing separates settled by the
 * member number, like every other list on the portal (PDL P12).
 *
 * Everybody in the list is in it, results or none: a team page is the team, and
 * leaving out the member who has not raced yet would read as them not belonging.
 *
 * The results are taken as given, so the caller decides whether the page is one
 * season or the whole history.
 */
export function rankMembers(competitors: Competitor[], results: Result[]): RankingRow[] {
  const totals = totalsByMember(results)
  const rows = competitors.map((competitor) => ({
    competitor,
    ...(totals.get(competitor.memberNumber) ?? EMPTY_TOTALS),
  }))

  return withPlaces(rows, STANDING, (row) => row.competitor.memberNumber)
}

/**
 * Totals per competitor in one pass. Filtering the whole result set once per
 * competitor is thirty times the work for the same answer, and it showed.
 */
export function totalsByMember(results: Result[]): Map<string, Totals> {
  const totals = new Map<string, Totals>()

  for (const result of numbered(results)) {
    totals.set(result.memberNumber, addToTotals(totals.get(result.memberNumber) ?? EMPTY_TOTALS, result))
  }

  return totals
}

/**
 * The most points a member has taken in any one official season.
 *
 * This is the figure the beginners' category is decided by, and both halves of
 * it are the owner's decision rather than a way of counting (PDL P7,
 * 11.08.2026).
 *
 * **Only official seasons count**, which is 2027 onwards. Verbatim: „gledaju se
 * samo zvanične BTL sezone za pravilo od 12 poena u prethodnoj, tako da u prvoj
 * sezoni u teoriji svi mogu da odu u Prvu Sezonu." The results imported from
 * 2010 to 2026 are somebody's own record of their running, kept so that a
 * profile is not empty on the day the league starts (P26), and they disqualify
 * nobody. Counted the other way, every one of the thirty members carried into
 * the portal arrives already barred from a category the league has not run once.
 *
 * **The best single season, never the sum of them.** The rule is that no
 * official season has been finished with twelve or more, so somebody who takes
 * four points a season for five years is still a beginner: the threshold
 * measures what was done in a season, not how long somebody has been about.
 *
 * **The running season is counted too, and that is deliberate.** Points never go
 * down, so a season already over the threshold is certain to finish over it, and
 * waiting for the year to end would leave the category open to somebody who has
 * plainly left it. The gap is the other way round, and it is real: a member who
 * renews in October with eleven points is told the category is open, crosses the
 * threshold in December, and nothing asks again, because the window shuts on 31
 * December and the choice is not kept anywhere. Nothing to fix here, and nothing
 * that can be fixed here: it is one check at the close of a season, on a record
 * of what was chosen, and neither exists until F5. Written down in PENDING.
 *
 * Nobody has an official season yet, so this answers zero for everybody today,
 * which is exactly what the decision says it should: in 2027 the category is
 * open to all.
 */
export function bestOfficialSeason(results: Result[], memberNumber: string): number {
  const seasons = new Map<number, number>()

  for (const result of results) {
    const season = seasonOf(result)

    if (result.memberNumber === memberNumber && season !== null && season >= FIRST_SEASON) {
      seasons.set(season, plusHundredths(seasons.get(season) ?? 0, result.points))
    }
  }

  /* Nought where there is nothing, rather than the smallest of no numbers: a
     member with no official season has taken no points in one, and that is the
     ordinary case for everybody until 2027 is over. */
  return Math.max(0, ...seasons.values())
}

export type TeamRow = {
  team: Team
  members: number
  totals: Totals
}

/**
 * The ladder of the team board (PDL P12, owner 11.08.2026): points, more races,
 * kilometres, time on the course, and then the team's own id, which `withPlaces`
 * adds. The pair board is given the same one, measured over the races the two
 * ran together.
 *
 * The size of the team was a rung until 11.08.2026, put there because the
 * standing is a plain sum and a rule that rewarded the smaller team was
 * excluded. That is still true of the first rung, which is the sum itself: a
 * bigger team wins when it is stronger. It no longer wins for being bigger while
 * being level, because the owner named the four measures and the head count is
 * not among them.
 */
const BY_TEAM = byLadder<TeamRow>([
  (row) => row.totals.points,
  (row) => row.totals.races,
  (row) => row.totals.kilometers,
  (row) => row.totals.seconds,
])

/**
 * Teams by the plain sum of every member, never normalised: a rule that
 * rewarded the smaller team is explicitly excluded, so a bigger team wins by
 * being stronger. It no longer wins for being bigger while level, because the
 * head count stopped being a rung on 11.08.2026 (PDL P12).
 *
 * A tie the whole ladder leaves standing is broken by the team's own id rather
 * than by a member number, because a team has no member number. What that id
 * promises is one thing only: that it is the same tomorrow, so the table does
 * not shuffle between two recounts of the same data. It promises nothing about
 * when the team joined, and the rulebook no longer says it does (the article „Deljenog mesta nema"):
 * the prototype hands out `team-dunav` from the seed and `teams-nov-N` from the
 * panel, and `localeCompare` puts `teams-nov-10` ahead of `teams-nov-2`. So
 * here too there is no shared place, and which of two teams nothing separates
 * goes first is arbitrary and steady, which is all it has to be.
 *
 * The results are taken as given, so the caller decides whether the board is
 * one season or the whole history, with one exception since 30.10.2026: a run no standing counts
 * (`standingSeasonOf`) is never summed, so a run of a member without the right to rank adds
 * nothing to his team. The roster is not taken as given: the season is handed in
 * and the members are scoped to it here, because both callers need the same
 * thing done to the same argument and a rule each of them has to remember to
 * apply is exactly the shape of the bug this closes. A standing headed by a year
 * was counting today's roster, so 2019 read as what the people who are in these
 * teams now happened to score in 2019, credited to whichever team each of them
 * has since joined.
 */
/**
 * The team somebody is in, or nothing at all, in the one reading the whole portal uses.
 *
 * **Why this is not `competitor.teamId` read straight.** There is no database here: what
 * an administrator or a member changes during a visit is kept in the session, and the
 * session keeps every value as text (`session/context.ts`, `editRecord`). So the way to
 * take somebody out of a team is to write an empty string over their `teamId`, and `null`
 * cannot be written through that road at all. Measured before „Obriši tim" was written:
 * three places asked `teamId` whether there was a team, and all three would have read the
 * empty string as „yes, a team", which is exactly backwards. The founder of a team they
 * had just deleted would have been refused a new one, refused the address as well, and
 * still counted as somebody who runs a team.
 *
 * **The empty string arrives as NOUGHT since 20.09.2026**, and nothing else about the
 * paragraph above has changed. A team is identified by a number now, because that is what
 * `/api/teams` answers with, so the layer that puts an overlay value back into the shape
 * the record keeps turns „" into `Number('')`, which is 0 (`forms/records.ts`, `like`).
 * Nought is not a team and can never be one: the schema's `bigserial` starts at one and so
 * does the counter the prototype hands out in its place (`admin/raceIds.ts`,
 * `nextIdentity`).
 *
 * The other six readers compare `teamId` with a real identity (`=== team.id`,
 * `teams.find(…)`) and an empty string matches none of them, so they are right either
 * way and are left alone.
 *
 * The owner's rule this serves, 05.09.2026: „svako brisanje tima do kraja godine je OK i
 * besplatno, ne brani mu se da napravi novi tim."
 */
export function teamOf(competitor: { teamId: number | null } | undefined): number | null {
  if (competitor === undefined || competitor.teamId === null || competitor.teamId === 0) {
    return null
  }

  return competitor.teamId
}

/**
 * One member of a team, and the season he is in it from.
 *
 * `since` is the `teamSince` his record carries, or - where the record does not name the team to
 * this reader - the season the team's own answer gives with him (`Team.alsoInTheTeam`). The two
 * are the same membership told on two doors, so they are the same number.
 */
export type InTheTeam = { competitor: Competitor; since: number | null }

/**
 * EVERYBODY IN A TEAM, OFF BOTH DOORS THE SERVER NAMES THEM ON, and the one place on the portal
 * that puts the two together.
 *
 * **Why there are two doors, and since when.** Until 02.10.2026 a member's team reached the
 * portal on his record alone (`Competitor.teamId`). PDL, odeljak 16, [ODLUKA 27.09.2026, owner]
 * takes it off the record of a member who hides his profile when the reader may not read a hidden
 * profile (a visitor, and since 03.10.2026 a free account and a member whose fee has lapsed) -
 * and keeps him on the team: „mozda on sakrije profil, ali ako je deo tima, njegovo ime se vidi u
 * timu i bodovi koje je doneo." So the server names such a member on the team instead
 * (`Team.alsoInTheTeam`), and to every reader each standing membership is on exactly one of the
 * two (`TeamApiTest.theTwoDoorsNameEveryStandingMembershipOnceToEveryCaller`). Read off the
 * record alone, the team's page and the table of teams would lose him, and his points with him.
 *
 * **By member number, and the record wins**, because the two answers can still come from two
 * different readers. Signing in and out happen in place, and since 02.10.2026 the session drops
 * both names when the reader changes (`session/theCachesFollowTheReader.ts`) - this said that only
 * some screens drop `competitors` after a write, which was how a list read as somebody signed in
 * came to stand beside teams read as a visitor on every sign in after the front page. What is left
 * is smaller and is not closed: a screen that is open when the reader changes keeps what it read
 * (the boundary is written in `session/theCachesFollowTheReader.ts`). An answer already on its way
 * no longer lands in the cache afterwards: `loadResource` keeps it only while its promise is still
 * the read the visit holds, and only the screen that asked gets it. Then both doors name the same
 * member, and he is still one member. The record is taken over the team's word because it is his
 * own door.
 *
 * **A member the team names and the list does not carry is left out**, which is the same answer
 * the record gives for him: the list is the members whose fee is standing, and there is nobody to
 * draw.
 */
export function membersOf(team: Team, competitors: Competitor[]): InTheTeam[] {
  const byNumber = new Map(competitors.map((one) => [one.memberNumber, one]))
  const members = new Map<string, InTheTeam>()

  for (const also of team.alsoInTheTeam) {
    const competitor = byNumber.get(also.memberNumber)

    if (competitor !== undefined) {
      members.set(also.memberNumber, { competitor, since: also.since })
    }
  }

  for (const one of competitors) {
    if (one.teamId === team.id) {
      members.set(one.memberNumber, { competitor: one, since: one.teamSince })
    }
  }

  return [...members.values()]
}

/**
 * Whether somebody was in their team in a given season.
 *
 * A team is a thing of one season (PDL P13), so a figure headed by a year has to
 * be that year's team and not today's. The season a membership began in is what
 * the data knows, and it answers both cases that arise: somebody still in a team
 * counts from the season they joined, and somebody who has left contributes
 * nothing, which is what the exit rule orders anyway (PDL P13, 31.07.2026:
 * leaving mid-season deletes the whole contribution to that team for that season).
 *
 * It also keeps out the member who has paid for next season and joined a team
 * for it, who is a member today and deliberately not in this season's tables.
 *
 * **It is asked of a member of a team (`membersOf`) and not of a record**, since
 * 02.10.2026: a member who hides his profile carries no season on his record for a
 * reader who may not read a hidden profile, and his team carries it instead. One rule,
 * whichever door named him.
 *
 * What it cannot express is the member who left cleanly on 1 January and keeps
 * their earlier contribution. Nothing in the data names that person's old team,
 * so no rule here can restore them.
 */
export function inTeamIn(member: { since: number | null }, season: number): boolean {
  return member.since !== null && member.since <= season
}

/* **A member the list does not carry adds nothing here, and that is a boundary rather than a rule**
   (PDL, derived 11.12.2026): nothing he is served says which team he raced for in an earlier season, so in
   the live table of one (`theFieldOf`) his points are not in his team's sum, and the snapshot of the season
   is what carries them. */
export function rankTeams(
  teams: Team[],
  competitors: Competitor[],
  results: Result[],
  season: number,
): Placed<TeamRow>[] {
  const rows = teams.map((team) => {
    const numbers = new Set(
      membersOf(team, competitors)
        .filter((one) => inTeamIn(one, season))
        .map((one) => one.competitor.memberNumber),
    )

    return {
      team,
      members: numbers.size,
      /* Only what a standing counts: „Bodovi člana bez prava rangiranja ne ulaze u zbir tima ni
         para" (owner, 11.08.2026, kept 28.10.2026). Asked here and not left to the caller, for the
         reason the roster is scoped here: every caller needs it of the same argument. He stays in
         the count of members, which is the roster and not a standing. */
      totals: totalsOf(
        numbered(results).filter(
          (result) => numbers.has(result.memberNumber) && standingSeasonOf(result) !== null,
        ),
      ),
    }
  })

  return withPlaces(rows, BY_TEAM, (row) => String(row.team.id))
}

/** Category codes present in a gender's field of one season, in a stable order. */
export function categoriesOf(
  competitors: Competitor[],
  results: Result[],
  gender: Gender,
  season: number,
): string[] {
  return [
    ...new Set(
      /* The categories of everybody the table of this season is drawn from (`theFieldOf`), so a category
         only a member stood in for out of his results ran in can still be chosen. */
      theFieldOf(competitors, results, season)
        .filter((competitor) => competitor.gender === gender)
        /* Nothing for a member who does not stand in the table of this season (`categoryIn`), or a
           filter that exists because of him alone would name his choice. */
        .flatMap((competitor) => {
          const shown = categoryIn(competitor, season)

          return shown === null ? [] : [shown]
        }),
    ),
  ].sort()
}

/* `eventsInMonth` stood here and is gone since 22.09.2026. It answered „the events
   entered under a day of this month", which is the question the grid stopped asking
   when a multi-day event became a bar across its days (PDL P35): `monthDrawing`
   answers „what each day of this month draws" instead, off the range rather than off
   the day an event was entered under. Nothing in the portal read it afterwards and
   only its own case did, which is a guard measuring a function kept alive by its
   guard. */

/** Every month that holds at least one event, oldest first, as "YYYY-MM". */
export function monthsWithEvents(events: BtlEvent[]): string[] {
  return [...new Set(events.map((event) => event.date.slice(0, 7)))].sort()
}

/**
 * Whether the calendar has anything in this month or on both sides of it. The months go on for ever in both directions and
 * the steps of the calendar are links, so this is what tells a search engine where there is nothing more to follow
 * (`pages/Calendar.tsx`). The days of the races are asked as well: an event entered on 31 December may run into January.
 */
export function isWithinTheCalendar(
  month: string,
  events: readonly Pick<BtlEvent, 'date'>[],
  races: readonly Pick<Race, 'date'>[],
): boolean {
  const months = [...events, ...races].map((one) => one.date.slice(0, 7))

  return months.some((one) => one <= month) && months.some((one) => one >= month)
}

/**
 * Which month the calendar opens on: the first month from today onwards that
 * holds an event, or the last month there is if the season is over. Opening on
 * an empty month is the worst of the three.
 */
export function defaultMonth(events: BtlEvent[], today: string): string {
  const months = monthsWithEvents(events)
  const ahead = months.find((month) => month >= today.slice(0, 7))

  return ahead ?? months[months.length - 1] ?? today.slice(0, 7)
}

export function monthFrom(asked: string | null, fallback: string): string {
  return asked !== null && MONTH.test(asked) ? asked : fallback
}

/**
 * The two numbers behind the name of a month.
 *
 * A month is named "YYYY-MM" everywhere on the portal: it is what the address
 * bar of the calendar carries, what `defaultMonth` hands back and what a grid is
 * asked for. Splitting that name on the dash at each of the four places that
 * needed it was four chances to take the halves in the wrong order, and each of
 * those places then had to answer for a half that was not there.
 *
 * The name is fixed width, so both numbers are slices of it. A name that is not
 * a month gives NaN, and a grid of NaN is a month with no days in it: the
 * calendar is reached by an address a visitor can type, so a wrong one has to
 * be survivable rather than fatal.
 *
 * `index` is the month itself, 1 for January, which is the way `monthDays` and
 * `eventsInMonth` are asked for one.
 */
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

/**
 * The month the address names, or the one to fall back on.
 *
 * The shape is not the value, the same lesson the day page learned. `?mesec=2026`
 * has a year and no month, and `Number('')` is 0 rather than NaN, so it drew a
 * thirty-one day grid headed January 2026 over the columns of December 2025 with
 * every real event missing. Nothing threw and nothing looked broken.
 *
 * Held here rather than at the screen, so that `monthNumbers` below can go on
 * assuming it is handed a month.
 */
export function monthNumbers(month: string): { year: number; index: number } {
  return { year: Number(month.slice(0, 4)), index: Number(month.slice(5, 7)) }
}

/** The month `by` months away from this one, named the same way. */
export function shiftMonth(month: string, by: number): string {
  const { year, index } = monthNumbers(month)
  const moved = new Date(Date.UTC(year, index - 1 + by, 1))

  return `${moved.getUTCFullYear()}-${String(moved.getUTCMonth() + 1).padStart(2, '0')}`
}

/** Days of a month laid out Monday to Sunday, with the leading and trailing
 *  blanks the grid needs. Null is a cell outside the month. */
/**
 * The days of one month, and which column the first of them falls in.
 *
 * Only real days (owner, 31.07.2026). The grid used to be padded with nulls at
 * both ends so that every row held seven cells, and those cells were drawn as
 * empty squares: on a month beginning on a Saturday that is five boxes of
 * nothing before the month starts and five after it ends, and they read as days
 * with nothing on rather than as days of another month.
 *
 * The offset is handed back instead, and the first day is placed in its column.
 * A week starts on Monday, so `offset` is 0 for a month starting on a Monday and
 * 6 for one starting on a Sunday.
 */
export function monthDays(year: number, month: number): { days: number[]; offset: number } {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate()

  return {
    // getUTCDay() is 0 for Sunday; the week here starts on Monday.
    offset: (first.getUTCDay() + 6) % 7,
    days: Array.from({ length }, (_, index) => index + 1),
  }
}

/**
 * The same month as a padded grid of seven columns, nulls where the month has
 * not started or has already ended.
 *
 * The calendar screen does not use this any more: empty squares there read as
 * days with nothing on (owner, 31.07.2026). The field for choosing a date still
 * does, because there the grid is a control and a day has to keep its column
 * under the finger; it is built out of `monthDays` so the two cannot disagree
 * about what a month is.
 */
export function monthGrid(year: number, month: number): (number | null)[] {
  const { days, offset } = monthDays(year, month)
  const cells: (number | null)[] = [...Array.from({ length: offset }, () => null), ...days]

  while (cells.length % 7 !== 0) {
    cells.push(null)
  }

  return cells
}

/** A race as the span arithmetic needs it: which event it belongs to and which day
 *  it is run on, and nothing else it happens to carry. */
type Dated = { eventId: number; date: string }

/** And as a day needs it, which is put in order by the starts as well. */
type Started = Dated & Pick<Race, 'startsAt'>

/**
 * The first and the last day an event is run on (PDL P35, 21.09.2026).
 *
 * **Derived from the races and never written down**, which is the whole of the
 * owner's rule: „Raspon se IZVODI, ne upisuje: `race.date` je `not null`, pa su
 * granice najranija i najkasnija trka." The event's own day is the first of them by
 * the rule above it in the same decision, so reading the range off the event would
 * answer right for the start and say nothing at all about the end.
 *
 * **An event with no races at all falls back to its own day**, and that is the one
 * place here that reads `event.date`. Measured over the served file on 21.09.2026:
 * four of the 1167 events have no race under them, and an event with no race has no
 * other day to be drawn on. Written as a fallback rather than left to `undefined`,
 * because a calendar that cannot place an event does not draw it and the day it was
 * entered on is the one thing known about it.
 *
 * **Gaps are not holes.** Rajac trek 2020 has two races, on the 27th and the 30th,
 * and nothing between: the range is the 27th to the 30th, four days, because that is
 * what „najranija i najkasnija trka" says. One event in the served file is like that.
 */
export function eventSpan(
  event: { id: number; date: string },
  races: Dated[],
): { from: string; to: string } {
  let from = ''
  let to = ''

  for (const race of races) {
    if (race.eventId !== event.id) {
      continue
    }

    if (from === '' || race.date < from) {
      from = race.date
    }

    if (to === '' || race.date > to) {
      to = race.date
    }
  }

  return from === '' ? { from: event.date, to: event.date } : { from, to }
}

/** Monday, which is where a week of this grid starts. */
function isMonday(date: string): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 1
}

/** Sunday, which is where one ends. */
function isSunday(date: string): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 0
}

/** One piece of what a day of the grid draws, in the order the day draws them. */
export type Drawn =
  /** A day of a multi-day event: one piece of the scale that runs across all of them. */
  | {
      at: 'scale'
      event: BtlEvent
      /** The whole range, never the part of it that falls inside this month: what is
       *  spoken is what the event is, and what is drawn is what fits. */
      from: string
      to: string
      /** Whether this piece starts the bar: its first day, the first of the month, or
       *  the first column of a row. */
      opens: boolean
      /** Whether it ends it: its last day, the last of the month, or a Sunday. */
      closes: boolean
      /**
       * How many days of THIS row the bar still covers, this one counted.
       *
       * One on the piece that closes the run, and on the piece that opens it the whole
       * length of the run as it is drawn in that row. It is a count of days and never
       * of dates: a bar that carries on into the next row is two runs on the screen,
       * and the name of each is written across the row it is in.
       *
       * **Why the drawing needs a number the markup cannot work out for itself** (owner,
       * 22.09.2026): the name is drawn by the piece that opens the run and is let out of
       * its own day to be written across the pieces that follow it, so the room it has
       * is the room the RUN has, and a day knows nothing about the run it is part of.
       * The stylesheet is handed this and counts the width out of its own tokens
       * (`pages/Calendar.css`).
       */
      across: number
    }
  /** A lane that is empty on this day, holding the bar under it in its own line. */
  | { at: 'hollow' }
  /** An event that is run on this day and no other. */
  | { at: 'chip'; event: BtlEvent }

/**
 * What every day of one month draws, and how much of it did not fit.
 *
 * **The scales first and in lanes, then the single days.** A bar that reads as one
 * thing has to sit at the same height in every day it crosses, so the multi-day
 * events of the month are given lanes once, greedily, longest first: each takes the
 * lowest lane no overlapping one holds. Measured over the served file on 21.09.2026,
 * the deepest stack anywhere in seventeen years of data is **two**.
 *
 * **A lane that is empty on a day is still a line**, or the bar under it climbs a
 * row and breaks in the middle. One day in the served file needs that and it is
 * 2019-06-02: Ultra-trail Stara planina ran 31 May to 1 June and Ultramaraton Palić
 * 1 to 2 June, so on the 2nd the upper lane is empty and Palić must stay where it
 * was on the 1st.
 *
 * **The single days go by the moment of their start** (owner, 27.12.2026, `startOrder.ts`), so what
 * the cap below sends to the page of the day is what is run last. The bars stand above them whatever
 * their hour: a bar keeps its line across its days, and a line cannot follow the hour of each.
 *
 * **The cap counts LINES and not events**, which is the rule the day already had
 * (owner, 31.07.2026: a day shows five and sends the rest to a page of its own) read
 * over what is now drawn. A hollow lane is a line, so no day is taller than it was
 * before scales existed; what does not fit is counted in `hidden` and only real
 * events are counted there, since a hollow lane is not something a day page can show.
 */
export function monthDrawing(
  events: BtlEvent[],
  races: Started[],
  year: number,
  month: number,
  perDay: number,
): { day: number; drawn: Drawn[]; hidden: number }[] {
  /* The days from the one place that knows how long a month is, and handed back day
     by day rather than by date: the screen walks what this returns instead of asking
     it for each of its own days, so there is no lookup that could come back empty and
     no answer for what a day outside the month draws. */
  const { days } = monthDays(year, month)
  const named = (day: number) =>
    `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const opens = named(1)
  const shuts = named(days.length)

  /** Where a bar that reaches `last` stops being drawn: its own end, the end of the
   *  month, or the end of a row. */
  const closesOn = (at: string, last: string) => at === last || at === shuts || isSunday(at)

  /**
   * The last day of THIS row that the bar reaching `last` covers, counting from `from`.
   *
   * Walked rather than worked out of the weekday, because the three things that close a
   * run are already written in one place above and a second arithmetic for the same
   * question is a second answer. It always ends: the last day of the month closes every
   * run, so the walk meets `shuts` if it meets nothing sooner.
   */
  const runsTo = (from: number, last: string) => {
    let at = from

    while (!closesOn(named(at), last)) {
      at += 1
    }

    return at
  }

  const spans = events
    .map((event) => ({ event, ...eventSpan(event, races) }))
    .filter((one) => one.from <= shuts && opens <= one.to)
    .map((one) => ({ ...one, starting: onTheDay(one.event, races, one.from) }))
    .sort((left, right) => byStart(left.starting, right.starting))

  /* Longest first among those that start together, so a bar that will cross more days
     takes the upper lane and the shorter ones settle under it. Then by the start of their
     first morning, which is the order they arrive here in, and then by identity, so
     two events of the same shape are laid out the same way on every reading. */
  const scales = spans
    .filter((one) => one.from < one.to)
    .sort(
      (left, right) =>
        left.from.localeCompare(right.from) ||
        right.to.localeCompare(left.to) ||
        byStart(left.starting, right.starting) ||
        left.event.id - right.event.id,
    )

  const lanes: (typeof scales)[] = []

  for (const scale of scales) {
    let lane = 0

    while (lanes[lane]?.some((other) => other.from <= scale.to && scale.from <= other.to)) {
      lane += 1
    }

    lanes[lane] = [...(lanes[lane] ?? []), scale]
  }

  return days.map((day) => {
    const date = named(day)
    const lines: Drawn[] = []

    for (const lane of lanes) {
      const held = lane.find((one) => one.from <= date && date <= one.to)

      lines.push(
        held === undefined
          ? { at: 'hollow' }
          : {
              at: 'scale',
              event: held.event,
              from: held.from,
              to: held.to,
              opens: date === held.from || date === opens || isMonday(date),
              closes: closesOn(date, held.to),
              across: runsTo(day, held.to) - day + 1,
            },
      )
    }

    /* A lane nothing reaches on this day is dropped where no lane UNDER it holds a bar,
       and that is why the lanes are trimmed before the single days are added rather
       than after. A hollow is there to hold a bar in the line it had yesterday; a
       hollow over a tile holds nothing and would only push every quiet day down by one
       line for as long as the month's longest event lasts. A hollow BETWEEN two bars
       stays, which is the case it exists for. */
    while (lines.at(-1)?.at === 'hollow') {
      lines.pop()
    }

    for (const single of spans) {
      if (single.from === single.to && single.from === date) {
        lines.push({ at: 'chip', event: single.event })
      }
    }

    /* The cap is over the LINES, so no day grows taller than it was before bars
       existed; what is counted as missing is only the EVENTS, because a hollow lane is
       not something the day's own page could show. */
    const drawn = lines.slice(0, perDay)
    const held = (one: Drawn) => one.at !== 'hollow'

    return { day, drawn, hidden: lines.filter(held).length - drawn.filter(held).length }
  })
}

/**
 * Whether an event is run on a given day, anywhere in its range (PDL P35).
 *
 * The day of the calendar asks the same question the grid does, and asks it of the
 * same arithmetic: a grid that sends a day to a page of its own promises that the
 * page holds what the day could not, and the two reading the range differently is
 * that promise broken on exactly the days this rule exists for.
 *
 * In the order they are run in ON THAT DAY (owner, 27.12.2026, `startOrder.ts`), so the second
 * morning of a weekend goes by the starts of the second morning.
 */
export function eventsOnDay(events: BtlEvent[], races: Started[], date: string): BtlEvent[] {
  return events
    .filter((event) => {
      const { from, to } = eventSpan(event, races)

      return from <= date && date <= to
    })
    .map((event) => ({ event, starting: onTheDay(event, races, date) }))
    .sort((left, right) => byStart(left.starting, right.starting))
    .map(({ event }) => event)
}

export type SeriesEntry = {
  name: string
  next: BtlEvent
}

/**
 * The calendar extract for the front page. A recurring event takes one row and
 * says when it runs next, instead of five consecutive Wednesdays taking five of
 * the few places there are.
 *
 * **Races only** (owner, 23.08.2026: „na priprema pozor sad widgetu ne treba da
 * postoje ni Skupovi ni treninzi. Samo tip događaja Trka"). A gathering and a
 * training are days of the league's own life rather than something anybody enters
 * a result for, and the widget is the front page's answer to „what do I run next".
 * They stay in the calendar, where they are found by looking rather than by being
 * put in front of everybody.
 *
 * **And only SCORED ones** (owner, 14.11.2026, „Naslovna, blok „Priprema, pozor, SAD",
 * najavljuje samo bodovane trke"): `'race'` is the scored kind, so the filter below already
 * leaves an unscored race out, and `derive.test.ts` holds that it does.
 */
export function upcomingSeries(
  events: BtlEvent[],
  today: string,
  limit: number,
  /**
   * Only the runs that hold a race of this length, and for each name the nearest of THOSE, not the nearest
   * run of the event (PDL, owner, 20.11.2026, the filter of „Priprema, pozor, SAD!": the row „pokazuje
   * najbliži datum sa tom dužinom, a ne najbliži datum događaja"). Which lengths a run holds is the same
   * answer the dots beside it give (`dotsAt`), so a row never stands under a length whose dot it does not
   * carry. Nothing here means every length, as before.
   */
  within?: { length: Dot; races: readonly Pick<Race, 'eventId' | 'dots'>[] },
): SeriesEntry[] {
  const ahead = events
    .filter((event) => event.date >= today && event.kind === 'race')
    .filter((event) => within === undefined || dotsAt(event, within.races).includes(within.length))
    .sort((left, right) => byStart(left, right))

  /* One row per name, and it is the first run of it: `ahead` is in the order they are run in,
     so that is the next one. The later runs of the same name are not counted
     and not mentioned (owner, 08.11.2026: „ne zanima korisnika ima li jos neki
     datum nekad (ako je trka kopirana)"). */
  const byName = new Map<string, SeriesEntry>()

  for (const event of ahead) {
    if (!byName.has(event.name)) {
      byName.set(event.name, { name: event.name, next: event })
    }
  }

  /* A map keeps the order its names came in, which is that same order. */
  return [...byName.values()].slice(0, limit)
}

/** How many races of each length there are among these results. The ring on a
 *  profile and the one on a team page are the same drawing over different
 *  results, so the tally is counted in one place. */
export function countsByCategory(results: Result[]): Map<RaceCategory, number> {
  const counts = new Map<RaceCategory, number>()

  for (const result of results) {
    counts.set(result.category, (counts.get(result.category) ?? 0) + 1)
  }

  return counts
}

/**
 * Which dots an event carries, in the order `DOTS` names them.
 *
 * The coloured dots beside an event, on the front page and in the calendar
 * (owner, 31.07.2026): one dot per length that is actually run there, never one
 * per race, so an event with four half marathons carries one green dot rather
 * than four.
 *
 * **Which dots a race carries is the server's answer and not worked out here**
 * (`CalendarApi.DOTS`). A race over a length carries its own; a free race the
 * sixth, the one without a set length (30.08.2026); and a timed race the
 * same sixth dot until its results say otherwise (owner, 12.11.2026: „Ljubičasta dok
 * nema rezultata"), after which it carries exactly the lengths its results were run at
 * (owner, 16.10.2026: „Kad stignu rezultati, tačke su tačno one koje rezultati nose"). This side never had the results to decide the last of
 * those, and a second copy of the first two beside the server's would be two rules
 * for one dot.
 */
export function dotsAt(event: BtlEvent, races: readonly Pick<Race, 'eventId' | 'dots'>[]): Dot[] {
  /* None on an unscored race (owner, 14.11.2026: „Nebodovana trka u kalendaru nema tačku dužine,
     samo oznaku na pločici"). Said here and not left to what the server sends for such a race,
     because the dot is the league's code for a length that counts and a tile that carries it
     would say the race is one of the league's; and said in the one function both screens that
     draw dots ask, so the calendar and the front page cannot part company. */
  if (event.kind === 'unscored') {
    return []
  }

  /* Read off the race and not off a list the event carries. The list is written
     by the generator and by nothing else, so a race added in administration was
     run by nobody as far as this was concerned: its event lost the dot for that
     length, and the league beside it counted one race fewer. A race says which
     event it belongs to, and that is the one place it is written down (ADL A7). */
  const held = new Set<string>(
    races.filter((race) => race.eventId === event.id).flatMap((race) => race.dots),
  )

  return DOTS.filter((one) => held.has(one))
}

/** How many places a front page board keeps, whatever the league can fill. */
export const BOARD_PLACES = 10

export type BoardSlot = {
  competitor: Competitor
  points: number
  /** Whether this place was won. False for somebody holding a place while they
   *  wait for their first result of the season. */
  ranked: boolean
}

/**
 * The ten to show on the front page: the standing of the season as far as it
 * goes, and then the members who have joined but not yet raced, the one with the
 * most BTL points in all of their history first (`byHistoryThenNumber`), until the
 * ten places are used up.
 *
 * The topping up is PDL P14, and it is there against one thing: "Top 10 liste se
 * prave unapred od registrovanih članova ... Time liste nisu prazne." Two
 * members with a result in the first week of January would otherwise leave eight
 * empty places on each of the two boards, above the fold, in the worst week of
 * the year for the portal to look deserted.
 *
 * A member who is only holding a place is marked, so nothing downstream can show
 * them as having come fifth. **Until 1 January 2027 the figure on every row is the BTL points of the
 * member's whole history** (owner, 21.11.2026), the sum the waiting are ordered by; it was 0 for the waiting
 * from 20.11.2026 until that day.
 *
 * **And the topping up ends on 1 January 2027** (owner, 17.10.2026, against the
 * recommendation put to him): from that day the board holds only members with points,
 * and a board nobody has scored on is empty, with no face on it. Until then P24 stands.
 * What decides is the day the board is READ (`today`, `boardsAreToppedUp`) and never
 * the date of a result, which is why this takes the day beside the season rather than
 * working it out from the season: the two are different facts that share a value on
 * some days.
 */
export function boardOfTen(
  competitors: Competitor[],
  results: Result[],
  season: number,
  gender: Gender,
  today: string,
): BoardSlot[] {
  const ranked = rankingFor(competitors, results, { season, gender }).slice(0, BOARD_PLACES)
  const taken = new Set(ranked.map((row) => row.competitor.memberNumber))
  /* **What a board prints depends on the day it is read, as the topping up does** (owner, 21.11.2026,
     „Dok je zagrevanje, ... ukupni kroz istoriju"): until 1 January 2027 every row carries the BTL points
     of the member's whole history, `historyOf`, the very sum `byHistoryThenNumber` orders the waiting
     by; from that day the points of the season. A member WITH points of the season cannot exist before
     1 January 2027 (no result is counted in a season that has not begun), so the ranked rows keep the
     order of the season and the figure of the history is only ever printed under an order it agrees with. */
  const warmingUp = boardsAreToppedUp(today)
  const historyPoints = historyOf(results)
  const board: BoardSlot[] = ranked.map((row) => ({
    competitor: row.competitor,
    points: warmingUp ? historyPoints(row.competitor) : row.points,
    ranked: true,
  }))

  if (!warmingUp) {
    return board
  }

  const waiting = competitors
    /* Only a member who stands in the table of this season (`standsIn`): a board of ten is a standing
       in another shape, and a member who holds the season without the right to rank is on none (PDL,
       28.10.2026). */
    .filter(
      (competitor) =>
        competitor.gender === gender && !taken.has(competitor.memberNumber) && standsIn(competitor, season),
    )
    /* By all the BTL points the member ever scored, then by member number (PDL, 12.11.2026); the member
       number is handed out on activation, so its order is the order people joined in. */
    .sort(byHistoryThenNumber(results))
    .slice(0, BOARD_PLACES - board.length)
    .map((competitor) => ({ competitor, points: historyPoints(competitor), ranked: false }))

  return [...board, ...waiting]
}

/* `fieldFor` STOOD HERE UNTIL 21.09.2026 AND IS GONE RATHER THAN EMPTIED.
 *
 * It answered „who is a list of one season drawn from" (PDL P11): the season
 * running showed only members whose fee was standing, every season before it
 * showed everybody who raced it. It did that by filtering on `competitor.active`,
 * and on the day `BASE` moved to `/api` there was nothing left for it to filter.
 * The server does not answer for a member whose fee has lapsed at all (owner,
 * 13.09.2026), so the list the portal is handed IS the field of the season
 * running, and both branches answered the same list.
 *
 * A function that answers everything it is asked is a sentence dressed as a
 * guard, and the five screens that called it carry the sentence at their own call
 * sites instead.
 *
 * **What the portal lost with it was given back on 11.12.2026, by another door.** A
 * season that is over used to show everybody who raced it, and their NAMES were read
 * off this same list; a member who has since lapsed is no longer on it. The owner
 * chose on 03.10.2026 that the name goes with the old result („Ime ide uz stari
 * rezultat člana kome je istekla članarina.”), the server names him on every result
 * (`runner`), and `theFieldOf` stands him in out of it in the table of an earlier
 * season. */

/* The top boards (PDL P12). Each one keeps ten places and each one is ordered
 * down a ladder of measures: volume decides first, and efficiency is only ever
 * allowed to settle a complete tie. The ladders are written out per board
 * below, straight from the table in P12.
 */

/**
 * One competitor with the totals a board is ordering them by and the day they
 * reached them: the last of the races that were counted.
 *
 * Whoever got there earlier is ahead, which is why that rung reads the other way
 * round from all the others. Two boards have it (PDL P12), so it is one type.
 */
export type TallyRow = TotalsRow & { reachedOn: string }

/** What one competitor did over a set of races, and when they finished doing it. */
type Tally = { totals: Totals; reachedOn: string }

/**
 * Totals per competitor over the races handed in, with the day each of them
 * reached their count: the last of those races.
 *
 * Oldest first, so the last thing written into the tally is the race that
 * completed the count and the day needs no comparing of its own.
 *
 * The day matters because "reached earlier wins" is a rung on two of the boards
 * (PDL P12, and the article „Izjednačenje" of the rulebook), so both are counted here rather than
 * one of them keeping the day to itself.
 */
function tallyOf(results: Result[]): Map<string, Tally> {
  const tally = new Map<string, Tally>()

  for (const result of numbered(results).sort((left, right) => left.date.localeCompare(right.date))) {
    tally.set(result.memberNumber, {
      totals: addToTotals(tally.get(result.memberNumber)?.totals ?? EMPTY_TOTALS, result),
      reachedOn: result.date,
    })
  }

  return tally
}

/** Everyone who raced in one season, with their totals for it and the day they
 *  reached them. Nobody who did not race is in it, because a board of zeroes is
 *  not a board. */
function seasonRows(
  competitors: Competitor[],
  results: Result[],
  season: SeasonView,
): TallyRow[] {
  const tally = tallyOf(results.filter((result) => onTheBoardsOf(result, season)))

  return theFieldOf(competitors, results, season).flatMap((competitor) => {
    const own = tally.get(competitor.memberNumber)

    return own === undefined ? [] : [{ competitor, ...own.totals, reachedOn: own.reachedOn }]
  })
}

/* Most races of one length. Ladder: the number of races, then the points, the
 * kilometres and the vertical of exactly those races, then the earlier date.
 *
 * Everything below the count is read from the races of that one length and
 * never from the whole season, or a member's ultras would decide the half
 * marathon board.
 */
const BY_CATEGORY = byLadder<TallyRow>([
  (row) => row.races,
  (row) => row.points,
  (row) => row.kilometers,
  VERTICAL,
  // byLadder always puts the larger number first, so the earlier day is fed to
  // it negated.
  (row) => -Date.parse(row.reachedOn),
])

/** Who ran the most races of one length in a season, tallest first. Anyone who
 *  ran none of that length is left out rather than shown as a zero. */
export function topByCategory(
  competitors: Competitor[],
  results: Result[],
  season: SeasonView,
  category: RaceCategory,
  limit: number,
): Placed<TallyRow>[] {
  const tally = tallyOf(
    results.filter((result) => onTheBoardsOf(result, season) && result.category === category),
  )

  const columns = theFieldOf(competitors, results, season).flatMap((competitor) => {
    const own = tally.get(competitor.memberNumber)

    return own === undefined ? [] : [{ competitor, ...own.totals, reachedOn: own.reachedOn }]
  })

  return withPlaces(columns, BY_CATEGORY, (row) => row.competitor.memberNumber)
    .slice(0, limit)
}

/**
 * Most kilometres in a season. Ladder: kilometres, points, more races, vertical,
 * then reached earlier, then the member number.
 *
 * Points sit on the second rung and not the fourth since the owner's fourth
 * reading of the rulebook, 22.08.2026 (the article „Izjednačenje"): between two members level on
 * kilometres, what they took for those kilometres separates them before the
 * count of races does.
 *
 * The day is the rung below all of them, and it was missing here while the board
 * of races by length already had it: two members level on everything above were
 * left in whatever order they happened to be in, and the one who got there in
 * March shared a place with the one who got there in December.
 */
const BY_KILOMETERS = byLadder<TallyRow>([
  (row) => row.kilometers,
  (row) => row.points,
  (row) => row.races,
  VERTICAL,
  // byLadder always puts the larger number first, so the earlier day is fed to
  // it negated.
  (row) => -Date.parse(row.reachedOn),
])

/**
 * The racing pairs that hold now: what the file says, less what this visit broke, plus what it
 * made.
 *
 * The prototype has no database, so a pair confirmed during a visit lives in the session (ADL A2).
 * Read through this, every screen sees the same answer: the board of best pairs, and the profile
 * that says who somebody is paired with.
 *
 * **A member is in one pair at a time** (PDL P13), so a pair made in this visit takes its two
 * members out of whatever the file paired them with. That is the same rule as „prihvatanje novog
 * poziva raskida stari", written once here rather than at each screen that asks.
 */
export function pairsNow(
  fromFile: RacingPair[],
  made: RacingPair[],
  broken: number[],
): RacingPair[] {
  /* **By season, and that is the whole of it** (review, 07.09.2026). Read without the season, a
     pair made today took its two members out of **every** pair the file has for them, including
     the seasons that are frozen: confirming a pair for 2027 deleted a 2019 pair off the board of
     2019, which is „Ne brišu se nikad istorijski podaci" undone (PDL P13). One member is in one
     pair **per season**, and nothing about a season that is over is anybody's to change. */
  const taken = new Set(made.flatMap((one) => one.memberNumbers.map((who) => `${one.season}:${who}`)))

  return [
    ...fromFile.filter(
      (one) =>
        !broken.includes(one.id) &&
        !one.memberNumbers.some((who) => taken.has(`${one.season}:${who}`)),
    ),
    ...made.filter((one) => !broken.includes(one.id)),
  ]
}

/**
 * The pair one member is in, of the pairs that hold, or nothing.
 *
 * Takes nobody as well as somebody: a screen asks this before it knows whether anybody is signed
 * in, and „nobody is in a pair" is the right answer rather than a question of its own. No member
 * number is `null`, so the search simply finds nothing.
 */
export function pairOf(
  pairs: RacingPair[],
  memberNumber: string | null,
  season: number,
): RacingPair | null {
  return (
    pairs.find(
      (one) => one.season === season && one.memberNumbers.some((who) => who === memberNumber),
    ) ?? null
  )
}

/**
 * Every pair one member is in that still counts, earliest season first.
 *
 * **All of them, and that was measured** (review, 07.09.2026). It used to answer with the pair of
 * the furthest season, a rule that appears in no journal and that I had invented while fixing
 * something else. On 2 January a member can hold two: the one they are running the season in, and
 * one made for the season after. Answered with the furthest, the running one vanished from their
 * own page and there was no way left to end it, while the other half of it went on being told they
 * were paired.
 *
 * A season that is over is history rather than „who they are paired with", so `from` is the season
 * being run and nothing earlier is returned.
 */
export function pairsFrom(
  pairs: RacingPair[],
  memberNumber: string | null,
  from: number,
): RacingPair[] {
  return pairs
    .filter((one) => one.season >= from && one.memberNumbers.some((who) => who === memberNumber))
    .sort((left, right) => left.season - right.season)
}

/** A racing pair's season: what the two of them did on the races they both ran. */
export type PairRow = Totals & {
  pair: RacingPair
  /** Both of them, the one who scored the larger half of the pair's points first (owner,
   *  04.08.2026: „oba imena jedno ispod drugog, ko je skupio vise gore"). */
  competitors: [Competitor, Competitor]
}

/** The two member numbers added up, which is the last rung of the pair's ladder. */
function sumOfNumbers(pair: RacingPair): number {
  return pair.memberNumbers.reduce((sum, one) => sum + Number(one), 0)
}

/* The ladder for the board of best pairs. The same four rungs the board of teams uses, which the
   owner gave for both on 11.08.2026: „I za tim i za par je redosled BTL bodovi (sto vise), broj
   trka (sto vise), kilometri (sto vise), vreme na stazi (sto vise)." Under all of it the lower sum
   of the two member numbers (PDL P12), fed negated because the ladder always puts the larger
   number first. */
const BY_PAIR = byLadder<PairRow>([
  (row) => row.points,
  (row) => row.races,
  (row) => row.kilometers,
  (row) => row.seconds,
  (row) => -sumOfNumbers(row.pair),
])

/**
 * The best racing pairs of a season.
 *
 * **Only the races both of them ran, and the same race rather than the same meeting** (PDL P12,
 * owner: „Zajednicka trka za par znaci ista trka, ne samo isti dogadjaj. Ako on trci maraton a ona
 * polumaraton na istoj manifestaciji, to nije zajednicka trka i ne ulazi u poredak parova"). So a
 * pair's points are the points of both of them on those races and nothing else, and `races` counts
 * the races rather than the results, which come two to a race.
 *
 * A pair whose member the portal does not know, and a pair that ran nothing together, are both left
 * off the board rather than shown at nought: the board ranks what a pair did, and neither of those
 * did anything.
 *
 * **Two pairs are mocked** (`public/mock/pairs.json`, owner 07.09.2026: „neka dva para"), because
 * he asked to see the shape before the flow that makes one exists. How two members become a pair,
 * a button on the other one's profile and a confirmation from the inbox, is the next increment and
 * is written in PDL.
 */
export function topPairs(
  pairs: RacingPair[],
  competitors: Competitor[],
  results: Result[],
  season: SeasonView,
  limit: number,
): Placed<PairRow>[] {
  const known = new Map(competitors.map((one) => [one.memberNumber, one]))
  /* Only what the standings count (`standingSeasonOf`): „Bodovi člana bez prava rangiranja ne ulaze u
     zbir tima ni para" (owner, 11.08.2026). With his runs gone the two of them ran nothing together,
     so the pair is not on the board at all, and his name is on no list (PDL, 28.10.2026). */
  const inSeason = results.filter((result) => onTheBoardsOf(result, season))

  /* A pair is made for a season, and the warm-up is none, so it is drawn for the pairs of the first
     season, the only ones that exist while it is shown (`warmUpShown`), over the races they ran
     together before it. Derived, not the owner's word, and said so in the pull request. */
  const madeFor = season === WARM_UP ? FIRST_SEASON : season
  const rows = pairs
    .filter((pair) => pair.season === madeFor)
    .flatMap((pair) => {
      const one = known.get(pair.memberNumbers[0])
      const two = known.get(pair.memberNumbers[1])

      /* A half the list does not carry is no pair on this board: the pair of a member whose fee lapsed is
         broken (owner, 11.08.2026), and in the live board of an earlier season nothing he is served says
         who he raced with, so that is a boundary the snapshot carries (PDL, derived 11.12.2026). */
      if (one === undefined || two === undefined) {
        return []
      }

      /* Every result the first of them has, kept by race and **all of them**: a member can hold
         two results on one race, and the history the portal reads holds four such pairs inside one
         season. A map of one result apiece would drop one of his and count hers twice, and the
         board would say a race they ran once was two. */
      const his = new Map<number, Result[]>()

      for (const result of inSeason) {
        if (result.memberNumber === one.memberNumber) {
          his.set(result.raceId, [...(his.get(result.raceId) ?? []), result])
        }
      }

      const hers = inSeason.filter((result) => result.memberNumber === two.memberNumber)
      /* The races, not the results: what the ladder counts is how many races the two of them ran
         together, and a race is one however many rows either of them has on it. */
      const shared = new Set(hers.map((result) => result.raceId).filter((raceId) => his.has(raceId)))

      if (shared.size === 0) {
        return []
      }

      const together = [
        ...hers.filter((result) => shared.has(result.raceId)),
        ...[...his].flatMap(([raceId, mine]) => (shared.has(raceId) ? mine : [])),
      ]

      const points = (who: Competitor) =>
        totalsOf(together.filter((result) => result.memberNumber === who.memberNumber)).points

      /* The larger half first, which is what the owner asked to read at the top of a pair's two
         names (04.08.2026). Level halves keep the order the pair was written in. */
      const ordered: [Competitor, Competitor] =
        points(one) >= points(two) ? [one, two] : [two, one]

      return [
        {
          pair,
          competitors: ordered,
          ...totalsOf(together),
          races: shared.size,
        },
      ]
    })

  return withPlaces(rows, BY_PAIR, (row) => row.pair.memberNumbers[0]).slice(0, limit)
}

export function topByKilometers(
  competitors: Competitor[],
  results: Result[],
  season: SeasonView,
  limit: number,
): Placed<TallyRow>[] {
  const rows = seasonRows(competitors, results, season)

  return withPlaces(rows, BY_KILOMETERS, (row) => row.competitor.memberNumber).slice(0, limit)
}

/** Longest on the course in a season. Ladder: time, points, kilometres, more
 *  races, vertical. Points were not a rung here at all until the owner's fourth
 *  reading, 22.08.2026 (the article „Izjednačenje"); they now stand directly under the time. The
 *  day is not a rung on this one (PDL P12). */
const BY_TIME_ON_COURSE = byLadder<TotalsRow>([
  (row) => row.seconds,
  (row) => row.points,
  (row) => row.kilometers,
  (row) => row.races,
  VERTICAL,
])

export function topByTimeOnCourse(
  competitors: Competitor[],
  results: Result[],
  season: SeasonView,
  limit: number,
): Placed<TotalsRow>[] {
  const rows = seasonRows(competitors, results, season)

  return withPlaces(rows, BY_TIME_ON_COURSE, (row) => row.competitor.memberNumber).slice(0, limit)
}

/**
 * One competitor's season beside the season before it, which is what the board
 * of best progress compares (PDL P12, 30.07.2026).
 *
 * `gain` is the whole measure: the points of the season less the points of the
 * one before. It is carried on the row rather than worked out inside the
 * comparator, which would work it out again for every comparison.
 */
export type ProgressRow = TotalsRow & { previousPoints: number; gain: number }

/*
 * The ladder of the best progress: the gain, then the points of the season, then
 * more races, then the member number.
 *
 * NOT FROM P12. The table of ladders in P12 has no row for this board, because
 * the board had no measure until 30.07.2026 and the measure was decided without
 * one. Everything below the first rung is therefore derived, from the principle
 * the same section states: volume decides, efficiency never overturns it but may
 * settle a complete tie. Written down as derived so that it is easy to check
 * against the owner later, and easy to replace with one line when he rules on it.
 */
const BY_PROGRESS = byLadder<ProgressRow>([
  (row) => row.gain,
  (row) => row.points,
  (row) => row.races,
])

/**
 * Who improved most on the season before, tallest gain first.
 *
 * Whoever did not race the previous season is not on the board at all. They have
 * no previous total to be measured against, and counting the absence as zero
 * would put every newcomer at the top of a list about improvement, which is the
 * one thing a list about improvement must not do (PDL P12, 30.07.2026).
 *
 * Whoever went backwards is not on it either, and that is the second exclusion
 * rather than the same one twice: only a positive gain counts (PDL P12,
 * 30.07.2026). It came out of the historical seasons the prototype reads, where a
 * field of twenty-odd has fewer than ten people who improved: the board filled
 * its last two places with -0,63 and -19,16 under the heading "best progress".
 *
 * The board is therefore allowed to be shorter than ten, and to be empty in a
 * season nobody bettered. What it says when it is empty has to name both
 * exclusions, or it tells a season in which everybody ran and nobody improved
 * that nobody ran (topBoards.progressEmpty).
 *
 * **And a season before the league is no season before.** PDL P27: „nijedan istorijski
 * rezultat ne ulazi u tabele, rang liste, priznanja ni „all time" statistiku. Sezona 2027.
 * počinje od nule za sve." So in 2027 nobody has a previous league season and the board
 * stands empty, as it does for anybody who did not race the season before; until 17.10.2026
 * it measured 2027 against the imported 2026.
 */
export function topByProgress(
  competitors: Competitor[],
  results: Result[],
  season: SeasonView,
  limit: number,
  /* WHAT EACH MEMBER HELD IN THE SEASON BEFORE AT ITS FREEZE, by member number, where that season is
     frozen (`data/frozen.ts`, `pointsAtTheFreeze`): „najbolji napredak ... uzimaju broj iz snimka" (PDL,
     derived 10.10.2026), so a result of the season before entered or corrected after its freeze does
     not move this board. Left out, the season before is read off the results, as it is while it runs. */
  frozenBefore?: Map<string, number>,
): Placed<ProgressRow>[] {
  /* The warm-up is one view and has no season before it to grow from, so nobody is on this board in it. */
  if (season === WARM_UP) {
    return []
  }

  /* THE TWO SEASONS ARE ASKED TWO DIFFERENT QUESTIONS, ON PURPOSE. The season of the board is a
     standing, so only what its standings count (`standingSeasonOf`); the season before is the measure
     of where he started, and it counts whether or not he held it with the right to rank (owner,
     30.10.2026: „prethodna sezona bez prava rangiranja se računa kao prethodna"), so `seasonOf`. */
  const now = totalsByMember(results.filter((result) => standingSeasonOf(result) === season))
  const before: Map<string, { points: number }> =
    frozenBefore === undefined
      ? totalsByMember(
          results.filter((result) => seasonOf(result) === season - 1 && season - 1 >= FIRST_SEASON),
        )
      : new Map([...frozenBefore].map(([member, points]) => [member, { points }]))

  const rows = theFieldOf(competitors, results, season).flatMap((competitor) => {
    const own = now.get(competitor.memberNumber)
    const previous = before.get(competitor.memberNumber)

    /* Two ways out of this board, and they are different reasons. Somebody who
       did not race last season has no previous total to grow from, and would
       otherwise lead a list about improvement on their first season. Somebody
       whose total fell has not improved at all: a board called "best progress"
       that ends in minus figures is a board that says the opposite of its own
       name (owner, 30.07.2026). The list is then shorter than ten, and may be
       empty in a season nobody bettered. */
    if (own === undefined || previous === undefined) {
      return []
    }

    const gain = own.points - previous.points

    return gain > 0
      ? [{ competitor, ...own, previousPoints: previous.points, gain }]
      : []
  })

  return withPlaces(rows, BY_PROGRESS, (row) => row.competitor.memberNumber)
    .slice(0, limit)
}

export type RaceRow = {
  competitor: Competitor
  result: Result
}

/**
 * The best single races of a season, by the points of one result. Ladder:
 * points on that race, the longer race, then what the runner took in the whole
 * season and their kilometres in it (the article „Izjednačenje", owner's fourth reading,
 * 22.08.2026; the count of races in the season was a rung until then). The
 * earlier date is deliberately not a rung: the usual tie is two people crossing
 * the line together, which is the same race on the same day.
 */
export function bestSingleRaces(
  competitors: Competitor[],
  results: Result[],
  season: SeasonView,
  limit: number,
): Placed<RaceRow>[] {
  const byNumber = new Map(
    theFieldOf(competitors, results, season).map((competitor) => [competitor.memberNumber, competitor]),
  )
  const inSeason = numbered(results).filter((result) => onTheBoardsOf(result, season))
  const totals = totalsByMember(inSeason)

  /* The season behind the race, carried on the row: the last two rungs need it,
   * and looking it up inside a comparator means looking it up again for every
   * comparison. */
  const rows = inSeason.flatMap((result) => {
    const competitor = byNumber.get(result.memberNumber)
    const seasonTotals = totals.get(result.memberNumber)

    // A result whose member is not in the field (`theFieldOf`: the list, and in a
    // season whoever it does not carry who ran it; in the warm-up the list alone)
    // is nobody's place. The totals
    // are there for every result of the season; saying so out loud is what
    // lets the rungs below read them without a fallback.
    return competitor === undefined || seasonTotals === undefined
      ? []
      : [{ competitor, result, seasonTotals }]
  })

  /* Points on that one race, then the longer race, then what the member took in
     the whole season, then their kilometres in it (the article „Izjednačenje", owner's fourth
     reading 22.08.2026). The count of races in the season was the fourth rung
     until then and is not a measure any more. */
  const ladder = byLadder<(typeof rows)[number]>([
    (row) => row.result.points,
    (row) => row.result.distanceKm,
    (row) => row.seasonTotals.points,
    (row) => row.seasonTotals.kilometers,
  ])

  return withPlaces(rows, ladder, (row) => row.competitor.memberNumber).slice(0, limit)
}
