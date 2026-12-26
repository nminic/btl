package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHERE {@code GET /api/competitors/{memberNumber}/standing} SAYS A MEMBER STANDS, AND WHICH RUNS IT CALLS
 * HIS RECORDS.
 *
 * <p>The clock stands on 20 July 2028, so 2028 is running and 2027 has ended. Every fact asked here has a
 * second place it could come from if the code were wrong, and the fixture keeps the two apart:
 *
 * <ul>
 * <li>{@value #HIM}, asked about, is neither the first member nor the first by points; the man ahead of him
 * is of another category, so his place overall and his place in the category differ in every month but one,
 * and a man of his own category stands ahead of him in March and behind him afterwards;</li>
 * <li>a woman, a man without the right to rank and a man who does not hold 2028 all have more points than
 * anybody, so a ladder that lets one of them in puts everybody one place lower;</li>
 * <li>the last day of March and the first of April each change his place, and nobody ran in June;</li>
 * <li>every record of his has a faster run beside it that is not one: of another distance by a hair, of a race
 * of a set time, of an unscored race, or of another member.</li>
 * </ul>
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, CompetitorStandingApiTest.TheClockTheseCasesUse.class})
@Transactional
class CompetitorStandingApiTest {

	private static final String WOMAN = "000601";

	private static final String AHEAD = "000602";

	private static final String HIM = "000603";

	private static final String OF_HIS_CATEGORY = "000604";

	private static final String WITHOUT_THE_RIGHT = "000605";

	private static final String LAPSED = "000606";

	private static final String NEVER_RAN = "000607";

	private static final String RAN_NOTHING_THIS_YEAR = "000608";

	private final ObjectMapper json = new ObjectMapper();

	private int races;

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private BestOfficialSeason best;

	@Autowired
	private TransactionTemplate inOneTransaction;

	@Autowired
	private TheTablesOfASeason tables;

	@Autowired
	private ObjectProvider<WhatFollowsTheFreeze> followers;

	@Autowired
	private AClockTheCaseMoves clock;

	@BeforeEach
	void theSeasonOf2028() {
		clock.moveTo(2028, 7, 20, 12, 0);

		member(WOMAN, "F", "1985-05-05");
		member(AHEAD, "M", "1995-05-05");
		member(HIM, "M", "1985-05-05");
		member(OF_HIS_CATEGORY, "M", "1984-05-05");
		member(WITHOUT_THE_RIGHT, "M", "1985-05-05");
		member(LAPSED, "M", "1985-05-05");
		member(NEVER_RAN, "M", "1985-05-05");
		member(RAN_NOTHING_THIS_YEAR, "M", "1985-05-05");

		for (String number : List.of(WOMAN, AHEAD, HIM, OF_HIS_CATEGORY, NEVER_RAN, RAN_NOTHING_THIS_YEAR)) {
			memberOf(number, 2028, "2027-12-01 10:00:00+00");
		}

		memberOf(WITHOUT_THE_RIGHT, 2028, "2028-04-15 10:00:00+00");
		memberOf(LAPSED, 2027, "2026-12-01 10:00:00+00");

		scored(WOMAN, "2028-01-15", 12, 3000, 90);
		scored(WITHOUT_THE_RIGHT, "2028-01-15", 12, 3000, 95);
		scored(LAPSED, "2028-01-15", 12, 3000, 99);
		scored(AHEAD, "2028-01-15", 12, 3000, 30);
		scored(HIM, "2028-02-10", 12, 3000, 20);
		scored(OF_HIS_CATEGORY, "2028-03-31", 12, 3000, 25);
		scored(HIM, "2028-04-01", 12, 3000, 30);
		scored(AHEAD, "2028-05-31", 12, 3000, 40);
	}

	@Test
	void hisPlaceAtTheEndOfEveryMonthIsTheLadderOverTheRunsUpToItsLastDay() throws Exception {
		assertThat(seasonsOf(HIM)).containsExactly(
				"2028 live M40-54 of 3/2: 2=2/1 3=3/2 4=1/1 5=2/1 6=2/1 7=2/1");
	}

	@Test
	void everyOtherMemberIsAnsweredHisOwnPlaces() throws Exception {
		assertThat(seasonsOf(AHEAD)).containsExactly(
				"2028 live M25-39 of 3/1: 1=1/1 2=1/1 3=1/1 4=2/1 5=1/1 6=1/1 7=1/1");
		assertThat(seasonsOf(OF_HIS_CATEGORY)).containsExactly(
				"2028 live M40-54 of 3/2: 3=2/1 4=3/2 5=3/2 6=3/2 7=3/2");
		assertThat(seasonsOf(WOMAN)).containsExactly(
				"2028 live Ž40-54 of 1/1: 1=1/1 2=1/1 3=1/1 4=1/1 5=1/1 6=1/1 7=1/1");
	}

	@Test
	void theMonthRunningIsReadInBelgradeAndNotInTheZoneOfTheMachine() throws Exception {
		clock.moveTo(2028, 8, 1, 0, 30);

		assertThat(seasonsOf(HIM)).singleElement().asString().endsWith(" 7=2/1 8=2/1");
	}

	@Test
	void aMemberWhoDoesNotStandInTheSeasonHasNoPlaceInIt() throws Exception {
		assertThat(seasonsOf(WITHOUT_THE_RIGHT)).as("he holds the season without the right to rank").isEmpty();
		assertThat(seasonsOf(LAPSED)).as("he does not hold it at all").isEmpty();
	}

	@Test
	void aRunOfAnUnscoredRaceAndOneStillWaitingMoveNoPlace() throws Exception {
		List<String> before = seasonsOf(HIM);

		run(HIM, race("unscored", "length", "2028-01-20", 10), 1000, 0);
		run(OF_HIS_CATEGORY, race("unscored", "length", "2028-07-01", 10), 1000, 0);
		waiting(OF_HIS_CATEGORY, "2028-07-02");

		assertThat(seasonsOf(HIM)).isEqualTo(before);
	}

	@Test
	void aRunOfAYearWithNoSeasonAndOneOfASeasonAheadPlaceHimNowhere() throws Exception {
		memberOf(RAN_NOTHING_THIS_YEAR, 2029, "2028-07-01 10:00:00+00");
		scored(RAN_NOTHING_THIS_YEAR, "2026-06-06", 12, 3000, 50);
		scored(RAN_NOTHING_THIS_YEAR, "2029-01-05", 12, 3000, 50);

		assertThat(seasonsOf(RAN_NOTHING_THIS_YEAR)).isEmpty();
	}

	/**
	 * From midnight to 16:00 on 1 January the season that ended has no snapshot, so it is still worked out
	 * and a run approved in those hours still moves it; the freeze then writes the very places this route
	 * answered, of every month and for every member; and from then on nothing entered, corrected or deleted
	 * moves them, the going of a member among it.
	 */
	@Test
	void theSeasonJustEndedIsWorkedOutUntilItsSnapshotIsWrittenAndReadFromItEverAfter() throws Exception {
		clock.moveTo(2029, 1, 1, 12, 0);

		assertThat(seasonsOf(HIM)).singleElement().asString().endsWith(" 11=2/1 12=2/1");

		scored(OF_HIS_CATEGORY, "2028-12-31", 12, 3000, 35);

		assertThat(seasonsOf(HIM)).singleElement().asString().endsWith(" 11=2/1 12=3/2");

		clock.moveTo(2029, 1, 1, 16, 30);

		Map<String, String> worked = new LinkedHashMap<>();

		for (String number : List.of(WOMAN, AHEAD, HIM, OF_HIS_CATEGORY)) {
			String said = seasonsOf(number).getFirst();

			assertThat(said).as("the clock alone froze a season with no snapshot").startsWith("2028 live ");
			worked.put(number, said.replaceFirst(" live ", " frozen "));
		}

		new ASeasonFreezes(db, clock, inOneTransaction, best, tables, followers).freeze();

		for (Map.Entry<String, String> one : worked.entrySet()) {
			assertThat(seasonsOf(one.getKey())).as(one.getKey()).containsExactly(one.getValue());
		}

		String his = "2028 frozen M40-54 of 3/2: 2=2/1 3=3/2 4=1/1 5=2/1 6=2/1 7=2/1 8=2/1 9=2/1 10=2/1 11=2/1 12=3/2";

		assertThat(worked.get(HIM)).isEqualTo(his);

		scored(HIM, "2028-01-30", 12, 3000, 500);
		db.sql("delete from result where competitor_id = (select id from competitor where member_number = ?)")
				.param(AHEAD).update();

		assertThat(seasonsOf(HIM)).containsExactly(his);
		assertThat(seasonsOf(AHEAD)).containsExactly(worked.get(AHEAD));

		db.sql("delete from competitor where member_number = ?").param(AHEAD).update();

		assertThat(seasonsOf(HIM)).as("the man ahead of him is gone, and the season is as it was")
				.containsExactly(his);
		assertThat(seasonsOf(AHEAD)).isEmpty();
	}

	@Test
	void aRunApprovedLaterMovesTheMonthItWasRunInAndEveryMonthItStillDecides() throws Exception {
		scored(OF_HIS_CATEGORY, "2028-02-29", 12, 3000, 21);

		assertThat(seasonsOf(HIM)).containsExactly(
				"2028 live M40-54 of 3/2: 2=3/2 3=3/2 4=1/1 5=2/1 6=2/1 7=2/1");
	}

	/** Two seasons of one member, with other months and other places, and a member whose first run was in December. */
	@Test
	void everyFrozenSeasonHasItsOwnMonthsFromTheMonthOfTheFirstRunOn() throws Exception {
		memberOf(HIM, 2027, "2026-12-01 10:00:00+00");
		scored(HIM, "2027-10-31", 12, 3000, 10);
		scored(LAPSED, "2027-12-01", 12, 3000, 60);
		scored(RAN_NOTHING_THIS_YEAR, "2028-12-05", 12, 3000, 45);
		clock.moveTo(2029, 1, 1, 16, 0);

		new ASeasonFreezes(db, clock, inOneTransaction, best, tables, followers).freeze();

		assertThat(seasonsOf(HIM)).containsExactly("2027 frozen M40-54 of 2/2: 10=1/1 11=1/1 12=2/2",
				"2028 frozen M40-54 of 4/3: 2=2/1 3=3/2 4=1/1 5=2/1 6=2/1 7=2/1 8=2/1 9=2/1 10=2/1 11=2/1 12=2/1");
		assertThat(seasonsOf(LAPSED)).containsExactly("2027 frozen M40-54 of 2/2: 12=1/1");
		assertThat(seasonsOf(RAN_NOTHING_THIS_YEAR)).containsExactly("2028 frozen M40-54 of 4/3: 12=3/2");
	}

	/**
	 * THE ORDER IS THE ROUTE'S AND NOT THE ROWS'. The screen joins the months as they arrive and calls the last
	 * one the final place (review of PR 1027, S1). A freeze writes them in order, so a case that reads what a
	 * freeze wrote cannot tell the two apart: here the months lie from November back and the season of 2027 lies
	 * behind that of 2028.
	 */
	@Test
	void theSeasonsAndTheirMonthsAreAnsweredInOrderHoweverTheirRowsLie() throws Exception {
		memberOf(HIM, 2027, "2026-12-01 10:00:00+00");
		scored(HIM, "2027-10-31", 12, 3000, 10);
		scored(LAPSED, "2027-12-01", 12, 3000, 60);
		clock.moveTo(2029, 1, 1, 16, 0);
		new ASeasonFreezes(db, clock, inOneTransaction, best, tables, followers).freeze();

		/* Written again, under the same keys: every row of 2027 then lies behind those of 2028. */
		db.sql("create temporary table months_as_written on commit drop as select * from season_competitor_month")
				.update();
		db.sql("create temporary table rows_of_2027 on commit drop as select * from season_competitor"
				+ " where season = 2027").update();
		db.sql("delete from season_competitor where season = 2027").update();
		db.sql("insert into season_competitor select * from rows_of_2027").update();
		db.sql("delete from season_competitor_month").update();
		db.sql("insert into season_competitor_month select * from months_as_written order by month desc").update();

		assertThat(db.sql("select h.season from season_competitor h join competitor c on c.id = h.competitor_id"
						+ " where c.member_number = ? order by h.ctid").param(HIM).query(Integer.class).list())
				.as("the rows lie out of order, or this case measures nothing").containsExactly(2028, 2027);

		assertThat(seasonsOf(HIM)).containsExactly("2027 frozen M40-54 of 2/2: 10=1/1 11=1/1 12=2/2",
				"2028 frozen M40-54 of 3/2: 2=2/1 3=3/2 4=1/1 5=2/1 6=2/1 7=2/1 8=2/1 9=2/1 10=2/1 11=2/1 12=2/1");
	}

	@Test
	void theFrozenSeasonsComeFirstAndTheRunningOneAfterThem() throws Exception {
		memberOf(HIM, 2027, "2026-12-01 10:00:00+00");
		scored(LAPSED, "2027-03-03", 12, 3000, 60);
		scored(HIM, "2027-03-03", 12, 3000, 10);
		new ASeasonFreezes(db, clock, inOneTransaction, best, tables, followers).freeze();

		assertThat(seasonsOf(HIM)).hasSize(2);
		assertThat(seasonsOf(HIM).getFirst()).isEqualTo("2027 frozen M40-54 of 2/2: 3=2/2 4=2/2 5=2/2 6=2/2 7=2/2"
				+ " 8=2/2 9=2/2 10=2/2 11=2/2 12=2/2");
		assertThat(seasonsOf(HIM).getLast()).startsWith("2028 live ");
		assertThat(seasonsOf(LAPSED)).as("the season he held is his, the one he does not hold is not")
				.containsExactly("2027 frozen M40-54 of 2/2: 3=1/1 4=1/1 5=1/1 6=1/1 7=1/1 8=1/1 9=1/1 10=1/1 11=1/1 12=1/1");
	}

	@Test
	void aRecordIsHisFastestScoredRunOfExactlyThatDistance() throws Exception {
		scored(HIM, "2025-03-01", 4.94, 1300, 1);
		long five = scored(HIM, "2025-03-02", 5, 1500, 1);
		scored(HIM, "2025-03-03", 5, 1600, 1);
		waiting(HIM, "2025-03-04");

		scored(HIM, "2025-04-01", 9.8, 2400, 1);
		run(HIM, race("race", "time", "2025-04-02", 10), 2400, 1);
		run(HIM, race("unscored", "length", "2025-04-03", 10), 2300, 0);
		scored(OF_HIS_CATEGORY, "2025-04-04", 10, 2000, 1);
		/* The same time twice, and the later one entered first, so neither its key nor its place in the table is
		   what makes the earlier one the record. */
		scored(HIM, "2026-05-05", 10, 2700, 1);
		long ten = scored(HIM, "2025-05-05", 10, 2700, 1);

		long half = run(HIM, race("race", "free", "2025-06-06", 21.1), 6000, 1);
		scored(HIM, "2025-06-07", 21.09, 5900, 1);
		scored(HIM, "2025-06-08", 42.19, 5900, 1);

		assertThat(recordsOf(HIM)).containsExactly("5.0=" + five, "10.0=" + ten, "21.1=" + half);

		long marathon = scored(HIM, "2025-10-10", 42.2, 14000, 1);

		assertThat(recordsOf(HIM)).containsExactly("5.0=" + five, "10.0=" + ten, "21.1=" + half, "42.2=" + marathon);
	}

	@Test
	void aMemberWhoseFeeHasLapsedHasNoRecordInTheRunningSeason() throws Exception {
		scored(LAPSED, "2028-06-06", 10, 2000, 1);
		long before = scored(LAPSED, "2027-06-06", 10, 2500, 1);

		assertThat(recordsOf(LAPSED)).containsExactly("10.0=" + before);
		assertThat(seasonsOf(LAPSED)).singleElement().asString().startsWith("2027 live ");
	}

	/**
	 * Hiding changes nothing here, as it changes nothing on the member's results, and every fact of the answer is
	 * already on one of the two addresses anybody reads: the runs it names are the runs {@code .../results}
	 * serves.
	 */
	@Test
	void aMemberWhoHidesHisProfileIsAnsweredAsBeforeAndOnlyRunsTheResultsAlreadyServe() throws Exception {
		scored(HIM, "2028-06-06", 10, 2500, 1);

		String before = response(HIM).getContentAsString();

		db.sql("update competitor set profile_hidden = true where member_number = ?").param(HIM).update();

		assertThat(response(HIM).getContentAsString()).isEqualTo(before);
		assertThat(before).as("no name, day or number of anybody leaves in it")
				.doesNotContain("Ime", "Prezime", "1985", HIM, AHEAD);

		List<String> served = new ArrayList<>();

		for (JsonNode one : json.readTree(http.perform(get("/api/competitors/" + HIM + "/results")).andReturn()
				.getResponse().getContentAsString())) {
			served.add(one.get("id").asString());
		}

		assertThat(recordsOf(HIM)).hasSize(1).allSatisfy(one -> assertThat(served).contains(one.split("=")[1]));
	}

	@Test
	void aNumberNobodyHoldsADeletedMemberAndAMemberWithNoRunAreOneAnswer() throws Exception {
		db.sql("delete from competitor where member_number = ?").param(AHEAD).update();

		for (String number : List.of("999999", NEVER_RAN, AHEAD, "nije-broj")) {
			assertThat(response(number).getStatus()).as(number).isEqualTo(200);
			assertThat(response(number).getContentAsString()).as(number)
					.isEqualTo("{\"records\":[],\"seasons\":[]}");
		}

		assertThat(seasonsOf(HIM)).as("the man ahead of him is gone and no longer counted").containsExactly(
				"2028 live M40-54 of 2/2: 2=1/1 3=2/2 4=1/1 5=1/1 6=1/1 7=1/1");
	}

	private List<String> seasonsOf(String number) throws Exception {
		List<String> seasons = new ArrayList<>();

		for (JsonNode one : answer(number).get("seasons")) {
			StringBuilder said = new StringBuilder(one.get("season").asInt() + (one.get("frozen").asBoolean()
					? " frozen " : " live ") + one.get("category").asString() + " of " + one.get("overallOf").asInt() + "/"
					+ one.get("categoryOf").asInt() + ":");

			for (JsonNode month : one.get("months")) {
				said.append(" ").append(month.get("month").asInt()).append("=").append(month.get("overall").asInt())
						.append("/").append(month.get("category").asInt());
			}

			seasons.add(said.toString());
		}

		return seasons;
	}

	private List<String> recordsOf(String number) throws Exception {
		List<String> records = new ArrayList<>();

		for (JsonNode one : answer(number).get("records")) {
			records.add(one.get("distanceKm").asDouble() + "=" + one.get("result").asLong());
		}

		return records;
	}

	private JsonNode answer(String number) throws Exception {
		return json.readTree(response(number).getContentAsString());
	}

	private MockHttpServletResponse response(String number) throws Exception {
		MockHttpServletResponse response = http.perform(get("/api/competitors/" + number + "/standing")).andReturn()
				.getResponse();

		response.setCharacterEncoding("UTF-8");

		return response;
	}

	private void member(String number, String gender, String born) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, city, country_id, first_season,"
						+ " referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Ime', 'Prezime', ?, cast(? as date),"
						+ " (select id from place where rank = 1), null, null, 2027,"
						+ " ?, null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, gender, born, "0011223377" + number).update();
	}

	private void memberOf(String number, int season, String decided) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values ((select id from competitor where member_number = ?), ?, 'feeExempt',"
						+ " 'Probni Probic', cast(? as timestamptz))")
				.params(number, season, decided).update();
	}

	/** A scored race of its own for one run of a set length; the key of the run. */
	private long scored(String number, String day, double kilometers, int seconds, double points) {
		return run(number, new Race(race("race", "length", day, kilometers).id(), kilometers), seconds, points);
	}

	private record Race(long id, double kilometers) {
	}

	private Race race(String eventKind, String kind, String day, double kilometers) {
		races++;
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link)"
						+ " values (?, ?, cast(? as date), null, 'Kraljevo',"
						+ " (select id from country where code = 'RS'), ?, false, '', '')")
				.params("trka-" + races, "Trka " + races, day, eventKind).update();

		/* A race of a set time fixes a limit and no distance, a free one neither (V7). */
		return new Race(db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m)"
						+ " values ((select id from btl_event where slug = ?), ?, false,"
						+ " cast(? as date), ?, ?, ?, 0, 0) returning id")
				.params("trka-" + races, "Trka " + races, day, kind, kind.equals("time") ? 2400 : 0,
						kind.equals("length") ? kilometers : 0)
				.query(Long.class).single(), kilometers);
	}

	private long run(String number, Race race, int seconds, double points) {
		return db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points)"
						+ " select (select id from competitor where member_number = ?), ra.id, ra.date, ?,"
						+ " 0, 0, ?, ? from race ra where ra.id = ? returning id")
				.params(number, race.kilometers(), seconds, points, race.id()).query(Long.class).single();
	}

	/** A run of 5 km nobody has approved yet, faster than any he ran. */
	private void waiting(String number, String day) {
		db.sql("insert into result_submission (competitor_id, race_date, race_name, race_kind, event_kind,"
						+ " place_id, city, country_id, distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " values ((select id from competitor where member_number = ?), cast(? as date), 'Trka kroz sumu',"
						+ " 'free', 'race', null, 'Kraljevo', (select id from country where code = 'RS'), 5.00, 100, 100,"
						+ " 900, '', '')")
				.params(number, day).update();
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		AClockTheCaseMoves theClockOfJuly2028() {
			return new AClockTheCaseMoves();
		}
	}

	/** A clock the case moves, read in the league's zone and kept in the machine's. */
	static final class AClockTheCaseMoves extends Clock {

		private Instant now = LocalDateTime.of(2028, 7, 20, 12, 0).atZone(SeasonClock.ZONE).toInstant();

		void moveTo(int year, int month, int day, int hour, int minute) {
			now = LocalDateTime.of(year, month, day, hour, minute).atZone(SeasonClock.ZONE).toInstant();
		}

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return Clock.fixed(now, zone);
		}
	}
}
