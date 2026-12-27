package com.btl.portal.web;

import com.btl.portal.domain.course.CourseMeasured.Line;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.fasterxml.jackson.annotation.JsonRawValue;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * WHAT THE PAGE OF AN EVENT IS TOLD OF ITS COURSES AND OF THE MAP UNDER THEM, written out, so that the route can say in its
 * mark whether it has changed ({@link CoursesOfAnEventApi}).
 */
@Component
class CoursesOfAnEvent {

	private final JdbcClient db;

	private final EventMaps maps;

	private final ObjectMapper json;

	CoursesOfAnEvent(JdbcClient db, EventMaps maps, ObjectMapper json) {
		this.db = db;
		this.maps = maps;
		this.json = json;
	}

	/**
	 * One picture of the ground: its size on the page, and the parallels and meridians its edges lie on.
	 *
	 * @param url its public address, new whenever the picture is
	 */
	record Frame(String url, int width, int height, double west, double north, double east, double south,
			double metersPerPixel) {
	}

	/** Both sizes; a map with one of them missing is no map. */
	record Frames(Frame wide, Frame narrow) {
	}

	/** @param all the ground under all the courses at once, or null with one course and while it is not drawn */
	record EventMap(String state, Frames all, @JsonRawValue String places) {
	}

	record Point(long id, String name, String kind, BigDecimal km, double lat, double lon) {
	}

	record Climb(int gainM, BigDecimal fromKm, BigDecimal toKm) {
	}

	record ForAWatch(String url, int bytes) {
	}

	/** @param line four rows of whole numbers, the first of each as it is and every next one its difference */
	record Drawn(int[] lat, int[] lon, int[] ele, int[] m) {
	}

	record Course(long raceId, BigDecimal lengthKm, Drawn line, List<Point> points, Climb climb, int apartM, Frames maps,
			ForAWatch file) {
	}

	record Courses(EventMap map, List<Course> courses) {
	}

	private record Event(long id, String kind) {
	}

	/** As JSON, or nothing where no event answers at that address. */
	Optional<byte[]> at(String slug) {
		return db.sql("select id, kind from btl_event where slug = ?").param(slug)
				.query((row, one) -> new Event(row.getLong(1), row.getString(2))).optional()
				.map(event -> json.writeValueAsBytes(coursesOf(slug, event)));
	}

	private Courses coursesOf(String slug, Event event) {
		if (!WhatAnEventCarries.holdsRaces(event.kind())) {
			return new Courses(new EventMap(EventMaps.NONE, null, "[]"), List.of());
		}

		String state = maps.stateOf(event.id());
		Map<Long, Map<String, Frame>> frames = framesOf(event.id());
		Map<Long, List<Placed>> points = pointsOf(event.id());
		List<Course> courses = db.sql("select c.id, c.race_id, r.kind, r.distance_km, c.length_m, c.line_lat, c.line_lon,"
						+ " c.line_ele, c.line_along, c.climb_gain_m, c.climb_from_m, c.climb_to_m, c.apart_m,"
						+ " octet_length(c.for_a_watch)"
						+ " from course c join race r on r.id = c.race_id where r.event_id = ? order by r.date, r.id")
				.param(event.id())
				.query((row, one) -> course(slug, row, points, frames)).list();
		boolean ready = state.equals(EventMaps.READY);
		String places = db.sql("select places::text from event_map where event_id = ?").param(event.id())
				.query(String.class).optional().orElse("[]");

		return new Courses(new EventMap(state, ready ? both(frames.get(ALL_OF_THEM)) : null, places), courses);
	}

	/** No course has this number, so it stands for the picture of them all. */
	private static final long ALL_OF_THEM = 0;

	private Map<Long, Map<String, Frame>> framesOf(long event) {
		Map<Long, Map<String, Frame>> frames = new HashMap<>();

		db.sql("select coalesce(m.course_id, 0), m.size, '/api/photos/' || p.digest, m.width, m.height, m.west, m.north,"
						+ " m.east, m.south, m.meters_per_pixel"
						+ " from event_map_picture m join photo p on p.id = m.photo_id where m.event_id = ?")
				.param(event)
				.query(row -> {
					frames.computeIfAbsent(row.getLong(1), course -> new HashMap<>()).put(row.getString(2),
							new Frame(row.getString(3), row.getInt(4), row.getInt(5), row.getDouble(6), row.getDouble(7),
									row.getDouble(8), row.getDouble(9), row.getDouble(10)));
				});

		return frames;
	}

	private static Frames both(Map<String, Frame> sizes) {
		return sizes == null || sizes.size() < 2 ? null : new Frames(sizes.get("wide"), sizes.get("narrow"));
	}

	private record Placed(long id, String name, String kind, double lat, double lon, int alongM) {
	}

	private Map<Long, List<Placed>> pointsOf(long event) {
		Map<Long, List<Placed>> points = new HashMap<>();

		db.sql("select p.course_id, p.id, p.name, p.kind, p.lat, p.lon, p.along_m from course_point p"
						+ " join course c on c.id = p.course_id join race r on r.id = c.race_id where r.event_id = ?"
						+ " order by p.along_m, p.position")
				.param(event)
				.query(row -> {
					points.computeIfAbsent(row.getLong(1), course -> new ArrayList<>())
							.add(new Placed(row.getLong(2), row.getString(3), row.getString(4), row.getDouble(5),
									row.getDouble(6), row.getInt(7)));
				});

		return points;
	}

	private static Course course(String slug, ResultSet row, Map<Long, List<Placed>> points,
			Map<Long, Map<String, Frame>> frames) throws SQLException {
		long id = row.getLong(1);
		long race = row.getLong(2);
		CourseAsKept kept = CourseAsKept.of(row.getInt(5), row.getString(3), row.getBigDecimal(4));
		int[] along = whole(row, 9);

		for (int at = 0; at < along.length; at++) {
			along[at] = kept.metres(along[at]);
		}

		int gain = row.getInt(10);

		return new Course(race, kept.km(kept.lengthM()),
				differences(new Line(whole(row, 6), whole(row, 7), whole(row, 8), along)),
				points.getOrDefault(id, List.of()).stream().map(point -> new Point(point.id(), point.name(), point.kind(),
						kept.km(point.alongM()), point.lat(), point.lon())).toList(),
				gain == 0 ? null : new Climb(gain, kept.km(row.getInt(11)), kept.km(row.getInt(12))), row.getInt(13),
				both(frames.get(id)),
				new ForAWatch("/api/events/" + slug + "/courses/" + race + "/gpx", row.getInt(14)));
	}

	private static int[] whole(ResultSet row, int column) throws SQLException {
		Array numbers = row.getArray(column);

		return numbers == null ? null : Arrays.stream((Integer[]) numbers.getArray()).mapToInt(Integer::intValue).toArray();
	}

	private static Drawn differences(Line line) {
		return new Drawn(differences(line.lat()), differences(line.lon()), differences(line.ele()),
				differences(line.along()));
	}

	/** Of nothing, nothing: the heights of a course whose file does not say them. */
	private static int[] differences(int[] numbers) {
		if (numbers == null) {
			return null;
		}

		int[] differences = numbers.clone();

		for (int at = 1; at < numbers.length; at++) {
			differences[at] = numbers[at] - numbers[at - 1];
		}

		return differences;
	}
}
