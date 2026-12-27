package com.btl.portal.web;

import com.btl.portal.domain.course.CourseFile;
import com.btl.portal.domain.course.CourseForAWatch;
import com.btl.portal.domain.course.CourseMeasured;
import com.btl.portal.domain.course.CourseMeasured.Placed;
import com.btl.portal.domain.course.NotACourse;
import com.btl.portal.domain.course.PointKind;
import com.btl.portal.domain.season.SeasonClock;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import javax.xml.stream.XMLStreamException;
import java.io.IOException;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * THE COURSE OF A RACE, PUT ON IT, CORRECTED AND TAKEN DOWN BY THE ADMINISTRATION.
 *
 * <p>PDL, 27.12.2026: the administration adds the file; a member still attaches no recording to a result or a comment. The
 * right is the one that keeps the event ({@link EventWriteApi#OVER_THE_EVENTS}), because a course is a part of its race.
 *
 * <p><b>THE RACE IS NEVER CHANGED BY ITS COURSE.</b> Its length and climb are typed by hand and the points are counted from
 * those (PDL). What the file says differently is told to whoever sent it as a warning, and that is all it does.
 *
 * <p><b>No map is asked for here.</b> It is drawn by the clock, off a comparison ({@code CourseMapsAreDrawn}), so sending a
 * file waits for nobody's server.
 */
@RestController
class CourseWriteApi {

	static final String THE_COURSE_IS_TOO_BIG = "theCourseIsTooBig";

	static final String THE_POINTS_ARE_NOT_OF_THIS_COURSE = "thePointsAreNotOfThisCourse";

	static final String THE_LENGTH_DIFFERS = "theLengthDiffers";

	static final String THE_ASCENT_DIFFERS = "theAscentDiffers";

	/** The file does not say how high the whole course is: it is drawn on the map and has no profile. */
	static final String THE_COURSE_HAS_NO_HEIGHTS = "theCourseHasNoHeights";

	/** V150 holds the same number (`course_original_at_most_five_megabytes`). */
	static final int AT_MOST_BYTES = 5 * 1024 * 1024;

	private static final int A_FILE_NAME_AT_MOST = 200;

	private static final double A_TENTH = 0.1;

	/** On a flat course a tenth is two or three metres, which no two measurements agree on. */
	private static final int METRES_THAT_SAY_NOTHING = 10;

	private final JdbcClient db;

	private final EventMaps maps;

	private final Clock clock;

	private final TransactionTemplate inOneTransaction;

	CourseWriteApi(JdbcClient db, EventMaps maps, Clock clock, TransactionTemplate inOneTransaction) {
		this.db = db;
		this.maps = maps;
		this.clock = clock;
		this.inOneTransaction = inOneTransaction;
	}

	record Refused(String reason) {
	}

	record NotComplete(String reason, List<String> missing) {
	}

	/**
	 * @param km      null on a race that is not over a length
	 * @param ascentM and {@code descentM}, null where the file does not say how high the course is
	 */
	record Measures(BigDecimal km, Integer ascentM, Integer descentM) {
	}

	/** What is read of a race that is there and has no course, which most races have not: an answer and no failure. */
	record NoCourse(long raceId, boolean noCourse) {
	}

	/** The course as its administration reads it: the file's own numbers beside the typed ones. */
	record Kept(long raceId, String fileName, int fileBytes, OffsetDateTime addedAt, Measures measured, Measures entered,
			List<String> warnings, String mapState, List<CoursesOfAnEvent.Point> points) {
	}

	/** Which point is what, for every point of the course at once. */
	record Kinds(List<KindOfAPoint> points) {
	}

	record KindOfAPoint(Long id, String kind) {
	}

	@GetMapping("/api/races/{id}/course")
	@RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)
	@Transactional(readOnly = true)
	ResponseEntity<?> course(@PathVariable long id) {
		ResponseEntity<?> kept = kept(id);

		return kept.getStatusCode() == HttpStatus.NOT_FOUND
				&& db.sql("select id from race where id = ?").param(id).query(Long.class).optional().isPresent()
						? ResponseEntity.ok(new NoCourse(id, true))
						: kept;
	}

	/**
	 * The file put on the race, in the place of the one that stood. <b>Read and measured before the transaction
	 * begins</b>: what that costs is the file's to choose, and nobody else waits for a connection over it.
	 */
	@PostMapping(path = "/api/races/{id}/course", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)
	ResponseEntity<?> put(@PathVariable long id, @RequestPart(name = "file", required = false) MultipartFile sent)
			throws IOException {
		if (sent == null || sent.isEmpty()) {
			return no(new NotComplete(RaceWriteApi.THE_FORM_IS_NOT_COMPLETE, List.of("file")));
		}

		if (sent.getSize() > AT_MOST_BYTES) {
			return no(new Refused(THE_COURSE_IS_TOO_BIG));
		}

		byte[] bytes = sent.getBytes();
		CourseFile file;

		try {
			file = CourseFile.of(bytes);
		}
		catch (NotACourse why) {
			return no(new Refused(why.getMessage()));
		}

		CourseMeasured measured = CourseMeasured.of(file);

		return inOneTransaction
				.execute(status -> stored(id, aName(sent.getOriginalFilename()), bytes, file, measured));
	}

	private ResponseEntity<?> stored(long id, String name, byte[] bytes, CourseFile file, CourseMeasured measured) {
		if (!theRaceUnderALock(id)) {
			return ResponseEntity.notFound().build();
		}

		List<Placed> points = asTheyWereCalled(id, measured.points());
		db.sql("delete from course where race_id = ?").param(id).update();
		write(id, name, bytes, measured, forAWatch(file, points), points);

		return kept(id);
	}

	private static byte[] forAWatch(CourseFile file, List<Placed> points) {
		try {
			return CourseForAWatch.of(file.track(), points);
		}
		catch (XMLStreamException cannot) {
			throw new IllegalStateException(cannot);
		}
	}

	/**
	 * What stands at each point. Every point is named, so that a screen that was drawn before the file was replaced cannot
	 * change half of the new one.
	 */
	@PutMapping("/api/races/{id}/course")
	@RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)
	@Transactional(rollbackFor = Exception.class)
	ResponseEntity<?> change(@PathVariable long id, @RequestBody Kinds typed) throws NotACourse, XMLStreamException {
		if (typed.points() == null || typed.points().stream()
				.anyMatch(point -> point == null || point.id() == null || point.kind() == null)) {
			return no(new NotComplete(RaceWriteApi.THE_FORM_IS_NOT_COMPLETE, List.of("points")));
		}

		Map<Long, PointKind> kinds = new HashMap<>();

		for (KindOfAPoint point : typed.points()) {
			Optional<PointKind> kind = PointKind.of(point.kind());

			if (kind.isEmpty()) {
				return no(new Refused(RaceWriteApi.THE_KIND_IS_NOT_KNOWN));
			}

			kinds.put(point.id(), kind.get());
		}

		if (!theRaceUnderALock(id)) {
			return ResponseEntity.notFound().build();
		}

		Optional<byte[]> original = db.sql("select original from course where race_id = ?").param(id)
				.query((row, one) -> row.getBytes(1)).optional();

		if (original.isEmpty()) {
			return ResponseEntity.notFound().build();
		}

		Map<Long, Placed> standing = pointsOf(id);

		if (typed.points().size() != kinds.size() || !kinds.keySet().equals(standing.keySet())) {
			return no(new Refused(THE_POINTS_ARE_NOT_OF_THIS_COURSE));
		}

		List<Placed> points = new ArrayList<>();

		standing.forEach((point, was) -> {
			db.sql("update course_point set kind = ? where id = ?").params(kinds.get(point).code(), point).update();
			points.add(new Placed(was.name(), kinds.get(point), was.lat(), was.lon(), was.alongM()));
		});

		db.sql("update course set for_a_watch = ? where race_id = ?")
				.params(CourseForAWatch.of(CourseFile.of(original.get()).track(), points), id).update();

		return kept(id);
	}

	/** Gone at once with its file, its points and its pictures; a race with no course is already as it was asked to be. */
	@DeleteMapping("/api/races/{id}/course")
	@RightIsNeeded(EventWriteApi.OVER_THE_EVENTS)
	@Transactional
	ResponseEntity<?> remove(@PathVariable long id) {
		if (!theRaceUnderALock(id)) {
			return ResponseEntity.notFound().build();
		}

		db.sql("delete from course where race_id = ?").param(id).update();

		return ResponseEntity.noContent().build();
	}

	/** Two hands on one race's course wait for each other, and the race cannot be deleted under either. */
	private boolean theRaceUnderALock(long id) {
		return db.sql("select id from race where id = ? for no key update").param(id).query(Long.class).optional()
				.isPresent();
	}

	/** In the order the course comes by them, by the key of each. */
	private Map<Long, Placed> pointsOf(long race) {
		Map<Long, Placed> points = new LinkedHashMap<>();

		db.sql("select p.id, p.name, p.kind, p.lat, p.lon, p.along_m from course_point p"
						+ " join course c on c.id = p.course_id where c.race_id = ? order by p.along_m, p.position")
				.param(race)
				.query(row -> {
					points.put(row.getLong(1), new Placed(row.getString(2), PointKind.of(row.getString(3)).orElseThrow(),
							row.getDouble(4), row.getDouble(5), row.getInt(6)));
				});

		return points;
	}

	/** The points of a new file, each of a name that stood before keeping what the administration said it was. */
	private List<Placed> asTheyWereCalled(long race, List<Placed> points) {
		Map<String, PointKind> before = new HashMap<>();
		pointsOf(race).values().forEach(point -> before.put(point.name(), point.kind()));

		return points.stream().map(point -> new Placed(point.name(), before.getOrDefault(point.name(), point.kind()),
				point.lat(), point.lon(), point.alongM())).toList();
	}

	private void write(long race, String name, byte[] original, CourseMeasured measured, byte[] forAWatch,
			List<Placed> points) {
		CourseMeasured.Climb climb = measured.climb();
		long course = db.sql("insert into course (race_id, file_name, original, for_a_watch, added_at, length_m, ascent_m,"
						+ " descent_m, climb_gain_m, climb_from_m, climb_to_m, apart_m, line_lat, line_lon, line_ele,"
						+ " line_along) values (:race, :name, :original, :watch, :now, :length, :ascent, :descent, :gain,"
						+ " :from, :to, :apart, :lat, :lon, :ele, :along) returning id")
				.param("race", race).param("name", name).param("original", original).param("watch", forAWatch)
				.param("now", Timestamp.from(clock.instant())).param("length", (int) Math.round(measured.lengthM()))
				.param("ascent", measured.ascentM()).param("descent", measured.descentM())
				.param("gain", climb == null ? null : climb.gainM()).param("from", climb == null ? null : climb.fromM())
				.param("to", climb == null ? null : climb.toM()).param("apart", measured.apartM())
				.param("lat", measured.line().lat()).param("lon", measured.line().lon())
				.param("ele", measured.line().ele()).param("along", measured.line().along())
				.query(Long.class).single();

		for (int at = 0; at < points.size(); at++) {
			Placed point = points.get(at);
			db.sql("insert into course_point (course_id, position, name, kind, lat, lon, along_m)"
							+ " values (?, ?, ?, ?, ?, ?, ?)")
					.params(course, at, point.name(), point.kind().code(), point.lat(), point.lon(), point.alongM())
					.update();
		}
	}

	/** The last part of what the browser called it, for the administration to know it by; never the name of anything here. */
	private static String aName(String sent) {
		String name = String.valueOf(sent).replaceAll("^.*[/\\\\]", "").replaceAll("\\p{Cntrl}", "").strip();

		return name.isEmpty() ? "gpx" : name.substring(0, Math.min(name.length(), A_FILE_NAME_AT_MOST)).strip();
	}

	/** 404 where there is no course to answer, whether or not there is a race; the reading route tells the two apart. */
	private ResponseEntity<?> kept(long race) {
		return db.sql("select c.file_name, octet_length(c.original), c.added_at, c.length_m, c.ascent_m, c.descent_m,"
						+ " r.kind, r.distance_km, r.ascent_m, r.descent_m, r.event_id"
						+ " from course c join race r on r.id = c.race_id where r.id = ?")
				.param(race)
				.query((row, one) -> {
					CourseAsKept course = CourseAsKept.of(row.getInt(4), row.getString(7), row.getBigDecimal(8));
					Measures measured = new Measures(CourseAsKept.kilometres(row.getInt(4)),
							row.getObject(5, Integer.class), row.getObject(6, Integer.class));
					Measures entered = new Measures(course.ofALength() ? row.getBigDecimal(8) : null, row.getInt(9),
							row.getInt(10));

					return new Kept(race, row.getString(1), row.getInt(2),
							row.getTimestamp(3).toInstant().atZone(SeasonClock.ZONE).toOffsetDateTime(), measured, entered,
							warnings(course, measured, entered), maps.stateOf(row.getLong(11)), points(race, course));
				})
				.optional().<ResponseEntity<?>>map(ResponseEntity::ok).orElseGet(() -> ResponseEntity.notFound().build());
	}

	private List<CoursesOfAnEvent.Point> points(long race, CourseAsKept course) {
		return pointsOf(race).entrySet().stream().map(point -> new CoursesOfAnEvent.Point(point.getKey(),
				point.getValue().name(), point.getValue().kind().code(), course.km(point.getValue().alongM()),
				point.getValue().lat(), point.getValue().lon())).toList();
	}

	private static List<String> warnings(CourseAsKept course, Measures measured, Measures entered) {
		List<String> warnings = new ArrayList<>();

		if (course.differs()) {
			warnings.add(THE_LENGTH_DIFFERS);
		}

		if (measured.ascentM() == null) {
			warnings.add(THE_COURSE_HAS_NO_HEIGHTS);
		}
		else if (farApart(measured.ascentM(), entered.ascentM()) || farApart(measured.descentM(), entered.descentM())) {
			warnings.add(THE_ASCENT_DIFFERS);
		}

		return warnings;
	}

	private static boolean farApart(int measured, int entered) {
		return Math.abs(measured - entered) > Math.max(METRES_THAT_SAY_NOTHING, A_TENTH * entered);
	}

	private static ResponseEntity<?> no(Object why) {
		return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(why);
	}
}
