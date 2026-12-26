package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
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
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * {@code GET /api/events/{slug}/editions}, ON ONE RACE THAT WAS COPIED, BRANCHED AND CHANGED ITS KIND.
 *
 * <p><b>NOTHING HERE IS WRITTEN IN THE ORDER IT IS ANSWERED IN, and nothing is the only one of its kind.</b> The
 * latest edition is written first, so the order of the keys and the order of the days disagree. Beside the
 * editions stands an event of the SAME NAME that no link ties to them, with a race and a run of its own, so a
 * walk by name, or an answer that is everything there is, differs from the right one.
 *
 * <p><b>The rows are compared with the public lists' own and not with numbers typed here</b>, field for field:
 * the whole promise of this route is that it is those rows and no rule of its own.
 *
 * <p>The clock stands in the season of 2027, because the one run a public list withholds is a run of the season
 * that is running by a member whose fee does not stand.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, EditionsOfAnEventApiTest.TheClockTheseCasesUse.class})
@Transactional
class EditionsOfAnEventApiTest {

	private static final String THE_FIRST = "kros-2019";

	/** Copied from the first, and an unscored race. */
	private static final String THE_MIDDLE = "kros-2021";

	/** Copied from the middle one, in the season that is running. */
	private static final String THIS_YEARS = "kros-2027";

	/** Copied from the FIRST as well, so it and the middle one are two branches; it has not been run yet. */
	private static final String THE_BRANCH = "kros-jesen-2028";

	private static final List<String> EVERY_EDITION = List.of(THE_FIRST, THE_MIDDLE, THIS_YEARS, THE_BRANCH);

	/** Named as the editions are, and tied to none of them. */
	private static final String A_NAMESAKE = "kros-drugi-2020";

	private static final String THE_MEMBER = "000701";

	private static final String THE_LAPSED_MEMBER = "000702";

	private static final String THE_HIDDEN_MEMBER = "000703";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ResultApi results;

	@Autowired
	private CategoryOfASeason categories;

	@Autowired
	private Clock clock;

	@BeforeEach
	void oneRaceRunOverTheYears() {
		/* A walk that does not end is refused by the database and not waited for. */
		db.sql("set local statement_timeout = '20s'").update();

		member(THE_MEMBER, "Ana", false, 2027);
		member(THE_LAPSED_MEMBER, "Bora", false, null);
		member(THE_HIDDEN_MEMBER, "Vera", true, 2027);
		nobodyYet();

		event(THIS_YEARS, "Kros", "2027-05-05", "race");
		event(THE_BRANCH, "Kros jesen", "2028-10-01", "race");
		event(A_NAMESAKE, "Kros", "2020-05-05", "race");
		event(THE_MIDDLE, "Kros", "2021-05-05", "unscored");
		event(THE_FIRST, "Kros stari", "2019-05-05", "race");
		copied(THE_MIDDLE, THE_FIRST);
		copied(THIS_YEARS, THE_MIDDLE);
		copied(THE_BRANCH, THE_FIRST);

		race(THIS_YEARS, "Duga 2027", "2027-05-05", 21.10);
		race(THIS_YEARS, "Kratka 2027", "2027-05-06", 5.00);
		race(THE_BRANCH, "Jesenja 2028", "2028-10-01", 10.00);
		race(A_NAMESAKE, "Tudja 2020", "2020-05-05", 10.00);
		race(THE_MIDDLE, "Srednja 2021", "2021-05-05", 10.00);
		race(THE_FIRST, "Prva 2019", "2019-05-05", 42.20);

		run(THE_HIDDEN_MEMBER, "Duga 2027", "2027-05-05", 6000, "21.50");
		run(THE_MEMBER, "Duga 2027", "2027-05-05", 7000, "15.25");
		run(THE_MEMBER, "Kratka 2027", "2027-05-06", 1500, "11.75");
		run(THE_LAPSED_MEMBER, "Kratka 2027", "2027-05-06", 1600, "10.50");
		run(THE_MEMBER, "Tudja 2020", "2020-05-05", 3100, "12.34");
		run(THE_LAPSED_MEMBER, "Srednja 2021", "2021-05-05", 3200, "0.00");
		run(THE_LAPSED_MEMBER, "Prva 2019", "2019-05-05", 14000, "9.99");
		run(null, "Prva 2019", "2019-05-05", 15000, "8.88");
	}

	@Test
	void everyEditionIsAnsweredOldestFirstAndTheSameFromWhicheverOneIsAsked() throws Exception {
		List<JsonNode> editions = editionsOf(THIS_YEARS);

		assertThat(slugsOf(editions)).isEqualTo(EVERY_EDITION);

		for (String slug : EVERY_EDITION) {
			assertThat(editionsOf(slug)).as("asked from %s", slug).isEqualTo(editions);
		}
	}

	/** Field by field against the calendar's own record, so a field answered otherwise there is a failure here. */
	@Test
	void anEditionSaysOfItselfWhatTheCalendarSaysOfIt() throws Exception {
		List<JsonNode> calendar = answered("/api/events");

		assertThat(editionsOf(THE_MIDDLE)).allSatisfy(edition -> {
			JsonNode there = theOneAt(calendar, edition.path("slug").asString());

			for (String field : List.of("id", "slug", "name", "date", "city", "country", "kind", "copiedFrom")) {
				assertThat(edition.get(field)).as("%s of %s", field, edition.path("slug")).isNotNull()
						.isEqualTo(there.get(field));
			}
		});
		assertThat(theOneAt(calendar, THE_FIRST).path("city").asString())
				.as("the towns are all one, so a town read off another event would not show")
				.isNotEqualTo(theOneAt(calendar, THE_MIDDLE).path("city").asString());
	}

	@Test
	void theRacesOfAnEditionAreThePublicListsOwnAndEachSaysWhetherItIsScored() throws Exception {
		List<JsonNode> everyRace = answered("/api/races");

		for (JsonNode edition : editionsOf(THIS_YEARS)) {
			List<JsonNode> its = each(edition.path("races"));

			assertThat(its).as("%s has no race, so nothing is compared", edition.path("slug")).isNotEmpty();
			assertThat(its).allSatisfy(race -> assertThat(race.path("scored").asBoolean())
					.isEqualTo(!edition.path("slug").asString().equals(THE_MIDDLE)));
			assertThat(its.stream().map(race -> (JsonNode) ((ObjectNode) race.deepCopy()).without("scored"))
					.toList())
					.as("the races of %s", edition.path("slug"))
					.isEqualTo(everyRace.stream()
							.filter(race -> race.path("eventId").equals(edition.path("id"))).toList());
		}
	}

	/**
	 * THE RUNS ARE THE PUBLIC LISTS' OWN, scored and unscored, down to who is named and who is withheld.
	 *
	 * <p>The floor is in the second half: the run of this season by a member whose fee does not stand is on no list
	 * and his older ones are; the member who hides his profile is on the list of the race (PDL, 27.09.2026); and
	 * somebody with no number yet is a run with nobody named. Without those rows the equality would hold for a
	 * route that serves everything in the table.
	 */
	@Test
	void theRunsOfAnEditionAreThePublicListsOwn() throws Exception {
		List<JsonNode> scored = answered("/api/results");
		List<JsonNode> unscored = answered("/api/unscored-results");
		List<JsonNode> editions = editionsOf(THE_FIRST);

		for (JsonNode edition : editions) {
			String slug = edition.path("slug").asString();

			assertThat(each(edition.path("results"))).as("the runs of %s", slug)
					.isEqualTo((slug.equals(THE_MIDDLE) ? unscored : scored).stream()
							.filter(run -> run.path("eventSlug").asString().equals(slug)).toList());
		}

		assertThat(numbersAt(editions, THIS_YEARS)).containsExactly(THE_HIDDEN_MEMBER, THE_MEMBER, THE_MEMBER);
		assertThat(numbersAt(editions, THE_MIDDLE)).containsExactly(THE_LAPSED_MEMBER);
		assertThat(numbersAt(editions, THE_FIRST)).containsExactly(THE_LAPSED_MEMBER, "null");
		assertThat(numbersAt(editions, THE_BRANCH)).isEmpty();
	}

	/**
	 * AND A RUN OF AN UNSCORED RACE COUNTS IN NO SEASON, whoever ran it: this year's edition turned into an unscored
	 * race, whose runners hold the season, so the two flags are false by the race and not for want of a membership.
	 */
	@Test
	void theRunsOfAnUnscoredEditionOfTheRunningSeasonAreTheUnscoredListsOwn() throws Exception {
		assertThat(each(theOneAt(editionsOf(THIS_YEARS), THIS_YEARS).path("results")))
				.allMatch(run -> run.path("inItsSeason").asBoolean() && run.path("inItsStanding").asBoolean());

		db.sql("update btl_event set kind = 'unscored' where slug = ?").param(THIS_YEARS).update();

		List<JsonNode> its = each(theOneAt(editionsOf(THIS_YEARS), THIS_YEARS).path("results"));

		assertThat(its).hasSize(3).isEqualTo(answered("/api/unscored-results").stream()
				.filter(run -> run.path("eventSlug").asString().equals(THIS_YEARS)).toList())
				.noneMatch(run -> run.path("inItsSeason").asBoolean() || run.path("inItsStanding").asBoolean());
	}

	@Test
	void anEventWithNoOtherEditionIsAnsweredAlone() throws Exception {
		assertThat(slugsOf(editionsOf(A_NAMESAKE))).containsExactly(A_NAMESAKE);
	}

	/** The table refuses an event copied from itself and nothing longer than that. */
	@Test
	void linksThatMakeACircleAreWalkedOnce() throws Exception {
		copied(THE_FIRST, THIS_YEARS);

		for (String slug : EVERY_EDITION) {
			assertThat(slugsOf(editionsOf(slug))).as("asked from %s", slug).isEqualTo(EVERY_EDITION);
		}
	}

	/** A weekly event is a chain far longer than a yearly one: sixty two of „BTL sredom" stand on production. */
	@Test
	void aLongChainIsWalkedToBothOfItsEnds() throws Exception {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
				+ " link) select 'sredom-' || n, 'BTL sredom', date '2025-01-01' + 7 * n, null, 'Beograd',"
				+ " (select id from country where code = 'RS'), 'training', false, '', ''"
				+ " from generate_series(1, 70) n").update();
		db.sql("update btl_event later set copied_from = earlier.id from btl_event earlier"
				+ " where later.name = 'BTL sredom' and earlier.name = later.name"
				+ " and earlier.date = later.date - 7").update();

		assertThat(editionsOf("sredom-35")).hasSize(70);
	}

	/**
	 * A TRAINING AND A GATHERING ANSWER NO RACE AND NO RUN, though rows of the days when they were a race are still
	 * under them: the page of such an event draws neither (owner, 23.08.2026).
	 */
	@Test
	void anEditionThatIsATrainingOrAGatheringCarriesNoRacesAndNoRuns() throws Exception {
		db.sql("update btl_event set kind = 'training' where slug = ?").param(THIS_YEARS).update();
		db.sql("update btl_event set kind = 'gathering' where slug = ?").param(THE_FIRST).update();

		List<JsonNode> editions = editionsOf(THE_MIDDLE);

		assertThat(slugsOf(editions)).isEqualTo(EVERY_EDITION);

		for (String slug : List.of(THIS_YEARS, THE_FIRST)) {
			assertThat(each(theOneAt(editions, slug).path("races"))).as("the races of %s", slug).isEmpty();
			assertThat(each(theOneAt(editions, slug).path("results"))).as("the runs of %s", slug).isEmpty();
		}

		assertThat(each(theOneAt(editions, THE_MIDDLE).path("results"))).isNotEmpty();
	}

	@Test
	void anAddressNoEventAnswersAtIsNotFound() throws Exception {
		MockHttpServletResponse answer = http.perform(get("/api/events/nema-ga-2027/editions")).andReturn()
				.getResponse();

		assertThat(answer.getStatus()).isEqualTo(404);
		assertThat(answer.getContentAsString()).isEmpty();
	}

	/** Kept by a browser and by the edge on the terms every other public list is, whatever those are. */
	@Test
	void whatItSaysAboutBeingKeptIsWhatTheListOfResultsSays() throws Exception {
		MockHttpServletResponse here = http.perform(get("/api/events/" + THE_FIRST + "/editions")).andReturn()
				.getResponse();
		MockHttpServletResponse there = http.perform(get("/api/results")).andReturn().getResponse();

		assertThat(here.getHeaderNames()).containsExactlyInAnyOrderElementsOf(there.getHeaderNames())
				.contains("Cache-Control");
		assertThat(here.getHeaders("Cache-Control")).isEqualTo(there.getHeaders("Cache-Control"));
	}

	/** Two editions on one day stand in the order they were entered, which neither their names nor the walk says. */
	@Test
	void twoEditionsOfOneDayAreAnsweredByTheirKeys() throws Exception {
		event("kros-isti-dan-z", "Kros", "2022-05-05", "race");
		event("kros-isti-dan-a", "Kros", "2022-05-05", "race");
		copied("kros-isti-dan-z", A_NAMESAKE);
		copied("kros-isti-dan-a", A_NAMESAKE);

		for (String asked : List.of(A_NAMESAKE, "kros-isti-dan-z", "kros-isti-dan-a")) {
			assertThat(slugsOf(editionsOf(asked))).as("asked from %s", asked)
					.containsExactly(A_NAMESAKE, "kros-isti-dan-z", "kros-isti-dan-a");
		}
	}

	/**
	 * THE RUNS ARE NARROWED WHERE THEY ARE READ. The route sorts them into editions afterwards, so a query that read
	 * the whole league would answer the same: it is asked here what it reads.
	 */
	@Test
	void onlyTheRunsOfTheAskedEventsAreRead() {
		long first = db.sql("select id from btl_event where slug = ?").param(THE_FIRST).query(Long.class).single();

		assertThat(results.resultsAt(List.of(first))).extracting(ResultApi.Result::eventSlug)
				.containsExactly(THE_FIRST, THE_FIRST);
	}

	/** Scored and unscored are two questions of one answer, and who is in which category is read once for it. */
	@Test
	void theCategoriesOfTheLeagueAreReadOnceForAnAnswer() {
		CategoryOfASeason counted = spy(categories);

		new ResultApi(db, clock, counted).resultsAt(List.of());

		verify(counted).everybody();
	}

	private List<JsonNode> editionsOf(String slug) throws Exception {
		return answered("/api/events/" + slug + "/editions");
	}

	/** The answer to somebody who is not signed in, who must be answered at all. */
	private List<JsonNode> answered(String path) throws Exception {
		MockHttpServletResponse answer = http.perform(get(path)).andReturn().getResponse();

		assertThat(answer.getStatus()).as("%s did not answer a visitor", path).isEqualTo(200);

		return each(new ObjectMapper().readTree(answer.getContentAsString(StandardCharsets.UTF_8)));
	}

	private static List<JsonNode> each(JsonNode list) {
		return StreamSupport.stream(list.spliterator(), false).toList();
	}

	private static List<String> slugsOf(List<JsonNode> editions) {
		return editions.stream().map(one -> one.path("slug").asString()).toList();
	}

	private static JsonNode theOneAt(List<JsonNode> among, String slug) {
		return among.stream().filter(one -> one.path("slug").asString().equals(slug)).findFirst().orElseThrow();
	}

	/** Whose runs an edition carries, in its own order, a run of nobody written down as the word „null". */
	private static List<String> numbersAt(List<JsonNode> editions, String slug) {
		return each(theOneAt(editions, slug).path("results")).stream()
				.map(run -> run.path("memberNumber").isNull() ? "null" : run.path("memberNumber").asString())
				.toList();
	}

	private void member(String number, String firstName, boolean hidden, Integer season) {
		competitor(number, firstName, hidden, "0011223344" + number);

		if (season != null) {
			db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
							+ " values ((select id from competitor where member_number = ?), ?, 'feeExempt',"
							+ " 'Probni Probic', timestamptz '2026-09-01 10:00:00+00')")
					.params(number, season).update();
		}
	}

	/** Somebody who has registered and holds no member number yet. */
	private void nobodyYet() {
		competitor(null, "Bezbroja", false, "00112233445566ff");
	}

	private void competitor(String number, String firstName, boolean hidden, String referral) {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id, city,"
						+ " country_id, first_season, referral_code, referred_by, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values (?, ?, 'Prezime', 'F',"
						+ " date '1990-05-05', (select id from place where rank = 1), null, null, 2027, ?, null, '',"
						+ " ?, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')")
				.params(Arrays.asList(number, firstName, referral, hidden)).update();
	}

	private void event(String slug, String name, String day, String kind) {
		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, ?, date '" + day + "', null, ?, (select id from country where code = 'RS'),"
						+ " ?, false, 'Opis', 'https://btl.rs')")
				.params(slug, name, "Mesto " + slug, kind).update();
	}

	private void copied(String slug, String from) {
		db.sql("update btl_event set copied_from = (select id from btl_event where slug = ?) where slug = ?")
				.params(from, slug).update();
	}

	private void race(String slug, String name, String day, double km) {
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values ((select id from btl_event where slug = ?), ?, false, date '" + day
						+ "', 'length', 0, ?, 120, 118)")
				.params(slug, name, km).update();
	}

	/** @param number the member who ran it, or null for the one who holds no number */
	private void run(String number, String race, String day, int seconds, String points) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds,"
						+ " points) values ((select id from competitor where member_number is not distinct from ?),"
						+ " (select id from race where name = ?), date '" + day + "', 10, 120, 118, ?,"
						+ " cast(? as numeric))")
				.params(Arrays.asList(number, race, seconds, points)).update();
	}

	/** A day of the season of 2027, after this year's edition was run and before the branch is. */
	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		Clock inTheSeasonOf2027() {
			return Clock.fixed(Instant.parse("2027-06-15T12:00:00Z"), ZoneOffset.UTC);
		}
	}
}
