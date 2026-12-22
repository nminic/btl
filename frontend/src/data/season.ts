/* Dates that repeat every year, and the two windows they open.
 *
 * Renewal and transfers run on the same calendar on purpose: a member decides
 * once a year, in the same stretch of weeks, which category they run in and
 * which team they run for. Both windows shut at the end of the year, so a
 * season starts with everything already settled.
 */

/**
 * The first season the league actually runs.
 *
 * Everything before it is the history imported so a profile is not empty on the
 * day the league starts (PDL P26), and no rule about what somebody has done in
 * the league counts any of it: not the ducats, and not the threshold that closes
 * the beginners' category (P7, owner 11.08.2026).
 *
 * Here rather than beside either of those, because it is a fact about the league
 * and not about ducats or about categories. It lived in `ducatRule.ts`, where its
 * own comment called it „the first season anything is counted for, for the
 * families that go by month or by season"; read from there by a second rule, a
 * change made for the ducats would have moved the boundary of a competition
 * category without anybody meaning to.
 */
export const FIRST_SEASON = 2027

/** Renewal and the transfer window both open on this day.
 *
 * **It is `11-21` from 10.11.2026** (PDL, „Ciklus od 21. novembra (10.11.2026)"): „Pomeri period
 * prvog uclanjenja i starta portala zvanicno sa 11.11. na 21.11. Dakle prvi i najpovoljniji period
 * traje od 21.11. do 30.11., a onda se drugi skracuje tako da pocne 1.12.", every year, and the
 * owner chose that everything which opened on 11 November moves with it. The one exception is
 * the first year, `FIRST_SALE` below, which opens on its own day.
 *
 * **It was `11-11` from 27.10.2026 until then** (PDL, „Novi godišnji ciklus od 11. novembra"):
 * „Prijave ce pocinjati 11. novembra svake godine i trajati 10 dana po ceni od 35 eur (4200)".
 *
 * **It was `10-15` until then and `10-01` until 29.09.2026**, when the owner moved it: „Zelim da prvi
 * period postane 15-31. oktobar, drugi 1-30. novembar a ostalo ostaje isto. S tim
 * na umu zelim i da se prelazni rok i sve ostalo otvara 15.10. ubuduce, a ne
 * 1.10." Asked whether only the OPENING moves, he answered „Tacno", so
 * `WINDOW_CLOSES` stays where it is and the window is fourteen days shorter rather
 * than shifted.
 *
 * **The same day `PRICES` starts selling next season, and nothing here says so.**
 * The two are one fact in the owner's sentence and two constants in this
 * repository, so `data/theWindowAndThePriceList.test.ts` holds them to each other
 * by asking this file for the behaviour and `data/pricing.ts` for the day. The
 * backend carries the identical pair and the identical floor
 * (`SeasonClock.transferWindowOpen`, `TheSellingYearAndTheTransferWindowOpenOnOneDayTest`). */
export const WINDOW_OPENS = '11-21'

/**
 * The first day anything is sold, and the one year in which `WINDOW_OPENS` is not the day the
 * window opens.
 *
 * Owner, 27.10.2026: „Iako ce tako biti upisan cenovnik na svim mestima, hocu da ove godine
 * ljudi i dalje mogu da se prijavljuju i pre 11.11. po uslovima koji ce vaziti 11.11." So in
 * 2026 the window is open from this day, the season on sale is 2027 and the price is that of
 * the period which opens on `WINDOW_OPENS` (`dayThePriceListIsReadOn`). It stands unchanged
 * when the day moved to 21 November (owner, 10.11.2026: „Ove godine ostaje otvoreno kako je
 * sada"): 2027 costs 35 EUR with the right to be ranked until 30.11.2026 and 40 EUR from
 * 1.12.2026. From the next year the
 * general rule is the whole rule. **A date and not a day of the year, because it happens
 * once**, which is the opposite of `WINDOW_OPENS`. It is the same fact `SeasonClock.FIRST_SALE`
 * is on the server, and `REGISTRATION_OPENS` in `data/pricing.ts` reads it from here.
 */
export const FIRST_SALE = '2026-10-15'

/** And both shut at the end of this day. Nothing is decided in January. */
export const WINDOW_CLOSES = '12-31'

/**
 * Whether the amount one referral brings may still be set for the coming season.
 *
 * Owner, 16.08.2026: „administrator podešava do 1.10. u 00 po CET za predstojeću
 * godinu." That instant is the one the renewal window opens on, so this is not a
 * second date to keep right but the same one read the other way round: the amount
 * is settled before anybody can start earning it, and once renewals are open it
 * stands for that season.
 *
 * **What is deliberately not enforced, and cannot be here.** „It stands for that
 * season" is a promise about the past, and nothing in this portal remembers what
 * an amount was: the price list is a record of the current visit. So this refuses
 * the change and says until when it was possible, which is the half a screen can
 * do; keeping what each season was worth is a table, and that arrives with the
 * database (PENDING).
 *
 * **And the hour.** The decision names 00:00 CET. The portal reads whole days off
 * one clock with no notion of an hour (src/clock), so „the day the window opens has begun"
 * is what it can answer. Since 20.10.2026 that day is Belgrade's, the same one the
 * server counts, so it turns over at Belgrade midnight and not an hour or two later.
 * Written down rather than pretended away.
 */
export function referralMayBeSet(today: string): boolean {
  return !inYearlyWindow(today)
}

/**
 * The season that is running on a given day, or nothing before the first one.
 *
 * A season is the calendar year, so this is that year, once the league has one.
 * The league's first is 2027, so for the whole of 2026 the answer is that no
 * season is running, and anything a screen says about „the season now running" is
 * a sentence about nothing. The price list said exactly that, and a review
 * measured it on 30 September 2026.
 *
 * **Whole days, as everywhere in this file.** On 1 January two seasons stand over
 * one another until 16:00: a result entered that morning belongs to the season that
 * has closed, while the front page already counts the new one (PDL P9 and P14).
 * This answers with the new one from midnight, because the portal reads whole days
 * off one clock with no notion of an hour (src/clock). Written down rather than
 * pretended away, as with the hour in `referralMayBeSet` above.
 */
export function seasonRunning(today: string): number | null {
  const year = Number(today.slice(0, 4))

  return year < FIRST_SEASON ? null : year
}

/**
 * The season every seasonal view of the league is drawn for: the running one, and
 * before the league has one, its first.
 *
 * Owner, 16.10.2026: „Nema šta probni ili ne probni podaci. Prva sezona je 2027, pa
 * su samim tim svi brojači na nuli, a i sve su statistike prazne jer nema trka u
 * 2027. godini. Ovo se odnosi na rang liste, Tabelu, naslovnu stranu i sl." Chosen
 * with it, between the options put to him: a seasonal view is always this season,
 * and an empty one shows noughts rather than falling back to an earlier one.
 *
 * **So this never looks at a result.** Until 16.10.2026 the front page, the table
 * and the top boards opened on „the fullest season there is" until the running one
 * had three people in it (`defaultSeason` in `data/derive.ts`, gone), which drew
 * 2019 under the words „probni podaci" in 2026 and would have gone on drawing it in
 * January 2027. That rule was a choice made in code and never the owner's.
 *
 * Not `seasonRunning`, which answers nothing before 2027 and is right to: a
 * sentence about „the season now running" is about nothing in 2026. A screen still
 * has to show some season, and the one it shows is the first the league runs.
 *
 * **Before 2027 the Top lists, the counters of the front page and its turning chart open on the
 * warm-up instead** (owner, 12.11.2026, `boardsOpenOn` below), so for them the „brojači na nuli" of
 * 16.10.2026 hold from 1 January 2027. The table and the boards of ten still open on this.
 */
export function seasonShown(today: string): number {
  return Math.max(FIRST_SEASON, Number(today.slice(0, 4)))
}

/**
 * The day on which the boards of the front page stop holding places for members who
 * have not scored, and the first day of the league's first season.
 *
 * Owner, 17.10.2026, against the recommendation put to him: „Top 10 na naslovnoj se od
 * 1.1.2027 popunjava samo članovima sa bodovima. Do 1.1.2027 važi odluka P24 (registrovani
 * članovi po datumu učlanjenja)." Refused by him: filling the boards only while 2027 has
 * no results.
 *
 * **It is a day of reading and it is not read off any result.** The first board that
 * stops being filled is the one read on this day, and it stops whether or not anybody has
 * raced yet, so a result's own date is the wrong thing to ask. The two are different
 * facts that sometimes share a value: a board read on 1 January with no result in 2027 is
 * empty, and a board read on 31 December whose clock was set back over results of 2027 is
 * still filled.
 *
 * Written as a day and not as `FIRST_SEASON`, because it is the owner's date for these
 * boards and merely coincides with the start of the first season.
 *
 * **Whole days, as everywhere in this file.** The owner's decision does not name an hour;
 * the portal reads the Belgrade day off its one clock (`clock/context.ts`, since
 * 20.10.2026), so the boards stop being filled at Belgrade midnight on 1 January, the
 * instant the server's day turns. The server's `SeasonClock` is not asked from here: no
 * route hands this side a season.
 */
export const BOARDS_ARE_FILLED_BEFORE = '2027-01-01'

/** Whether a board of the front page, read on this day, is topped up with members who have not scored. */
export function boardsAreToppedUp(today: string): boolean {
  return today < BOARDS_ARE_FILLED_BEFORE
}

/**
 * Whether a season has begun on this day: from 1 January of it on, and never before the league's
 * first (`seasonRunning`, the one place the running season is answered). The pre-season of a season is
 * every day before that, including the November and December on which its table is already shown
 * (`nextSeasonOnOffer`). Owner, 12.11.2026, of the order of the members without points: „Ovo se odnosi
 * samo na predsezonu."
 */
export function seasonHasBegun(season: number, today: string): boolean {
  return (seasonRunning(today) ?? 0) >= season
}

/**
 * THE WARM-UP: the one view of the Top lists and of the front page that is not a season.
 *
 * Owner, 12.11.2026 (PDL, „Zagrevanje: istorijski prikaz pre prve sezone"): „Da dodaš default
 * predsezonsku sezonu na Top Listama", „Neka se i na Top Listama zove Zagrevanje umesto
 * Istorijat", and of where: „Samo top liste, ali i widgeti na naslovnoj strani gore desno (umesto
 * Sezona 2027. treba da se zove zagrevanje) i ovaj rotirajući widget po dužini trke." What it counts
 * is every result run before the league's first season (`inWarmUp` in `data/derive.ts`), chosen with
 * the recommendation put to him: all results up to now.
 *
 * **A value of its own and not a year**, because it is no season of the league's: „Ne ulazi ni u top
 * listu tokom zvanične sezone., Ovo je samo istorijski prikaz zabave radi koji se neće ponavljati
 * nakon 1.1.2027. kad krenu zvanične sezone". A view that held a year could be compared with a
 * season, and nothing is equal to this but itself.
 */
export const WARM_UP = 'warmUp'

/** What a board of the Top lists or of the front page is drawn for: one season, or the warm-up. */
export type SeasonView = number | typeof WARM_UP

/**
 * Whether the warm-up is on offer on this day, which is also whether those screens open on it: every
 * day before the league's first season has begun (`seasonHasBegun`, the one home of that boundary),
 * and never from 1 January 2027 on, for that season or any later one. Derived from the owner's „neće
 * ponavljati nakon 1.1.2027" and „default", and said so in the pull request.
 */
export function warmUpShown(today: string): boolean {
  return !seasonHasBegun(FIRST_SEASON, today)
}

/** The view those screens open on: the warm-up while it is shown, and the season shown after it. */
export function boardsOpenOn(today: string): SeasonView {
  return warmUpShown(today) ? WARM_UP : seasonShown(today)
}

export function inYearlyWindow(today: string): boolean {
  const dayInYear = today.slice(5)

  if (today.slice(0, 4) === FIRST_SALE.slice(0, 4)) {
    return today >= FIRST_SALE && dayInYear <= WINDOW_CLOSES
  }

  return dayInYear >= WINDOW_OPENS && dayInYear <= WINDOW_CLOSES
}

/**
 * The day of the year the price list is read on for a given date.
 *
 * Almost always the day itself. The one exception is the first sale: from `FIRST_SALE` to the
 * eve of `WINDOW_OPENS` in that year the list is read as if it were the day the cycle opens,
 * so the price is that of the period which starts there (35 EUR, 4.200 RSD) and not the one
 * of the running season the calendar would pick. The server's twin is
 * `SeasonClock.dayThePriceListIsReadOn`.
 */
export function dayThePriceListIsReadOn(today: string): string {
  const dayInYear = today.slice(5)

  if (today.slice(0, 4) === FIRST_SALE.slice(0, 4) && today >= FIRST_SALE && dayInYear < WINDOW_OPENS) {
    return WINDOW_OPENS
  }

  return dayInYear
}

/**
 * The season a member starts running for a club from.
 *
 * A transfer agreed today takes effect at the start of the next season and never
 * during a running one (PDL P13), and a club founded during the year scores
 * nothing until 1 January (PDL, 05.09.2026). Both say the same thing: the first
 * season that has not begun, which is next year on every day of this one.
 *
 * **It delegated to `seasonOnSale` until 06.09.2026, and that was wrong outside
 * the transfer window.** The two questions look alike and are not: what is on
 * sale in September is the season that is running, because that is the membership
 * somebody is buying, while a squad agreed in September cannot be joined until
 * the next one. Every screen that writes this is shut outside the window, so the
 * difference never showed, until the moderator's queue started deciding proposals
 * on days of its own: a proposal sent in December and approved on 5 January wrote
 * the running season, `inTeamIn` then said yes, and the club counted that
 * member's results from the middle of a season (review, 06.09.2026).
 *
 * Written as its own answer rather than as a call to `seasonOnSale`, because that
 * shared body was the whole of the fault. **But it is not a third answer either:**
 * `seasonBeingRenewed` in `data/pricing.ts` had been saying the same thing since
 * 29.08.2026, in its own words („A transfer is the same question with the same
 * answer"), so leaving both would be one fact with two homes and one floor. It
 * reads this one now, and the floor lives here: before the league has a season
 * there is nothing to join, so the answer is never earlier than the first
 * (`FIRST_SEASON`). Without it a clock set to 2025 wrote a club membership
 * starting in 2026, a season the league does not have (review, 06.09.2026).
 */
export function transfersTakeEffect(today: string): number {
  return Math.max(FIRST_SEASON, Number(today.slice(0, 4)) + 1)
}

/**
 * The last day of the year on which a member with no team may still enter one, for the season being
 * run. Owner, 22.12.2026 (PDL P13): „Od 1. januara do 31. marta član koji nema tim sme da uđe u tim;
 * prelazak iz tima u tim i izlazak ostaju samo u prelaznom roku do 31. decembra.” The same entry ties
 * the day to the price list: „Rok 31. mart je isti kao rok za uplatu koja daje plasman (P8)”, so
 * `data/enteringATeamAlone.test.ts` holds this to the last day of the ranked period of the running
 * season in `PRICES`, and the server reads it off `SeasonClock.lastDayAnActivationRanks`.
 */
export const ENTERING_ALONE_UNTIL = '03-31'

/**
 * Whether a member with no team may enter one on this day although the transfer window is shut: from
 * 1 January to `ENTERING_ALONE_UNTIL`, and never in a year before the first season. Leaving, deleting
 * and founding a team do not ask this: they stay in the window (`inYearlyWindow`). The server's twin
 * is `SeasonClock.aTeamMayBeEnteredAloneDuringTheSeason`.
 */
export function aTeamMayBeEnteredAloneDuringTheSeason(today: string): boolean {
  return Number(today.slice(0, 4)) >= FIRST_SEASON && today.slice(5) <= ENTERING_ALONE_UNTIL
}

/** Whether a member may enter a team on this day at all: the window, or 1 January to 31 March
 *  (`SeasonClock.aTeamMayBeEntered`). Whether HE may (no team, the season paid) is the server's. */
export function aTeamMayBeEntered(today: string): boolean {
  return inYearlyWindow(today) || aTeamMayBeEnteredAloneDuringTheSeason(today)
}

/**
 * The season a member who enters a team on this day runs for it from: the next one in the window
 * (`transfersTakeEffect`), and the one being run from 1 January to 31 March, because „Ako uđe, upisuju
 * se bodovi do tada novom timu u toj godini” (owner, 22.12.2026). `inTeamIn` then counts every run of
 * that season, the ones before he entered included. The server's twin is
 * `SeasonClock.seasonATeamIsEnteredFor`.
 */
export function seasonATeamIsEnteredFor(today: string): number {
  return aTeamMayBeEnteredAloneDuringTheSeason(today) ? Number(today.slice(0, 4)) : transfersTakeEffect(today)
}

/**
 * THE SEASON THAT HAS NOT BEGUN, WHEN A TABLE OF IT IS TO BE OFFERED, OR NOTHING.
 *
 * PDL, owner, 26.09.2026: „portal člana kroz to vreme prikazuje u poretku naredne sezone po tekućem
 * izboru", and 18.10.2026: „2028 ce tek od [11.11] moci da se izabere i da se puni novoprijavljenim /
 * uplacenim takmicarima. Pre 2027 NE POSTOJE SEZONE NI U FILTERU NITI BILO GDE!" So the table of the
 * next season exists from the day the window opens (`inYearlyWindow`, 21 November) to the end of the
 * year, and not a day before: nobody can hold a membership of it earlier.
 *
 * **Nothing in 2026, and that is the answer and not a gap.** In 2026 the season shown is already 2027
 * (`seasonShown`) and 2027 is also the one a transfer lands in (`transfersTakeEffect`), so there is no
 * season further on to offer; asking for it would put 2027 on the list twice. The first day this
 * answers anything is 21 November 2027, with 2028.
 *
 * **Not `transfersTakeEffect` on its own.** That answers every day of the year, since a team may be
 * agreed in March for the season after; this is the narrower question of when a TABLE of it is read,
 * and the page of a team asks it the same way (`inYearlyWindow` before `transfersTakeEffect`).
 */
export function nextSeasonOnOffer(today: string): number | null {
  const next = transfersTakeEffect(today)

  return inYearlyWindow(today) && next > seasonShown(today) ? next : null
}
