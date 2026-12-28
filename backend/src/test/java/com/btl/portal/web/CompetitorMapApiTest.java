package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHERE {@code GET /api/competitors/{memberNumber}/map} PUTS THE RACES OF A MEMBER, AND WHO IS TOLD.
 *
 * <p>The clock stands half an hour into 20 July 2028 in Belgrade, when the machine is still in the 19th. Every
 * member below has a run and a planned race of his own, each in a town nobody else's is in, so an answer read off
 * the wrong member names the wrong town. The towns are chosen so that every column has a second source it could
 * have come from: a town whose namesake stands in another country, a typed town, a typed town with the same name
 * in a country that has no position for it, and a town of the codebook with no position.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, CompetitorMapApiTest.TheClockTheseCasesUse.class})
@Transactional
class CompetitorMapApiTest {

	private static final String OTHER = "000700";

	private static final String OPEN = "000701";

	private static final String HIDDEN = "000702";

	private static final String LAPSED = "000703";

	private static final String READER = "000704";

	private static final String VISITOR = null;

	private static final String NO_MEMBER = "bez-clana";

	private static final String MODERATOR = "moderator";

	private static final String MODERATOR_OF_EVENTS = "moderator-dogadjaja";

	private static final String NOTHING = "{\"places\":[],\"races\":[],\"planned\":[]}";

	private static final long BEOGRAD = 792680;

	private static final long NIS = 787657;

	private static final long KRALJEVO = 789107;

	private static final String TOMORROW = "2028-07-21";

	private final ObjectMapper json = new ObjectMapper();

	private final Map<String, SecretToken> sessions = new HashMap<>();

	private int races;

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@BeforeEach
	void fiveMembersAndWhoReads() {
		for (String number : List.of(OTHER, OPEN, HIDDEN, LAPSED, READER)) {
			member(number);
			account(number, "competitor");
			db.sql("update account set competitor_id = (select id from competitor where member_number = ?) where email = ?")
					.params(number, addressOf(number)).update();
			memberOf(number, number.equals(LAPSED) ? 2027 : 2028);
		}

		db.sql("update competitor set profile_hidden = true where member_number = ?").param(HIDDEN).update();
		account(NO_MEMBER, "competitor");
		account(MODERATOR, "moderator");
		account(MODERATOR_OF_EVENTS, "moderator");
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(addressOf(MODERATOR_OF_EVENTS), EventWriteApi.OVER_THE_EVENTS).update();
	}

	@Test
	void aRaceStandsInTheTownOfItsEventAndTheTownIsWrittenDownOnce() throws Exception {
		long inNis = run(OTHER, inTheCodebook(NIS, "2027-03-03"));
		long second = run(OPEN, inTheCodebook(BEOGRAD, "2027-05-05"));
		long first = run(OPEN, inTheCodebook(KRALJEVO, "2027-04-04"));
		long third = run(OPEN, inTheCodebook(BEOGRAD, "2028-01-01"));

		assertThat(inNis).as("his run is written first and is not among them").isPositive();
		assertThat(text(VISITOR, OPEN)).isEqualTo("{\"places\":["
				+ "{\"id\":789107,\"name\":\"Kraljevo\",\"englishName\":null,\"country\":\"RS\","
				+ "\"latitude\":43.7258,\"longitude\":20.6894},"
				+ "{\"id\":792680,\"name\":\"Beograd\",\"englishName\":null,\"country\":\"RS\","
				+ "\"latitude\":44.8040,\"longitude\":20.4651}],"
				+ "\"races\":[{\"result\":" + first + ",\"place\":789107,\"country\":\"RS\"},"
				+ "{\"result\":" + second + ",\"place\":792680,\"country\":\"RS\"},"
				+ "{\"result\":" + third + ",\"place\":792680,\"country\":\"RS\"}],\"planned\":[]}");
	}

	/** Owner, 27.12.2026: a foreign town goes by two names, and the map on a profile is handed both. */
	@Test
	void aForeignTownIsAnsweredWithTheNameTheEnglishPortalWritesItBy() throws Exception {
		run(OPEN, inTheCodebook(2761369, "2027-05-05"));

		JsonNode town = answer(VISITOR, OPEN).at("/places/0");

		assertThat(town.get("name").asString()).isEqualTo("Beč");
		assertThat(town.get("englishName").asString()).isEqualTo("Vienna");
	}

	@Test
	void aTypedTownStandsWhereItsNameDoesInItsOwnCountry() throws Exception {
		run(OPEN, typed("Kopaonik", "RS", "2027-02-01"));
		run(OPEN, typed("Kopaonik", "SK", "2027-02-02"));
		run(OPEN, typed("Selo bez polozaja", "HU", "2027-02-03"));

		JsonNode answer = answer(VISITOR, OPEN);

		assertThat(answer.get("places")).hasSize(1);
		assertThat(answer.at("/places/0/name").asString()).isEqualTo("Kopaonik");
		assertThat(answer.at("/places/0/country").asString()).isEqualTo("RS");
		assertThat(answer.at("/places/0/englishName").isNull()).isTrue();
		assertThat(answer.at("/places/0/latitude").asString()).isEqualTo("43.286");
		assertThat(answer.at("/places/0/longitude").asString()).isEqualTo("20.8092");
		assertThat(answer.at("/places/0/id").asLong()).as("never the number of a town of the codebook").isNegative();
		assertThat(where(answer, "races")).containsExactly(answer.at("/places/0/id").asLong() + " RS", "null SK", "null HU");
	}

	@Test
	void aTownOfTheCodebookWithNoPositionIsAnsweredByItsCountry() throws Exception {
		db.sql("update place set latitude = null, longitude = null where geonames_id = ?").param(NIS).update();
		run(OPEN, inTheCodebook(NIS, "2027-02-01"));

		assertThat(answer(VISITOR, OPEN).get("places")).isEmpty();
		assertThat(where(answer(VISITOR, OPEN), "races")).containsExactly("null RS");
	}

	@Test
	void aRunOfAnUnscoredRaceIsOnTheMapAndOneStillWaitingIsNot() throws Exception {
		Race unscored = inTheCodebook(NIS, "2027-02-01");
		db.sql("update btl_event set kind = 'unscored' where id = ?").param(unscored.event()).update();
		long his = run(OPEN, unscored);
		waiting(OPEN, inTheCodebook(KRALJEVO, "2027-02-02"));

		assertThat(answer(READER, OPEN).at("/races")).hasSize(1);
		assertThat(answer(READER, OPEN).at("/races/0/result").asLong()).isEqualTo(his);
	}

	@Test
	void anOpenProfileIsForAnybodyAndItsPlannedRacesAreForMembersAndTheAdministration() throws Exception {
		run(OPEN, inTheCodebook(NIS, "2027-02-01"));
		going(OTHER, inTheCodebook(BEOGRAD, TOMORROW));
		Race planned = inTheCodebook(KRALJEVO, TOMORROW);
		going(OPEN, planned);

		for (String reader : new String[]{VISITOR, NO_MEMBER, LAPSED}) {
			assertThat(where(answer(reader, OPEN), "races")).as("%s", reader).containsExactly(NIS + " RS");
			assertThat(answer(reader, OPEN).get("planned")).as("%s", reader).isEmpty();
			assertThat(text(reader, OPEN)).as("the town only a planned race is in, to %s", reader)
					.doesNotContain("Kraljevo");
		}

		for (String reader : List.of(OPEN, READER, MODERATOR)) {
			JsonNode answer = answer(reader, OPEN);

			assertThat(where(answer, "races")).as(reader).containsExactly(NIS + " RS");
			assertThat(where(answer, "planned")).as(reader).containsExactly(KRALJEVO + " RS");
			assertThat(answer.at("/planned/0/race").asLong()).as(reader).isEqualTo(planned.id());
			assertThat(answer.get("places")).as(reader).hasSize(2);
			assertThat(answer.at("/places/1/name").asString()).as(reader).isEqualTo("Kraljevo");
		}
	}

	@Test
	void aHiddenProfileIsForHimselfForMembersAndForTheAdministration() throws Exception {
		run(HIDDEN, inTheCodebook(NIS, "2027-02-01"));
		going(HIDDEN, inTheCodebook(KRALJEVO, TOMORROW));

		for (String reader : new String[]{VISITOR, NO_MEMBER, LAPSED}) {
			assertThat(text(reader, HIDDEN)).as("%s", reader).isEqualTo(NOTHING);
		}

		for (String reader : List.of(HIDDEN, READER, MODERATOR)) {
			assertThat(where(answer(reader, HIDDEN), "races")).as(reader).containsExactly(NIS + " RS");
			assertThat(where(answer(reader, HIDDEN), "planned")).as(reader).containsExactly(KRALJEVO + " RS");
		}
	}

	@Test
	void aMemberWhoseFeeHasLapsedIsShownToNobodyButHimselfAndWithoutTheRunningSeason() throws Exception {
		run(LAPSED, inTheCodebook(NIS, "2027-02-01"));
		run(LAPSED, inTheCodebook(BEOGRAD, "2028-02-01"));
		going(LAPSED, inTheCodebook(KRALJEVO, TOMORROW));

		for (String reader : new String[]{VISITOR, NO_MEMBER, READER, MODERATOR}) {
			assertThat(text(reader, LAPSED)).as("%s", reader).isEqualTo(NOTHING);
		}

		assertThat(where(answer(LAPSED, LAPSED), "races")).containsExactly(NIS + " RS");
		assertThat(answer(LAPSED, LAPSED).get("planned")).isEmpty();
	}

	/** He reads the planned races of others by his role, and his own are still not served to anybody. */
	@Test
	void aModeratorWhoseFeeHasLapsedHasNoPlannedRacesOfHisOwn() throws Exception {
		run(LAPSED, inTheCodebook(NIS, "2027-02-01"));
		going(LAPSED, inTheCodebook(KRALJEVO, TOMORROW));
		assertThat(db.sql("update account set role_id = (select id from role where code = 'moderator') where email = ?")
				.param(addressOf(LAPSED)).update()).isOne();

		assertThat(where(answer(LAPSED, LAPSED), "races")).containsExactly(NIS + " RS");
		assertThat(answer(LAPSED, LAPSED).get("planned")).isEmpty();
	}

	@Test
	void aNumberNobodyHoldsIsAnsweredAsAProfileNobodyMaySee() throws Exception {
		for (String reader : new String[]{VISITOR, READER, MODERATOR}) {
			assertThat(text(reader, "999999")).as("%s", reader).isEqualTo(NOTHING);
		}
	}

	@Test
	void aPlannedRaceLeavesTheDayAfterItIsRunInBelgrade() throws Exception {
		going(OPEN, inTheCodebook(NIS, "2028-07-19"));
		going(OPEN, inTheCodebook(KRALJEVO, "2028-07-20"));
		going(OPEN, inTheCodebook(BEOGRAD, "2028-07-22"));
		going(OPEN, inTheCodebook(NIS, "2028-07-21"));

		assertThat(where(answer(READER, OPEN), "planned"))
				.containsExactly(KRALJEVO + " RS", NIS + " RS", BEOGRAD + " RS");
	}

	@Test
	void aPlannedRaceLeavesWhenHisResultIsIn() throws Exception {
		Race run = inTheCodebook(NIS, "2028-07-20");
		going(OPEN, run);
		going(OTHER, run);
		run(OPEN, run);

		assertThat(answer(READER, OPEN).get("planned")).isEmpty();
		assertThat(where(answer(READER, OTHER), "planned")).as("it is his result and nobody else's")
				.containsExactly(NIS + " RS");
	}

	@Test
	void aResultStillWaitingTakesThePlannedRaceAwayOnlyForWhoeverSeesTheResult() throws Exception {
		Race sent = inTheCodebook(NIS, "2028-07-20");
		going(OPEN, sent);
		waiting(OPEN, sent);

		for (String reader : List.of(OPEN, MODERATOR_OF_EVENTS)) {
			assertThat(answer(reader, OPEN).get("planned")).as(reader).isEmpty();
		}

		for (String reader : List.of(READER, MODERATOR)) {
			assertThat(where(answer(reader, OPEN), "planned")).as(reader).containsExactly(NIS + " RS");
		}
	}

	@Test
	void theAnswerIsKeptByNobodyBecauseItDependsOnWhoReads() throws Exception {
		assertThat(response(VISITOR, OPEN).getHeader("Cache-Control")).contains("no-store");
	}

	private static List<String> where(JsonNode answer, String list) {
		List<String> all = new ArrayList<>();

		for (JsonNode one : answer.get(list)) {
			all.add(one.get("place").asString("null") + " " + one.get("country").asString());
		}

		return all;
	}

	private JsonNode answer(String reader, String number) throws Exception {
		return json.readTree(text(reader, number));
	}

	private String text(String reader, String number) throws Exception {
		return response(reader, number).getContentAsString(StandardCharsets.UTF_8);
	}

	private MockHttpServletResponse response(String reader, String number) throws Exception {
		MockHttpServletRequestBuilder asking = get("/api/competitors/" + number + "/map");

		if (reader != null) {
			asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(reader).secret()));
		}

		MockHttpServletResponse response = http.perform(asking).andReturn().getResponse();

		assertThat(response.getStatus()).isEqualTo(200);

		return response;
	}

	private void member(String number) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, city, country_id, first_season,"
						+ " referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Ime', 'Prezime', 'M', date '1985-05-05',"
						+ " (select id from place where rank = 1), null, null, 2027,"
						+ " ?, null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00')")
				.params(number, "0011223344" + number).update();
	}

	private void memberOf(String number, int season) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values ((select id from competitor where member_number = ?), ?, 'feeExempt',"
						+ " 'Probni Probic', timestamptz '2026-12-01 10:00:00+00')")
				.params(number, season).update();
	}

	private static String addressOf(String who) {
		return who + "@primer.rs";
	}

	private void account(String who, String role) {
		String email = addressOf(who);

		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?,"
				+ " (select id from role where code = ?))").params(email, role).update();
		sessions.put(who, ASessionOfACase.openForAnyDay(db, email));
	}

	private record Race(long id, long event) {
	}

	private Race inTheCodebook(long geonames, String day) {
		return race("(select id from place where geonames_id = " + geonames + "), null, null", day);
	}

	private Race typed(String town, String country, String day) {
		return race("null, '" + town + "', (select id from country where code = '" + country + "')", day);
	}

	private Race race(String where, String day) {
		races++;

		long event = db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link) values (?, ?, cast(? as date), " + where
						+ ", 'race', false, '', '') returning id")
				.params("trka-na-mapi-" + races, "Trka " + races, day).query(Long.class).single();

		return new Race(db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m) values (?, ?, false, cast(? as date), 'length', 0, 10, 0, 0)"
						+ " returning id")
				.params(event, "Trka " + races, day).query(Long.class).single(), event);
	}

	private long run(String number, Race race) {
		return db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points)"
						+ " select (select id from competitor where member_number = ?), id, date, 10, 0, 0, 3000, 10"
						+ " from race where id = ? returning id")
				.params(number, race.id()).query(Long.class).single();
	}

	private void going(String number, Race race) {
		db.sql("insert into attending (race_id, competitor_id)"
						+ " values (?, (select id from competitor where member_number = ?))")
				.params(race.id(), number).update();
	}

	/** A run he sent in for this race and nobody has decided about yet. */
	private void waiting(String number, Race race) {
		db.sql("with sent as (insert into result_submission (competitor_id, race_id, race_date,"
						+ " distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " select (select id from competitor where member_number = ?), id, date, 10, 0, 0, 3600,"
						+ " 'https://primer.rs/rezultati', '' from race where id = ? returning id, competitor_id)"
						+ " insert into verification (queue, competitor_id, subject, body, state, result_submission_id)"
						+ " select 'results', competitor_id, 'Rezultat', '', 'waiting', id from sent")
				.params(number, race.id()).update();
	}

	@TestConfiguration
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		Clock halfAnHourInto20July2028InBelgrade() {
			return Clock.fixed(LocalDateTime.of(2028, 7, 20, 0, 30).atZone(SeasonClock.ZONE).toInstant(), ZoneOffset.UTC);
		}
	}
}
