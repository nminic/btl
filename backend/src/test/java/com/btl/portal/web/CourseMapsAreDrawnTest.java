package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.course.Box;
import com.btl.portal.domain.course.Ground;
import com.btl.portal.domain.course.Heights;
import org.assertj.core.data.Offset;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE MAP OF AN EVENT IS DRAWN OF THE COURSES THAT STAND ON IT ({@link CourseMapsAreDrawn}), and read where the page reads it.
 *
 * <p>Two events, each with its own two courses in its own piece of the hills, so a map of the other's, or of one course where
 * all are meant, covers another ground.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
@Transactional
@ExtendWith(OutputCaptureExtension.class)
@TestPropertySource(properties = {"btl.maps.overpass=http://127.0.0.1:9/none", "btl.maps.first-run-in-minutes=100000"})
class CourseMapsAreDrawnTest {

	/** The clock of the cases: it goes only where a case sends it. */
	private static final class AClock extends Clock {

		private Instant now = Instant.parse("2026-12-27T20:00:00Z");

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return now;
		}
	}

	private final AClock clock = new AClock();

	private final AGroundOfItsOwn service = new AGroundOfItsOwn();

	@TempDir
	private Path answers;

	@TempDir
	private Path photos;

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectMapper mapper;

	@Autowired
	private TransactionTemplate inOneTransaction;

	private CourseMapsAreDrawn maps;

	private long event;

	private long other;

	@BeforeEach
	void twoEventsWithTwoCoursesEach() {
		maps = drawing(sources());
		event = event("karta-ova");
		other = event("karta-druga");
		course(event, 46.30, 18.60, Duration.ofMinutes(5));
		course(event, 46.32, 18.65, Duration.ofMinutes(4));
		course(other, 46.31, 18.70, Duration.ofMinutes(5));
		course(other, 46.33, 18.72, Duration.ofMinutes(5));
	}

	@AfterEach
	void theServiceGoes() {
		service.close();
	}

	private MapSources sources() {
		return new MapSources(service.overpass(), service.terrain(), answers, 20_000, mapper, clock);
	}

	private CourseMapsAreDrawn drawing(MapSources from) {
		return new CourseMapsAreDrawn(db, from, inOneTransaction, mapper, photos, clock);
	}

	private long event(String slug) {
		return db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description,"
						+ " link) values (?, 'Događaj', date '2027-04-10', (select id from place where rank = 1), null, null,"
						+ " 'race', false, '', '') returning id")
				.param(slug).query(Long.class).single();
	}

	/** One of two kilometres, with one point off it to the east. */
	private long course(long of, double lat, double lon, Duration ago) {
		long race = db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, 'Trka', false, date '2027-04-10', 'length', 0, 2, 0, 0) returning id")
				.param(of).query(Long.class).single();
		int south = (int) Math.round(lat * 1e5);
		int west = (int) Math.round(lon * 1e5);
		long course = db.sql("insert into course (race_id, file_name, original, for_a_watch, added_at, length_m, ascent_m,"
						+ " descent_m, apart_m, line_lat, line_lon, line_ele, line_along) values (?, 'a.gpx', '\\x01', '\\x01',"
						+ " ?, 2000, 0, 0, 900, array[?, ?], array[?, ?], '{100,100}', '{0,2000}') returning id")
				.params(race, Timestamp.from(clock.now.minus(ago)), south, south + 1000, west, west + 2000)
				.query(Long.class).single();
		db.sql("insert into course_point (course_id, position, name, kind, lat, lon, along_m) values (?, 0, 'Voda', 'aid', ?, ?, 0)")
				.params(course, lat, lon + .03).update();

		return course;
	}

	private JsonNode read(String slug) throws Exception {
		return mapper.readTree(http.perform(get("/api/events/" + slug + "/courses")).andReturn().getResponse()
				.getContentAsString(StandardCharsets.UTF_8));
	}

	private String state(String slug) throws Exception {
		return read(slug).path("map").path("state").asString();
	}

	/** It holds these courses, and they are in the middle of it. */
	private static void covers(JsonNode frame, double south, double west, double north, double east) {
		assertThat(frame.path("west").asDouble()).as("%s", frame).isLessThan(west);
		assertThat(frame.path("south").asDouble()).isLessThan(south);
		assertThat((frame.path("west").asDouble() + frame.path("east").asDouble()) / 2)
				.isCloseTo((west + east) / 2, Offset.offset(1e-6));
		assertThat((frame.path("south").asDouble() + frame.path("north").asDouble()) / 2)
				.isCloseTo((south + north) / 2, Offset.offset(1e-6));
	}

	private List<Path> files() throws IOException {
		try (Stream<Path> all = Files.list(photos)) {
			return all.toList();
		}
	}

	@Test
	void theMapOfAnEventIsDrawnOfEachOfItsCoursesAndOfAllOfThem() throws Exception {
		assertThat(state("karta-ova")).isEqualTo("preparing");
		maps.everything();
		JsonNode mine = read("karta-ova");

		assertThat(mine.path("map").path("state").asString()).isEqualTo("ready");
		covers(mine.path("courses").path(0).path("maps").path("wide"), 46.30, 18.60, 46.31, 18.63);
		covers(mine.path("courses").path(1).path("maps").path("narrow"), 46.32, 18.65, 46.33, 18.68);
		covers(mine.path("map").path("all").path("wide"), 46.30, 18.60, 46.33, 18.68);
		covers(read("karta-druga").path("map").path("all").path("narrow"), 46.31, 18.70, 46.34, 18.75);
		assertThat(mine.path("map").path("places").toString()).contains("\"name\":\"Bükkös-erdő\"");
		assertThat(files()).hasSize(12);
		assertThat(service.questions).as("one question for one event").hasSize(2);
	}

	@Test
	void thePictureIsTheOneItsAddressNamesInTheSizeThePageIsTold() throws Exception {
		maps.everything();

		for (String size : List.of("wide", "narrow")) {
			JsonNode frame = read("karta-ova").path("map").path("all").path(size);
			String digest = frame.path("url").asString().replace("/api/photos/", "");
			long photo = db.sql("select min(id) from photo where digest = ? and media_type = 'image/jpeg'").param(digest)
					.query(Long.class).single();
			byte[] file = Files.readAllBytes(photos.resolve(String.valueOf(photo)));
			BufferedImage picture = ImageIO.read(new java.io.ByteArrayInputStream(file));

			assertThat(com.btl.portal.domain.photo.WhatAPictureIs.digestOf(file)).isEqualTo(digest);
			assertThat(db.sql("select byte_size from photo where id = ?").param(photo).query(Integer.class).single())
					.isEqualTo(file.length);
			assertThat(new int[] {picture.getWidth(), picture.getHeight()})
					.containsExactly(2 * frame.path("width").asInt(), 2 * frame.path("height").asInt());
			assertThat(frame.path("width").asInt()).isEqualTo(size.equals("wide") ? 700 : 326);
		}
	}

	/** A telephone with a map and a computer without one is a page nobody drew. */
	@Test
	void onePictureOfTheTwoIsNoMap() throws Exception {
		maps.everything();
		db.sql("delete from photo where id = (select photo_id from event_map_picture where event_id = ? and course_id is null"
				+ " and size = 'narrow')").param(event).update();

		assertThat(read("karta-ova").path("map").path("all").isNull()).isTrue();
		assertThat(read("karta-ova").path("courses").path(0).path("maps").path("wide").path("width").asInt()).isEqualTo(700);
	}

	@Test
	void anEventWithOneCourseHasNoPictureOfAllOfThem() throws Exception {
		long one = event("karta-jedna");
		course(one, 46.30, 18.60, Duration.ofMinutes(5));
		maps.everything();
		JsonNode read = read("karta-jedna");

		assertThat(read.path("map").path("state").asString()).isEqualTo("ready");
		assertThat(read.path("map").path("all").isNull()).isTrue();
		assertThat(read.path("courses").path(0).path("maps").path("narrow").path("url").asString()).startsWith("/api/photos/");
	}

	@Test
	void aMapThatIsOfTheCoursesThatStandIsNotDrawnAgain() throws Exception {
		maps.everything();
		List<Path> drawn = files();
		clock.now = clock.now.plus(Duration.ofDays(1));
		maps.everything();

		assertThat(files()).containsExactlyInAnyOrderElementsOf(drawn);
		assertThat(service.questions).hasSize(2);
	}

	/** Four files are sent one after the other: the map waits for the last of them. */
	@Test
	void whileFilesAreStillComingNothingIsDrawn() throws Exception {
		course(event, 46.33, 18.60, CourseMapsAreDrawn.A_QUIET_WHILE.minusSeconds(1));
		maps.everything();
		assertThat(state("karta-ova")).isEqualTo("preparing");
		assertThat(state("karta-druga")).isEqualTo("ready");
		clock.now = clock.now.plusSeconds(1);
		maps.everything();
		assertThat(state("karta-ova")).isEqualTo("ready");
	}

	@Test
	void aCourseAddedOrTakenDownIsAnotherMap() throws Exception {
		maps.everything();
		long third = course(event, 46.35, 18.60, Duration.ofMinutes(1));
		assertThat(state("karta-ova")).isEqualTo("preparing");
		assertThat(read("karta-ova").path("map").path("all").isNull()).as("the old one is of other courses").isTrue();
		String theOthers = read("karta-druga").toString();
		maps.everything();
		assertThat(theOthers).contains("/api/photos/");
		assertThat(read("karta-druga").toString()).as("the map of the other event").isEqualTo(theOthers);
		covers(read("karta-ova").path("map").path("all").path("wide"), 46.30, 18.60, 46.36, 18.68);
		assertThat(db.sql("select count(*) from event_map_picture where event_id = ?").param(event).query(Integer.class).single())
				.isEqualTo(8);

		db.sql("delete from course where id = ?").param(third).update();
		maps.everything();
		covers(read("karta-ova").path("map").path("all").path("wide"), 46.30, 18.60, 46.33, 18.68);
	}

	@Test
	void whereNoCourseStandsNothingOfTheMapDoes() throws Exception {
		maps.everything();
		db.sql("delete from course where race_id in (select id from race where event_id = ?)").param(event).update();
		maps.everything();

		assertThat(read("karta-ova").path("map").toString()).isEqualTo("{\"state\":\"none\",\"all\":null,\"places\":[]}");
		assertThat(db.sql("select event_id from event_map where event_id in (?, ?)").params(event, other).query(Long.class).list())
				.containsExactly(other);
	}

	// WHERE IT CANNOT BE HAD ---------------------------------------------------------------------------

	@Test
	void aGroundThatCannotBeHadLeavesTheCoursesAndIsAskedForAgainLaterAndLater() throws Exception {
		service.groundIs(AGroundOfItsOwn.answering(504, new byte[0]));
		db.sql("delete from btl_event where id = ?").param(other).update();

		for (int wait : new int[] {2, 4, 8}) {
			maps.everything();
			service.forget();
			clock.now = clock.now.plus(Duration.ofMinutes(wait)).minusSeconds(1);
			maps.everything();
			assertThat(service.questions).as("before %d minutes", wait).isEmpty();
			clock.now = clock.now.plusSeconds(1);
		}

		JsonNode read = read("karta-ova");
		assertThat(read.path("map").toString()).isEqualTo("{\"state\":\"failed\",\"all\":null,\"places\":[]}");
		assertThat(read.path("courses")).hasSize(2);
		assertThat(read.path("courses").path(0).path("maps").isNull()).isTrue();
		assertThat(read.path("courses").path(0).path("line").path("lat")).hasSize(2);

		service.asUsual();
		maps.everything();
		assertThat(state("karta-ova")).isEqualTo("ready");
		assertThat(db.sql("select failures || ' ' || (retry_at is null) from event_map where event_id = ?").param(event)
				.query(String.class).single()).isEqualTo("0 true");
	}

	@Test
	void itIsNeverWaitedForLongerThanADay() {
		service.groundIs(AGroundOfItsOwn.answering(504, new byte[0]));
		maps.everything();
		db.sql("update event_map set failures = 40, retry_at = null").update();
		maps.everything();

		assertThat(db.sql("select retry_at from event_map where event_id = ?").param(event).query(Timestamp.class).single()
				.toInstant()).isEqualTo(clock.now.plus(Duration.ofDays(1)));
	}

	/** Another file is another question: what failed before it says nothing of it. */
	@Test
	void aCourseAddedAfterAFailureIsTriedAtOnce() throws Exception {
		service.groundIs(AGroundOfItsOwn.answering(504, new byte[0]));
		maps.everything();
		assertThat(state("karta-ova")).isEqualTo("failed");
		course(event, 46.35, 18.60, Duration.ofMinutes(1));
		assertThat(state("karta-ova")).isEqualTo("preparing");
		maps.everything();

		assertThat(db.sql("select cardinality(tried_of) from event_map where event_id = ?").param(event).query(Integer.class)
				.single()).as("not left for later").isEqualTo(3);
		assertThat(db.sql("select failures from event_map where event_id in (?, ?) order by event_id").params(event, other)
				.query(Integer.class).list()).as("the count begins anew").containsExactly(1, 1);
	}

	// WHILE IT IS DRAWN -------------------------------------------------------------------------------

	/** The answers of the service, and something that happens before the heights are given. */
	private MapSources meanwhile(Runnable what) {
		return new MapSources(service.overpass(), service.terrain(), answers, 20_000, mapper, clock) {

			@Override
			Heights heights(Box around) throws IOException, InterruptedException {
				what.run();
				return super.heights(around);
			}
		};
	}

	@Test
	void aMapOfCoursesThatNoLongerStandIsNotWritten() throws Exception {
		long first = course(event, 46.30, 18.62, Duration.ofMinutes(5));
		drawing(meanwhile(() -> db.sql("delete from course where id = ?").param(first).update())).everything();

		assertThat(state("karta-ova")).isEqualTo("preparing");
		assertThat(db.sql("select count(*) from event_map_picture where event_id = ?").param(event).query(Integer.class).single())
				.isZero();
		maps.everything();
		assertThat(state("karta-ova")).isEqualTo("ready");
	}

	@Test
	void anEventDeletedWhileAnotherIsDrawnIsPassedOver() throws Exception {
		drawing(meanwhile(() -> db.sql("delete from btl_event where id = ?").param(other).update())).everything();

		assertThat(state("karta-ova")).isEqualTo("ready");
		assertThat(service.questions).hasSize(1);
	}

	/** The server is going down: it is no failure of the ground, and the next one begins again when the try has run out. */
	@Test
	void aServerThatStopsLeavesTheMapToBeTriedAgain() throws Exception {
		drawing(new MapSources(service.overpass(), service.terrain(), answers, 20_000, mapper, clock) {

			@Override
			Ground ground(Box around) throws InterruptedException {
				throw new InterruptedException("going down");
			}
		}).everything();

		assertThat(Thread.interrupted()).as("it says so to whoever runs it").isTrue();
		assertThat(state("karta-ova")).isEqualTo("preparing");
		maps.everything();
		assertThat(state("karta-ova")).as("another may still be at it").isEqualTo("preparing");
		clock.now = clock.now.plus(Duration.ofMinutes(10));
		maps.everything();
		assertThat(state("karta-ova")).isEqualTo("ready");
	}

	@Test
	void aPictureThatCannotBeKeptIsAFailureAndNotAMapWithAHole(CapturedOutput log) throws Exception {
		Path full = Files.createFile(photos.resolve("full"));

		assertThatThrownBy(() -> Files.createDirectories(full.resolve("in"))).isInstanceOf(IOException.class);
		new CourseMapsAreDrawn(db, sources(), inOneTransaction, mapper, full.resolve("in"), clock).everything();

		assertThat(log.getOut()).contains("The map of event " + event + " was not drawn: java.io.UncheckedIOException");
		assertThat(state("karta-ova")).isEqualTo("failed");
		assertThat(db.sql("select count(*) from event_map_picture where event_id = ?").param(event).query(Integer.class).single())
				.isZero();
	}

	@Test
	void withNoAddressThereIsNothingToWaitFor() {
		CourseMapsAreDrawn off = drawing(new MapSources("", service.terrain(), answers, 20_000, mapper, clock));
		off.pass();
		off.stop();

		assertThat(service.questions).isEmpty();
		assertThat(new EventMaps(db, "").stateOf(event)).isEqualTo("failed");
	}
}
