package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * The leagues, against a real database and against the file the portal serves.
 *
 * <p><b>AND WHICH OF THEM A READER IS SERVED, WHICH IS A QUESTION OF THE MOMENT AND OF WHO ASKS</b> (PDL: „Liga za
 * narednu godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to 21.11 on 10.11.2026, and „do
 * tog datuma ligu za narednu godinu vidi samo Administrator"). So this file carries a clock it moves: every case
 * written before that rule reads at {@link #WHEN_ALL_THREE_ARE_PUBLIC}, where the three leagues of the fixture are
 * all public and a visitor reads all three, and the cases about the rule move it themselves. The context starts
 * before every freeze, for the reason {@code LeagueWriteApiTest} gives: {@code ASeasonFreezes} tries at start.
 */
@SpringBootTest(properties = "btl.superadmin.email=" + LeagueApiTest.NAMED_BY_AN_ADDRESS)
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
class LeagueApiTest {

	/** An account whose row is a plain competitor's and that the server's settings name the superadmin. */
	static final String NAMED_BY_AN_ADDRESS = "lige-imenovani@primer.rs";

	/** Before every freeze, see the head of this class. */
	private static final Instant WHEN_THE_CONTEXT_STARTS = Instant.parse("2027-10-15T10:00:00Z");

	/** Noon in Belgrade on 25 November 2028: 2029 is on sale, so the leagues of 2027, 2028 and 2029 are all public. */
	private static final Instant WHEN_ALL_THREE_ARE_PUBLIC = Instant.parse("2028-11-25T11:00:00Z");

	/** Noon in Belgrade on 15 March 2027, the day the fault was measured: 2027 runs, 2028 is the next season. */
	private static final Instant IN_MARCH_2027 = Instant.parse("2027-03-15T11:00:00Z");

	/** 23:59:59 on 20 November 2027 in Belgrade. */
	private static final Instant THE_LAST_SECOND_OF_THE_EVE = Instant.parse("2027-11-20T22:59:59Z");

	/** 00:00 on 21 November 2027 in Belgrade, and still 23:00 on the 20th in UTC. */
	private static final Instant MIDNIGHT_IN_BELGRADE = Instant.parse("2027-11-20T23:00:00Z");

	/** 00:30 on 21 November 2027 in Belgrade, while UTC still reads the 20th. */
	private static final Instant STILL_THE_20TH_IN_UTC = Instant.parse("2027-11-20T23:30:00Z");

	/** Noon in Belgrade on 15 March 2028: 2027 has frozen, 2028 runs, 2029 is the next season. */
	private static final Instant IN_MARCH_2028 = Instant.parse("2028-03-15T11:00:00Z");

	private static final String A_VISITOR = "nobody";

	private static final String A_MEMBER = "lige-clan@primer.rs";

	private static final String A_MODERATOR_OF_THE_EVENTS = "lige-dogadjaji@primer.rs";

	private static final String A_MODERATOR_OF_THE_LEAGUES = "lige-lige@primer.rs";

	private static final String THE_SUPERADMIN = "lige-superadmin@primer.rs";

	/**
	 * A CLOCK THE CASE MOVES, the shape {@code LeagueWriteApiTest} uses, and it reports UTC for the same reason: whoever
	 * works out a season has to re-read the instant in the league's own time.
	 */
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

	/**
	 * THE PICTURES OF THE MARKS, in a folder of this class's own, for the one case that asks for their bytes: a
	 * folder shared with another class would let its leftover files answer here, and files are not rolled back
	 * with the rows, so it is emptied after every case.
	 */
	private static final Path FOLDER = aFolderOfItsOwn();

	/** A real picture, so that the small circle is cut and not refused as bytes that are no picture. */
	private static final byte[] A_DRAWN_MARK = drawn();

	@DynamicPropertySource
	static void whereThePicturesAre(DynamicPropertyRegistry settings) {
		settings.add("btl.photos.folder", FOLDER::toString);
	}

	private static Path aFolderOfItsOwn() {
		try {
			return Files.createTempDirectory("btl-league-marks-case");
		} catch (IOException cannot) {
			throw new UncheckedIOException(cannot);
		}
	}

	private static byte[] drawn() {
		BufferedImage mark = new BufferedImage(300, 300, BufferedImage.TYPE_INT_RGB);
		Graphics2D pen = mark.createGraphics();
		pen.setColor(Color.BLUE);
		pen.fillRect(0, 0, 300, 300);
		pen.dispose();

		ByteArrayOutputStream bytes = new ByteArrayOutputStream();

		try {
			ImageIO.write(mark, "png", bytes);
		} catch (IOException cannot) {
			throw new UncheckedIOException(cannot);
		}

		return bytes.toByteArray();
	}

	@AfterEach
	void theFolderIsLeftEmpty() throws IOException {
		try (Stream<Path> left = Files.list(FOLDER)) {
			for (Path one : left.toList()) {
				Files.delete(one);
			}
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private AClockTheCaseMoves clock;

	/** The session of each reader, by the address of his account; a visitor has none. */
	private final Map<String, String> sessions = new LinkedHashMap<>();

	/**
	 * THREE LEAGUES, SIX EVENTS AND NINE RACES, and every ordering that is asserted
	 * below disagrees with every ordering that could be mistaken for it.
	 *
	 * <p><b>The leagues.</b> Written middle, oldest, newest, so the key ascending,
	 * the key descending and the season are three different lists and only one of
	 * them is the answer. Two were not enough and the mutations said so: written
	 * newest first, the key descending IS season order.
	 *
	 * <p><b>The races of the league under test.</b> Five of them count, written in
	 * an order that is none of: the order they are run, the order of their keys, or
	 * the order the rows of {@code league_race} were written. Three separate lists,
	 * so a query sorted by any of the wrong ones fails.
	 *
	 * <p><b>And the day of a race is NOT the day of its event.</b> One event may run
	 * over more than one morning (V7), so {@code srednji} is written on the second of
	 * June and runs one race that morning and another on the fourth, while
	 * {@code preklapa} is a whole event on the third. The calendar therefore runs the
	 * races in an order the events do not: sorting the races by their EVENT'S day
	 * puts {@code srednji}'s second race before {@code preklapa}'s, and that is
	 * exactly the confusion this fixture exists to refuse.
	 *
	 * <p><b>The event that counts with one of its three races</b> is {@code prvi},
	 * and it is the whole point of B40: the owner asked to be able to pick a single
	 * distance off a day, and the day must still appear on the league's list. Three
	 * races under it, one counted - and the counted one is written SECOND of the
	 * three, so "the race this league counts" and "the first race of that event"
	 * are not the same number. Written first, an answer reading the event's races
	 * and taking one would have passed.
	 *
	 * <p><b>What must not be mistaken for the answer.</b> {@code nevezan} is an event
	 * of the same season with a race that nothing counts, so an answer built from the
	 * calendar rather than from the league fails. {@code srednji} counts TWO races, so
	 * an event list built by joining rather than by asking which events are in it
	 * names it twice. {@code tudji} is a race of another league and another season, so
	 * an answer that forgets which league it is reading fails from that side too. And
	 * {@code liga-2028} counts nothing at all, which is the state the portal is in
	 * before every season and the one an inner join takes out of the answer
	 * altogether.
	 */
	@BeforeEach
	void threeLeaguesAndTheRacesTheyCount() {
		clock.moveTo(WHEN_ALL_THREE_ARE_PUBLIC);

		/* THE READERS, ONE OF EACH KIND THE RULE TELLS APART: a member, a moderator holding a right that is not
		   the one over the leagues, a moderator holding that one, the superadmin by his role, and the superadmin
		   the settings name while his row says competitor. */
		account(A_MEMBER, "competitor");
		account(A_MODERATOR_OF_THE_EVENTS, "moderator");
		ticked(A_MODERATOR_OF_THE_EVENTS, "entity:events");
		account(A_MODERATOR_OF_THE_LEAGUES, "moderator");
		ticked(A_MODERATOR_OF_THE_LEAGUES, LeagueApi.OVER_THE_LEAGUES);
		account(THE_SUPERADMIN, "superadmin");
		account(NAMED_BY_AN_ADDRESS, "competitor");
		db.sql("update account set email_confirmed_at = ? where email = ?")
				.params(Timestamp.from(WHEN_THE_CONTEXT_STARTS), NAMED_BY_AN_ADDRESS).update();

		league("liga-2028", 2028);
		league("liga-2027", 2027);
		league("liga-2029", 2029);

		event("srednji", "2027-06-02");
		event("poslednji", "2027-09-03");
		event("prvi", "2027-03-01");
		event("preklapa", "2027-06-03");
		event("nevezan", "2027-07-04");
		event("tudji", "2029-05-05");

		race("srednji", "srednji-druga", "2027-06-04");
		race("poslednji", "poslednja", "2027-09-03");
		race("prvi", "prvi-prva", "2027-03-01");
		race("srednji", "srednji-prva", "2027-06-02");
		race("prvi", "prvi-druga", "2027-03-02");
		race("preklapa", "preklapa-jedina", "2027-06-03");
		race("prvi", "prvi-treca", "2027-03-03");
		race("nevezan", "nevezana", "2027-07-04");
		race("tudji", "tudja", "2029-05-05");

		counts("liga-2027", "srednji-druga");
		counts("liga-2027", "prvi-druga");
		counts("liga-2027", "poslednja");
		counts("liga-2027", "preklapa-jedina");
		counts("liga-2027", "srednji-prva");

		counts("liga-2029", "tudja");

		/* AND THE MARKS (V108), each with a circle of its own so that no two of them answer alike. Two
		   leagues carry one and the third does not, so „a league with a mark" and „a league without" are
		   both in the answer; and a TEAM carries a fourth picture, so a league's mark read off a team is
		   told apart from its own. The league that is the subject of most cases here (`liga-2027`) is the
		   SECOND row written, so „the first league's mark" is somebody else's. */
		marked("liga-2027", "a7", "0.20000000", "0.30000000", "0.40000000");
		marked("liga-2029", "b9", "0.60000000", "0.70000000", "0.50000000");
		db.sql("insert into team (slug, name, bio, link, place_id, city, country_id, logo_id, first_season,"
						+ " admin_id) values ('tim-sa-znakom', 'Tim sa znakom', '', '',"
						+ " (select id from place where rank = 1), null, null, ?, 2027, null)")
				.param(aPicture("c1", "0.11000000", "0.12000000", "0.13000000"))
				.update();

		/* AND THE BOX „ISTAKNI DOGAĐAJE" (V109) ticked on one league of three, the second written, so the
		   field is not the same in every record and „the first league's box" is somebody else's. */
		db.sql("update league set highlights_events = true where slug = 'liga-2027'").update();
	}

	/**
	 * THE BOX IS ANSWERED AS EACH LEAGUE HOLDS IT, ticked and unticked, so the form of a league opens with it as
	 * it stands (owner, PDL 24.11.2026, „Istakni događaje").
	 */
	@Test
	void eachLeagueAnswersWithItsOwnBox() throws Exception {
		List<String> boxes = new java.util.ArrayList<>();

		for (JsonNode one : answer()) {
			boxes.add(one.path("slug").asString() + " " + one.path("highlightsEvents").asBoolean());
		}

		assertThat(boxes).containsExactly("liga-2027 true", "liga-2028 false", "liga-2029 false");
	}

	/** A picture row with this digest (the two characters said 32 times) and this circle. */
	private long aPicture(String twice, String x, String y, String size) {
		return db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
						+ " values ('image/png', 4096, ?, ?, ?, ?) returning id")
				.params(twice.repeat(32), new BigDecimal(x), new BigDecimal(y), new BigDecimal(size))
				.query(Long.class).single();
	}

	private void marked(String leagueSlug, String twice, String x, String y, String size) {
		db.sql("update league set logo_id = ? where slug = ?")
				.params(aPicture(twice, x, y, size), leagueSlug).update();
	}

	/**
	 * THE RULES AND THE PRIZES ARE EACH LEAGUE'S OWN, and until 20.09.2026 all three rows
	 * carried one and the same sentence in both of them.
	 *
	 * <p>A field the fixture never varies is a field the server could answer with a
	 * constant, and the two read alike in every case below. Measured that day, before the
	 * floor at the end of this file existed: {@code select 999 as id, l.slug, 'x' as name,
	 * ...} passed the whole file.
	 */
	/** A season before the first season of the league has frozen too: the field asks the calendar and not the list. */
	@Test
	void aSeasonBeforeTheFirstOfTheLeagueIsFrozenAsWell() throws Exception {
		league("liga-pre-prve", 2026);

		assertThat(league("liga-pre-prve").path("frozen").asBoolean()).isTrue();
	}

	private void league(String slug, int season) {
		db.sql("insert into league (slug, name, season, rules, prizes) values (?, ?, ?, ?, ?)")
				.params(slug, "Liga " + season, season, "Pravila lige " + season,
						"Nagrade lige " + season)
				.update();
	}

	private void event(String slug, String day) {
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, ?, date '" + day + "',"
						+ " (select id from place where rank = 1), 'race', false, '', '')")
				.params(slug, "Dogadjaj " + slug).update();
	}

	private void race(String eventSlug, String name, String day) {
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km,"
						+ " ascent_m, descent_m) values ((select id from btl_event where slug = ?),"
						+ " ?, false, date '" + day + "', 'length', 0, 10.00, 0, 0)")
				.params(eventSlug, name).update();
	}

	/**
	 * The season of the row is the LEAGUE'S, which is the half of the composite key
	 * that says a league of 2027 counts a race of 2027 and nothing else.
	 */
	private void counts(String leagueSlug, String raceName) {
		db.sql("insert into league_race (league_id, season, race_id) values ("
						+ " (select id from league where slug = ?),"
						+ " (select season from league where slug = ?),"
						+ " (select id from race where name = ?))")
				.params(leagueSlug, leagueSlug, raceName).update();
	}

	private JsonNode answer() throws Exception {
		return new ObjectMapper().readTree(
				http.perform(get("/api/leagues")).andReturn().getResponse().getContentAsString());
	}

	private JsonNode league(String slug) throws Exception {
		return StreamSupport.stream(answer().spliterator(), false)
				.filter(one -> slug.equals(one.path("slug").asString()))
				.findFirst().orElseThrow(() -> new AssertionError("no league " + slug + " in the answer"));
	}

	private List<Long> listed(String slug, String field) throws Exception {
		return StreamSupport.stream(league(slug).path(field).spliterator(), false)
				.map(JsonNode::asLong).toList();
	}

	private Long eventId(String slug) {
		return db.sql("select id from btl_event where slug = ?").param(slug)
				.query(Long.class).single();
	}

	private Long raceId(String name) {
		return db.sql("select id from race where name = ?").param(name)
				.query(Long.class).single();
	}

	/** Every race of one event, asked of the database rather than counted from memory. */
	private List<Long> racesUnder(String eventSlug) {
		return db.sql("select r.id from race r join btl_event e on e.id = r.event_id"
						+ " where e.slug = ?").param(eventSlug)
				.query(Long.class).list();
	}

	/**
	 * EVERY FIELD THE PORTAL READS IS ONE THE SERVER ANSWERS WITH.
	 *
	 * <p>A subset and not an equality, and the difference is the point: a name the
	 * portal reads and the server does not answer with is a screen that goes blank,
	 * while a field the server answers with and the portal ignores costs nothing.
	 * Written as an equality this would refuse to let the server ever carry
	 * anything the mock never had - and {@code raceIds} was exactly such a field
	 * until 01.10.2026, when the standing and the list of competitions began to
	 * count by it and the mock began to carry it. This case is what says the move
	 * onto races did not cost the portal {@code eventIds} on the way.
	 *
	 * <p>Neither side is typed out: one comes off the answer, the other off the
	 * file. The shapes deliberately differ - the file's identifiers are text and
	 * the schema's are numbers (ADL A46, 12.09.2026) - and the names are what must
	 * not move.
	 */
	@Test
	void everyFieldThePortalReadsIsOneTheServerAnswersWith() throws Exception {
		/* NOTHING IS NAMED AS AN EXTRA ANY MORE (01.10.2026). `raceIds` was, because no screen
		   read it YET: the portal counted a league by its events while the races had replaced
		   that in the database on 13.09.2026 (V20), and naming it was the price of the floor
		   added the same day. The floor says what happens next in its own words: a name the
		   mock already serves cannot be named as something extra, so the registration goes the
		   day the mock gains the field, and the mock gained it when the portal began to read it
		   (`frontend/src/test/mock/leagues.json`, `pages/league/leagueCounting.ts`). */
		Answers.everyFieldThePortalReadsIsAnswered("/api/leagues", answer(), "leagues.json");
	}

	/**
	 * AND NO FIELD OF THE ANSWER IS THE SAME IN EVERY RECORD.
	 *
	 * <p>The second of the two floors {@code Answers} holds for every resource of this API,
	 * and this was the one resource of fourteen standing on only the first - written down
	 * in the cleanup plan of 19.09.2026 and measured on 20.09: with it missing, a server
	 * answering {@code id} with {@code 999} and {@code name} with {@code 'x'} passed every
	 * case in this file, because nothing here reads either off a league it did not pick by
	 * {@code slug}.
	 *
	 * <p>It is a copy of a form that already exists thirteen times over and carries no
	 * decision of its own; what it cost was two columns of the fixture, which until then
	 * gave all three leagues the same rules and the same prizes.
	 */
	@Test
	void noFieldOfTheAnswerIsTheSameInEveryRecord() throws Exception {
		Answers.noFieldIsTheSameInEveryRecord("/api/leagues", answer());
	}

	/**
	 * A LEAGUE ANSWERS WITH ITS OWN RULES UNDER {@code rules} AND ITS OWN PRIZES UNDER {@code prizes}.
	 *
	 * <p>The floor above only says that no field is the same in every record, and a server that put the
	 * two columns in each other's place, or took the rules of the league beside it, satisfies it: the
	 * screen would write the prizes under „Pravila" and the rules under „Nagrade" on every league (the
	 * two swaps measured 20.09.2026, both green). Each record is asked of the table by its own slug and
	 * by the column, so neither the swap nor the neighbour's text is what it reads.
	 */
	@Test
	void aLeagueAnswersWithItsOwnRulesAndItsOwnPrizesEachUnderItsOwnName() throws Exception {
		JsonNode all = answer();

		assertThat(all.size()).as("leagues in the answer").isEqualTo(3);

		for (JsonNode one : all) {
			String slug = one.path("slug").asString();

			assertThat(one.path("rules").asString()).as("the rules of %s", slug)
					.isEqualTo(db.sql("select rules from league where slug = ?").param(slug).query(String.class)
							.single());
			assertThat(one.path("prizes").asString()).as("the prizes of %s", slug)
					.isEqualTo(db.sql("select prizes from league where slug = ?").param(slug).query(String.class)
							.single());
		}
	}

	/** And in season order, oldest first, whatever order the rows were written in. */
	@Test
	void theLeaguesComeBackInSeasonOrder() throws Exception {
		assertThat(StreamSupport.stream(answer().spliterator(), false)
				.map(one -> one.path("season").asInt()).toList())
				.as("the leagues came back in the order the rows were written")
				.containsExactly(2027, 2028, 2029);
	}

	/**
	 * A LEAGUE COUNTS ITS OWN RACES, IN THE ORDER THEY ARE RUN.
	 *
	 * <p>Nine races exist, four of them are not counted by this league and one of
	 * those belongs to another league of another season, so an answer built from the
	 * calendar, or from every row of {@code league_race}, cannot pass. The five that
	 * do count come back by the day the RACE is run and then by its key, which is a
	 * different list from the order they were written, from the order of their keys
	 * either way round, and from the order their EVENTS are run in.
	 */
	@Test
	void aLeagueCountsItsOwnRacesInTheOrderTheyAreRun() throws Exception {
		assertThat(listed("liga-2027", "raceIds"))
				.as("the league counted the wrong races, or counted them in the wrong order")
				.containsExactly(raceId("prvi-druga"), raceId("srednji-prva"),
						raceId("preklapa-jedina"), raceId("srednji-druga"),
						raceId("poslednja"));
	}

	/** And the other league counts its own, which is the same sentence from the other side. */
	@Test
	void anotherLeagueCountsWhatIsItsAndNotWhatIsTheFirstOnes() throws Exception {
		assertThat(listed("liga-2029", "raceIds"))
				.as("a league answered with races that are not counted towards it")
				.containsExactly(raceId("tudja"));
	}

	/**
	 * AND IT NAMES THE DIFFERENT EVENTS OF THOSE RACES, EACH ONCE.
	 *
	 * <p>The owner, 12.09.2026: the results table's column "i dalje vidi samo datum
	 * sa mouseoverom svih DOGAĐAJA iz kojih su trke u toj ligi", and the days are
	 * listed for the member as well - on the OVERVIEW of all leagues, which is where
	 * he moved them on 13.09.2026 after one day on the page of a single league. So
	 * the events are the events OF THE COUNTED RACES and not a list of their own.
	 *
	 * <p>{@code srednji} counts two races, which is what says "each once" is a claim
	 * and not a coincidence, and the fixture's property is read out of the database
	 * rather than remembered. The order is the day the EVENT is on, which is the day
	 * the calendar lists it under, and it is a different list from the keys either
	 * way round.
	 */
	@Test
	void aLeagueNamesTheDifferentEventsOfItsRacesEachOnce() throws Exception {
		List<Long> counted = listed("liga-2027", "raceIds");

		assertThat(racesUnder("srednji").stream().filter(counted::contains).toList())
				.as("no event of this league counts more than one race, so naming each event"
						+ " once is not measured by anything here")
				.hasSizeGreaterThan(1);

		assertThat(listed("liga-2027", "eventIds"))
				.as("the league named the wrong events, named one twice, or named them in the"
						+ " wrong order")
				.containsExactly(eventId("prvi"), eventId("srednji"), eventId("preklapa"),
						eventId("poslednji"));
	}

	/**
	 * AN EVENT COUNTS WITH ONE OF ITS RACES AND IS STILL ON THE LIST, which is the
	 * whole of B40.
	 *
	 * <p>The owner, 12.09.2026: "selekcijom događaja, selektujem automatski i sve
	 * njegove trke, a mogu i samo da selektujem neku od trka". So a day with three
	 * distances may count one of them - the other two score towards nothing in this
	 * league - and the day itself is still what the member sees, in the mouseover over
	 * the results column and in the folding box on the overview of all leagues.
	 *
	 * <p>Both halves are read out of the database rather than written down here: how
	 * many races that event has, and how many of them the league counts. A fixture
	 * rewritten to give the event a single race would say so instead of passing
	 * quietly, which is what a remembered three would have done.
	 */
	@Test
	void anEventCountsWithOneOfItsRacesAndIsStillNamed() throws Exception {
		List<Long> counted = listed("liga-2027", "raceIds");
		List<Long> under = racesUnder("prvi");

		assertThat(under)
				.as("the event has one race, so counting one of its races measures nothing")
				.hasSizeGreaterThan(1);
		assertThat(under.stream().filter(counted::contains).toList())
				.as("the league counted more of that event's races than the one it was given")
				.containsExactly(raceId("prvi-druga"));

		assertThat(listed("liga-2027", "eventIds"))
				.as("the event fell off the league's list because only one of its races counts")
				.contains(eventId("prvi"));
	}

	/** And an event of the season that counts nothing is on neither list. */
	@Test
	void anEventNoneOfWhoseRacesCountIsOnNeitherList() throws Exception {
		assertThat(listed("liga-2027", "raceIds"))
				.as("a race nothing counts was counted")
				.doesNotContain(raceId("nevezana"));
		assertThat(listed("liga-2027", "eventIds"))
				.as("an event none of whose races count was named anyway")
				.doesNotContain(eventId("nevezan"));
	}

	/**
	 * AND A LEAGUE NOTHING COUNTS TOWARDS IS STILL A LEAGUE.
	 *
	 * <p>It answers with two empty lists rather than with nothing, and it is in the
	 * answer at all - which is what an inner join would have taken away. A season
	 * whose calendar has not been filled in yet is exactly the state the portal is
	 * in before every season.
	 */
	@Test
	void aLeagueWithNoRacesYetIsStillAnswered() throws Exception {
		JsonNode empty = league("liga-2028");

		assertThat(empty.path("raceIds").isArray())
				.as("a league counting nothing came back without the races rather than with an"
						+ " empty list")
				.isTrue();
		assertThat(empty.path("raceIds")).isEmpty();

		assertThat(empty.path("eventIds").isArray())
				.as("a league counting nothing came back without the events rather than with an"
						+ " empty list")
				.isTrue();
		assertThat(empty.path("eventIds")).isEmpty();
	}

	/**
	 * A LEAGUE ANSWERS WITH ITS OWN MARK, ITS OWN CIRCLE AND ITS OWN SMALL ONE (owner, PDL 23.11.2026, „Pravi
	 * logo lige": „krug, seče se kao znak tima ... čuva se original, prikazuje se u krugu").
	 *
	 * <p>Each is asked by its own slug and compared with the row ITS {@code logo_id} names, read off the
	 * table, so the mark of the league beside it, of the first league, or of the team, is not what this
	 * reads. The original's address is the digest and never the key (ADL A60), and the small one is the
	 * address {@link PhotoApi} cuts at.
	 */
	@Test
	void aLeagueAnswersWithItsOwnMarkItsOwnCircleAndItsOwnSmallOne() throws Exception {
		for (String slug : List.of("liga-2027", "liga-2029")) {
			JsonNode one = league(slug);
			List<String> row = db.sql("select p.digest || ' ' || p.crop_x || ' ' || p.crop_y || ' '"
							+ " || p.crop_diameter from league l join photo p on p.id = l.logo_id where l.slug = ?")
					.param(slug).query(String.class).list();

			assertThat(row).as("the fixture gave %s no mark", slug).hasSize(1);

			String[] its = row.get(0).split(" ");

			assertThat(one.path("logo").asString()).as(slug).isEqualTo("/api/photos/" + its[0]);
			assertThat(one.path("crop").path("x").decimalValue()).as(slug).isEqualByComparingTo(its[1]);
			assertThat(one.path("crop").path("y").decimalValue()).as(slug).isEqualByComparingTo(its[2]);
			assertThat(one.path("crop").path("size").decimalValue()).as(slug).isEqualByComparingTo(its[3]);
			assertThat(one.path("smallLogo").asString()).as(slug)
					.isEqualTo(PhotoApi.addressOfTheSmall(its[0], new BigDecimal(its[1]), new BigDecimal(its[2]),
							new BigDecimal(its[3])));
		}
	}

	/**
	 * AND A LEAGUE WITH NO MARK ANSWERS NULL TO ALL THREE HALVES, never the empty path and never a circle of
	 * nothing: the shape {@code aTeamAnswersWithBothHalvesOfItsMarkOrNeither} holds a team to. The screen draws
	 * the initials for exactly this (PDL: „bez loga ostaje krug sa inicijalima").
	 */
	@Test
	void aLeagueWithNoMarkAnswersNullToAllThreeHalvesOfIt() throws Exception {
		JsonNode none = league("liga-2028");

		for (String field : List.of("logo", "crop", "smallLogo")) {
			assertThat(none.has(field) && none.path(field).isNull())
					.as("a league with no mark answered %s with %s", field, none.path(field))
					.isTrue();
		}
	}

	/** And a visitor reads the rules before he decides anything. */
	@Test
	void nobodyHasToSignInToReadTheRules() throws Exception {
		assertThat(http.perform(get("/api/leagues")).andReturn().getResponse().getStatus())
				.as("a visitor was asked to sign in to read what the league is")
				.isEqualTo(200);
	}

	/* ------------------------------------------------------------------------------------------------------------ */
	/* The league of the next season, which nobody but the administration of the leagues reads before 21 November  */
	/* ------------------------------------------------------------------------------------------------------------ */

	/**
	 * A VISITOR IS SERVED EVERY LEAGUE UP TO THE SEASON ON SALE, AND NOT ONE AFTER IT, moment by moment (PDL: „Liga za
	 * narednu godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to 21.11 on 10.11.2026).
	 *
	 * <p>The moments are named in UTC and the boundary is midnight in Belgrade, so a route that read the day in UTC
	 * answers the last two moments of 2027 with the eve. The league's own season and the clock's year differ in every
	 * line but one, so a route that asked the year of the clock in place of the league's season fails a line; and the
	 * league of 2029 stands in the database throughout, so „this season and the next" is not „up to the one on sale".
	 * Asked with a language as well, since that answer is built by a branch of its own.
	 */
	@Test
	void aVisitorIsServedEveryLeagueUpToTheSeasonOnSaleAndNoneAfterIt() throws Exception {
		Map<Instant, List<String>> served = new LinkedHashMap<>();

		served.put(IN_MARCH_2027, List.of("liga-2027"));
		served.put(THE_LAST_SECOND_OF_THE_EVE, List.of("liga-2027"));
		served.put(MIDNIGHT_IN_BELGRADE, List.of("liga-2027", "liga-2028"));
		served.put(STILL_THE_20TH_IN_UTC, List.of("liga-2027", "liga-2028"));
		served.put(IN_MARCH_2028, List.of("liga-2027", "liga-2028"));
		served.put(WHEN_ALL_THREE_ARE_PUBLIC, List.of("liga-2027", "liga-2028", "liga-2029"));

		for (Map.Entry<Instant, List<String>> moment : served.entrySet()) {
			clock.moveTo(moment.getKey());

			assertThat(slugsAs(A_VISITOR, "/api/leagues")).as("a visitor at %s", moment.getKey())
					.containsExactlyElementsOf(moment.getValue());
			assertThat(slugsAs(A_VISITOR, "/api/leagues?lang=en")).as("a visitor asking in English at %s",
					moment.getKey()).containsExactlyElementsOf(moment.getValue());
		}
	}

	/**
	 * BEFORE 21 NOVEMBER THE ADMINISTRATION OF THE LEAGUES READS THE NEXT SEASON'S LEAGUE, AND NOBODY ELSE DOES (owner,
	 * 23.08.2026: „do tog datuma ligu za narednu godinu vidi samo Administrator"; „Administrator" read as whoever holds
	 * {@code entity:leagues}, derived from the owner's words of 12.09.2026 and the record of 24.11.2026).
	 *
	 * <p>Six readers, and each pair of neighbours differs in one thing: signed in or not, a member or a moderator, the
	 * right over the events or over the leagues, a moderator with that tick or the superadmin, and the superadmin by his
	 * row or by the settings. So „anybody signed in", „any moderator", „a moderator of something" and „the role the row
	 * carries" each let a wrong reader through or keep a right one out.
	 */
	@Test
	void beforeTheTwentyFirstOnlyTheAdministrationOfTheLeaguesReadsTheNextSeason() throws Exception {
		clock.moveTo(IN_MARCH_2027);

		for (String reader : List.of(A_VISITOR, A_MEMBER, A_MODERATOR_OF_THE_EVENTS)) {
			assertThat(slugsAs(reader, "/api/leagues")).as("%s, in March 2027", reader)
					.containsExactly("liga-2027");
			assertThat(slugsAs(reader, "/api/leagues?lang=sr")).as("%s, in March 2027, asking in Serbian", reader)
					.containsExactly("liga-2027");
		}

		for (String reader : List.of(A_MODERATOR_OF_THE_LEAGUES, THE_SUPERADMIN, NAMED_BY_AN_ADDRESS)) {
			assertThat(slugsAs(reader, "/api/leagues")).as("%s, in March 2027", reader)
					.containsExactly("liga-2027", "liga-2028", "liga-2029");
			assertThat(slugsAs(reader, "/api/leagues?lang=sr")).as("%s, in March 2027, asking in Serbian", reader)
					.containsExactly("liga-2027", "liga-2028", "liga-2029");
		}
	}

	/**
	 * HIDDEN MEANS ABSENT: a visitor's answer with the leagues of 2028 and 2029 in the database is, byte for byte, the
	 * answer he gets once they are gone. So nothing in it - a count, a key, an empty slot - says they are there. And the
	 * one league both readers are served is the same record to both: who asks decides which leagues, never what a
	 * league says.
	 */
	@Test
	void aLeagueThatIsNotPublicLeavesNoTraceInTheAnswer() throws Exception {
		clock.moveTo(IN_MARCH_2027);

		String withThem = bodyAs(A_VISITOR, "/api/leagues");
		JsonNode toTheAdministration = new ObjectMapper().readTree(bodyAs(A_MODERATOR_OF_THE_LEAGUES, "/api/leagues"));

		assertThat(toTheAdministration.size()).as("the administration's answer, which must hold more to compare")
				.isEqualTo(3);

		db.sql("delete from league_race where league_id in (select id from league where season > 2027)").update();
		db.sql("delete from league where season > 2027").update();

		assertThat(withThem).as("the visitor's answer says something of the leagues of 2028 and 2029")
				.isEqualTo(bodyAs(A_VISITOR, "/api/leagues"));
		assertThat(new ObjectMapper().readTree(withThem).get(0))
				.as("the league of 2027 is a different record to the administration")
				.isEqualTo(toTheAdministration.get(0));
	}

	/**
	 * THE LEAGUE OF THE NEXT SEASON IS HIDDEN BY ITS SEASON, NOT BY WHAT IT IS CALLED: under the name of a league that
	 * is public, the public one is still served and the next season's is not. A route that hid a name, or kept one, would
	 * fail one of the two.
	 */
	@Test
	void underTheSameNameTheRunningSeasonIsServedAndTheNextIsNot() throws Exception {
		db.sql("update league set name = (select name from league where slug = 'liga-2027') where slug = 'liga-2028'")
				.update();
		clock.moveTo(IN_MARCH_2027);

		JsonNode answer = new ObjectMapper().readTree(bodyAs(A_VISITOR, "/api/leagues"));

		assertThat(answer.size()).isEqualTo(1);
		assertThat(answer.get(0).path("slug").asString()).isEqualTo("liga-2027");
		assertThat(answer.get(0).path("name").asString())
				.isEqualTo(db.sql("select name from league where slug = 'liga-2028'").query(String.class).single());
	}

	/**
	 * THE RIGHT THIS ROUTE ASKS FOR IS ONE THE MATRIX HOLDS, and the one the writing doors of the leagues ask: a code the
	 * matrix did not hold would keep every moderator out and let the superadmin through, which is a fault no case above
	 * sees from the superadmin's side.
	 */
	@Test
	void theRightThisRouteAsksForIsTheOneTheDoorsOfTheLeaguesAsk() throws Exception {
		assertThat(db.sql("select code from admin_right").query(String.class).list())
				.contains(LeagueApi.OVER_THE_LEAGUES);
		assertThat(LeagueWriteApi.class.getDeclaredMethod("add", LeagueWriteApi.Upsert.class)
				.getAnnotation(RightIsNeeded.class).value()).containsExactly(LeagueApi.OVER_THE_LEAGUES);
	}

	/**
	 * THE MARK OF A LEAGUE IS SERVED TO EXACTLY THOSE THE LEAGUE IS SERVED TO, on both doors a mark is drawn through
	 * ([IZVEDENO 10.12.2026] from the owner's „do tog datuma ligu za narednu godinu vidi samo Administrator": a mark
	 * handed to whoever knows its digest says the league is there; security review of PR 906, NIZAK 2).
	 *
	 * <p>Three leagues with a mark each and a real picture behind it, three moments either side of midnight in
	 * Belgrade on 21 November 2027, and all six readers. The addresses asked are the ones the administration is
	 * handed, so the address and the door are measured as one thing, and a door that refused every reader would fail
	 * the administration. At every moment the hidden league with the lowest season is the season right after the
	 * latest public one, so a bound one season too wide lets it through. The moderator of the events stands beside
	 * the moderator of the leagues, so a right that is not the one over the leagues fails. And what every reader is
	 * answered is compared with the leagues this route serves him, so the list and the picture are held to one rule.
	 */
	@Test
	void theMarkOfALeagueIsServedToExactlyThoseTheLeagueIsServedTo() throws Exception {
		marked("liga-2028", "d8", "0.10000000", "0.20000000", "0.30000000");

		List<String> every = List.of("liga-2027", "liga-2028", "liga-2029");

		for (String slug : every) {
			Files.write(FOLDER.resolve(String.valueOf(
					db.sql("select logo_id from league where slug = ?").param(slug).query(Long.class).single())),
					A_DRAWN_MARK);
		}

		Map<Instant, List<String>> publicAt = new LinkedHashMap<>();

		publicAt.put(IN_MARCH_2027, List.of("liga-2027"));
		publicAt.put(THE_LAST_SECOND_OF_THE_EVE, List.of("liga-2027"));
		publicAt.put(MIDNIGHT_IN_BELGRADE, List.of("liga-2027", "liga-2028"));

		for (Map.Entry<Instant, List<String>> moment : publicAt.entrySet()) {
			clock.moveTo(moment.getKey());

			Map<String, List<String>> addresses = new LinkedHashMap<>();

			for (JsonNode one : new ObjectMapper().readTree(bodyAs(A_MODERATOR_OF_THE_LEAGUES, "/api/leagues"))) {
				addresses.put(one.path("slug").asString(),
						List.of(one.path("logo").asString(), one.path("smallLogo").asString()));
			}

			assertThat(addresses.keySet()).as("the leagues the administration is handed at %s", moment.getKey())
					.containsExactlyElementsOf(every);

			for (String reader : List.of(A_VISITOR, A_MEMBER, A_MODERATOR_OF_THE_EVENTS, A_MODERATOR_OF_THE_LEAGUES,
					THE_SUPERADMIN, NAMED_BY_AN_ADDRESS)) {
				List<String> sees = List.of(A_MODERATOR_OF_THE_LEAGUES, THE_SUPERADMIN, NAMED_BY_AN_ADDRESS)
						.contains(reader) ? every : moment.getValue();

				assertThat(slugsAs(reader, "/api/leagues")).as("the leagues %s is served at %s", reader,
						moment.getKey()).containsExactlyElementsOf(sees);

				for (Map.Entry<String, List<String>> league : addresses.entrySet()) {
					for (String address : league.getValue()) {
						assertThat(statusAs(reader, address))
								.as("%s asking the mark of %s at %s, at %s", reader, league.getKey(),
										moment.getKey(), address)
								.isEqualTo(sees.contains(league.getKey()) ? 200 : 404);
					}
				}
			}
		}
	}

	/**
	 * NO CACHE KEEPS THE ANSWER, NEITHER A SHARED ONE NOR THE READER'S OWN BROWSER: whose answer it is now depends on
	 * who asks, so it is {@code no-store} and never {@code public}, to the visitor and to the administration of the
	 * leagues, with a language and without one. Asked of the answers and not of the code, in the shape
	 * {@code CommentApiTest} asks it, and stricter than that precedent in one word: {@code private} with a
	 * {@code max-age} is not enough here, because the administration's answer, the next season's league in it, would
	 * then stay in the browser's own cache after he signs out on a shared computer, and the next reader of that
	 * browser would be served it. Read in March 2027, when the two answers differ.
	 */
	@Test
	void noCacheKeepsTheAnswerBecauseItDependsOnWhoAsks() throws Exception {
		clock.moveTo(IN_MARCH_2027);

		for (String reader : List.of(A_VISITOR, A_MODERATOR_OF_THE_LEAGUES)) {
			for (String address : List.of("/api/leagues", "/api/leagues?lang=en")) {
				String kept = answerAs(reader, address).getHeader(HttpHeaders.CACHE_CONTROL);

				assertThat(kept).as("%s was answered %s with no Cache-Control at all", reader, address).isNotNull();
				assertThat(kept).as("%s was answered %s in a way a cache may keep: %s", reader, address, kept)
						.doesNotContain("public")
						.contains("no-store");
			}
		}
	}

	/** The body of the answer as the reader is served it; a visitor carries no cookie at all. */
	private String bodyAs(String reader, String address) throws Exception {
		return answerAs(reader, address).getContentAsString();
	}

	/** Only the status the reader is answered at an address the portal hands out. */
	private int statusAs(String reader, String address) throws Exception {
		MockHttpServletRequestBuilder asking = get(URI.create(address));

		if (!A_VISITOR.equals(reader)) {
			asking = asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(reader)));
		}

		return http.perform(asking).andReturn().getResponse().getStatus();
	}

	/** The answer as the reader is served it, which must be a 200; a visitor carries no cookie at all. */
	private MockHttpServletResponse answerAs(String reader, String address) throws Exception {
		MockHttpServletRequestBuilder asking = get(address);

		if (!A_VISITOR.equals(reader)) {
			asking = asking.cookie(new Cookie(SessionCookie.NAME, sessions.get(reader)));
		}

		MockHttpServletResponse response = http.perform(asking).andReturn().getResponse();

		assertThat(response.getStatus()).as("%s asking %s", reader, address).isEqualTo(200);

		return response;
	}

	private List<String> slugsAs(String reader, String address) throws Exception {
		return StreamSupport.stream(new ObjectMapper().readTree(bodyAs(reader, address)).spliterator(), false)
				.map(one -> one.path("slug").asString()).toList();
	}

	private void account(String email, String role) {
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?,"
				+ " (select id from role where code = ?))").params(email, role).update();

		sessions.put(email, ASessionOfACase.openForAnyDay(db, email).secret());
	}

	private void ticked(String email, String right) {
		db.sql("insert into account_admin_right (account_id, right_code)"
				+ " values ((select id from account where email = ?), ?)").params(email, right).update();
	}
}
