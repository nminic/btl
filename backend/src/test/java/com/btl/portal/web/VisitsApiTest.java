package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE VISITS AS THE ADMINISTRATION READS THEM ({@link VisitsApi}).
 *
 * <p><b>No two numbers of the period asked for are alike where one could be read for the other</b>: the sources, the two
 * kinds of visitor, the visits and the openings, the visits and the registrations. And round the period stand a day of the
 * period before it, the day the counting began, and tomorrow, each large enough to show if it were summed.
 *
 * <p><b>The clock stands at half past midnight in Belgrade</b>, which is still the day before in UTC.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, VisitsApiTest.HalfPastMidnightInBelgrade.class})
@Transactional
class VisitsApiTest {

	private static final Instant NOW = Instant.parse("2027-01-07T23:30:00Z");

	private static final String THE_SUPERADMIN = "superadmin@primer.rs";

	/** Every box of the matrix ticked, and still not the one who may. */
	private static final String EVERY_TICK = "iskusni@primer.rs";

	private static final String A_MEMBER = "takmicar@primer.rs";

	/** The four days most cases ask for: Tuesday to Friday, the last of them today. */
	private static final String THE_FOUR_DAYS = "?from=2027-01-05&to=2027-01-08";

	/** What the screen is written against, so a field that moves on either side fails one of the two. */
	private static final Path ON_THE_WIRE = Path.of("..", "frontend", "src", "pages", "admin", "visitsOnTheWire.json");

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final Map<String, SecretToken> sessions = new HashMap<>();

	@BeforeEach
	void aFewDaysOfVisits() {
		account(THE_SUPERADMIN, "superadmin");
		account(EVERY_TICK, "moderator");
		account(A_MEMBER, "competitor");
		db.sql("insert into account_admin_right (account_id, right_code)"
				+ " select (select id from account where email = ?), code from admin_right").param(EVERY_TICK).update();

		/* The day the counting began, and then two days of the four before the four asked for. */
		visits("2026-12-29", "direct", "home", false, false, 3, 1, 0);
		visits("2027-01-01", "direct", "home", false, true, 5, 2, 1);
		visits("2027-01-01", "facebook", "event", false, false, 2, 1, 0);
		visits("2027-01-02", "reopened", "home", false, true, 50, 40, 9);

		visits("2027-01-05", "direct", "home", false, true, 10, 4, 3);
		visits("2027-01-05", "facebook", "event", false, false, 20, 7, 5);
		visits("2027-01-05", "direct", "home", true, false, 6, 5, 0);
		visits("2027-01-06", "search", "calendar", false, true, 7, 2, 0);
		/* A page that began visits and that nobody is written as having opened. */
		visits("2027-01-06", "direct", "terms", false, false, 2, 2, 0);
		/* Signed in and at the registration all the same, which is not a visit without a sign-in. */
		visits("2027-01-06", "site", "home", true, true, 4, 1, 2);
		visits("2027-01-06", "reopened", "home", false, true, 100, 90, 60);
		visits("2027-01-08", "facebook", "event", false, true, 9, 3, 1);
		visits("2027-01-09", "direct", "home", false, false, 1000, 0, 0);

		opened("2027-01-01", "home", false, 11, 5);
		opened("2027-01-05", "home", false, 30, 12);
		opened("2027-01-05", "home", true, 8, 6);
		opened("2027-01-05", "event", false, 25, 10);
		/* Gone on from more often than opened on that day, which midnight does: once inside a page that evens it out,
		   and once in one that does not. */
		opened("2027-01-06", "home", true, 5, 9);
		opened("2027-01-06", "calendar", false, 14, 20);
		opened("2027-01-06", "privacy", false, 0, 1);
		opened("2027-01-08", "event", false, 12, 4);
		opened("2027-01-08", "rulebook", true, 3, 3);
		opened("2027-01-09", "home", false, 500, 0);

		registrations("2027-01-01", "direct", 1);
		registrations("2027-01-02", "unknown", 2);
		registrations("2027-01-05", "facebook", 3);
		registrations("2027-01-06", "direct", 2);
		registrations("2027-01-06", "reopened", 4);
		registrations("2027-01-08", "unknown", 5);
		registrations("2027-01-08", "site", 1);
		registrations("2027-01-09", "direct", 70);

		hour("2026-12-29", 10, 7);
		hour("2026-12-30", 19, 2);
		hour("2027-01-01", 0, 6);
		hour("2027-01-03", 23, 4);
		hour("2027-01-05", 19, 20);
		hour("2027-01-05", 8, 3);
		hour("2027-01-06", 19, 5);
		hour("2027-01-07", 5, 0);
		hour("2027-01-08", 0, 9);
		hour("2027-01-09", 0, 800);

		post("2027-01-01", "270101", 8, 0);
		post("2027-01-05", "270105", 12, 2);
		post("2027-01-06", "270105", 4, 1);
		post("2027-01-06", "270105b", 3, 0);
		/* Published before the four days and come by in them. */
		post("2027-01-08", "270103", 1, 1);
		/* The shape of a mark, and no day at all. */
		post("2027-01-08", "279999", 2, 0);
		db.sql("insert into visit_post_name (post, name) values ('270105b', 'Nove medalje')").update();
	}

	private void visits(String day, String source, String page, boolean signedIn, boolean onPhone, int visits, int wentOn,
			int registration) {
		db.sql("insert into visit_day (day, source, first_page, signed_in, on_phone, visits, went_on, opened_registration)"
						+ " values (?, ?, ?, ?, ?, ?, ?, ?)")
				.params(LocalDate.parse(day), source, page, signedIn, onPhone, visits, wentOn, registration).update();
	}

	private void opened(String day, String page, boolean signedIn, int opened, int wentOn) {
		db.sql("insert into visit_page_day (day, page, signed_in, opened, went_on) values (?, ?, ?, ?, ?)")
				.params(LocalDate.parse(day), page, signedIn, opened, wentOn).update();
	}

	private void registrations(String day, String source, int how) {
		db.sql("insert into visit_registration_day (day, source, registrations) values (?, ?, ?)")
				.params(LocalDate.parse(day), source, how).update();
	}

	private void hour(String day, int hour, int visits) {
		db.sql("insert into visit_hour (day, hour, visits) values (?, ?, ?)")
				.params(LocalDate.parse(day), hour, visits).update();
	}

	private void post(String day, String post, int visits, int registrations) {
		db.sql("insert into visit_post_day (day, post, visits, registrations) values (?, ?, ?, ?)")
				.params(LocalDate.parse(day), post, visits, registrations).update();
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = ?))").params(email, role).update();

		SecretToken session = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(NOW.minusSeconds(3600)), Timestamp.from(NOW),
						Timestamp.from(NOW.plus(SessionLife.LASTS)))
				.update();
		sessions.put(email, session);
	}

	private MockHttpServletResponse sent(MockHttpServletRequestBuilder asked, String who) throws Exception {
		return http.perform(who == null ? asked
				: asked.cookie(new Cookie(SessionCookie.NAME, sessions.get(who).secret()))).andReturn().getResponse();
	}

	private static JsonNode read(MockHttpServletResponse answer) throws Exception {
		return new ObjectMapper().readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private JsonNode answer(String period) throws Exception {
		MockHttpServletResponse answer = sent(get("/api/visits" + period), THE_SUPERADMIN);

		assertThat(answer.getStatus()).as(period).isEqualTo(200);

		return read(answer);
	}

	private static void says(JsonNode said, String expected) {
		assertThat(said).isEqualTo(new ObjectMapper().readTree(expected.replace('\'', '"')));
	}

	private MockHttpServletResponse named(String post, String body, String who) throws Exception {
		return sent(put("/api/visits/posts/" + post).with(csrf()).contentType(MediaType.APPLICATION_JSON).content(body), who);
	}

	private List<String> names() {
		return db.sql("select post || ' ' || name from visit_post_name order by post").query(String.class).list();
	}

	@Test
	void theTotalsAreOfThePeriodAndLeaveOutWhatWasOnlyOpenedAgain() throws Exception {
		JsonNode said = answer(THE_FOUR_DAYS);

		says(said.path("totals"), "{'visits':58,'opened':97,'onPhone':30,'onePage':34,'registrations':15,"
				+ "'registrationsFromAKnownVisit':10,'reopened':100}");
		says(said.path("signedIn"), "{'visits':10,'opened':16,'onePage':4}");
		says(said.path("signedOut"), "{'visits':48,'opened':81,'onePage':30}");
		assertThat(said.path("registrationsFromElsewhere").intValue()).isEqualTo(9);
		says(said.path("registration"), "{'visits':48,'openedTheForm':9,'sent':15}");
		assertThat(said.path("from").asString()).isEqualTo("2027-01-05");
		assertThat(said.path("to").asString()).isEqualTo("2027-01-08");
		assertThat(said.path("since").asString()).isEqualTo("2026-12-29");
	}

	/** Belgrade's today, and whatever the period is. */
	@ParameterizedTest
	@ValueSource(strings = {THE_FOUR_DAYS, "?from=2026-12-29&to=2026-12-29", "?from=2027-01-07&to=2027-01-07"})
	void todayIsTodayWhateverThePeriod(String period) throws Exception {
		assertThat(answer(period).path("today").intValue()).isEqualTo(9);
	}

	@Test
	void everyDayStandsAndTheOneNobodyCameOnIsZero() throws Exception {
		says(answer(THE_FOUR_DAYS).path("days"), """
				[{'day':'2027-01-05','visits':36,'facebook':20,'signedIn':{'visits':6,'opened':8},'signedOut':{'visits':30,'opened':55}},
				 {'day':'2027-01-06','visits':13,'facebook':0,'signedIn':{'visits':4,'opened':5},'signedOut':{'visits':9,'opened':14}},
				 {'day':'2027-01-07','visits':0,'facebook':0,'signedIn':{'visits':0,'opened':0},'signedOut':{'visits':0,'opened':0}},
				 {'day':'2027-01-08','visits':9,'facebook':9,'signedIn':{'visits':0,'opened':3},'signedOut':{'visits':9,'opened':12}}]
				""");
	}

	/** Neither a day from before the counting nor one that has not come is a day with no visits. */
	@Test
	void noDayFromBeforeTheCountingAndNoneAfterToday() throws Exception {
		JsonNode said = answer("?from=2026-12-20&to=2027-01-31");
		List<String> days = new ArrayList<>();
		said.path("days").forEach(one -> days.add(one.path("day").asString()));

		assertThat(days).hasSize(11).startsWith("2026-12-29", "2026-12-30").endsWith("2027-01-07", "2027-01-08");
		says(said.path("daysOfTheWeek"), "[1,1,2,2,1,1,1]");
		says(answer(THE_FOUR_DAYS).path("daysOfTheWeek"), "[0,1,1,1,0,0,0]");
	}

	@Test
	void thePagesAreInTheOrderOfTheirOpeningsAndLeavingIsNeverUnderNothing() throws Exception {
		says(answer(THE_FOUR_DAYS).path("pages"), """
				[{'page':'home','opened':43,'started':20,'startedOnePage':10,'left':16},
				 {'page':'event','opened':37,'started':29,'startedOnePage':19,'left':23},
				 {'page':'calendar','opened':14,'started':7,'startedOnePage':5,'left':0},
				 {'page':'rulebook','opened':3,'started':0,'startedOnePage':0,'left':0},
				 {'page':'terms','opened':0,'started':2,'startedOnePage':0,'left':0}]
				""");
	}

	@Test
	void theFourSourcesAlwaysStandAndInOneOrder() throws Exception {
		says(answer(THE_FOUR_DAYS).path("sources"), """
				[{'source':'direct','visits':18,'onePage':7,'registrations':2},
				 {'source':'facebook','visits':29,'onePage':19,'registrations':3},
				 {'source':'search','visits':7,'onePage':5,'registrations':0},
				 {'source':'site','visits':4,'onePage':3,'registrations':1}]
				""");
	}

	@Test
	void aPostIsReadOffItsMarkAndCountsOnlyWhatCameInThePeriod() throws Exception {
		says(answer(THE_FOUR_DAYS).path("posts"), """
				[{'post':'270105b','day':'2027-01-05','name':'Nove medalje','visits':3,'registrations':0},
				 {'post':'270105','day':'2027-01-05','name':null,'visits':16,'registrations':3},
				 {'post':'270103','day':'2027-01-03','name':null,'visits':1,'registrations':1}]
				""");
	}

	/**
	 * Two Wednesdays of a longer period are one row of that hour, an hour nobody came in is none, and a Sunday ends the week.
	 * Neither the hours of today nor those of the day the counting was switched on are among them, for they are averaged.
	 */
	@Test
	void theHoursAreSummedByTheDayOfTheWeek() throws Exception {
		says(answer(THE_FOUR_DAYS).path("hours"), "[{'weekday':2,'hour':8,'visits':3},{'weekday':2,'hour':19,'visits':20},"
				+ "{'weekday':3,'hour':19,'visits':5}]");
		says(answer("?from=2026-12-29&to=2027-01-08").path("hours"), "[{'weekday':2,'hour':8,'visits':3},"
				+ "{'weekday':2,'hour':19,'visits':20},{'weekday':3,'hour':19,'visits':7},{'weekday':5,'hour':0,'visits':6},"
				+ "{'weekday':7,'hour':23,'visits':4}]");
	}

	@Test
	void onlyDaysThatAreOverAreComparedAndAsManyOnEachSide() throws Exception {
		/* To today: the four days to yesterday, 4 to 7 January, against 31 December to 3 January. */
		says(answer(THE_FOUR_DAYS).path("compared"), "{'days':4,'visits':49,'before':7}");
		/* To a day that is over, yesterday the last of them: the days asked for themselves. */
		says(answer("?from=2027-01-06&to=2027-01-07").path("compared"), "{'days':2,'visits':13,'before':36}");
		/* Today alone is yesterday against the day before it. */
		says(answer("?from=2027-01-08&to=2027-01-08").path("compared"), "{'days':1,'visits':0,'before':13}");
	}

	/** The day the counting began is not a whole one: a period that begins on it is not compared with, the next one is. */
	@ParameterizedTest
	@CsvSource({"2027-01-03, 2027-01-07, true", "2027-01-04, 2027-01-07, false", "2027-01-04, 2027-01-08, true",
			"2027-01-05, 2027-01-08, false", "2027-01-02, 2027-01-08, true"})
	void aPeriodFromBeforeTheCountingIsNotComparedWith(String from, String to, boolean nothing) throws Exception {
		assertThat(answer("?from=" + from + "&to=" + to).path("compared").isNull()).isEqualTo(nothing);
	}

	/** Today stands in the sums and among the days, and there is not one whole day to compare or to average. */
	@Test
	void theDayTheCountingBeganHasNothingToBeAveraged() throws Exception {
		for (String table : List.of("visit_day", "visit_page_day", "visit_hour", "visit_registration_day", "visit_post_day")) {
			db.sql("delete from " + table + " where day < '2027-01-08'").update();
		}

		JsonNode said = answer(THE_FOUR_DAYS);

		assertThat(said.path("totals").path("visits").intValue()).isEqualTo(9);
		assertThat(said.path("days").size()).isEqualTo(1);
		assertThat(said.path("compared").isNull()).isTrue();
		assertThat(said.path("hours").size()).isZero();
		says(said.path("daysOfTheWeek"), "[0,0,0,0,0,0,0]");
	}

	@Test
	void beforeAnythingWasCountedThereIsNoFirstDayAndNoDays() throws Exception {
		for (String table : List.of("visit_day", "visit_page_day", "visit_hour", "visit_registration_day", "visit_post_day")) {
			db.sql("delete from " + table).update();
		}

		JsonNode said = answer(THE_FOUR_DAYS);

		assertThat(said.path("since").isNull()).isTrue();
		assertThat(said.path("compared").isNull()).isTrue();
		says(said.path("totals"), "{'visits':0,'opened':0,'onPhone':0,'onePage':0,'registrations':0,"
				+ "'registrationsFromAKnownVisit':0,'reopened':0}");
		says(said.path("signedIn"), "{'visits':0,'opened':0,'onePage':0}");
		says(said.path("daysOfTheWeek"), "[0,0,0,0,0,0,0]");
		for (String list : List.of("days", "posts", "pages", "hours")) {
			assertThat(said.path(list).size()).as(list).isZero();
		}
		assertThat(said.path("sources").size()).isEqualTo(4);
	}

	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void itSaysWhetherAnythingIsBeingCounted(boolean counting) {
		VisitsApi.Visits said = (VisitsApi.Visits) new VisitsApi(db, Clock.fixed(NOW, ZoneOffset.UTC), String.valueOf(counting))
				.visits("2027-01-05", "2027-01-08").getBody();

		assertThat(said.counting()).isEqualTo(counting);
	}

	/** 400 days are a period and 401 are not; so is one day, and the same two days the other way round are not. */
	@ParameterizedTest
	@CsvSource({"?from=2026-01-01&to=2027-02-04, 200", "?from=2026-01-01&to=2027-02-05, 400",
			"?from=2027-01-05&to=2027-01-05, 200", "?from=2027-01-06&to=2027-01-05, 400",
			"?from=2027-02-30&to=2027-03-01, 400", "?from=juce&to=2027-01-05, 400", "?from=2027-01-05&to=, 400",
			"?from=2027-01-05, 400", "?to=2027-01-05, 400"})
	void onlyAPeriodIsAnswered(String period, int status) throws Exception {
		MockHttpServletResponse answer = sent(get("/api/visits" + period), THE_SUPERADMIN);

		assertThat(answer.getStatus()).isEqualTo(status);
		if (status == 400) {
			says(read(answer), "{'reason':'thePeriodIsNotOne'}");
		}
	}

	@Test
	void onlyTheSuperadminReadsThemAndNamesAPost() throws Exception {
		/* Asked with a period that is not one, so the door is seen to answer before the route does. */
		for (String asked : List.of("/api/visits" + THE_FOUR_DAYS, "/api/visits")) {
			assertThat(sent(get(asked), null).getStatus()).isEqualTo(401);
			assertThat(sent(get(asked), A_MEMBER).getStatus()).isEqualTo(404);
			assertThat(sent(get(asked), EVERY_TICK).getStatus()).isEqualTo(404);
		}

		assertThat(named("270105", "{\"name\":\"Tuđ\"}", null).getStatus()).isEqualTo(401);
		assertThat(named("270105", "{\"name\":\"Tuđ\"}", A_MEMBER).getStatus()).isEqualTo(404);
		assertThat(named("270105", "{\"name\":\"Tuđ\"}", EVERY_TICK).getStatus()).isEqualTo(404);
		assertThat(names()).containsExactly("270105b Nove medalje");
	}

	@Test
	void aPostIsNamedRenamedAndLeftWithoutAName() throws Exception {
		assertThat(named("270105", "{\"name\":\"  Žreb za šolju \"}", THE_SUPERADMIN).getStatus()).isEqualTo(204);
		assertThat(named("270105b", "{\"name\":\"Medalje\"}", THE_SUPERADMIN).getStatus()).isEqualTo(204);
		assertThat(names()).containsExactly("270105 Žreb za šolju", "270105b Medalje");

		assertThat(named("270105", "{\"name\":\"   \"}", THE_SUPERADMIN).getStatus()).isEqualTo(204);
		assertThat(names()).containsExactly("270105b Medalje");
		assertThat(named("270105b", "{}", THE_SUPERADMIN).getStatus()).isEqualTo(204);
		assertThat(names()).isEmpty();
	}

	/** Eighty as they are read and not as they are stored: a runner is one sign and two of Java's. */
	@Test
	void aNameIsEightySignsAndNotOneMore() throws Exception {
		String eighty = "🏃".repeat(80);

		assertThat(named("270105", "{\"name\":\"" + eighty + "\"}", THE_SUPERADMIN).getStatus()).isEqualTo(204);

		MockHttpServletResponse refused = named("270105", "{\"name\":\"" + eighty + "a\"}", THE_SUPERADMIN);

		assertThat(refused.getStatus()).isEqualTo(400);
		says(read(refused), "{'reason':'theNameIsTooLong'}");
		assertThat(names()).containsExactly("270105 " + eighty, "270105b Nove medalje");
	}

	/** A mark nobody came by, and what is no mark at all. */
	@ParameterizedTest
	@ValueSource(strings = {"270104", "270105B", "2701055", "objava"})
	void whatIsNotAPostIsNotThere(String post) throws Exception {
		assertThat(named(post, "{\"name\":\"Naziv\"}", THE_SUPERADMIN).getStatus()).isEqualTo(404);
		assertThat(names()).containsExactly("270105b Nove medalje");
	}

	/** The join with the screen: the file it is written against has the fields of this answer and no other. */
	@Test
	void theFileTheScreenIsWrittenAgainstHasTheFieldsOfThisAnswer() throws Exception {
		TreeSet<String> written = new TreeSet<>();
		TreeSet<String> answered = new TreeSet<>();
		fields("", new ObjectMapper().readTree(Files.readString(ON_THE_WIRE, StandardCharsets.UTF_8)), written);
		fields("", answer(THE_FOUR_DAYS), answered);

		assertThat(written).isEqualTo(answered).contains("compared.visits", "days[].signedIn.opened", "posts[].name");
	}

	private static void fields(String at, JsonNode one, TreeSet<String> found) {
		if (one.isObject()) {
			one.properties().forEach(field -> {
				String name = at.isEmpty() ? field.getKey() : at + "." + field.getKey();

				found.add(name);
				fields(name, field.getValue(), found);
			});
		}
		one.values().forEach(row -> {
			if (one.isArray()) {
				fields(at + "[]", row, found);
			}
		});
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class HalfPastMidnightInBelgrade {

		@Bean
		@Primary
		Clock halfPastMidnightInBelgrade() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}
}
