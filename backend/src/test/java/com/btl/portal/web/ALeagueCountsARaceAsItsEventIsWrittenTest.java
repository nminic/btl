package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.event.WhatAnEventCarries;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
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

import javax.sql.DataSource;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A LEAGUE TAKES A RACE WHILE THE EVENT OF THAT RACE IS BEING DELETED OR CHANGED (review of PR 998: the row met a race
 * that was gone, {@code league_race_race_fk}, and the administrator a 500).
 *
 * <p><b>The axes, each with both states:</b> the race named by itself and by its event; the other writer first and the
 * league first; the event deleted whole, one of its two races deleted, the race moved into another season, the event
 * made an unscored one; the league itself deleted, or moved into another season. And an event that is a copy of another one, whose deletion holds
 * both.
 *
 * <p>The other writer that comes first is a transaction of the case's own ({@link AHeldTransaction}), which holds what
 * the real route holds and commits when the case says. Where the league comes first both are the real routes.
 *
 * <p>Not {@code @Transactional}: the rows are real commits, taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ALeagueCountsARaceAsItsEventIsWrittenTest {

	private static final String THE_MODERATOR = "liga-i-brisanje-moderator@primer.rs";

	private static final String THE_NEW_ADDRESS = "liga-i-brisanje-nova-adresa";

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		Clock aClockInMay2027() {
			return Clock.fixed(Instant.parse("2027-05-15T10:00:00Z"), ZoneOffset.UTC);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@Autowired
	private DataSource pool;

	private long league;

	private long original;

	/** A copy of {@link #original}, and the event every case is about. It has two races. */
	private long event;

	private long marathon;

	private long half;

	private String cookie;

	@BeforeEach
	void aLeagueAndAnEventWithTwoRacesThatIsACopyOfAnother() {
		league = db.sql("insert into league (slug, name, season, rules, prizes) values ('liga-i-brisanje-2027',"
				+ " 'Liga i brisanje', 2027, '', '') returning id").query(Long.class).single();
		original = event("liga-i-brisanje-original-2027", null);
		event = event("liga-i-brisanje-kopija-2027", original);
		marathon = race("Maraton", "42.2");
		half = race("Polumaraton", "21.1");

		db.sql("insert into account (first_name, last_name, email, role_id) values ('Mod', 'Eratorka', ?,"
				+ " (select id from role where code = 'moderator'))").param(THE_MODERATOR).update();

		for (String right : List.of("entity:events", "entity:leagues")) {
			db.sql("insert into account_admin_right (account_id, right_code)"
					+ " values ((select id from account where email = ?), ?)").params(THE_MODERATOR, right).update();
		}

		cookie = ASessionOfACase.openFor(db, THE_MODERATOR, clock.instant()).secret();
	}

	private long event(String slug, Long copiedFrom) {
		return db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured,"
						+ " description, link, copied_from) values (?, ?, date '2027-06-09',"
						+ " (select id from place where rank = 1), null, null, 'race', false, '', '', ?) returning id")
				.params(slug, slug, copiedFrom).query(Long.class).single();
	}

	private long race(String name, String km) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, ?, false, date '2027-06-09', 'length', 0, cast(? as numeric), 0, 0)"
						+ " returning id")
				.params(event, name, km).query(Long.class).single();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from league where id = ?").param(league).update();
		db.sql("delete from race where event_id = ?").param(event).update();
		db.sql("delete from btl_event where id = ?").param(event).update();
		db.sql("delete from btl_event where id = ?").param(original).update();
		db.sql("delete from account_session where account_id = (select id from account where email = ?)")
				.param(THE_MODERATOR).update();
		db.sql("delete from account_admin_right where account_id = (select id from account where email = ?)")
				.param(THE_MODERATOR).update();
		db.sql("delete from account where email = ?").param(THE_MODERATOR).update();
	}

	/** What a request came to; what it threw is the 500 a real server answers, with the database's own sentence. */
	private String answered(MockHttpServletRequestBuilder asked) {
		try {
			MockHttpServletResponse answer = http.perform(asked.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
					.contentType(MediaType.APPLICATION_JSON)).andReturn().getResponse();

			return (answer.getStatus() + " " + answer.getContentAsString()).strip();
		} catch (Exception thrown) {
			return "500 " + thrown;
		}
	}

	private String counting(boolean oneRace) {
		return answered(post("/api/leagues/" + league + "/races")
				.content(oneRace ? "{\"raceId\": " + marathon + "}" : "{\"eventId\": " + event + "}"));
	}

	private List<Long> counted() {
		return db.sql("select race_id from league_race where league_id = ? order by race_id").param(league)
				.query(Long.class).list();
	}

	/** The other writer first and uncommitted, the league stopped behind it, and then the commit. */
	private String countingBehind(boolean oneRace, Consumer<JdbcClient> theOtherWriter) throws Exception {
		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction other = new AHeldTransaction(pool)) {
			theOtherWriter.accept(other.db());

			List<Future<String>> sent = List.of(requests.submit(() -> counting(oneRace)));

			other.untilBehind(1, sent);
			other.commit();

			return sent.get(0).get(30, TimeUnit.SECONDS);
		} finally {
			requests.shutdownNow();
		}
	}

	private void holdingTheEvent(JdbcClient by) {
		by.sql("select id from btl_event where id = ? or copied_from = ? order by id for no key update")
				.params(event, event).query(Long.class).list();
	}

	@ParameterizedTest
	@CsvSource({"true, theRaceIsNotKnown", "false, theEventIsNotKnown"})
	void anEventDeletedFirstLeavesTheLeagueNothingToTake(boolean oneRace, String reason) throws Exception {
		String answer = countingBehind(oneRace, by -> {
			holdingTheEvent(by);
			by.sql("delete from race where event_id = ?").param(event).update();
			by.sql("delete from btl_event where id = ?").param(event).update();
		});

		assertThat(answer).isEqualTo("400 {\"reason\":\"" + reason + "\"}");
		assertThat(counted()).isEmpty();
	}

	/** One of the two races goes and the event stays: the race by itself is gone, the event is the race that is left. */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void aRaceDeletedFirstIsGoneAndTheOtherRaceOfItsEventIsNot(boolean oneRace) throws Exception {
		String answer = countingBehind(oneRace, by -> {
			holdingTheEvent(by);
			by.sql("delete from race where id = ?").param(marathon).update();
		});

		assertThat(answer).isEqualTo(oneRace ? "400 {\"reason\":\"theRaceIsNotKnown\"}" : "204");
		assertThat(counted()).isEqualTo(oneRace ? List.of() : List.of(half));
	}

	/** One of the two races is on the other side of the new year when the league is let go. */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void aRaceMovedFirstIntoAnotherSeasonIsNotOfTheLeagues(boolean oneRace) throws Exception {
		String answer = countingBehind(oneRace, by -> {
			holdingTheEvent(by);
			by.sql("update race set date = date '2028-06-09' where id = ?").param(marathon).update();
		});

		assertThat(answer).isEqualTo("409 {\"reason\":\"theRaceIsNotOfTheLeaguesSeason\"}");
		assertThat(counted()).isEmpty();
	}

	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void anEventMadeUnscoredFirstIsNotInALeague(boolean oneRace) throws Exception {
		String answer = countingBehind(oneRace, by -> {
			holdingTheEvent(by);
			by.sql("update btl_event set kind = ? where id = ?").params(WhatAnEventCarries.AN_UNSCORED_RACE, event).update();
		});

		assertThat(answer).startsWith("400").contains(LeagueWriteApi.AN_UNSCORED_RACE_IS_NOT_IN_A_LEAGUE);
		assertThat(counted()).isEmpty();
	}

	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void aLeagueDeletedFirstIsNotThere(boolean oneRace) throws Exception {
		assertThat(countingBehind(oneRace, by -> by.sql("delete from league where id = ?").param(league).update()))
				.isEqualTo("404");
	}

	/**
	 * THE LEAGUE FIRST, AND THE DELETION OF THE EVENT OR OF ITS ORIGINAL WAITS FOR IT AND TAKES THE RACE OUT AGAIN. The
	 * league is stopped at the very row it writes, by the same pair written and taken back beside it, so what it holds
	 * by then is all it ever holds.
	 */
	@ParameterizedTest
	@CsvSource({"true, false", "false, false", "true, true", "false, true"})
	void aLeagueThatCameFirstIsWaitedFor(boolean oneRace, boolean theOriginalIsDeleted) throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(2);
		List<Future<String>> sent = new ArrayList<>();

		try (AHeldTransaction samePair = new AHeldTransaction(pool)) {
			samePair.db().sql("insert into league_race (league_id, season, race_id) values (?, 2027, ?)")
					.params(league, marathon).update();

			sent.add(requests.submit(() -> counting(oneRace)));
			samePair.untilBehind(1, sent);
			sent.add(requests.submit(() -> answered(delete("/api/events/" + (theOriginalIsDeleted ? original : event)))));
			samePair.untilBehind(2, sent);
		}

		try {
			assertThat(sent.get(0).get(30, TimeUnit.SECONDS)).isEqualTo("204");
			assertThat(sent.get(1).get(30, TimeUnit.SECONDS)).isEqualTo("204");
		} finally {
			requests.shutdownNow();
		}

		List<Long> stillThere = theOriginalIsDeleted ? oneRace ? List.of(marathon) : List.of(marathon, half) : List.of();

		assertThat(counted()).isEqualTo(stillThere);
	}

	private String movingTheLeagueInto(int season) {
		return answered(put("/api/leagues/" + league).content("{\"slug\": \"" + THE_NEW_ADDRESS
				+ "\", \"name\": \"Liga i brisanje\", \"season\": " + season + ", \"rules\": \"\", \"prizes\": \"\"}"));
	}

	private String theLeagueStandsAs() {
		return db.sql("select season || ' ' || slug from league where id = ?").param(league).query(String.class).single();
	}

	/**
	 * THE RACE FIRST, AND THE LEAGUE IS THEN MOVED INTO ANOTHER SEASON (review of PR 1003, S1: a 500). The league that
	 * takes the race waits for the event of it, and the change waits for the league, so it counts the race that by then
	 * stands in it.
	 */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void aSeasonDoesNotMoveUnderTheRaceThatCameFirst(boolean oneRace) throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(2);

		try (AHeldTransaction other = new AHeldTransaction(pool)) {
			List<Future<String>> sent = new ArrayList<>();

			holdingTheEvent(other.db());
			sent.add(requests.submit(() -> counting(oneRace)));
			other.untilBehind(1, sent);
			sent.add(requests.submit(() -> movingTheLeagueInto(2028)));
			other.untilBehind(2, sent);
			other.commit();

			assertThat(sent.get(0).get(30, TimeUnit.SECONDS)).isEqualTo("204");
			assertThat(sent.get(1).get(30, TimeUnit.SECONDS))
					.isEqualTo("409 {\"reason\":\"theSeasonCannotMoveWhileRacesCount\"}");
		} finally {
			requests.shutdownNow();
		}

		assertThat(theLeagueStandsAs()).isEqualTo("2027 liga-i-brisanje-2027");
		assertThat(counted()).isEqualTo(oneRace ? List.of(marathon) : List.of(marathon, half));
	}

	/**
	 * THE SEASON FIRST, AND THE RACE OF THE OLD ONE IS THEN NOT OF THE LEAGUE'S. The change is stopped at its write, by
	 * another league that is being given the same address and then is not.
	 */
	@ParameterizedTest
	@ValueSource(booleans = {true, false})
	void aRaceIsNotOfTheSeasonThatCameFirst(boolean oneRace) throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(2);
		List<Future<String>> sent = new ArrayList<>();

		try (AHeldTransaction sameAddress = new AHeldTransaction(pool)) {
			sameAddress.db().sql("insert into league (slug, name, season, rules, prizes) values (?, 'Druga', 2027, '', '')")
					.param(THE_NEW_ADDRESS).update();

			sent.add(requests.submit(() -> movingTheLeagueInto(2028)));
			sameAddress.untilBehind(1, sent);
			sent.add(requests.submit(() -> counting(oneRace)));
			sameAddress.untilBehind(2, sent);
		}

		try {
			assertThat(sent.get(0).get(30, TimeUnit.SECONDS)).startsWith("200");
			assertThat(sent.get(1).get(30, TimeUnit.SECONDS))
					.isEqualTo("409 {\"reason\":\"theRaceIsNotOfTheLeaguesSeason\"}");
		} finally {
			requests.shutdownNow();
		}

		assertThat(theLeagueStandsAs()).isEqualTo("2028 " + THE_NEW_ADDRESS);
		assertThat(counted()).isEmpty();
	}

	/** Deleted first, the league is not there to be changed, and nobody is told that its address is taken. */
	@Test
	void aLeagueDeletedFirstIsNotThereToBeChanged() throws Exception {
		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction other = new AHeldTransaction(pool)) {
			other.db().sql("delete from league where id = ?").param(league).update();

			List<Future<String>> sent = List.of(requests.submit(() -> movingTheLeagueInto(2027)));

			other.untilBehind(1, sent);
			other.commit();

			assertThat(sent.get(0).get(30, TimeUnit.SECONDS)).isEqualTo("404");
		} finally {
			requests.shutdownNow();
		}
	}

	/** Two administrators of one league at once: it is not held against the other. */
	@Test
	void twoRacesAreCountedInOneLeagueAtOnce() throws Exception {
		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction other = new AHeldTransaction(pool)) {
			other.db().sql("select id from league where id = ? for key share").param(league).query(Long.class).single();

			assertThat(requests.submit(() -> counting(true))).succeedsWithin(Duration.ofSeconds(15)).isEqualTo("204");
		} finally {
			requests.shutdownNow();
		}

		assertThat(counted()).containsExactly(marathon);
	}
}
