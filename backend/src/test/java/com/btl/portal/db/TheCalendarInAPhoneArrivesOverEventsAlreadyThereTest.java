package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V134 RUN OVER EVENTS, RACES AND ANNOUNCEMENTS THAT ALREADY STAND, which is what production has and an empty
 * container has not.
 *
 * <p>What V134 made is taken away first, and what that is is READ OUT OF V134: every table and every function it creates
 * (a function takes its triggers with it) and the one column it adds. That nothing was left behind is said by the
 * migration itself, which could not create a second time what was still there.
 */
class TheCalendarInAPhoneArrivesOverEventsAlreadyThereTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private static List<String> made(String what, String by) {
		return Pattern.compile("(?m)^create " + what + " (\\w+)").matcher(by).results().map(one -> one.group(1)).toList();
	}

	private List<String> events() {
		return db.sql("select (to_jsonb(e) - 'changed_at')::text from btl_event e order by id").query(String.class).list();
	}

	private List<String> rowsOf(String table) {
		return db.sql("select t::text from " + table + " t order by t.id").query(String.class).list();
	}

	@Test
	void whatStoodStaysAsItWasAndTheEventsBeginWithTheMomentOfTheMigration() {
		String v134 = migrationSql("134");

		assertThat(made("table", v134)).hasSize(2);
		assertThat(made("function", v134)).hasSize(5);
		made("table", v134).forEach(one -> jdbc.execute("drop table " + one + " cascade"));
		made("function", v134).forEach(one -> jdbc.execute("drop function " + one + "() cascade"));
		/* What V135 added on top of them would write into a table that is not there. */
		made("function", migrationSql("135")).forEach(one -> jdbc.execute("drop function " + one + "() cascade"));
		jdbc.execute("alter table btl_event drop column changed_at");

		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
				+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
				+ " health_statement_at) values ('001343', 'Probni', 'Zateceni', 'M', date '1982-02-02',"
				+ " (select id from place where rank = 1), 2027, '0011223344001343', '', false, 'none', 'Otac', 'Ulica 1',"
				+ " 'M', timestamptz '2026-09-01 10:00:00+00')").update();

		for (String day : List.of("2019-04-14", "2027-05-02")) {
			db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
					+ " ('zatecen-" + day + "', 'Zatečen', date '" + day + "', (select id from place where rank = 1),"
					+ " 'race', false, '', '')").update();
			db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m)"
					+ " select id, 'Zatečena', false, date, 'length', 0, 10, 0, 0 from btl_event where slug = 'zatecen-" + day
					+ "'").update();
		}

		db.sql("insert into attending (race_id, competitor_id) select r.id, c.id from race r join btl_event e on"
				+ " e.id = r.event_id, competitor c where e.slug = 'zatecen-2027-05-02' and c.member_number = '001343'")
				.update();
		jdbc.execute("set constraints all immediate");

		List<String> events = events();
		List<String> races = rowsOf("race");
		List<String> announcements = rowsOf("attending");

		assertThat(events).hasSizeGreaterThanOrEqualTo(2);
		assertThat(announcements).isNotEmpty();

		jdbc.execute(v134);

		assertThat(events()).isEqualTo(events);
		assertThat(rowsOf("race")).isEqualTo(races);
		assertThat(rowsOf("attending")).isEqualTo(announcements);
		assertThat(db.sql("select count(*) from btl_event where changed_at <> now()").query(Long.class).single())
				.as("every event that stood carries the moment of the migration").isZero();
		assertThat(rowsOf("calendar_cancelled")).as("nothing is told of what was deleted before").isEmpty();

		/* and an event that stood is told of from here on as one written after it */
		db.sql("insert into calendar_address (competitor_id, contents, salt, token_hash) select id, 'mine', ?, ? from"
				+ " competitor where member_number = '001343'").params("a".repeat(43), "1".repeat(64)).update();
		db.sql("delete from btl_event where slug = 'zatecen-2027-05-02'").update();

		assertThat(db.sql("select first_day || ' ' || (competitor_id is null) || ' ' || (cancelled_at > now()) from"
				+ " calendar_cancelled order by competitor_id nulls first").query(String.class).list())
				.containsExactly("2027-05-02 true true", "2027-05-02 false true");
	}
}
