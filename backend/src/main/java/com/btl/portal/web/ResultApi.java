package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * WHAT WAS RUN, BY WHOM, AND WHAT IT WAS WORTH.
 *
 * <p>This is the portal's record and the thing the league exists to keep. It is
 * public and says so in its own words: section 3 of the privacy policy lists the name,
 * the member number and every verified result with its length, climb, descent,
 * time and day among the things that are public, and the privacy policy repeats
 * it. Nothing here is anybody's to hide, and a result nobody can read is a league
 * nobody can check.
 *
 * <p><b>The names are joined and not stored, and that is the whole point of the
 * shape.</b> What the portal serves carries the name of the race, the name
 * of the event and the address of the event beside every result, because a screen
 * with no database has to. Measured on that data those copies had drifted in two
 * hundred and twenty three places out of seventeen thousand six hundred and forty
 * compared values (V7, NESLAGANJA-MOCK). Here they come off the race and the event
 * every time they are asked for, so the class of drift is gone rather than
 * watched. The names the portal reads by do not change: they are the same fields.
 *
 * <p><b>The day is the result's own column and not the race's, and they cannot
 * differ.</b> A12 point 2c says the day of the race decides, never the day
 * somebody typed the result in, and V7 wrote the foreign key over
 * {@code (race_id, race_date)} so the database refuses a result whose day is not
 * its race's day. Reading either is reading the same fact; this reads the one the
 * rule names.
 *
 * <p><b>In the order they were run.</b> The file the portal serves is in
 * the order the rows were written, which for an imported history is no order at
 * all; a history is read by its days.
 *
 * <p><b>AND THE SEASON THAT IS RUNNING IS NOT SERVED FOR SOMEBODY WHOSE FEE HAS
 * LAPSED.</b> Owner, 13.09.2026, in as many words: „Clanarina istice svake Nove
 * godine. Sto znaci da svi podaci o clanu kojem je clanarina istekla treba da
 * ostanu vidljivi u starim / zamrznutim sezonama kad je clanarina bila aktivna, a
 * da se u godini koja je upravo pocela ne prikazuje ni u listi clanova, niti
 * logicno u rezultatima."
 *
 * <p><b>Why that is one condition and not a table of who was a member when.</b>
 * A fee runs for exactly one calendar year, so „is he a member now" and „was he a
 * member this season" are not two questions. The flag on the member answers both,
 * and only the season that is running is affected by it; every season before it
 * is history and reads the same as it always did.
 *
 * <p><b>The boundary in both directions, written here rather than left to be
 * found.</b> One way: the running season's result of a member whose fee has
 * lapsed goes to nobody, because {@code /api/competitors} already leaves him off
 * the list of members (PDL P11), and the difference between two public answers
 * would then be the exact list of who has not paid - which is „sve u vezi sa
 * clanarinom" and section 3 of the privacy policy puts it beside the date of birth. The other way: his
 * result from a season he WAS a member in is served WITH HIS NAME (below), and the
 * fact that a reader can tell from his absence today that he has not renewed is
 * not a leak but this same decision's own consequence.
 *
 * <p><b>AND EVERY RESULT OF A MEMBER SAYS WHO RAN IT, in {@code runner}</b>, so that the
 * name of somebody whose fee has lapsed does not vanish from the tables of the seasons he
 * was a member in. Owner, 13.09.2026: „treba da ostanu vidljivi u starim / zamrznutim
 * sezonama kad je članarina bila aktivna". Owner, 03.10.2026 (PDL P11), chosen between
 * offered outcomes: the result of a season he was a member in carries the name as plain
 * text, with no link to the profile, and the list of current competitors stays as it is
 * (those words are the journal's and not his). What made it a decision and not a reading is
 * the paragraph above: the name is read off the member's record, a result carries only a
 * number, and a member whose fee has lapsed is not on {@code /api/competitors}, so a table
 * of an earlier season had nowhere to read his name from. The row was missing from the
 * table, and under its event it stood with a number where a name should be. The list is not
 * touched, and {@code CompetitorApiTest} did not change for it; the name travels with the
 * result instead.
 *
 * <p><b>FIVE NAMES AND NOTHING ELSE: the first name, the last name, the sex, the age band and
 * whether he runs as a beginner.</b> That is what a table of an earlier season needs to
 * place a row - the tables are by sex and by category, and the screen builds the category out
 * of exactly these three ({@code categoryCodeFor}, {@code frontend/src/data/categories.ts}) -
 * and section 3 of the privacy policy lists the name and the category among what is public. They are the names
 * {@code /api/competitors} answers, under the same keys, so one member is the same member on
 * both doors, and in the season that is being run the band is the same on both;
 * {@code aRunnersBandIsTheBandTheListGaveHimInTheSeasonOfTheResult} holds the two to each other.
 * Left out on purpose, each for its own decision: the year of birth as a field (section 3 of the privacy policy:
 * „Datum rođenja se nikada ne prikazuje, ni u punom ni u skraćenom obliku" as it read when this was written; it now
 * reads „ne prikazujemo ga drugima ni u punom ni u skraćenom obliku, osim ako sami izaberete [...]", V57 and V73,
 * and this resource serves no date either way), and below is what a
 * band per season gives back of it anyway); whether his fee
 * stands (PDL P34, 21.09.2026 took {@code active} off the public list for being „činjenica o
 * tuđem plaćanju", and a field here would put it back through the side door); and the
 * portrait, the biography and the link to his team, which belong to a profile and leave it
 * only to a reader who may read a hidden one (PDL P23, 26.09.2026 and 27.09.2026).
 * {@code theRunnerIsFiveNamesAndNothingElse} holds the number, since a sixth would be a fact
 * about a member answered to everybody because nobody was asked.
 *
 * <p><b>THE BAND IS THE BAND OF THE SEASON THE RESULT WAS RUN IN.</b> Owner, 10.10.2026 (PDL
 * P23), chosen between offered outcomes, against my recommendation, and kept with my
 * recommendation once the cost had been corrected to the exact year of birth (below): the band
 * beside an old result is the one its member had in the season of that result, the same as in
 * the frozen table of that season, for every served result of a member with a number, whether
 * his fee stands or has lapsed. The season is the calendar year of the result's day, never
 * earlier than the first season there is
 * ({@link SeasonClock#seasonTheBandOfAResultIsWorkedOutFor}, which says why), so it does not
 * depend on the clock: the same row is answered in the same band on any day, and a fee that
 * lapses changes which rows are served and never which band a served row carries.
 * {@code aResultCarriesTheBandOfTheSeasonItWasRunInWhateverTheFee} holds it.
 *
 * <p>The list is not touched. It still answers the band of the season that is running, one
 * season and no more, for the measured reason on the note of
 * {@link SeasonClock#seasonTheBandIsWorkedOutFor}, so for a member who has crossed a band the two
 * doors agree while the season is being run and part company on every earlier one.
 *
 * <p><b>What it costs, written here so that the next reader finds it before a member does.</b>
 * A band is the season minus the year of birth, so a member who crosses a band (25, 40 or 55)
 * between two seasons he ran in gives away his EXACT year of birth: 25-39 in 2027 and 40-54 in
 * 2028 means 1988. It is the map the measurement on the note of
 * {@link SeasonClock#seasonTheBandIsWorkedOutFor} counted (25 of 32 members), and this door is
 * not the only one that makes it: the list read before and after a New Year gives the same, and
 * so do the frozen tables, which carry the category of their season. The owner kept the season's
 * band with that cost in view, and the published text, section 3 of the privacy
 * policy, says since migration V58 (item BR) that a change of category between seasons shows the
 * year of birth; that is not this class's job. The second cost is a
 * beginner's band, which the frozen table hides behind its „R" and which stands here beside the
 * result, with the beginner's mark. {@code noYearOfBirthLeavesTheServer} holds the year itself,
 * which is a field and not an inference.
 *
 * <p><b>THE BEGINNER'S MARK IS THE ONE OF THE RESULT'S SEASON TOO</b>, since the wish is kept per
 * season (V81, PDL, owner, 30.10.2026: „Hocu strukturalno ovo da resim, zasto se kategorije ne cuvaju po
 * sezoni vec sad?"). The band and the mark are asked of {@link CategoryOfASeason}, the one home every
 * list asks, for the season the result's band is worked out for, so the runner of a result and the table
 * of its season name one category.
 *
 * <p><b>AND NEITHER FOR A RUN OF A SEASON HE HOLDS WITHOUT THE RIGHT TO RANK.</b> PDL, 30.10.2026: „Za
 * sezonu bez prava rangiranja server u javnom odgovoru ne šalje ni kategoriju ni oznaku da je član bez
 * prava". Both are null on such a runner; the name stays, because he stands on the list of the race
 * (PDL, 30.10.2026, „Stoji na spisku rezultata trke na strani događaja, kao i svi").
 *
 * <p><b>IT DOES NOT DEPEND ON THE FEE, and the one place the fee is asked is the condition
 * above.</b> A row is served with its {@code runner} or it is not served at all: a member
 * whose fee has lapsed is named on his old results exactly as one whose fee stands is, in the
 * band the season of each result gives him by the same rule, and the answer is the same to every
 * reader, visitor, member or administration alike - this route
 * takes no caller, and {@code everyNameThatDependsOnTheReader.test.ts} reads that off this
 * source. The condition above was written against the flag {@code competitor.active} until AF-1
 * (PDL 13.09.2026, „Zastavica „aktivan" prestaje da bude podatak i postaje izvedena"), and since then
 * it asks {@link AMemberIsActive}. <b>That increment rewrote the {@code where} and left
 * {@code runner} exactly as it was</b> - the name does not become something that needs a
 * membership row, because the decision names the member and not his membership.
 *
 * <p><b>A member who hides his profile is named like any other.</b> Hiding is about the
 * profile PAGE and not about the place in a table: PDL P23, 06.09.2026, derived from the
 * policy and not asked, „Ime ostaje u javnim tabelama" - „skriva se profilna strana, ne mesto
 * u poretku".
 *
 * <p><b>WHICH RESULTS ARE NAMED, decided.</b> The decision of 03.10.2026 says the result of a
 * season he WAS a member in. This server does not read {@code membership}, so it names the
 * runner on EVERY result it serves of a member who has a number, whichever season the result
 * belongs to: a result from a season in which he held no membership of his own (a retroactive
 * 2027 for somebody who paid only for 2028, or the history before 2027) is named too. Owner,
 * 10.10.2026 (PDL, the answers he gave to the questions collected while he was away, number 33),
 * chosen between offered outcomes and with my recommendation: the name goes with every served
 * result of a member with a number. The cost listed beside it is that the page of an event can
 * carry the name of somebody who held no membership in that season; the other outcome, the name
 * only where a membership of the result's season exists, was listed with the cost that the
 * history before 2027 stays without names, and is not what this class does.
 *
 * <p><b>A result whose competitor has no member number carries {@code "runner": null}</b> -
 * the key there and the value null, the shape the portal already uses for a fact that is
 * withheld (the portrait, PDL P28f) - and nothing else about him. Section 3 of the privacy policy makes the name
 * and the number of a MEMBER public, and a registration without a number is not one (V16: a
 * member is a row whose number is there); PDL 13.09.2026, „Kad je sporno, polje se izostavlja i
 * izostavljanje se imenuje sa razlogom, pa se vlasniku javi; nikad se ne servira „za svaki
 * slucaj"". This is that naming, and the owner is told.
 *
 * <p><b>A deleted member takes his results with him</b> (PDL, 06.09.2026: „brisanjem odlaze
 * profil i svi rezultati člana"; {@code result_competitor_fk} is {@code on delete cascade},
 * V7), so there is no result left to name, and what a FROZEN season shows in his place is that
 * season's snapshot and not this answer (ADL A37).
 *
 * <p><b>The year comes from a clock that can be replaced, never from
 * {@code current_date}.</b> Written in SQL it would be a rule that cannot be
 * measured at the one boundary it is about until a New Year actually happens.
 * Here the bean is swapped for a clock fixed to a chosen night and both sides of
 * that boundary are one fixture ({@code WhatTimeItIs}).
 */
@RestController
class ResultApi {

	private final JdbcClient db;

	private final Clock clock;

	private final CategoryOfASeason categories;

	ResultApi(JdbcClient db, Clock clock, CategoryOfASeason categories) {
		this.db = db;
		this.clock = clock;
		this.categories = categories;
	}

	/**
	 * WHO RAN IT: as much of him as a table of an earlier season needs, and no more. The note on
	 * this class gives the decision behind every line.
	 *
	 * @param firstName       the name on his record as a competitor, and never the one on his
	 *                        account: V23 holds them as two facts about two things
	 * @param lastName        likewise
	 * @param gender          {@code M} or {@code F}, as the schema holds it
	 * @param ageBand         the band alone and never the finished code, so that the sex is not
	 *                        written twice (PDL, 13.09.2026). The band he had in the season the
	 *                        result was run in, and not the one {@code /api/competitors} answers
	 *                        for the season that is running (owner, 10.10.2026)
	 * @param beginner whether he runs in the beginners' category rather than in the one for
	 *                        his age (PDL P7), in the season the result belongs to: the wish of that
	 *                        season and the right ({@link CategoryOfASeason}). This and
	 *                        {@code ageBand} are both NULL on a run of a season he holds without the
	 *                        right to rank, and the note on this class says why
	 */
	record Runner(String firstName, String lastName, String gender, String ageBand,
			Boolean beginner) {
	}

	/**
	 * @param category the length category worked out by the database from the
	 *                 distance, never by this server: one rule, one home (V7)
	 * @param runner   who ran it, or NULL when the competitor has no member number. Null and
	 *                 never an absent key; the note on this class gives both reasons
	 * @param inItsSeason whether the result counts in the season of its own year: true exactly
	 *                 when {@code membership} holds the member for that year (V22), which is never
	 *                 before 2027 ({@code membership_season_not_before_the_league}). PDL P9, the
	 *                 owner's choice of 18.10.2026 on the recommendation put to him: „Rezultat za
	 *                 datum pre 2027 ili za godinu kad čovek nije bio član vidi se na profilu člana
	 *                 (istorija, krugovi po tipu trke) i na strani događaja, a ne ulazi ni u jednu
	 *                 sezonsku tabelu, Top listu ni nagradu." So the result is served either way, to
	 *                 be drawn where a result is drawn, and this says whether a season may count it.
	 *                 The year of the race and never the year of the payment: a member who paid in
	 *                 October for the next season is a member OF the next season (V22), and what he
	 *                 runs in the rest of the running one counts in no season. Asked here and not on
	 *                 each screen because the screens do not have the memberships, and
	 *                 {@link BestOfficialSeason} asks the same join for a season he holds, so the two
	 *                 sides cannot disagree about which runs a season holds. For the beginners' category
	 *                 alone it also counts a season he left for a reason other than „Greška u
	 *                 evidenciji” (owner, 19.12.2026), which this flag does not: the decision names the
	 *                 category and not the tables.
	 * @param inItsStanding whether the result counts in the STANDINGS of its season: {@code inItsSeason},
	 *                 and the membership of that season was activated by 31 March of it
	 *                 ({@link WhenASeasonWasActivated}). PDL, 28.10.2026: a member without the right
	 *                 to rank „ima profil, unosi rezultate i vidi svoje bodove i statistiku na
	 *                 profilu; ne pojavljuje se u tabelama lige, rang listama ni u kategoriji, a
	 *                 bodovi mu ne ulaze u zbir tima ni para", and 30.10.2026: he still earns his
	 *                 ducats, his points still close the beginners' category, he stands on the list
	 *                 of the race, and his season counts as the previous one on the board of best
	 *                 progress. So it is a SECOND flag beside {@code inItsSeason} and not a narrower
	 *                 {@code inItsSeason}: the profile, the ducats, the threshold and the season
	 *                 before on the board of progress read the first, and every table, board and sum
	 *                 reads this one. The screens cannot work it out for themselves, because they do
	 *                 not have the day a membership was activated, and the day is the whole rule.
	 *                 <p>It tells a reader nothing the tables do not: a member whose run counts in
	 *                 his season and in no standing of it is a member missing from the tables of that
	 *                 season, which the owner's decision itself makes public. The basis is still told
	 *                 to nobody (PDL, 28.07.2026), and neither is the day.
	 */
	record Result(long id, String memberNumber, long raceId, String raceName, String eventName,
			String eventSlug, LocalDate date, BigDecimal distanceKm, int ascentM, int descentM,
			int seconds, BigDecimal points, String category, boolean inItsSeason,
			boolean inItsStanding, Runner runner) {
	}

	/**
	 * EVERY SCORED RUN, AND ONLY THOSE. PDL, 14.11.2026, the technique written beside the owner's answers
	 * (my reasoning, in PDL): „`/api/results` služi samo bodovane rezultate, a nebodovani imaju svoju rutu
	 * koju čitaju samo profil i „Moji rezultati”". Every table, list and sum the screens build is built off
	 * this answer, so a run of an unscored race that never reaches it can never be counted by any of them.
	 * Joined to {@code scored_race} (V99), the one place every count on this server reads.
	 */
	@GetMapping("/api/results")
	List<Result> results() {
		return served(read(), "scored_race", true, "", List.of());
	}

	/**
	 * EVERY RUN OF AN UNSCORED RACE, in the shape of {@link #results} and to the same readers (the same
	 * rule of who is served, and the route is open to anybody as that one is). Joined to
	 * {@code unscored_race} (V99), which is every race {@code scored_race} does not hold.
	 *
	 * <p><b>{@code points} is the zero the row keeps</b> ({@link PointsOfARun}), and the screen draws it as
	 * „–". <b>{@code inItsSeason} and {@code inItsStanding} are false on every row</b>, since they say
	 * whether a season or its standings count the run, and PDL, 14.11.2026: „Rezultat ostale discipline nema
	 * bodove i ne ulazi ni u šta što liga računa". The runner is named as on the other route.
	 */
	@GetMapping("/api/unscored-results")
	List<Result> unscoredResults() {
		return served(read(), "unscored_race", false, "", List.of());
	}

	/**
	 * THE SCORED RUNS OF ONE MEMBER, AND ONLY HIS: what the profile draws, without the whole league
	 * (inkrement „Poboljšanje performansi”, korak 1, owner, 21.11.2026: „Profil traži samo rezultate tog
	 * člana (nova ruta, na primer `/api/competitors/{broj}/results`) umesto rezultata cele lige”). Measured
	 * on production on 22.11.2026 for 000001: 86 KB over the wire for the league against 12.6 KB for him.
	 *
	 * <p><b>EXACTLY THE ROWS {@link #results} SERVES WITH HIS NUMBER ON THEM, and the same to every
	 * reader.</b> One query with one condition more ({@link #served}), so the rule of who is served (the
	 * running season of a member whose fee has lapsed is withheld, {@link #aRunIsServed}) has no second
	 * copy. Who may READ them is the rule the ducats copied for the same page, {@link DucatAwardApi}:
	 * anybody, with no caller, because {@code /api/results} already serves every one of these rows to
	 * anybody, and whether a reader may reach the profile is decided by the screen
	 * ({@code pages/profile/visible.ts}). So a member who hides his profile is answered here exactly as
	 * he is on {@code /api/results}, and a number nobody holds, a deleted member and a member with no run
	 * are one answer, an empty list, never 404: a 404 for one and a list for the other would let a visitor
	 * read off which numbers exist, which is what that same screen is written to prevent.
	 *
	 * @param memberNumber the number on the profile, compared as text with the member's own
	 */
	@GetMapping("/api/competitors/{memberNumber}/results")
	List<Result> resultsOf(@PathVariable String memberNumber) {
		return served(read(), "scored_race", true, OF_ONE_MEMBER, List.of(memberNumber));
	}

	/**
	 * THE UNSCORED RUNS OF ONE MEMBER: {@link #unscoredResults} with his number on them, for the same
	 * page and on the same terms as {@link #resultsOf}. A route of its own and not a flag on that one, so
	 * that an unscored run still never reaches a list the league counts from (PDL, 14.11.2026, the
	 * technique beside the owner's answers).
	 */
	@GetMapping("/api/competitors/{memberNumber}/unscored-results")
	List<Result> unscoredResultsOf(@PathVariable String memberNumber) {
		return served(read(), "unscored_race", false, OF_ONE_MEMBER, List.of(memberNumber));
	}

	/**
	 * EVERY RUN AT THESE EVENTS, SCORED AND UNSCORED: the rows {@link #results} and {@link #unscoredResults}
	 * serve with one of these events behind them, and nothing else, because it is those two questions with one
	 * condition more. {@link EditionsOfAnEventApi} asks it, so the screen of an event reads the runs of its
	 * earlier editions without the whole league and by no second copy of who is served.
	 */
	List<Result> resultsAt(List<Long> events) {
		List<?> asked = Collections.singletonList(events.toArray(new Long[0]));
		Read read = read();
		List<Result> all = new ArrayList<>(served(read, "scored_race", true, AT_THESE_EVENTS, asked));

		all.addAll(served(read, "unscored_race", false, AT_THESE_EVENTS, asked));

		return all;
	}

	/** One member and nobody else: a condition more on the same query, by his number compared as text. */
	private static final String OF_ONE_MEMBER = " and c.member_number = ?";

	/** The races of these events and of no other: likewise. */
	private static final String AT_THESE_EVENTS = " and ra.event_id = any(?)";

	/** What is read once for a whole answer, whether it is one question or the scored and the unscored together. */
	private record Read(ZonedDateTime now, CategoryOfASeason.Book book, Map<Held, Timestamp> activations) {
	}

	private Read read() {
		/* THE CLOCK, read once for the whole answer: the year withheld and whose fee stands are one
		   moment. */
		ZonedDateTime now = ZonedDateTime.now(clock);

		/* THE CATEGORIES OF EVERY SEASON, read once for the whole answer (`CategoryOfASeason`). */
		CategoryOfASeason.Book book = categories.everybody();

		/* WHEN EACH MEMBERSHIP WAS ACTIVATED, read once for the whole answer and asked by member and season.
		   The runner is told from the membership of the season his BAND is worked out for, which is not
		   always the season of the run (a run before the league's first season is banded for the first),
		   so the two probes in the query below, which are about the run's own year, cannot answer it. */
		Map<Held, Timestamp> activations = new HashMap<>();
		db.sql("select m.competitor_id, m.season, " + WhenASeasonWasActivated.of("m") + " from membership m")
				.query(row -> {
					activations.put(new Held(row.getLong(1), row.getInt(2)), row.getTimestamp(3));
				});

		return new Read(now, book, activations);
	}

	/**
	 * @param read         what {@link #read} read for this answer
	 * @param races        the view of races the runs are joined to: {@code scored_race} or
	 *                     {@code unscored_race}, written by this class and never by a caller
	 * @param counted      whether a season may count these runs at all
	 * @param narrowed     one of the conditions above, or nothing for every run there is
	 * @param asked        what that condition compares with, and nothing where there is none
	 */
	private List<Result> served(Read read, String races, boolean counted, String narrowed, List<?> asked) {
		ZonedDateTime now = read.now();
		CategoryOfASeason.Book book = read.book();
		Map<Held, Timestamp> activations = read.activations();

		return db.sql("select r.id, c.member_number, r.race_id, ra.name as race_name,"
						+ " e.name as event_name, e.slug as event_slug, r.race_date,"
						+ " r.distance_km, r.ascent_m, r.descent_m, r.seconds, r.points, r.category,"
						/* WHO RAN IT, off the member's own record and from nowhere else: not the
						   account, whose name is a fact about the login (V23), and not another
						   member's. Joined every time and never stored, like the names above.
						   NOTHING HERE ASKS WHETHER HE IS ACTIVE OR WHETHER HE HIDES HIS PROFILE,
						   on purpose, and the note on this class says why. */
						+ " c.first_name, c.last_name, c.gender, r.competitor_id,"
						/* AND THE YEAR, WHICH IS READ HERE AND LEAVES NOWHERE. It is the input the
						   band is worked out from and the one field of this table the privacy
						   policy is written about, so it reaches the mapper below and goes
						   straight into a band: it is never a component of `Runner`.
						   `theRunnerIsFiveNamesAndNothingElse` and `noYearOfBirthLeavesTheServer`
						   refuse it, the first by its names and the second by the text of the
						   whole answer. */
						+ " c.birth_year,"
						/* WHETHER A SEASON MAY COUNT IT (see `inItsSeason`). The key of
						   `membership` is the member and the season, so this is one probe of an
						   index per row and not a scan. */
						+ " exists(select 1 from membership m where m.competitor_id = r.competitor_id"
						+ " and m.season = extract(year from r.race_date)) as in_its_season,"
						/* AND WHEN THAT SAME MEMBERSHIP WAS ACTIVATED, which decides whether the
						   season's standings count the run (see `inItsStanding`). The same key as the
						   line above, so it is the membership that stands and no other. */
						+ " (select " + WhenASeasonWasActivated.of("m") + " from membership m"
						+ " where m.competitor_id = r.competitor_id"
						+ " and m.season = extract(year from r.race_date)) as activated_at"
						+ " from result r join " + races + " s on s.id = r.race_id"
						+ " join competitor c on c.id = r.competitor_id"
						+ " join race ra on ra.id = r.race_id"
						+ " join btl_event e on e.id = ra.event_id"
						/* EVERYTHING, EXCEPT THE RUNNING SEASON OF SOMEBODY WHOSE FEE HAS
						   LAPSED. Owner, 13.09.2026: „u godini koja je upravo pocela ne
						   prikazuje ni u listi clanova, niti logicno u rezultatima", and the
						   seasons before it stay „vidljivi u starim / zamrznutim sezonama kad
						   je clanarina bila aktivna". The year is a parameter and not
						   `current_date` so the boundary can be measured on a chosen night
						   rather than once a year.

						   AND NEVER A RUN BEFORE THE LEAGUE'S FIRST SEASON. PDL P9, 18.10.2026:
						   „Rezultat za datum pre 2027 ... vidi se na profilu člana ... i na strani
						   događaja", and the record's derivation the same day: „vidi se na strani
						   događaja važi za prošle godine i pre 2027". Through 2026 the calendar year
						   is no season at all (PDL P2), so without this clause the history the
						   league enters for the year 2026 would be withheld from every member whose
						   fee does not stand until New Year. Reading the hiding as one that applies
						   only to a year of 2027 or later is the coordinator's derivation from that
						   sentence, not the owner's words. */
						+ " where " + aRunIsServed("c.id", "r.race_date", now)
						/* ONE MEMBER (`resultsOf`) OR SOME EVENTS (`resultsAt`), when one of them is asked
						   for: a condition more on the same query and nothing else, so the answer is the
						   league's rows with his number, or those events, on them and cannot be served by
						   a rule of its own. */
						+ narrowed
						+ " order by r.race_date, r.id")
				.params(asked)
				.query((row, one) -> {
					String memberNumber = row.getString(2);
					LocalDate day = row.getDate(7).toLocalDate();
					/* THE ONE SEASON THE RUNNER IS ABOUT: the category below is worked out for it and the
					   right to rank is asked of it, so the two can never be about different seasons. */
					int theSeasonOfTheRunner = SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(day);
					Held theRunnersMembership = new Held(row.getLong(17), theSeasonOfTheRunner);

					return new Result(row.getLong(1), memberNumber, row.getLong(3),
							row.getString(4), row.getString(5), row.getString(6),
							day, row.getBigDecimal(8), row.getInt(9),
							row.getInt(10), row.getInt(11), row.getBigDecimal(12), row.getString(13),
							counted && row.getBoolean(19),
							/* THE SEASON IS THE YEAR OF THE RUN, the year the membership above was
							   joined on, and never the clock's. */
							counted && row.getBoolean(19)
									&& WhenASeasonWasActivated.ranks(day.getYear(), row.getTimestamp(20)),
							/* NULL WHEN HE HAS NO MEMBER NUMBER, the key still there. The note on
							   this class says why a registration without one is not named. */
							memberNumber == null ? null
									: runner(row.getString(14), row.getString(15), row.getString(16),
											/* THE RULE IS ASKED FOR, NEVER REPEATED HERE:
											   `CategoryOfASeason` is where the category of a
											   season is worked out, and `SeasonClock` is where the
											   season a result's band is worked out for lives. The
											   day is this row's own and not the clock's, which is
											   why the same row is answered in the same band on
											   any day. */
											book.in(row.getLong(17), row.getInt(18), theSeasonOfTheRunner),
											/* HELD WITHOUT THE RIGHT TO RANK: a membership of the season
											   the category above is for that does not rank. The run's own
											   year is not asked: a run of 2026 is banded for 2027 and the
											   member holds no 2026 at all. */
											activations.containsKey(theRunnersMembership)
													&& !WhenASeasonWasActivated.ranks(theSeasonOfTheRunner,
															activations.get(theRunnersMembership))));
				})
				.list();
	}

	/** A member and a season: the key of a membership. */
	private record Held(long competitor, int season) {
	}

	/**
	 * WHO RAN IT, with the category of the season and without one where that season is held without the
	 * right to rank.
	 */
	private static Runner runner(String firstName, String lastName, String gender,
			CategoryOfASeason.OfASeason category, boolean withoutTheRight) {
		return withoutTheRight ? new Runner(firstName, lastName, gender, null, null)
				: new Runner(firstName, lastName, gender, category.ageBand(), category.beginner());
	}

	/**
	 * THE CALENDAR YEAR THE LEAGUE IS IN, read in the league's own time.
	 *
	 * <p>The machine's zone decides nothing: a server kept in UTC would still be
	 * calling it last year for the first hour of every New Year in Belgrade, and that
	 * hour is the one this whole rule is about. {@code SeasonClock} says the same
	 * sentence about freezing a season and owns the zone; this reads it.
	 *
	 * <p><b>And it is the plain calendar year, never
	 * {@code SeasonClock.seasonBeingPaidFor}.</b> That one answers the question a
	 * renewal screen asks, and it differs from this one in two ways: it lifts its
	 * answer to 2027 (right for somebody renewing in 2026, wrong here, because through
	 * 2026 no season is running and lifting it would hide 2027 before 2027 began), and
	 * from 21 November it answers with NEXT year, which for three months of every year
	 * would stop withholding the season that is still being run.
	 *
	 * <p><b>That second half was found by review on 13.09.2026 and it was found because
	 * nothing measured it:</b> both clocks in the cases stood outside the transfer
	 * window, where the two functions agree, so the swap passed all 1540 of them. The
	 * case that holds it now is
	 * {@code ResultApiTest.andTheRunningSeasonStaysWithheldWhileTheNextOneIsAlreadyBeingPaidFor},
	 * and its own floor asks {@code SeasonClock} whether the moment it uses still lies
	 * where the two disagree.
	 *
	 * <p><b>The band on a runner does not ask this year, or the clock at all, and the two parted
	 * company on purpose:</b> what to withhold is asked of the plain calendar year, and the band
	 * is worked out for the season of the result's own day
	 * ({@link SeasonClock#seasonTheBandOfAResultIsWorkedOutFor}), which is lifted to the first
	 * season there is. This is the only question the clock is asked on this route, and it is
	 * asked once for the whole answer: {@code theClockIsNotAskedAgainForEachRowOfTheAnswer}
	 * holds that. The cases that hold the band apart from the clock stand on three different
	 * days: {@code ResultApiTest.aResultCarriesTheBandOfTheSeasonItWasRunInWhateverTheFee}.
	 */
	/**
	 * WHETHER A RUN IS SERVED TO ANYBODY, AND THIS IS THE ONE HOME OF THAT RULE: everything, except the
	 * running season of a member whose fee has lapsed, and never a run before the league's first season
	 * withheld for that reason. The note on {@link #results} gives the owner's words for each half.
	 *
	 * <p><b>Two routes ask it and neither has a copy.</b> This one, of every result, and
	 * {@link DucatAwardApi}, of the race that carried a member over a ducat's threshold: the owner,
	 * 08.11.2026, „Dukat se upisuje i članu kome je istekla članarina; ko ga vidi zavisi od pravila
	 * profila", and a ducat is drawn from what the profile is drawn from. A ducat served where the race
	 * that won it is withheld would tell a reader the run this route does not.
	 *
	 * <p>The two years are written into the text and not bound, which is safe because both are numbers the
	 * server works out ({@link AMemberIsActive#of} does the same with its two).
	 *
	 * @param competitorColumn the column naming the member, as {@link AMemberIsActive#of} takes it
	 * @param dayColumn        the column holding the day of the run
	 * @param now              the moment the request reads the clock at, once
	 */
	static String aRunIsServed(String competitorColumn, String dayColumn, ZonedDateTime now) {
		return "(" + AMemberIsActive.of(competitorColumn, now)
				+ " or extract(year from " + dayColumn + ") <> " + theSeasonRunning(now)
				+ " or extract(year from " + dayColumn + ") < " + SeasonClock.FIRST_SEASON + ")";
	}

	private static int theSeasonRunning(ZonedDateTime now) {
		return now.withZoneSameInstant(SeasonClock.ZONE).getYear();
	}
}
