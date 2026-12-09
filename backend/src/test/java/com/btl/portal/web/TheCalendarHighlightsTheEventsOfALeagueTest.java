package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE CALENDAR HIGHLIGHTS AN EVENT BY ITS OWN CHOICE OR BY A LEAGUE THAT HIGHLIGHTS ITS EVENTS, and serves the
 * two apart (owner, PDL 24.11.2026, „Istakni događaje").
 *
 * <p>„Ukoliko je to štiklirano, svi događaji te lige automatski dobijaju istaknutost u kalendaru. Ako ih izbacim
 * iz lige, istaknutost se gubi." With the two choices he made the same day: „Ručno „Istaknuto: Da” na događaju je
 * zaseban izbor i ostaje kad se događaj izbaci iz lige" and „Polje „Istaknuto” na formi događaja se ne menja:
 * pokazuje samo ručni izbor". So {@code featured} is served as the event's own choice and {@code highlighted} as
 * what the calendar draws, and this file holds the two apart on every axis where they could be one value.
 *
 * <p><b>THE AXES, EACH WITH BOTH STATES, one event per cell</b> ({@code CLAUDE.md}, „ose se prebrajaju"):
 *
 * <ul>
 * <li><b>the league</b>: {@code istaknuta} ticks the box and {@code obicna} does not, both of 2027;
 * <li><b>the event's own choice</b>: „Da" on {@code rucno-samo} and {@code rucno-izbacen}, „Ne" on the rest;
 * <li><b>a race in the league against a race taken out of it</b>: {@code izbacen} and {@code rucno-izbacen} had
 *     their race counted by the highlighting league and taken out, which is what „Ako ih izbacim iz lige" does;
 * <li><b>two races of one event, one of them counted</b>: {@code pola-u-ligi}, counted by its SECOND race, so an
 *     answer that asked only the first race of an event fails;
 * <li><b>two leagues</b>: {@code u-obe} counted by both, {@code samo-obicna} by the plain one alone, which is the
 *     cell an answer asking „any league" instead of „a highlighting league" gets wrong;
 * <li><b>an event with no race at all</b>: {@code bez-trka}, the cell an answer that forgot which event it was
 *     asking about gets wrong.
 * </ul>
 *
 * <p>And none of the highlighted events is the first of the calendar, and the highlighting league is neither the
 * only league nor the first written, so „the first" and „this one" are never the same answer.
 *
 * <p><b>AND ONLY A LEAGUE THAT IS PUBLIC HIGHLIGHTS ANYTHING</b> (owner, 09.12.2026, chosen between the outcomes
 * offered, with the assistant's recommendation): a league of the next season is not public before 21 November
 * (PDL „Liga za narednu godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to 21.11), and its
 * events are highlighted for nobody until then, the administration included. So this file carries a clock it moves;
 * the cases written before that rule read in March 2027, when every league of 2027 is public.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class TheCalendarHighlightsTheEventsOfALeagueTest {

	/** Before every freeze: {@code ASeasonFreezes} tries at start, the reason {@code LeagueWriteApiTest} gives. */
	private static final Instant WHEN_THE_CONTEXT_STARTS = Instant.parse("2027-10-15T10:00:00Z");

	/** Noon in Belgrade on 15 March 2027: 2027 runs, 2028 is the next season and not public. */
	private static final Instant IN_MARCH_2027 = Instant.parse("2027-03-15T11:00:00Z");

	/** 23:59:59 on 20 November 2027 in Belgrade. */
	private static final Instant THE_LAST_SECOND_OF_THE_EVE = Instant.parse("2027-11-20T22:59:59Z");

	/** 00:00 on 21 November 2027 in Belgrade, and still the 20th in UTC. */
	private static final Instant MIDNIGHT_IN_BELGRADE = Instant.parse("2027-11-20T23:00:00Z");

	private static final String THE_SUPERADMIN = "kalendar-superadmin@primer.rs";

	/** A clock the case moves, the shape {@code LeagueWriteApiTest} uses, reporting UTC for the same reason. */
	static final class AClockTheCaseMoves extends Clock {

		private Instant now;

		private AClockTheCaseMoves(Instant now) {
			this.now = now;
		}

		void moveTo(Instant when) {
			this.now = when;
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

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		AClockTheCaseMoves aClockTheCaseMoves() {
			return new AClockTheCaseMoves(WHEN_THE_CONTEXT_STARTS);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	private String superadmin;

	@BeforeEach
	void twoLeaguesAndEightEvents() {
		clock.moveTo(IN_MARCH_2027);
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?,"
				+ " (select id from role where code = 'superadmin'))").param(THE_SUPERADMIN).update();
		superadmin = ASessionOfACase.openForAnyDay(db, THE_SUPERADMIN).secret();

		long plain = league("obicna-2027", false);
		long highlighting = league("istaknuta-2027", true);

		event("bez-trka", "2027-02-01", false);

		long inIt = event("u-ligi", "2027-03-01", false);
		count(highlighting, race(inIt, "2027-03-01"));

		long half = event("pola-u-ligi", "2027-04-01", false);
		race(half, "2027-04-01");
		count(highlighting, race(half, "2027-04-02"));

		long both = event("u-obe", "2027-05-01", false);
		long ofBoth = race(both, "2027-05-01");
		count(plain, ofBoth);
		count(highlighting, ofBoth);

		long plainOnly = event("samo-obicna", "2027-06-01", false);
		count(plain, race(plainOnly, "2027-06-01"));

		long out = event("izbacen", "2027-07-01", false);
		long itsRace = race(out, "2027-07-01");
		count(highlighting, itsRace);
		takenOut(highlighting, itsRace);

		long byHand = event("rucno-samo", "2027-08-01", true);
		race(byHand, "2027-08-01");

		long byHandOut = event("rucno-izbacen", "2027-09-01", true);
		long byHandRace = race(byHandOut, "2027-09-01");
		count(highlighting, byHandRace);
		takenOut(highlighting, byHandRace);
	}

	/**
	 * EVERY CELL, AS {@code featured | highlighted}.
	 *
	 * <p>Read as one map rather than as eight assertions, so that the case cannot pass on the cells it happened to
	 * look at: a calendar drawing highlighted from {@code featured} alone gets {@code u-ligi}, {@code pola-u-ligi}
	 * and {@code u-obe} wrong, one asking any league gets {@code samo-obicna} wrong, one that forgot the event gets
	 * {@code bez-trka} wrong, and one that never let go of a race taken out gets {@code izbacen} wrong.
	 */
	@Test
	void anEventIsHighlightedByItsOwnChoiceOrByAHighlightingLeagueThatCountsOneOfItsRaces() throws Exception {
		assertThat(theCells()).containsExactlyEntriesOf(new TreeMap<>(Map.of(
				"bez-trka", "false | false",
				"u-ligi", "false | true",
				"pola-u-ligi", "false | true",
				"u-obe", "false | true",
				"samo-obicna", "false | false",
				"izbacen", "false | false",
				"rucno-samo", "true | true",
				"rucno-izbacen", "true | true")));
	}

	/**
	 * UNTICKING THE BOX ENDS THE HIGHLIGHT OF EVERY EVENT OF THE LEAGUE, AND LEAVES THE ONE CHOSEN BY HAND.
	 *
	 * <p>Nothing was written onto any event when the box was ticked, so nothing has to be undone when it is
	 * unticked; this is the plan's „bez prepisivanja na događaj" measured from the other side. And the event's own
	 * choice is not a copy of the league's: {@code featured} reads the same before and after.
	 */
	@Test
	void untickingTheBoxEndsTheHighlightOfTheLeaguesEventsAndLeavesTheOnesChosenByHand() throws Exception {
		db.sql("update league set highlights_events = false where slug = 'istaknuta-2027'").update();

		assertThat(theCells()).containsExactlyEntriesOf(new TreeMap<>(Map.of(
				"bez-trka", "false | false",
				"u-ligi", "false | false",
				"pola-u-ligi", "false | false",
				"u-obe", "false | false",
				"samo-obicna", "false | false",
				"izbacen", "false | false",
				"rucno-samo", "true | true",
				"rucno-izbacen", "true | true")));
	}

	/**
	 * AND DELETING THE LEAGUE ENDS IT TOO, by the cascade that takes its {@code league_race} rows: there is no
	 * highlight left behind on an event of a league that is gone.
	 */
	@Test
	void deletingTheLeagueEndsTheHighlightOfItsEvents() throws Exception {
		db.sql("delete from league where slug = 'istaknuta-2027'").update();

		assertThat(theCells()).containsEntry("u-ligi", "false | false")
				.containsEntry("pola-u-ligi", "false | false")
				.containsEntry("u-obe", "false | false")
				.containsEntry("rucno-izbacen", "true | true");
	}

	/**
	 * A LEAGUE OF THE NEXT SEASON HIGHLIGHTS ITS EVENTS FROM 21 NOVEMBER AT MIDNIGHT IN BELGRADE, AND FOR NOBODY BEFORE,
	 * the superadmin included (owner, 09.12.2026, chosen between the outcomes offered, with the assistant's
	 * recommendation). A league of 2027 that highlights stands beside it at every moment and keeps its events
	 * highlighted, so „no league highlights" cannot pass for „the next one does not yet"; the moments are named in UTC,
	 * so a day read in UTC answers the last one with the eve.
	 */
	@Test
	void aLeagueOfTheNextSeasonHighlightsNothingUntilItIsPublic() throws Exception {
		long next = db.sql("insert into league (slug, name, season, rules, prizes, highlights_events)"
						+ " values ('istaknuta-2028', 'Liga 2028', 2028, '', '', true) returning id")
				.query(Long.class).single();
		long itsRace = race(event("sledece-godine", "2028-03-01", false), "2028-03-01");

		db.sql("insert into league_race (league_id, season, race_id) values (?, 2028, ?)")
				.params(next, itsRace).update();

		for (Instant hidden : new Instant[] {IN_MARCH_2027, THE_LAST_SECOND_OF_THE_EVE}) {
			clock.moveTo(hidden);

			assertThat(theCells(null)).as("a visitor at %s", hidden)
					.containsEntry("sledece-godine", "false | false").containsEntry("u-ligi", "false | true");
			assertThat(theCells(superadmin)).as("the superadmin at %s", hidden)
					.containsEntry("sledece-godine", "false | false").containsEntry("u-ligi", "false | true");
		}

		clock.moveTo(MIDNIGHT_IN_BELGRADE);

		assertThat(theCells(null)).as("a visitor at midnight on 21 November in Belgrade")
				.containsEntry("sledece-godine", "false | true").containsEntry("u-ligi", "false | true");
	}

	private Map<String, String> theCells() throws Exception {
		return theCells(null);
	}

	private Map<String, String> theCells(String session) throws Exception {
		MockHttpServletRequestBuilder asking = get("/api/events");

		if (session != null) {
			asking = asking.cookie(new Cookie(SessionCookie.NAME, session));
		}

		JsonNode events = new ObjectMapper().readTree(
				http.perform(asking).andReturn().getResponse().getContentAsString());
		Map<String, String> cells = new TreeMap<>();

		StreamSupport.stream(events.spliterator(), false)
				.forEach(one -> cells.put(one.path("slug").asString(),
						one.path("featured").asBoolean() + " | " + one.path("highlighted").asBoolean()));

		return cells;
	}

	private long league(String slug, boolean highlights) {
		return db.sql("insert into league (slug, name, season, rules, prizes, highlights_events)"
						+ " values (?, ?, 2027, '', '', ?) returning id")
				.params(slug, "Liga " + slug, highlights).query(Long.class).single();
	}

	private long event(String slug, String day, boolean featured) {
		return db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link) values (?, ?, date '" + day + "',"
						+ " (select id from place where rank = 1), null, null, 'race', ?, '', '') returning id")
				.params(slug, "Dogadjaj " + slug, featured).query(Long.class).single();
	}

	private long race(long event, String day) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m) values (?, ?, false, date '" + day
						+ "', 'length', 0, 10.00, 0, 0) returning id")
				.params(event, "Trka " + day).query(Long.class).single();
	}

	private void count(long league, long race) {
		db.sql("insert into league_race (league_id, season, race_id) values (?, 2027, ?)")
				.params(league, race).update();
	}

	private void takenOut(long league, long race) {
		db.sql("delete from league_race where league_id = ? and race_id = ?").params(league, race).update();
	}
}
