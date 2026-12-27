package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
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
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A MEMBER CHANGES A RUN THAT WAITS, OR TAKES IT BACK, AT THE INSTANT A MODERATOR ANSWERS IT, and whichever of the two
 * comes second is told what the first did. Neither is lost, neither is carried out over the other, and nothing falls
 * over on a deadlock.
 *
 * <p><b>The order is taken away from the scheduler</b> as {@code APictureTakenBackWhileItIsBeingDecidedOrSentTest}
 * takes it: the row of the queue is held from a connection of the case, the first request is sent and stopped, then the
 * second, and Postgres lets them go in the order they were stopped in.
 *
 * <p><b>Two kinds of run, because they are held in two orders</b>: a run on a race of the calendar, where the member is
 * held before his row, and one he described, where the approval comes to him after it
 * ({@code VerificationWriteApi#theMemberIsHeldBeforeHisCard}).
 *
 * <p>NOT {@code @Transactional}, so every row is a commit, and the {@code @AfterEach} takes them out again.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({ TestcontainersConfiguration.class, AWaitingRunMeetsItsDecisionTest.InJune.class })
class AWaitingRunMeetsItsDecisionTest {

	private static final Instant IN_JUNE = Instant.parse("2027-06-15T10:00:00Z");

	@TestConfiguration(proxyBeanMethods = false)
	static class InJune {

		@Bean
		@Primary
		Clock inJuneOf2027() {
			return Clock.fixed(IN_JUNE, ZoneOffset.UTC);
		}
	}

	private static final String ALREADY = "O stavci je već odlučeno.";

	private static final String CHANGED = "Prijava je promenjena, pogledaj je ponovo.";

	private static final String MINE = "prijava-ceka-odluka@primer.rs";

	private static final String THE_SUPERADMIN = "prijava-ceka-superadmin@primer.rs";

	enum Kind { ON_THE_CALENDAR, DESCRIBED }

	private record Answer(int status, String reason) {
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private ObjectMapper mapper;

	private final ExecutorService requests = Executors.newFixedThreadPool(2);

	private final List<Long> events = new ArrayList<>();

	private long me;

	private String cookie;

	private String superadmin;

	private long race;

	private long anotherRace;

	@BeforeEach
	void aMemberWhoMaySendAndASuperadmin() {
		me = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
						+ " health_statement_at) values ('000941', 'Ceka', 'Odluku', 'F', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, '00000000000941ce', '', false, 'none', 'Otac', 'Ulica 1',"
						+ " 'M', timestamptz '2026-01-01 10:00:00+00') returning id")
				.query(Long.class).single();
		HeldOn.activeAt(db, me, IN_JUNE.atZone(SeasonClock.ZONE));
		cookie = account(MINE, "competitor", me);
		superadmin = account(THE_SUPERADMIN, "superadmin", null);
		race = race("Trka koja ceka");
		anotherRace = race("Druga trka");
	}

	@AfterEach
	void nothingOfItIsLeftBehind() {
		requests.shutdownNow();
		db.sql("delete from message where to_id = ?").param(me).update();
		db.sql("delete from result where competitor_id = ?").param(me).update();
		db.sql("delete from result_submission where competitor_id = ?").param(me).update();

		for (long event : events) {
			db.sql("delete from btl_event where id = ?").param(event).update();
		}

		db.sql("delete from account where email in (?, ?)").params(MINE, THE_SUPERADMIN).update();
		db.sql("delete from competitor where id = ?").param(me).update();
	}

	/** The decision had the row first: the run is counted, or refused, as it was, and the member is told. */
	@ParameterizedTest
	@CsvSource({ "ON_THE_CALENDAR, true, true", "ON_THE_CALENDAR, true, false", "ON_THE_CALENDAR, false, true",
			"ON_THE_CALENDAR, false, false", "DESCRIBED, true, true", "DESCRIBED, true, false", "DESCRIBED, false, true",
			"DESCRIBED, false, false" })
	void whatHeAsksBehindADecisionIsRefusedAndTheDecisionStands(Kind kind, boolean approved, boolean aChange)
			throws Exception {
		long run = aRunThatWaits(kind);
		String moment = momentOf(run);
		List<Answer> came = oneBehindTheOther(run, () -> decided(kind, run, approved, moment),
				() -> aChange ? changed(kind, run) : takenBack(run));

		assertThat(came.get(0).status()).as(came.toString()).isEqualTo(200);
		assertThat(came.get(1)).isEqualTo(new Answer(409, ResultWriteApi.THE_RUN_IS_ALREADY_DECIDED));
		assertThat(db.sql("select v.state || ' ' || rs.seconds from verification v join result_submission rs"
						+ " on rs.id = v.result_submission_id where rs.id = ?").param(run).query(String.class).single())
				.isEqualTo((approved ? "approved" : "rejected") + " 7300");
		assertThat(db.sql("select seconds from result where competitor_id = ?").param(me).query(Integer.class).list())
				.isEqualTo(approved ? List.of(7300) : List.of());
	}

	/** The member had it first: no answer is carried out about figures the moderator never saw. */
	@ParameterizedTest
	@CsvSource({ "ON_THE_CALENDAR, true", "ON_THE_CALENDAR, false", "DESCRIBED, true", "DESCRIBED, false" })
	void aDecisionBehindAChangeIsRefusedAndTheRunWaitsAsHeLeftIt(Kind kind, boolean approved) throws Exception {
		long run = aRunThatWaits(kind);
		String moment = momentOf(run);
		List<Answer> came = oneBehindTheOther(run, () -> changed(kind, run), () -> decided(kind, run, approved, moment));

		assertThat(came).containsExactly(new Answer(200, ""), new Answer(409, CHANGED));
		assertThat(db.sql("select v.state || ' ' || rs.seconds from verification v join result_submission rs"
						+ " on rs.id = v.result_submission_id where rs.id = ?").param(run).query(String.class).single())
				.isEqualTo("waiting 6900");
		assertThat(written()).isZero();
	}

	/** And a run taken back is gone: the moderator is told what the second of two moderators is. */
	@ParameterizedTest
	@CsvSource({ "ON_THE_CALENDAR, true", "ON_THE_CALENDAR, false", "DESCRIBED, true", "DESCRIBED, false" })
	void aDecisionBehindARunTakenBackIsToldItIsAnswered(Kind kind, boolean approved) throws Exception {
		long run = aRunThatWaits(kind);
		String moment = momentOf(run);
		List<Answer> came = oneBehindTheOther(run, () -> takenBack(run), () -> decided(kind, run, approved, moment));

		assertThat(came).containsExactly(new Answer(204, ""), new Answer(409, ALREADY));
		assertThat(db.sql("select count(*) from result_submission where id = ?").param(run).query(Long.class).single())
				.isZero();
		assertThat(written()).isZero();
	}

	/**
	 * A RACE DELETED WHILE HE CHANGES THE RUN ON IT, OR MOVES A RUN ONTO IT, waits for him: the deletion comes to the run
	 * and to its row by cascade, in the other order than he takes them, so without the hold on the race the two would
	 * each wait for the other. Asked of the race the run leaves and of the one it goes to.
	 */
	@ParameterizedTest
	@CsvSource({ "true", "false" })
	void theDeletionOfARaceOfTheRunWaitsForTheChange(boolean theOneItLeaves) throws Exception {
		long run = aRunThatWaits(Kind.ON_THE_CALENDAR);
		long going = theOneItLeaves ? race : anotherRace;
		List<Answer> came = oneBehindTheOther(run,
				() -> asked(put(at(run)), "{\"raceId\":" + anotherRace + ",\"seconds\":6900,\"link\":\"https://primer.rs/x\"}",
						cookie),
				() -> asked(delete("/api/races/" + going), null, superadmin));

		assertThat(came).containsExactly(new Answer(200, ""), new Answer(204, ""));
		assertThat(db.sql("select count(*) from result_submission where id = ?").param(run).query(Long.class).single())
				.isEqualTo(theOneItLeaves ? 1 : 0);
	}

	/** And the race of a run he takes back: the deletion of either comes second and finds what is left. */
	@Test
	void theDeletionOfTheRaceWaitsForTheRunTakenBack() throws Exception {
		long run = aRunThatWaits(Kind.ON_THE_CALENDAR);

		assertThat(oneBehindTheOther(run, () -> takenBack(run),
				() -> asked(delete("/api/races/" + race), null, superadmin)))
				.containsExactly(new Answer(204, ""), new Answer(204, ""));
	}

	/**
	 * AN EVENT HE CHOOSES THAT IS DELETED BEFORE HE HOLDS IT is an event that is not there, as for a run sent in. His row
	 * is held here, so the change stands before it with the event read and not held, and the deletion goes through.
	 */
	@Test
	void anEventDeletedWhileHeMovesTheRunOntoItIsNotThere() throws Exception {
		long run = aRunThatWaits(Kind.DESCRIBED);
		long event = events.get(1);

		try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
			deleting.db().sql("delete from btl_event where id = ?").param(event).update();
			Future<Answer> change = requests.submit(() -> asked(put(at(run)), ("{\"raceName\":\"Van kalendara\","
					+ "\"day\":\"2027-01-02\",\"raceKind\":\"length\",\"eventId\":%d,\"distanceKm\":\"21.10\",\"ascentM\":0,"
					+ "\"descentM\":0,\"seconds\":6900,\"link\":\"https://primer.rs/x\"}").formatted(event), cookie));
			deleting.untilBehind(1, List.of(change));
			deleting.commit();

			assertThat(change.get(30, TimeUnit.SECONDS)).isEqualTo(new Answer(400, ResultWriteApi.THE_RACE_IS_NOT_KNOWN));
		}
	}

	/** Two changes of one run at once are two changes: one after the other, and the second stands. */
	@ParameterizedTest
	@EnumSource(Kind.class)
	void twoChangesAtOnceAreOneAfterTheOther(Kind kind) throws Exception {
		long run = aRunThatWaits(kind);

		assertThat(oneBehindTheOther(run, () -> changed(kind == Kind.DESCRIBED ? Kind.ON_THE_CALENDAR : Kind.DESCRIBED, run),
				() -> changed(kind, run))).containsExactly(new Answer(200, ""), new Answer(200, ""));
		assertThat(db.sql("select race_id is null from result_submission where id = ?").param(run).query(Boolean.class)
				.single()).isEqualTo(kind == Kind.DESCRIBED);
	}

	// ASKING ----------------------------------------------------------------------------------------------

	private List<Answer> oneBehindTheOther(long run, Callable<Answer> one, Callable<Answer> other) throws Exception {
		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("select id from verification where result_submission_id = ? for update").param(run)
					.query(Long.class).single();
			Future<Answer> first = requests.submit(one);
			holding.untilBehind(1, List.of(first));
			Future<Answer> second = requests.submit(other);
			holding.untilBehind(2, List.of(first, second));
			holding.commit();

			return List.of(first.get(30, TimeUnit.SECONDS), second.get(30, TimeUnit.SECONDS));
		}
	}

	private static String at(long run) {
		return "/api/me/result-submissions/" + run;
	}

	private Answer changed(Kind onto, long run) throws Exception {
		return asked(put(at(run)), onto == Kind.ON_THE_CALENDAR
				? "{\"raceId\":" + race + ",\"seconds\":6900,\"link\":\"https://primer.rs/x\"}"
				: "{\"raceName\":\"Van kalendara\",\"day\":\"2027-01-02\",\"raceKind\":\"length\",\"eventName\":\"Dogadjaj\","
						+ "\"eventKind\":\"race\",\"city\":\"Negde\",\"country\":\"RS\",\"distanceKm\":\"21.10\",\"ascentM\":0,"
						+ "\"descentM\":0,\"seconds\":6900,\"link\":\"https://primer.rs/x\"}", cookie);
	}

	private Answer takenBack(long run) throws Exception {
		return asked(delete(at(run)), null, cookie);
	}

	private Answer decided(Kind kind, long run, boolean approved, String moment) throws Exception {
		long card = db.sql("select id from verification where result_submission_id = ?").param(run).query(Long.class).single();

		return asked(post("/api/verification/" + card + "/decision"), "{\"approved\":" + approved
				+ (approved ? kind == Kind.DESCRIBED ? ",\"raceId\":" + anotherRace : "" : ",\"reason\":\"Ne vidi se\"")
				+ ",\"seenRunSentAt\":\"" + moment + "\"}", superadmin);
	}

	private Answer asked(MockHttpServletRequestBuilder asks, String body, String session) throws Exception {
		MockHttpServletRequestBuilder whole = asks.with(csrf()).cookie(new Cookie(SessionCookie.NAME, session));
		MockHttpServletResponse answered = http.perform(body == null ? whole
				: whole.contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse();
		String said = answered.getContentAsString(StandardCharsets.UTF_8);

		return new Answer(answered.getStatus(), said.isEmpty() ? "" : mapper.readTree(said).path("reason").asString(""));
	}

	private long written() {
		return db.sql("select (select count(*) from message where to_id = ?) + (select count(*) from result where"
				+ " competitor_id = ?)").params(me, me).query(Long.class).single();
	}

	private String momentOf(long run) {
		return db.sql("select raised_at from verification where result_submission_id = ?").param(run)
				.query((row, one) -> row.getTimestamp(1).toInstant()).single().toString();
	}

	// THE FIXTURE -----------------------------------------------------------------------------------------

	private long aRunThatWaits(Kind kind) {
		long run = kind == Kind.ON_THE_CALENDAR
				? db.sql("insert into result_submission (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m,"
								+ " seconds, link, comment) values (?, ?, date '2027-01-02', 21.10, 0, 0, 7300, 'https://primer.rs/x',"
								+ " '') returning id").params(me, race).query(Long.class).single()
				: db.sql("insert into result_submission (competitor_id, race_date, race_name, race_kind, event_name, event_kind,"
								+ " city, country_id, distance_km, ascent_m, descent_m, seconds, link, comment) values (?,"
								+ " date '2027-01-02', 'Van kalendara', 'length', 'Dogadjaj', 'race', 'Negde', (select id from country"
								+ " where code = 'RS'), 21.10, 0, 0, 7300, 'https://primer.rs/x', '') returning id")
						.param(me).query(Long.class).single();

		db.sql("insert into verification (queue, competitor_id, subject, body, result_submission_id) values ('results', ?,"
				+ " 'Trka', '', ?)").params(me, run).update();

		return run;
	}

	private long race(String name) {
		long event = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
						+ " (?, ?, date '2027-01-02', (select id from place where rank = 1), 'race', false, '', '') returning id")
				.params("prijava-ceka-odluka-" + events.size(), name).query(Long.class).single();

		events.add(event);

		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, ?, false, date '2027-01-02', 'length', 0, 21.10, 0, 0) returning id")
				.params(event, name).query(Long.class).single();
	}

	private String account(String email, String role, Long member) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Ceka', 'Odluku', ?,"
				+ " (select id from role where code = ?), ?)").params(email, role, member).update();
		SecretToken session = SecretToken.fresh();
		Instant now = IN_JUNE;

		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at) values"
						+ " ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(now.minus(Duration.ofDays(1))), Timestamp.from(now),
						Timestamp.from(now.plus(SessionLife.LASTS)))
				.update();

		return session.secret();
	}
}
