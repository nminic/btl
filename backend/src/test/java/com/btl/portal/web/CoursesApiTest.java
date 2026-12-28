package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.course.Courses;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMultipartHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import static com.btl.portal.domain.course.Courses.beside;
import static com.btl.portal.domain.course.Courses.gpx;
import static com.btl.portal.domain.course.Courses.north;
import static com.btl.portal.domain.course.Courses.planned;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE COURSE OF A RACE PUT ON IT BY THE ADMINISTRATION ({@link CourseWriteApi}) AND READ BY ANYBODY
 * ({@link CoursesOfAnEventApi}).
 *
 * <p>Two events, and two races on the first: a course read off the wrong race or the wrong event is another answer. The
 * other race of the event and the race of the other event each hold a course of their own from the start, and neither is the
 * race the cases are about.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
/* The map is the clock's work ({@code CourseMapsAreDrawnTest}); here it is only on, at an address nobody asks. */
@TestPropertySource(properties = {"btl.maps.overpass=http://127.0.0.1:9/none", "btl.maps.first-run-in-minutes=100000"})
class CoursesApiTest {

	private static final Instant NOW = Instant.now();

	private static final String OVER_THE_EVENTS = "moderator-staze@primer.rs";

	private static final String OVER_THE_LEAGUES = "moderator-lige-staze@primer.rs";

	private static final String A_MEMBER = "clan-staze@primer.rs";

	private static final byte[] THE_OTHER_COURSE = gpx(north(300, at -> 200 + at / 3.0) + beside(45.01, 20, "Druga", ""));

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	private final Map<String, String> cookies = new HashMap<>();

	private long event;

	private long theOtherEvent;

	private long race;

	private long theOtherRace;

	private long theOtherEventsRace;

	@BeforeEach
	void twoEventsAndACourseOnEveryRaceButThis() throws Exception {
		account(OVER_THE_EVENTS, "entity:events");
		account(OVER_THE_LEAGUES, "entity:leagues");
		account(A_MEMBER, null);

		theOtherEvent = event("staze-druga", "race");
		event = event("staze-ova", "race");
		theOtherEventsRace = race(theOtherEvent, "length", "3.3", 0, "2027-04-10");
		theOtherRace = race(event, "length", "3.3", 0, "2027-04-11");
		race = race(event, "length", "42.7", 0, "2027-04-10");
		assertThat(sent(theOtherRace, THE_OTHER_COURSE).getStatus()).isEqualTo(200);
		assertThat(sent(theOtherEventsRace, THE_OTHER_COURSE).getStatus()).isEqualTo(200);
	}

	private long event(String slug, String kind) {
		return db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, 'Događaj', date '2027-04-10', (select id from place where rank = 1), null, null,"
						+ " ?, false, '', '') returning id")
				.params(slug, kind).query(Long.class).single();
	}

	private long race(long of, String kind, String km, int limit, String day) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, 'Trka', false, ?::date, ?, ?, ?::numeric, 1050, 1050) returning id")
				.params(of, day, kind, limit, km).query(Long.class).single();
	}

	private void account(String email, String right) {
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at, password_hash)"
						+ " values ('Ime', 'Prezime', ?, (select id from role where code = ?),"
						+ " timestamptz '2026-09-02 10:00:00+00', null)")
				.params(email, right == null ? "competitor" : "moderator").update();

		if (right != null) {
			db.sql("insert into account_admin_right (account_id, right_code)"
					+ " values ((select id from account where email = ?), ?)").params(email, right).update();
		}

		SecretToken session = SecretToken.fresh();
		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values ((select id from account where email = ?), ?, ?, ?, ?)")
				.params(email, session.hash(), Timestamp.from(NOW.minus(Duration.ofDays(1))), Timestamp.from(NOW),
						Timestamp.from(NOW.plus(SessionLife.LASTS)))
				.update();
		cookies.put(email, session.secret());
	}

	private MockHttpServletResponse answer(AbstractMockHttpServletRequestBuilder<?> asks, String email) throws Exception {
		return http.perform(email == null ? asks : asks.cookie(new Cookie(SessionCookie.NAME, cookies.get(email))))
				.andReturn().getResponse();
	}

	private MockHttpServletResponse sent(long to, byte[] file) throws Exception {
		return sent(to, "C:\\staze\\Maraton 2027.gpx", file, OVER_THE_EVENTS);
	}

	private MockHttpServletResponse sent(long to, String name, byte[] file, String email) throws Exception {
		MockMultipartHttpServletRequestBuilder asking = multipart("/api/races/" + to + "/course");

		if (file != null) {
			asking.file(new MockMultipartFile("file", name, "text/plain", file));
		}

		return answer(asking.with(csrf()), email);
	}

	private MockHttpServletResponse changed(long of, String body, String email) throws Exception {
		return answer(put("/api/races/" + of + "/course").with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content(body), email);
	}

	private MockHttpServletResponse removed(long of, String email) throws Exception {
		return answer(delete("/api/races/" + of + "/course").with(csrf()), email);
	}

	private JsonNode read(MockHttpServletResponse answer) throws Exception {
		assertThat(answer.getStatus()).as(answer.getContentAsString(StandardCharsets.UTF_8)).isEqualTo(200);

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8));
	}

	private String refusal(MockHttpServletResponse answer) throws Exception {
		assertThat(answer.getStatus()).isEqualTo(400);

		return mapper.readTree(answer.getContentAsString()).path("reason").asString();
	}

	private JsonNode theEvent(String slug) throws Exception {
		return read(answer(get("/api/events/" + slug + "/courses"), null));
	}

	private static List<String> texts(JsonNode rows, String field) {
		return StreamSupport.stream(rows.spliterator(), false).map(row -> row.path(field).asString()).toList();
	}

	/** Every course in the database but the one the cases write: what a write that went astray would change. */
	private List<String> theOthers() {
		return db.sql("select race_id || ' ' || md5(original) || md5(for_a_watch) || (select string_agg(p.name || p.kind, ',')"
						+ " from course_point p where p.course_id = course.id) from course where race_id <> ? order by id")
				.param(race).query(String.class).list();
	}

	// THE DOOR -----------------------------------------------------------------------------------------

	@Test
	void theAdministrationsRoutesAreShutToEverybodyElse() throws Exception {
		List<String> before = theOthers();

		for (String email : Stream.of(OVER_THE_LEAGUES, A_MEMBER, null).toList()) {
			int status = email == null ? 401 : 404;

			assertThat(answer(get("/api/races/" + theOtherRace + "/course"), email).getStatus()).isEqualTo(status);
			assertThat(sent(race, "a.gpx", planned("light"), email).getStatus()).isEqualTo(status);
			assertThat(changed(theOtherRace, "{\"points\":[]}", email).getStatus()).isEqualTo(status);
			assertThat(removed(theOtherRace, email).getStatus()).isEqualTo(status);
			/* A race with no course says nothing of that to whoever may not ask. */
			assertThat(answer(get("/api/races/" + race + "/course"), email).getStatus()).isEqualTo(status);
		}

		assertThat(theOthers()).isEqualTo(before).hasSize(2);
		assertThat(theEvent("staze-ova").path("courses")).hasSize(1);
	}

	@Test
	void aRaceNobodyHasIsNotFound() throws Exception {
		long nobodys = db.sql("select max(id) + 1000 from race").query(Long.class).single();

		assertThat(answer(get("/api/races/" + nobodys + "/course"), OVER_THE_EVENTS).getStatus()).isEqualTo(404);
		assertThat(sent(nobodys, planned("light")).getStatus()).isEqualTo(404);
		assertThat(changed(nobodys, "{\"points\":[]}", OVER_THE_EVENTS).getStatus()).isEqualTo(404);
		assertThat(removed(nobodys, OVER_THE_EVENTS).getStatus()).isEqualTo(404);
	}

	@Test
	void aRaceWithNoCourseHasNothingToReadOrCorrectAndNothingToTakeDown() throws Exception {
		assertThat(read(answer(get("/api/races/" + race + "/course"), OVER_THE_EVENTS)))
				.isEqualTo(mapper.readTree("{\"raceId\":" + race + ",\"noCourse\":true}"));
		assertThat(changed(race, "{\"points\":[]}", OVER_THE_EVENTS).getStatus()).isEqualTo(404);
		assertThat(removed(race, OVER_THE_EVENTS).getStatus()).isEqualTo(204);
		assertThat(theOthers()).hasSize(2);
	}

	// SENDING -----------------------------------------------------------------------------------------

	@Test
	void aMegabyteWrittenToHoldTheReaderIsAnsweredWithinASecond() throws Exception {
		byte[] file = gpx(north(300, at -> 200) + beside(45.01, 20, "Voda", "")
				.replace("<cmt></cmt>", "<sym>" + "left ".repeat((1 << 20) / 5) + "\nx</sym>"));
		long from = System.nanoTime();

		assertThat(sent(race, file).getStatus()).isEqualTo(200);
		assertThat(Duration.ofNanos(System.nanoTime() - from)).isLessThan(Duration.ofSeconds(1));
	}

	@Test
	void theAdministrationIsToldWhatTheFileSaysBesideWhatItTyped() throws Exception {
		JsonNode kept = read(sent(race, planned("marathon")));

		assertThat(kept.path("raceId").asLong()).isEqualTo(race);
		assertThat(kept.path("fileName").asString()).isEqualTo("Maraton 2027.gpx");
		assertThat(kept.path("fileBytes").asInt()).isEqualTo(planned("marathon").length);
		assertThat(Instant.from(java.time.OffsetDateTime.parse(kept.path("addedAt").asString())))
				.isBetween(NOW.minusSeconds(60), Instant.now().plusSeconds(60));
		assertThat(kept.path("measured").toString()).isEqualTo("{\"km\":42.66,\"ascentM\":1052,\"descentM\":1051}");
		assertThat(kept.path("entered").toString()).isEqualTo("{\"km\":42.7,\"ascentM\":1050,\"descentM\":1050}");
		assertThat(kept.path("warnings")).isEmpty();
		assertThat(kept.path("mapState").asString()).isEqualTo("preparing");
		assertThat(texts(kept.path("points"), "kind")).containsExactly("control", "control", "aid", "aid", "control",
				"aid", "control", "control", "aid", "aid", "control");
		assertThat(read(answer(get("/api/races/" + race + "/course"), OVER_THE_EVENTS))).isEqualTo(kept);
	}

	/** Owner: the length and the climb are typed by hand and the file does not write over them. */
	@Test
	void theRaceItselfIsNotChangedByAFileThatSaysOtherwise() throws Exception {
		String asked = "select distance_km || ' ' || ascent_m || ' ' || descent_m from race where id = ?";
		String before = db.sql(asked).param(race).query(String.class).single();
		JsonNode kept = read(sent(race, planned("light")));

		assertThat(kept.path("warnings").toString()).isEqualTo("[\"theLengthDiffers\",\"theAscentDiffers\"]");
		assertThat(db.sql(asked).param(race).query(String.class).single()).isEqualTo(before).isEqualTo("42.7000 1050 1050");
	}

	/** The file is 42.660 metres long, climbs 1052 and falls 1051. */
	@ParameterizedTest
	@CsvSource({"length,43.53,1052,1051,''", "length,43.54,1052,1051,theLengthDiffers", "length,41.83,1052,1051,''",
			"length,41.82,1052,1051,theLengthDiffers", "length,42.7,957,1051,''", "length,42.7,956,1051,theAscentDiffers",
			"length,42.7,1052,1168,theAscentDiffers", "length,42.7,1052,1167,''", "time,0,1052,1051,''",
			"free,0,0,1051,theAscentDiffers"})
	void aWarningIsSaidWhereTheTwoAreTooFarApart(String kind, String km, int up, int down, String warning) throws Exception {
		db.sql("update race set kind = ?, limit_seconds = ?, distance_km = ?::numeric, ascent_m = ?, descent_m = ? where id = ?")
				.params(kind, kind.equals("time") ? 3600 : 0, km, up, down, race).update();
		JsonNode kept = read(sent(race, planned("marathon")));

		assertThat(kept.path("warnings").toString()).isEqualTo(warning.isEmpty() ? "[]" : "[\"" + warning + "\"]");
		assertThat(kept.path("entered").path("km").isNull()).isEqualTo(!kind.equals("length"));
	}

	/** On a flat course ten metres is nothing, however many tenths of the typed climb it is. */
	@Test
	void tenMetresOfClimbAreNotADifference() throws Exception {
		db.sql("update race set ascent_m = 4, descent_m = 0, distance_km = 1.1 where id = ?").param(race).update();

		assertThat(read(sent(race, gpx(north(101, at -> 100 + at * 0.14)))).path("warnings")).isEmpty();
		assertThat(read(sent(race, gpx(north(101, at -> 100 + at * 0.15)))).path("warnings")).hasSize(1);
	}

	@Test
	void aFileThatIsNoCourseIsRefusedAndTheOneThatStandsStays() throws Exception {
		JsonNode stood = read(sent(race, planned("light")));
		byte[] tooBig = new byte[CourseWriteApi.AT_MOST_BYTES + 1];
		byte[] asBigAsMayBe = java.util.Arrays.copyOf(gpx(north(100, at -> at)), CourseWriteApi.AT_MOST_BYTES);
		java.util.Arrays.fill(asBigAsMayBe, gpx(north(100, at -> at)).length, asBigAsMayBe.length, (byte) ' ');

		assertThat(refusal(sent(race, null))).isEqualTo("theFormIsNotComplete");
		assertThat(refusal(sent(race, new byte[0]))).isEqualTo("theFormIsNotComplete");
		assertThat(refusal(sent(race, tooBig))).isEqualTo("theCourseIsTooBig");
		assertThat(refusal(sent(race, "PNG".getBytes(StandardCharsets.UTF_8)))).isEqualTo("thisIsNotACourse");
		assertThat(refusal(sent(race, gpx("")))).isEqualTo("theCourseHasNoTrack");
		assertThat(read(answer(get("/api/races/" + race + "/course"), OVER_THE_EVENTS))).isEqualTo(stood);
		assertThat(sent(race, asBigAsMayBe).getStatus()).isEqualTo(200);
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', nullValues = "none", value = {"../../etc/pass.gpx|pass.gpx", "  |gpx", "none|gpx",
			"staza/|gpx"})
	void theNameOfTheFileIsOnlyWhatTheAdministrationKnowsItBy(String sentAs, String kept) throws Exception {
		assertThat(read(sent(race, sentAs, planned("light"), OVER_THE_EVENTS)).path("fileName").asString()).isEqualTo(kept);
	}

	@Test
	void aNameLongerThanTheTableTakesIsCut() throws Exception {
		assertThat(read(sent(race, "a\u0000".repeat(300), planned("light"), OVER_THE_EVENTS)).path("fileName").asString())
				.isEqualTo("a".repeat(200));
	}

	/** A new file is a new course: what stood before it is gone whole, and what was said of a point of the same name stays. */
	@Test
	void aNewFileTakesThePlaceOfTheOldAndKeepsWhatWasSaidOfItsPoints() throws Exception {
		read(sent(race, gpx(north(300, at -> at) + beside(45.005, 20, "Izvor", "okrepa") + beside(45.01, 20, "Most", ""))));
		JsonNode first = read(answer(get("/api/races/" + race + "/course"), OVER_THE_EVENTS));
		changed(race, "{\"points\":[{\"id\":" + first.path("points").path(0).path("id") + ",\"kind\":\"control\"},{\"id\":"
				+ first.path("points").path(1).path("id") + ",\"kind\":\"other\"}]}", OVER_THE_EVENTS);
		JsonNode second = read(sent(race, gpx(north(300, at -> at) + beside(45.02, 20, "Izvor", "okrepa")
				+ beside(45.025, 20, "Česma", "okrepa"))));

		assertThat(texts(second.path("points"), "name")).containsExactly("Izvor", "Česma");
		assertThat(texts(second.path("points"), "kind")).containsExactly("control", "aid");
		assertThat(db.sql("select count(*) from course where race_id = ?").param(race).query(Integer.class).single())
				.isEqualTo(1);
		assertThat(theOthers()).hasSize(2);
	}

	// CORRECTING ---------------------------------------------------------------------------------------

	@Test
	void whatStandsAtAPointIsChangedThereAndInTheFileForAWatch() throws Exception {
		List<String> others = theOthers();
		JsonNode points = read(sent(race, gpx(north(300, at -> at + 1) + beside(45.005, 20, "Izvor", "okrepa")
				+ beside(45.01, 20, "Most", "")))).path("points");
		String both = "{\"points\":[{\"id\":" + points.path(1).path("id") + ",\"kind\":\"aid\"},{\"id\":"
				+ points.path(0).path("id") + ",\"kind\":\"other\"}]}";
		JsonNode changed = read(changed(race, both, OVER_THE_EVENTS));

		assertThat(texts(changed.path("points"), "name")).containsExactly("Izvor", "Most");
		assertThat(texts(changed.path("points"), "kind")).containsExactly("other", "aid");
		assertThat(changed.path("points").path(0).path("id")).isEqualTo(points.path(0).path("id"));
		assertThat(answer(get("/api/events/staze-ova/courses/" + race + "/gpx"), null)
				.getContentAsString(StandardCharsets.UTF_8)).contains("<name>Izvor</name><type>other</type>",
				"<name>Most</name><type>aid</type>", "<trkpt lat=\"45.029900\" lon=\"20.000000\"><ele>300.0</ele>");
		assertThat(theOthers()).isEqualTo(others);
	}

	@Test
	void aCorrectionNamesEveryPointOfThisCourseOnceOrIsRefused() throws Exception {
		JsonNode points = read(sent(race, gpx(north(300, at -> at) + beside(45.005, 20, "A", "") + beside(45.01, 20, "B", ""))))
				.path("points");
		String a = "{\"id\":" + points.path(0).path("id") + ",\"kind\":\"aid\"}";
		String b = "{\"id\":" + points.path(1).path("id") + ",\"kind\":\"aid\"}";
		String another = "{\"id\":" + read(answer(get("/api/races/" + theOtherRace + "/course"), OVER_THE_EVENTS))
				.path("points").path(0).path("id") + ",\"kind\":\"aid\"}";

		for (String wrong : List.of(a, a + "," + another, a + "," + b + "," + another, a + "," + b + "," + b)) {
			assertThat(refusal(changed(race, "{\"points\":[" + wrong + "]}", OVER_THE_EVENTS))).as(wrong)
					.isEqualTo("thePointsAreNotOfThisCourse");
		}

		assertThat(refusal(changed(race, "{\"points\":[" + a + "," + b.replace("aid", "bar") + "]}", OVER_THE_EVENTS)))
				.isEqualTo("theKindIsNotKnown");
		assertThat(texts(read(answer(get("/api/races/" + race + "/course"), OVER_THE_EVENTS)).path("points"), "kind"))
				.containsExactly("other", "other");
	}

	@ParameterizedTest
	@ValueSource(strings = {"{}", "{\"points\":[null]}", "{\"points\":[{\"kind\":\"aid\"}]}", "{\"points\":[{\"id\":1}]}"})
	void aCorrectionWithSomethingLeftOutSaysWhat(String body) throws Exception {
		MockHttpServletResponse answer = changed(theOtherRace, body, OVER_THE_EVENTS);

		assertThat(answer.getStatus()).isEqualTo(400);
		assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"theFormIsNotComplete\",\"missing\":[\"points\"]}");
	}

	// READING -----------------------------------------------------------------------------------------

	@Test
	void anybodyReadsTheCoursesOfThisEventInTheOrderOfItsRaces() throws Exception {
		read(sent(race, planned("marathon")));
		JsonNode all = theEvent("staze-ova");
		JsonNode course = all.path("courses").path(0);

		assertThat(texts(all.path("courses"), "raceId")).containsExactly(String.valueOf(race), String.valueOf(theOtherRace));
		assertThat(all.path("map").toString()).isEqualTo("{\"state\":\"preparing\",\"all\":null,\"places\":[]}");
		assertThat(course.path("lengthKm").toString()).isEqualTo("42.7");
		assertThat(course.path("climb").toString()).isEqualTo("{\"gainM\":108,\"fromKm\":10.78,\"toKm\":12.07}");
		assertThat(course.path("apartM").asInt()).isLessThan(50);
		assertThat(course.path("maps").isNull()).isTrue();
		assertThat(texts(course.path("points"), "name")).startsWith("Jozina čuka", "Bukova međa", "Ribnjak Žabokrek");
		assertThat(course.path("points").path(0).path("lat").asDouble()).isEqualTo(43.211495);
		assertThat(course.path("points").path(0).path("km").decimalValue()).isBetween(new java.math.BigDecimal("3.0"),
				new java.math.BigDecimal("3.1"));
		assertThat(texts(theEvent("staze-druga").path("courses"), "raceId"))
				.containsExactly(String.valueOf(theOtherEventsRace));
	}

	/** The four rows, put together again by adding, are the line that is kept, and its last kilometre is the typed one. */
	@Test
	void theLineIsSentAsDifferences() throws Exception {
		read(sent(race, planned("marathon")));
		JsonNode line = theEvent("staze-ova").path("courses").path(0).path("line");
		Integer[] lat = db.sql("select line_lat from course where race_id = ?").param(race)
				.query((row, one) -> (Integer[]) row.getArray(1).getArray()).single();

		assertThat(line.path("lat")).hasSize(lat.length);
		assertThat(line.path("m").path(0).asInt()).isZero();
		assertThat(StreamSupport.stream(line.path("m").spliterator(), false).mapToInt(JsonNode::asInt)).allMatch(m -> m >= 0);
		assertThat(sum(line.path("m"))).isEqualTo(42_700);
		assertThat(sum(line.path("lat"))).isEqualTo(lat[lat.length - 1]);
		assertThat(line.path("lat").path(0).asInt()).isEqualTo(lat[0]);
		assertThat(sum(line.path("lon"))).isBetween(3_099_000, 3_101_000);
		assertThat(sum(line.path("ele"))).isBetween(90, 300);
	}

	/** A point is said where it falls on the length that was typed, as the line under it is, and not where the file has it:
	 * here the two are seven hundred metres apart at the finish. */
	@Test
	void theKilometresOfThePointsAreBroughtToTheTypedLength() throws Exception {
		db.sql("update race set distance_km = 43.4 where id = ?").param(race).update();
		read(sent(race, planned("marathon")));
		int inTheFile = db.sql("select length_m from course where race_id = ?").param(race).query(Integer.class).single();
		List<String> typed = db.sql("select p.along_m from course_point p join course c on c.id = p.course_id"
						+ " where c.race_id = ? order by p.along_m, p.position")
				.param(race).query(Integer.class).list().stream()
				.map(along -> BigDecimal.valueOf(Math.round(along * (43_400.0 / inTheFile)), 3)
						.setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString())
				.toList();
		JsonNode points = theEvent("staze-ova").path("courses").path(0).path("points");

		assertThat(typed).hasSize(11);
		assertThat(StreamSupport.stream(points.spliterator(), false)
				.map(point -> point.path("km").decimalValue().stripTrailingZeros().toPlainString()).toList()).isEqualTo(typed);
	}

	private static int sum(JsonNode numbers) {
		return StreamSupport.stream(numbers.spliterator(), false).mapToInt(JsonNode::asInt).sum();
	}

	/** Where the two lengths are far apart, or the race has none, the kilometres are the file's own. */
	@ParameterizedTest
	@CsvSource({"length,30", "time,0", "free,0"})
	void theKilometresAreTheFilesOwnWhereTheTypedOnesCannotBeMeant(String kind, String km) throws Exception {
		db.sql("update race set kind = ?, limit_seconds = ?, distance_km = ?::numeric where id = ?")
				.params(kind, kind.equals("time") ? 3600 : 0, km, race).update();
		read(sent(race, planned("marathon")));
		JsonNode course = theEvent("staze-ova").path("courses").path(0);

		assertThat(course.path("lengthKm").toString()).isEqualTo("42.66");
		assertThat(sum(course.path("line").path("m"))).isEqualTo(42_660);
	}

	@Test
	void aFlatCourseHasNoClimbAndOneWithNoPointsHasNone() throws Exception {
		read(sent(race, gpx(north(300, at -> 100))));
		JsonNode course = theEvent("staze-ova").path("courses").path(0);

		assertThat(course.path("climb").isNull()).isTrue();
		assertThat(course.path("points")).isEmpty();
	}

	/** „Staza bez dela visina": it is on the map as any other, and has no profile rather than one that would lie. */
	@Test
	void aCourseWhoseFileDoesNotSayHowHighItIsIsKeptWithoutAProfile() throws Exception {
		JsonNode kept = read(sent(race, gpx(north(300, at -> 0) + beside(45.005, 20, "Izvor", ""))));
		JsonNode course = theEvent("staze-ova").path("courses").path(0);

		assertThat(kept.path("measured").toString()).isEqualTo("{\"km\":3.32,\"ascentM\":null,\"descentM\":null}");
		assertThat(kept.path("warnings").toString()).isEqualTo("[\"theLengthDiffers\",\"theCourseHasNoHeights\"]");
		assertThat(course.path("line").path("ele").isNull()).isTrue();
		assertThat(course.path("line").path("lat")).hasSize(2);
		assertThat(course.path("climb").isNull()).isTrue();
		assertThat(texts(course.path("points"), "name")).containsExactly("Izvor");
		assertThat(read(answer(get("/api/races/" + race + "/course"), OVER_THE_EVENTS))).isEqualTo(kept);
	}

	@Test
	void anEventNobodyHasIsNotFoundAndOneWithNoRacesHasNoCourses() throws Exception {
		assertThat(answer(get("/api/events/nema-je/courses"), null).getStatus()).isEqualTo(404);
		event("staze-prazna", "race");
		assertThat(theEvent("staze-prazna").toString())
				.isEqualTo("{\"map\":{\"state\":\"none\",\"all\":null,\"places\":[]},\"courses\":[]}");
		db.sql("update btl_event set kind = 'training' where id = ?").param(theOtherEvent).update();
		assertThat(theEvent("staze-druga").toString())
				.isEqualTo("{\"map\":{\"state\":\"none\",\"all\":null,\"places\":[]},\"courses\":[]}");
	}

	/** „Ukoliko budem imao problem, skinucu gpx": from the next question on there is neither the course nor its file. */
	@Test
	void aCourseTakenDownIsGoneAtOnceWithItsFile() throws Exception {
		List<String> others = theOthers();
		read(sent(race, planned("marathon")));
		String file = "/api/events/staze-ova/courses/" + race + "/gpx";
		MockHttpServletResponse before = answer(get("/api/events/staze-ova/courses"), null);

		assertThat(answer(get(file), null).getStatus()).isEqualTo(200);
		assertThat(before.getHeader("Cache-Control")).isEqualTo("no-cache");
		assertThat(answer(get("/api/events/staze-ova/courses").header("If-None-Match", before.getHeader("ETag")), null)
				.getStatus()).isEqualTo(304);

		assertThat(removed(race, OVER_THE_EVENTS).getStatus()).isEqualTo(204);

		assertThat(answer(get(file), null).getStatus()).isEqualTo(404);
		assertThat(answer(get("/api/events/staze-ova/courses").header("If-None-Match", before.getHeader("ETag")), null)
				.getStatus()).isEqualTo(200);
		assertThat(texts(theEvent("staze-ova").path("courses"), "raceId")).containsExactly(String.valueOf(theOtherRace));
		assertThat(db.sql("select count(*) from course_point where name = 'Gavrino'").query(Integer.class).single()).isZero();
		assertThat(theOthers()).isEqualTo(others);
	}

	@Test
	void theFileForAWatchIsNamedByTheEventAndTheLengthAndSaysNothingOfWhoMadeIt() throws Exception {
		read(sent(race, planned("marathon")));
		MockHttpServletResponse file = answer(get("/api/events/staze-ova/courses/" + race + "/gpx"), null);

		assertThat(file.getStatus()).isEqualTo(200);
		assertThat(file.getContentType()).isEqualTo("application/gpx+xml");
		assertThat(file.getHeader("Cache-Control")).isEqualTo("no-cache");
		assertThat(file.getHeader("Content-Disposition"))
				.isEqualTo("attachment; filename=\"staze-ova-42-7-km.gpx\"");
		assertThat(file.getContentAsString(StandardCharsets.UTF_8)).contains("<name>Ribnjak Žabokrek</name><type>aid</type>")
				.doesNotContain("Somebody", "2026-01-02");
		assertThat(theEvent("staze-ova").path("courses").path(0).path("file").toString()).isEqualTo("{\"url\":"
				+ "\"/api/events/staze-ova/courses/" + race + "/gpx\",\"bytes\":" + file.getContentAsByteArray().length + "}");
		db.sql("update race set kind = 'free', distance_km = 0 where id = ?").param(race).update();
		assertThat(answer(get("/api/events/staze-ova/courses/" + race + "/gpx"), null).getHeader("Content-Disposition"))
				.isEqualTo("attachment; filename=\"staze-ova-" + race + ".gpx\"");
		/* a race is asked for under its own event */
		assertThat(answer(get("/api/events/staze-druga/courses/" + race + "/gpx"), null).getStatus()).isEqualTo(404);
	}

	@Test
	void aRaceDeletedTakesItsCourseWithIt() throws Exception {
		read(sent(race, planned("light")));
		db.sql("delete from btl_event where id = ?").param(event).update();

		assertThat(db.sql("select race_id from course").query(Long.class).list()).containsExactly(theOtherEventsRace);
	}
}
