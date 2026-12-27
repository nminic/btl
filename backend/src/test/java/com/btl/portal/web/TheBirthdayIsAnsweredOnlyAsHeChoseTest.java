package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.season.SeasonClock;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * A DATE OF BIRTH LEAVES THIS SERVER ONLY AS FAR AS THE MEMBER CHOSE, on the one route that answers
 * it and on no other.
 *
 * <p>PDL, 06.09.2026, confirmed 03.10.2026: „Član sam bira da li se na njegovom profilu vidi ceo
 * datum rođenja, samo godina ili ništa", with „ništa" for everybody who has not chosen, and the
 * published privacy policy says the same in its section 3. A screen that does not draw a date it was
 * sent keeps none of that, so what is measured here is the ANSWER and never a screen.
 *
 * <p><b>Two things decide, and every pair of them is a member here</b>: what he chose (nothing, the
 * year, the whole date) and whether he hides his profile. Beside those six stand a member whose fee
 * has lapsed and one who has never paid, both of whom chose the whole date: neither is on the public
 * list, so nothing of theirs may be anywhere. Everybody was born on a day and in a year nobody else
 * was, so a date read off the wrong row is a different date.
 *
 * <p><b>Every route is asked, and the routes are not a list.</b> They are read off the dispatcher, so
 * a route written tomorrow is asked on the day it is written; a variable this class has no value for
 * fails {@link #everyVariableOfEveryRouteHasAValueHere} rather than being passed by.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class TheBirthdayIsAnsweredOnlyAsHeChoseTest {

	/** One member who is asked about: what he chose, whether he hides, and whether his fee stands. */
	private record Subject(String number, String last, LocalDate born, String chose, boolean hides,
			boolean active) {
	}

	private static final Subject NOTHING = new Subject("000201", "Nistavic", LocalDate.of(1931, 1, 21),
			"none", false, true);

	private static final Subject THE_YEAR = new Subject("000202", "Godinic", LocalDate.of(1932, 2, 22),
			"year", false, true);

	private static final Subject THE_DATE = new Subject("000203", "Datumovic", LocalDate.of(1933, 3, 23),
			"full", false, true);

	private static final Subject HIDES_NOTHING = new Subject("000204", "Tajnic", LocalDate.of(1934, 4, 24),
			"none", true, true);

	private static final Subject HIDES_THE_YEAR = new Subject("000205", "Skrivenic", LocalDate.of(1935, 5, 25),
			"year", true, true);

	private static final Subject HIDES_THE_DATE = new Subject("000206", "Zaklonic", LocalDate.of(1936, 6, 26),
			"full", true, true);

	/** His fee has lapsed: he holds a season that does not count today. */
	private static final Subject LAPSED = new Subject("000207", "Isteklic", LocalDate.of(1937, 7, 27),
			"full", false, false);

	/** Registered, never paid: a record with no number. */
	private static final Subject NEVER_PAID = new Subject(null, "Neplatic", LocalDate.of(1938, 8, 28),
			"full", false, false);

	private static final List<Subject> SUBJECTS = List.of(NOTHING, THE_YEAR, THE_DATE, HIDES_NOTHING,
			HIDES_THE_YEAR, HIDES_THE_DATE, LAPSED, NEVER_PAID);

	/** The two states of hiding, met with every choice: read off the subjects rather than claimed. */
	private static final List<Subject> ON_THE_LIST = SUBJECTS.stream().filter(Subject::active).toList();

	private static final String AN_ACTIVE_MEMBER = "aktivan@primer.rs";

	private static final String NO_MEMBER = "bez-clana@primer.rs";

	private static final String A_MODERATOR = "moderator@primer.rs";

	private static final String THE_SUPERADMIN = "superadmin@primer.rs";

	private static final String THE_LAPSED = "istekao@primer.rs";

	private static final String THE_UNPAID = "nikad@primer.rs";

	private static final String THE_ONE_WHO_HIDES_THE_DATE = "skriven@primer.rs";

	/** Readers who read a hidden profile, and readers who do not, the visitor being {@code null}. */
	private static final List<String> READ_A_HIDDEN_PROFILE = List.of(AN_ACTIVE_MEMBER,
			THE_ONE_WHO_HIDES_THE_DATE, A_MODERATOR, THE_SUPERADMIN);

	private static final List<String> DO_NOT = Arrays.asList(null, NO_MEMBER, THE_UNPAID, THE_LAPSED);

	/**
	 * Readers whom no route owes anybody's date: everybody who is not the administration, which keeps
	 * the register and reads dates on {@code /api/roster} and {@code /api/members/...} by its rights.
	 */
	private static final List<String> OWED_NOBODYS_DATE = Arrays.asList(null, NO_MEMBER, THE_UNPAID,
			THE_LAPSED, AN_ACTIVE_MEMBER, THE_ONE_WHO_HIDES_THE_DATE);

	/** Which subject each reader is, for the routes that answer him his own record. */
	private static final Map<String, Subject> IS_HIMSELF = Map.of(THE_LAPSED, LAPSED, THE_UNPAID, NEVER_PAID,
			THE_ONE_WHO_HIDES_THE_DATE, HIDES_THE_DATE);

	private static final int A_FROZEN_SEASON = 2099;

	private static final String THE_LIST = "/api/competitors";

	private static final String THE_CALENDAR = "/api/my-calendar/";

	private static final String THE_ONE_WHO_SHOWS_THE_DATE = "datum@primer.rs";

	/** Lines of a calendar that name the moment it was made or changed, which is today and nobody's birthday. */
	private static final Pattern A_MOMENT_OF_THE_FILE = Pattern.compile("(?m)^(DTSTAMP|LAST-MODIFIED):.*$");

	private static final Pattern A_VARIABLE = Pattern.compile("\\{([A-Za-z]+)(?::[^}]*)?}");

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private CompetitorCards cards;

	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mappings;

	private final ObjectMapper json = new ObjectMapper();

	private final Map<String, String> sessions = new HashMap<>();

	private int issued;

	/** What stands for {@code address}: the calendars three of these members took, as the portal gave them. */
	private final List<String> calendars = new ArrayList<>();

	@BeforeEach
	void eightMembersWhoseDatesAreAllDifferent() throws Exception {
		long team = db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, first_season,"
				+ " admin_id) values ('tim-rodjenih', 'Tim rodjenih', '', '',"
				+ " (select id from place where rank = 1), null, null, 2027, null) returning id")
				.query(Long.class).single();
		long scored = race("race", "Proba bodovana");
		long unscored = race("unscored", "Proba nebodovana");

		db.sql("insert into season_frozen (season, frozen_at) values (?, now())").param(A_FROZEN_SEASON).update();

		int place = 0;

		for (Subject one : SUBJECTS) {
			long made = member(one);

			db.sql("insert into season_competitor (season, position, competitor_id, who, gender, category,"
							+ " points, races, kilometers, ascent, descent, seconds, category_position)"
							+ " values (?, ?, ?, ?, 'M', 'M55+', 10, 1, 10, 0, 0, 3000, ?)")
					.params(A_FROZEN_SEASON, ++place, made, "Clan " + one.last(), place).update();

			if (one.number() == null) {
				continue;
			}

			if (one.active()) {
				HeldOn.activeAt(db, made, ZonedDateTime.now(SeasonClock.ZONE));
				db.sql("insert into team_membership (competitor_id, team_id, season_from, season_to,"
						+ " left_reason) values (?, ?, 2027, null, null)").params(made, team).update();
			} else {
				HeldOn.season(db, made, SeasonClock.seasonsAMemberIsActiveIn(
						ZonedDateTime.now(SeasonClock.ZONE)).last() + 1, "feeExempt");
			}

			run(made, scored);
			run(made, unscored);
		}

		Subject reader = new Subject("000290", "Citalac", LocalDate.of(1990, 10, 30), "none", false, true);
		HeldOn.activeAt(db, member(reader), ZonedDateTime.now(SeasonClock.ZONE));

		account(AN_ACTIVE_MEMBER, "competitor", reader.last());
		account(NO_MEMBER, "competitor", null);
		account(A_MODERATOR, "moderator", null);
		account(THE_SUPERADMIN, "superadmin", null);
		IS_HIMSELF.forEach((email, himself) -> account(email, "competitor", himself.last()));
		account(THE_ONE_WHO_SHOWS_THE_DATE, "competitor", THE_DATE.last());
		calendars.clear();
		calendars.add(wholeCalendarOf(THE_ONE_WHO_SHOWS_THE_DATE));
		calendars.add(wholeCalendarOf(THE_ONE_WHO_HIDES_THE_DATE));
		/* The lapsed member made his while his fee stood, and it has lapsed since. */
		HeldOn.activeAt(db, idOf(LAPSED), ZonedDateTime.now(SeasonClock.ZONE));
		calendars.add(wholeCalendarOf(THE_LAPSED));
		db.sql("delete from membership where competitor_id = ? and season = ?")
				.params(idOf(LAPSED), HeldOn.theSeasonThatCountsAt(ZonedDateTime.now(SeasonClock.ZONE))).update();

		/* The race they ran has a course, so that the file of it is a route that answers. */
		db.sql("insert into course (race_id, file_name, original, for_a_watch, added_at, length_m, apart_m, line_lat,"
				+ " line_lon, line_along) values (?, 'a.gpx', '\\x01', '\\x01', now(), 2000, 0, '{4630000,4631000}',"
				+ " '{1860000,1862000}', '{0,2000}')").param(scored).update();

		for (Subject one : List.of(THE_DATE, HIDES_THE_DATE, LAPSED)) {
			db.sql("insert into attending (competitor_id, race_id) values (?, ?)").params(idOf(one), scored).update();
		}
	}

	private long idOf(Subject one) {
		return db.sql("select id from competitor where last_name = ?").param(one.last()).query(Long.class).single();
	}

	/** Made through the route a member makes it through, so what is asked for below is a calendar that opens. */
	private String wholeCalendarOf(String email) throws Exception {
		MockHttpServletResponse made = http.perform(put("/api/me/calendar").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, sessions.get(email)))
						.contentType(MediaType.APPLICATION_JSON).content("{\"contents\":\"whole\"}"))
				.andReturn().getResponse();

		assertThat(made.getStatus()).isEqualTo(200);

		String address = json.readTree(made.getContentAsString()).path("address").asString();

		/* THE WHOLE LAST PART, `.ics` included, because that is what the route takes for its variable. */
		return address.substring(address.indexOf(THE_CALENDAR) + THE_CALENDAR.length());
	}

	/**
	 * THE SETTING HOLDS EVERY PAIR OF THE TWO THINGS THAT DECIDE, and no two dates share a year or a
	 * day of the year, which is what lets every case below tell whose date it is looking at.
	 */
	@Test
	void everyChoiceIsMadeByAMemberWhoHidesAndByOneWhoDoesNot() {
		assertThat(ON_THE_LIST.stream().map(one -> one.chose() + " " + one.hides()))
				.containsExactlyInAnyOrder("none false", "year false", "full false", "none true", "year true",
						"full true");
		assertThat(SUBJECTS.stream().map(one -> one.born().getYear())).doesNotHaveDuplicates();
		assertThat(SUBJECTS.stream().map(one -> one.born().getDayOfYear())).doesNotHaveDuplicates();
		assertThat(db.sql("select count(*) from competitor c where c.last_name in ('Isteklic', 'Neplatic')"
				+ " and " + AMemberIsActive.of("c.id", ZonedDateTime.now(SeasonClock.ZONE)))
				.query(Integer.class).single())
				.as("the member whose fee has lapsed or the one who never paid is active").isZero();
	}

	/**
	 * THE LIST ANSWERS EACH MEMBER'S BIRTHDAY AS HE CHOSE, to each kind of reader, and the date is
	 * nowhere else in the record.
	 *
	 * <p>First what MUST arrive, so that an answer that says nothing at all cannot pass: the year and
	 * the whole date of the two who show them, to a visitor. Then the null of everybody else, asked as a
	 * key that is there and says nothing.
	 */
	@Test
	void theListAnswersTheBirthdayHeChoseAndTheReaderMayRead() throws Exception {
		assertThat(birthdays(null)).containsEntry(THE_YEAR.number(), "1932")
				.containsEntry(THE_DATE.number(), "1933-03-23");

		for (String email : Stream.concat(READ_A_HIDDEN_PROFILE.stream(), DO_NOT.stream()).toList()) {
			Map<String, String> expected = new HashMap<>();

			for (Subject one : ON_THE_LIST) {
				boolean read = !one.hides() || email != null && READ_A_HIDDEN_PROFILE.contains(email);

				expected.put(one.number(), !read || "none".equals(one.chose()) ? null
						: "year".equals(one.chose()) ? String.valueOf(one.born().getYear())
								: one.born().toString());
			}

			expected.put("000290", null);

			assertThat(birthdays(email)).as("what %s is answered of everybody's birthday", who(email))
					.isEqualTo(expected);
		}
	}

	/** The choice is one row's own: moved on one member, it moves his answer and nobody else's. */
	@Test
	void theDayHeTakesItBackItIsGoneAndNobodyElsesMoves() throws Exception {
		Map<String, String> before = birthdays(null);

		db.sql("update competitor set birthday_shown = 'none' where member_number = ?")
				.param(THE_DATE.number()).update();

		before.put(THE_DATE.number(), null);

		assertThat(birthdays(null)).isEqualTo(before);
	}

	/**
	 * AND NO ROUTE BESIDE IT ANSWERS ANYBODY'S DATE OR YEAR, whatever he chose: the choice is about his
	 * profile „i ni za šta više" (PDL, 06.09.2026), and {@code birthday} on the list is what the profile
	 * reads. Asked as text, of every route that answers a GET, by every reader who is not the
	 * administration. The one date let through is a reader's own, on the routes about himself.
	 */
	@Test
	void noOtherRouteAnswersAnybodysDateOfBirthOrItsYear() throws Exception {
		Set<String> spokeOfThem = new TreeSet<>();

		for (String email : OWED_NOBODYS_DATE) {
			for (String route : routes()) {
				for (String path : addresses(route)) {
					String said = said(email, path);

					if (route.equals(THE_LIST)) {
						said = withoutTheBirthdays(said);
					}

					if (email == null && said.contains(THE_DATE.last())) {
						spokeOfThem.add(route);
					}

					for (Subject one : SUBJECTS) {
						if (email != null && route.startsWith("/api/me") && one.equals(IS_HIMSELF.get(email))) {
							continue;
						}

						assertThat(datesIn(said, one.born()))
								.as("%s asked %s and was answered when %s was born", who(email), path, one.last())
								.isEmpty();
					}
				}
			}
		}

		assertThat(spokeOfThem)
				.as("the routes that name these members to a visitor were not asked about them, so what is"
						+ " missing from their answers is the member and not his date")
				.contains(THE_LIST, "/api/results", "/api/unscored-results", "/api/frozen-tables/{season}",
						CompetitorPreviewApi.ASKED_AT);
		/* A calendar names no member, so what shows it was asked about is that it opens and has the event in it; the
		   last of them is the lapsed member's, which is empty. */
		for (String calendar : calendars.subList(0, calendars.size() - 1)) {
			assertThat(said(null, THE_CALENDAR + calendar)).contains("BEGIN:VEVENT", "Proba bodovana");
		}

		/* The teams name to a visitor only who hides his profile, and by his number. */
		assertThat(said(null, "/api/teams")).contains(HIDES_THE_DATE.number());
	}

	/**
	 * A CALENDAR IN A PHONE SAYS NOBODY'S BIRTHDAY, whichever he chose to have in it and whether his fee stands: not
	 * the date in any spelling, and not the day of the year as a day of the calendar, with any year before it.
	 */
	@Test
	void noCalendarSaysAnybodysBirthdayInEitherChoice() throws Exception {
		for (String contents : List.of("mine", "whole")) {
			db.sql("update calendar_address set contents = ?").param(contents).update();

			for (String calendar : calendars) {
				boolean lapsed = calendar.equals(calendars.getLast());
				String said = said(null, THE_CALENDAR + calendar);

				assertThat(said).as("the calendar of %s", contents).contains("BEGIN:VCALENDAR");
				assertThat(said.contains("Proba bodovana"))
						.as("%s: a calendar whose fee stands has the race in it, a lapsed one is empty", contents)
						.isEqualTo(!lapsed);

				String read = A_MOMENT_OF_THE_FILE.matcher(said.replace("\r\n ", "")).replaceAll("");

				for (Subject one : SUBJECTS) {
					assertThat(datesIn(read, one.born())).as("%s: when %s was born", contents, one.last()).isEmpty();
					assertThat(read).as("%s: the day %s has his birthday, in any year", contents, one.last())
							.doesNotContainPattern("(?<![0-9])[0-9]{4}"
									+ one.born().format(DateTimeFormatter.ofPattern("MMdd")) + "(?![0-9])");
				}
			}
		}
	}

	/** The picture a profile is shared with is drawn from the list, and it does not draw the birthday. */
	@Test
	void theCardAProfileIsSharedWithDoesNotSayIt() {
		for (WhatACardSays language : List.of(WhatACardSays.SERBIAN, WhatACardSays.ENGLISH)) {
			String face = cards.faceShown(THE_DATE.number(), language).orElseThrow().toString();

			assertThat(face).contains(THE_DATE.last());
			assertThat(datesIn(face, THE_DATE.born())).isEmpty();
		}
	}

	/** The floor under the walk above: a route with a variable nobody filled is a route not asked. */
	@Test
	void everyVariableOfEveryRouteHasAValueHere() throws Exception {
		assertThat(routes()).contains(THE_LIST, "/api/me").contains(ApiSecurity.READ_BY_ANYBODY.toArray(new String[0]))
				.contains(ApiSecurity.READ_BY_ANYBODY_UNDER_A_NAME.toArray(new String[0]));
		assertThat(routes().stream().flatMap(route -> A_VARIABLE.matcher(route).results())
				.map(found -> found.group(1)).distinct().filter(name -> !values().containsKey(name)))
				.as("a route has a variable this class cannot fill, so it was not asked for a date")
				.isEmpty();

		List<Integer> answered = new ArrayList<>();

		for (String path : addresses(CoursesOfAnEventApi.FOR_A_WATCH_AT)) {
			answered.add(http.perform(request(HttpMethod.GET, path)).andReturn().getResponse().getStatus());
		}

		assertThat(answered).as("no address of the file of a course answers, so it was asked for nothing").contains(200);
	}

	/** And the reading of a text is measured itself: each spelling is found, and a longer number is not. */
	@Test
	void theReadingFindsEverySpellingOfADateAndNotTheYearInsideAnotherNumber() {
		LocalDate born = LocalDate.of(1933, 3, 23);

		for (String spelling : List.of("\"1933-03-23\"", "23/03/1933", "23.3.1933.", ":1933,", "a1933b",
				"DTSTART;VALUE=DATE:19330323")) {
			assertThat(datesIn(spelling, born)).as(spelling).isNotEmpty();
		}

		assertThat(datesIn("219331 1934-03-23 19330", born)).isEmpty();
	}

	private Set<String> routes() {
		Set<String> found = new TreeSet<>();

		mappings.getHandlerMethods().keySet().stream()
				.filter(one -> one.getMethodsCondition().getMethods().contains(RequestMethod.GET))
				.flatMap(one -> one.getPatternValues().stream())
				.filter(path -> path.startsWith("/api/"))
				.forEach(found::add);

		return found;
	}

	/** What stands for each variable: every subject where it names a member, and one value where it does not. */
	private Map<String, List<String>> values() {
		List<String> numbers = SUBJECTS.stream().map(Subject::number).filter(one -> one != null).toList();
		Map<String, List<String>> values = new HashMap<>();

		values.put("memberNumber", numbers);
		values.put("page", numbers.stream().map(one -> one + "-sr").toList());
		values.put("card", numbers.stream().map(one -> one + "-sr1-0000000000000000").toList());
		values.put("competitorId", db.sql("select id::text from competitor order by id")
				.query(String.class).list());
		values.put("id", db.sql("select id::text from team where slug = 'tim-rodjenih'")
				.query(String.class).list());
		values.put("season", List.of(String.valueOf(A_FROZEN_SEASON)));
		/* A page, and the events the members here have run, whose editions name those who ran. */
		values.put("slug", List.of("pravilnik", "rodjeni-race", "rodjeni-unscored"));
		values.put("number", List.of("1"));
		values.put("raceId", db.sql("select race_id::text from course").query(String.class).list());
		values.put("key", List.of("1"));
		values.put("name", List.of("73".repeat(32)));
		values.put("digest", List.of("73".repeat(32)));
		values.put("circle", List.of("0-0-1"));
		values.put("address", calendars);
		values.put("format", List.of("feed"));
		values.put("language", List.of("sr"));

		return values;
	}

	private List<String> addresses(String route) {
		List<String> made = List.of(route);
		Matcher variable = A_VARIABLE.matcher(route);

		while (variable.find()) {
			List<String> filled = new ArrayList<>();

			for (String one : made) {
				for (String value : values().get(variable.group(1))) {
					filled.add(one.replace(variable.group(), value));
				}
			}

			made = filled;
		}

		/* AND EACH WITH THE PARAMETERS A SCREEN SENDS, which choose what a route says and so what it could let out
		   (finding N1 of the review of PR 1014, 26.12.2026). A route that reads neither answers as without them. */
		List<String> asked = new ArrayList<>();

		for (String one : made) {
			for (String also : List.of("", "?lang=sr", "?lang=en", "?season=2026", "?season=2027",
					"?season=" + A_FROZEN_SEASON)) {
				asked.add(one + also);
			}
		}

		return asked;
	}

	private String said(String email, String path) throws Exception {
		MockHttpServletRequestBuilder asks = request(HttpMethod.GET, path);
		MockHttpServletResponse answered = http.perform(email == null ? asks
				: asks.cookie(new Cookie(SessionCookie.NAME, sessions.get(email)))).andReturn().getResponse();

		assertThat(answered.getStatus()).as("%s asked %s", who(email), path).isLessThan(500);

		return answered.getContentAsString(StandardCharsets.UTF_8);
	}

	private Map<String, String> birthdays(String email) throws Exception {
		Map<String, String> found = new HashMap<>();

		for (JsonNode one : json.readTree(said(email, THE_LIST))) {
			assertThat(one.has("birthday"))
					.as("the record of %s has no such key, which is a fact withheld in another shape",
							one.path("memberNumber")).isTrue();
			found.put(one.path("memberNumber").asString(),
					one.path("birthday").isNull() ? null : one.path("birthday").asString());
		}

		return found;
	}

	private String withoutTheBirthdays(String list) {
		JsonNode read = json.readTree(list);

		for (JsonNode one : read) {
			((ObjectNode) one).remove("birthday");
		}

		return read.toString();
	}

	/** Every spelling of this date found in the text, the year alone included. */
	private static List<String> datesIn(String text, LocalDate born) {
		List<String> spellings = Stream.of("yyyy-MM-dd", "yyyyMMdd", "dd/MM/yyyy", "d.M.yyyy", "dd.MM.yyyy", "yyyy")
				.map(shape -> born.format(DateTimeFormatter.ofPattern(shape))).toList();

		return spellings.stream()
				.filter(one -> Pattern.compile("(?<![0-9])" + Pattern.quote(one) + "(?![0-9])").matcher(text).find())
				.toList();
	}

	private static String who(String email) {
		return email == null ? "a visitor" : email;
	}

	private long member(Subject one) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Clan', ?, 'M', ?, (select id from place where rank = 1), 2027, ?,"
						+ " 'Trcim.', ?, ?, 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.params(one.number(), one.last(), one.born(), String.format("%016x", ++issued), one.hides(),
						one.chose())
				.query(Long.class).single();
	}

	private long race(String kind, String name) {
		long event = db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind,"
						+ " featured, description, link) values (?, ?, date '2027-03-14', null, 'Grad',"
						+ " (select id from country where code = 'RS'), ?, false, '', '') returning id")
				.params("rodjeni-" + kind, name, kind).query(Long.class).single();

		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km,"
						+ " ascent_m, descent_m) values (?, ?, false, date '2027-03-14', 'length', 0, 10, 0, 0)"
						+ " returning id").params(event, name).query(Long.class).single();
	}

	private void run(long member, long race) {
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m,"
						+ " seconds, points) select ?, id, date, 10, 0, 0, 3600, 0 from race where id = ?")
				.params(member, race).update();
	}

	private void account(String email, String role, String last) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Probni',"
						+ " 'Probic', ?, (select id from role where code = ?),"
						+ " (select id from competitor where last_name = ?))")
				.params(email, role, last).update();
		sessions.put(email, ASessionOfACase.openForAnyDay(db, email).secret());
	}
}
