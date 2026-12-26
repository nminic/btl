package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V137 RUN OVER EVENTS AND RACES THAT ALREADY STAND, one of every kind of either; what the server before it goes on
 * writing; and a row that breaks each of its constraints.
 */
class ARaceStartsAtAnHourOverRacesAlreadyThereTest extends DatabaseTest {

	private static final String THE_EVENTS = "select (to_jsonb(e) - 'start_time')::text from btl_event e order by id";

	private static final String THE_RACES = "select (to_jsonb(r) - 'start_time' - 'cutoff_seconds')::text from race r"
			+ " order by id";

	@Autowired
	JdbcTemplate jdbc;

	private void event(String kind) {
		db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
				+ " ('zatecen-" + kind + "', 'Zatečen', date '2027-05-02', (select id from place where rank = 1), '"
				+ kind + "', false, '', '')").update();
	}

	/** As the server before V137 writes one: it names neither of the new columns. */
	private void race(String kind, int limit, String km) {
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m)"
				+ " select id, '" + kind + "', false, date, '" + kind + "', " + limit + ", " + km + ", 40, 40"
				+ " from btl_event where slug = 'zatecen-race'").update();
	}

	private void oneOfEverything() {
		List.of("race", "training", "gathering").forEach(this::event);
		race("length", 0, "42.203");
		race("time", 21600, "0");
		race("free", 0, "0");
	}

	@Test
	void whatStoodStaysAsItWasWithNoHourAndNoLimit() {
		jdbc.execute("alter table race drop column start_time cascade, drop column cutoff_seconds cascade");
		jdbc.execute("alter table btl_event drop column start_time cascade");
		/* Dropping the column takes the trigger that compares it; V137 found V134's standing there. */
		jdbc.execute("create trigger btl_event_calendar_entry_changes before update on btl_event for each row"
				+ " execute function the_calendar_entry_of_an_event_changes()");
		oneOfEverything();
		jdbc.execute("set constraints all immediate");

		List<String> events = db.sql(THE_EVENTS).query(String.class).list();
		List<String> races = db.sql(THE_RACES).query(String.class).list();

		assertThat(events).hasSizeGreaterThanOrEqualTo(3);
		assertThat(races).hasSizeGreaterThanOrEqualTo(3);

		jdbc.execute(migrationSql("137"));

		assertThat(db.sql(THE_EVENTS).query(String.class).list()).isEqualTo(events);
		assertThat(db.sql(THE_RACES).query(String.class).list()).isEqualTo(races);
		assertThat(db.sql("select count(*) from race where start_time is not null or cutoff_seconds <> 0")
				.query(Long.class).single()).isZero();
		assertThat(db.sql("select count(*) from btl_event where start_time is not null").query(Long.class).single())
				.isZero();
	}

	/** A return to the older server: it writes and turns one kind into another over rows that carry what it cannot name. */
	@Test
	void theServerBeforeItGoesOnWriting() {
		oneOfEverything();
		db.sql("update race set start_time = '09:00', cutoff_seconds = 3600 where name = 'length'").update();
		db.sql("update btl_event set start_time = '18:00' where slug = 'zatecen-training'").update();

		assertThat(db.sql("update race set kind = 'time', limit_seconds = 7200, distance_km = 0 where name = 'length'")
				.update()).isOne();
		assertThat(db.sql("update btl_event set kind = 'race' where slug = 'zatecen-training'").update()).isOne();
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"race_start_is_a_whole_minute | update race set start_time = '09:00:01'",
			"race_start_is_a_whole_minute | update race set start_time = '09:00:00.5'",
			"race_start_is_a_whole_minute | update race set start_time = '24:00'",
			"race_cutoff_not_negative | update race set cutoff_seconds = -1",
			"cutoff_seconds | update race set cutoff_seconds = null",
			"btl_event_start_is_a_whole_minute | update btl_event set start_time = '18:30:30'",
			"btl_event_start_is_a_whole_minute | update btl_event set start_time = '24:00'"})
	void aRowThatBreaksAConstraintIsRefusedByIt(String constraint, String sql) {
		oneOfEverything();

		assertThatThrownBy(() -> db.sql(sql).update()).isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(constraint);
	}

	@ParameterizedTest
	@CsvSource({"00:00", "09:05", "23:59"})
	void aWholeMinuteOfTheDayGoesIn(String hour) {
		oneOfEverything();

		assertThat(db.sql("update race set start_time = cast(? as time), cutoff_seconds = 1").param(hour).update())
				.isGreaterThanOrEqualTo(3);
		assertThat(db.sql("update btl_event set start_time = cast(? as time)").param(hour).update())
				.isGreaterThanOrEqualTo(3);
	}
}
