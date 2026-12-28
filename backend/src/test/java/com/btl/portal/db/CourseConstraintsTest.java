package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE COURSE OF A RACE AND THE MAP UNDER IT (V150), every constraint on the four tables broken once on purpose.
 *
 * <p>Each violation is a row the tables take with one thing changed in it, so what refuses it is that thing; that the row
 * unchanged is taken is {@link #theRowEveryViolationIsMadeOfIsTaken}.
 */
class CourseConstraintsTest extends DatabaseTest {

	record Violation(String constraint, String evidence, String sql) {

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	static final List<String> TABLES = List.of("course", "course_point", "event_map", "event_map_picture");

	private static final String THE_FREE_RACE = "(select max(id) from race)";

	private static final String THE_COURSE = "(select max(id) from course)";

	private static final String THE_EVENT = "(select min(id) from btl_event where slug like 'staza-%')";

	private static final String THE_FREE_EVENT = "(select max(id) from btl_event where slug like 'staza-%')";

	private static final Map<String, Map<String, String>> A_ROW = Map.of(
			"course", of("id", "900001", "race_id", THE_FREE_RACE, "file_name", "'a.gpx'", "original", "'\\x01'",
					"for_a_watch", "'\\x01'", "added_at", "now()", "length_m", "1000", "ascent_m", "0", "descent_m", "0",
					"climb_gain_m", "null", "climb_from_m", "null", "climb_to_m", "null", "apart_m", "0",
					"line_lat", "'{1,2}'", "line_lon", "'{1,2}'", "line_ele", "'{1,2}'", "line_along", "'{0,2}'"),
			"course_point", of("id", "900001", "course_id", THE_COURSE, "position", "2", "name", "''", "kind", "'aid'",
					"lat", "45", "lon", "20", "along_m", "0"),
			"event_map", of("event_id", THE_FREE_EVENT, "drawn_of", "'{}'", "tried_of", "'{}'", "failures", "0", "retry_at",
					"null", "places", "'[]'"),
			"event_map_picture", of("id", "900001", "event_id", THE_EVENT, "course_id", "null", "size", "'narrow'", "width",
					"652", "height", "600", "west", "18", "north", "46", "east", "19", "south", "45", "meters_per_pixel", "9",
					"photo_id", "null"));

	private static final Set<String> MAY_BE_NULL = Set.of("ascent_m", "descent_m", "line_ele", "climb_gain_m",
			"climb_from_m", "climb_to_m", "retry_at", "photo_id", "event_map_picture.course_id");

	private static Map<String, String> of(String... pairs) {
		Map<String, String> row = new LinkedHashMap<>();

		for (int at = 0; at < pairs.length; at += 2) {
			row.put(pairs[at], pairs[at + 1]);
		}

		return row;
	}

	private static String row(String table, String... changed) {
		Map<String, String> row = new LinkedHashMap<>(A_ROW.get(table));
		row.putAll(of(changed));

		return "insert into " + table + " (" + String.join(", ", row.keySet()) + ") values ("
				+ String.join(", ", row.values()) + ")";
	}

	private static Violation broken(String constraint, String... changed) {
		String table = TABLES.reversed().stream().filter(one -> constraint.startsWith(one + "_")).findFirst().orElseThrow();

		return new Violation(constraint, constraint, row(table, changed));
	}

	/** An event with a race that has a course and one that has none, its map with one picture; and an event with no map. */
	@BeforeEach
	void aCourseAndItsMap() {
		for (String slug : List.of("staza-prva", "staza-druga")) {
			db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured, description, link)"
							+ " values (?, 'Događaj', date '2027-04-10', (select id from place where rank = 1), null, null,"
							+ " 'race', false, '', '')").param(slug).update();
		}

		for (int race = 0; race < 2; race++) {
			db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m)"
					+ " values (" + THE_EVENT + ", 'Trka', false, date '2027-04-10', 'length', 0, 10, 0, 0)").update();
		}

		db.sql(row("course", "id", "800001", "race_id", "(select min(id) from race where event_id = " + THE_EVENT + ")"))
				.update();
		db.sql(row("course_point", "id", "800001", "position", "1")).update();
		db.sql(row("event_map", "event_id", THE_EVENT)).update();
		db.sql(row("event_map_picture", "id", "800001", "size", "'wide'")).update();
	}

	static List<Violation> violations() {
		List<Violation> all = new ArrayList<>(List.of(
				broken("course_pk", "id", "800001"),
				broken("course_one_per_race", "race_id", "(select race_id from course)"),
				broken("course_race_fk", "race_id", "-1"),
				broken("course_file_name_shape", "file_name", "'  '"),
				broken("course_file_name_shape", "file_name", "'" + "č".repeat(201) + "'"),
				broken("course_original_at_most_five_megabytes", "original", "''"),
				broken("course_original_at_most_five_megabytes", "original",
						"convert_to(repeat('a', 5242881), 'UTF8')"),
				broken("course_measures_not_negative", "length_m", "0"),
				broken("course_measures_not_negative", "ascent_m", "-1"),
				broken("course_measures_not_negative", "descent_m", "-1"),
				broken("course_measures_not_negative", "apart_m", "-1"),
				broken("course_climb_whole_or_none", "climb_gain_m", "10"),
				broken("course_climb_whole_or_none", "climb_from_m", "0", "climb_to_m", "10"),
				broken("course_heights_whole_or_none", "line_ele", "null"),
				broken("course_heights_whole_or_none", "ascent_m", "null"),
				broken("course_heights_whole_or_none", "descent_m", "null", "line_ele", "null"),
				broken("course_heights_whole_or_none", "ascent_m", "null", "descent_m", "null", "line_ele", "null",
						"climb_gain_m", "10", "climb_from_m", "0", "climb_to_m", "10"),
				broken("course_line_of_one_length", "line_lat", "'{1}'", "line_lon", "'{1}'", "line_ele", "'{1}'",
						"line_along", "'{0}'"),
				broken("course_line_of_one_length", "line_lon", "'{1}'"),
				broken("course_line_of_one_length", "line_ele", "'{1,2,3}'"),
				broken("course_line_of_one_length", "line_along", "'{}'"),
				broken("course_point_pk", "id", "800001"),
				broken("course_point_course_fk", "course_id", "-1"),
				broken("course_point_one_per_place", "position", "1"),
				broken("course_point_name_length", "name", "'" + "č".repeat(121) + "'"),
				broken("course_point_kind_known", "kind", "'bar'"),
				broken("course_point_along_not_negative", "along_m", "-1"),
				broken("event_map_pk", "event_id", THE_EVENT),
				broken("event_map_event_fk", "event_id", "-1"),
				broken("event_map_failures_counted", "failures", "-1"),
				broken("event_map_places_are_a_list", "places", "'{}'"),
				broken("event_map_picture_pk", "id", "800001"),
				broken("event_map_picture_map_fk", "event_id", THE_FREE_EVENT),
				broken("event_map_picture_course_fk", "course_id", "-1"),
				broken("event_map_picture_photo_fk", "photo_id", "-1"),
				/* a second picture of all of them: a null is the same null here */
				broken("event_map_picture_once", "size", "'wide'"),
				broken("event_map_picture_size_known", "size", "'tall'"),
				broken("event_map_picture_covers_ground", "width", "0"),
				broken("event_map_picture_covers_ground", "height", "0"),
				broken("event_map_picture_covers_ground", "west", "19"),
				broken("event_map_picture_covers_ground", "south", "46"),
				broken("event_map_picture_covers_ground", "meters_per_pixel", "0")));

		for (String table : TABLES) {
			for (String column : A_ROW.get(table).keySet()) {
				if (!MAY_BE_NULL.contains(column) && !MAY_BE_NULL.contains(table + "." + column)) {
					all.add(new Violation(table + "_" + column + "_not_null", "column \"" + column + "\"",
							row(table, column, "null")));
				}
			}
		}

		return all;
	}

	@Test
	void theRowEveryViolationIsMadeOfIsTaken() {
		for (String table : TABLES) {
			assertThat(db.sql(row(table)).update()).as(table).isOne();
		}
	}

	/** And each limit is a limit: what is exactly on it is taken. */
	@Test
	void whatIsExactlyOnTheLimitIsTaken() {
		assertThat(db.sql(row("course", "file_name", "'" + "č".repeat(200) + "'", "original",
				"convert_to(repeat('a', 5242880), 'UTF8')", "length_m", "1", "climb_gain_m", "10", "climb_from_m", "0",
				"climb_to_m", "10")).update()).isOne();
		assertThat(db.sql(row("course_point", "name", "'" + "č".repeat(120) + "'")).update()).isOne();
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql(violation.sql()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	/** The floor under the list above, read out of the database; the trigger on the pictures acts and refuses nothing. */
	@Test
	void everyConstraintOnTheTablesHasARowThatBreaksIt() {
		List<String> declared = withoutTheConstraintTriggersThatAct(TABLES.stream()
				.flatMap(table -> db.sql("select conname from pg_constraint where conrelid = cast(? as regclass)")
						.param(table).query(String.class).list().stream())
				.toList());

		assertThat(violations().stream().map(Violation::constraint).collect(Collectors.toSet()))
				.isNotEmpty().containsExactlyInAnyOrderElementsOf(declared);
	}
}
