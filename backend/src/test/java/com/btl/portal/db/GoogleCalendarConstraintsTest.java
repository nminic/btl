package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** THE FOUR TABLES OF V139, a row that breaks each of their constraints, and what is left behind by whoever goes. */
class GoogleCalendarConstraintsTest extends DatabaseTest {

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String sql) {
			return new Violation(constraint, constraint, sql);
		}

		static Violation notNull(String table, String column, String sql) {
			return new Violation(table + "_" + column + "_not_null", "column \"" + column + "\"", sql);
		}

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	static final List<String> TABLES = List.of("google_calendar", "google_calendar_entry", "google_calendar_leaving",
			"google_calendar_start");

	private static String memberNumbered(String number) {
		return "(select id from competitor where member_number = '" + number + "')";
	}

	private static final String HAS_ONE = memberNumbered("001381");

	private static final String HAS_NONE = memberNumbered("001382");

	private static final String A_HASH = "'" + "1".repeat(64) + "'";

	private static final String ANOTHER = "'" + "2".repeat(64) + "'";

	private static final String NO_HASH = "'" + "g".repeat(64) + "'";

	private static final String SEALED = "'v1.Az09_-'";

	private static final String A_DAY = "date '2027-05-05'";

	private static String start(String... values) {
		return "insert into google_calendar_start (competitor_id, state_sha256, browser_sha256, contents, language,"
				+ " expires_at) values (" + String.join(", ", values) + ")";
	}

	private static String calendar(String... values) {
		return "insert into google_calendar (competitor_id, contents, state, sealed_grant, calendar_id, failures, held_by,"
				+ " held_until) values (" + String.join(", ", values) + ")";
	}

	private static String entry(String... values) {
		return "insert into google_calendar_entry (competitor_id, google_id, day, sent_sha256) values ("
				+ String.join(", ", values) + ")";
	}

	private static String leaving(String... values) {
		return "insert into google_calendar_leaving (id, member, sealed_grant, left_at) values (" + String.join(", ", values)
				+ ")";
	}

	@BeforeEach
	void aStartACalendarAnEntryAndOneWhoLeft() {
		for (String number : List.of("001381", "001382")) {
			db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
					+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name,"
					+ " address, shirt_size, health_statement_at) values ('" + number + "', 'Probni', 'Zeljko', 'M',"
					+ " date '1990-01-01', (select id from place where rank = 1), 2027, '0011223344" + number + "',"
					+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')").update();
		}

		db.sql(start(HAS_ONE, ANOTHER, ANOTHER, "'all'", "'sr'", "now()")).update();
		db.sql(calendar(HAS_ONE, "'all'", "'on'", SEALED, "'a-calendar'", "0", "null", "null")).update();
		db.sql(entry(HAS_ONE, "'btlr1'", A_DAY, A_HASH)).update();
		db.sql(leaving("138001", "1", SEALED, "now()")).update();
	}

	static List<Violation> violations() {
		return List.of(
				Violation.of("google_calendar_start_pk", start(HAS_ONE, A_HASH, A_HASH, "'all'", "'sr'", "now()")),
				Violation.of("google_calendar_start_competitor_fk", start("999999", A_HASH, A_HASH, "'all'", "'sr'", "now()")),
				Violation.of("google_calendar_start_state_unique", start(HAS_NONE, ANOTHER, A_HASH, "'all'", "'sr'", "now()")),
				Violation.of("google_calendar_start_state_is_a_sha256",
						start(HAS_NONE, NO_HASH, A_HASH, "'all'", "'sr'", "now()")),
				Violation.of("google_calendar_start_browser_is_a_sha256",
						start(HAS_NONE, A_HASH, NO_HASH, "'all'", "'sr'", "now()")),
				Violation.of("google_calendar_start_contents_known",
						start(HAS_NONE, A_HASH, A_HASH, "'whole'", "'sr'", "now()")),
				Violation.of("google_calendar_start_language_known",
						start(HAS_NONE, A_HASH, A_HASH, "'all'", "'de'", "now()")),
				Violation.notNull("google_calendar_start", "competitor_id",
						start("null", A_HASH, A_HASH, "'all'", "'sr'", "now()")),
				Violation.notNull("google_calendar_start", "state_sha256",
						start(HAS_NONE, "null", A_HASH, "'all'", "'sr'", "now()")),
				Violation.notNull("google_calendar_start", "browser_sha256",
						start(HAS_NONE, A_HASH, "null", "'all'", "'sr'", "now()")),
				Violation.notNull("google_calendar_start", "contents",
						start(HAS_NONE, A_HASH, A_HASH, "null", "'sr'", "now()")),
				Violation.notNull("google_calendar_start", "language",
						start(HAS_NONE, A_HASH, A_HASH, "'all'", "null", "now()")),
				Violation.notNull("google_calendar_start", "expires_at",
						start(HAS_NONE, A_HASH, A_HASH, "'all'", "'sr'", "null")),
				Violation.of("google_calendar_pk", calendar(HAS_ONE, "'all'", "'broken'", SEALED, "null", "0", "null", "null")),
				Violation.of("google_calendar_competitor_fk",
						calendar("999999", "'all'", "'broken'", SEALED, "null", "0", "null", "null")),
				Violation.of("google_calendar_contents_known",
						calendar(HAS_NONE, "'whole'", "'broken'", SEALED, "null", "0", "null", "null")),
				Violation.of("google_calendar_state_known",
						calendar(HAS_NONE, "'all'", "'none'", SEALED, "null", "0", "null", "null")),
				/* a permission as Google writes it, which is what must never be kept */
				Violation.of("google_calendar_grant_is_sealed",
						calendar(HAS_NONE, "'all'", "'broken'", "'1//0g-abc'", "null", "0", "null", "null")),
				Violation.of("google_calendar_on_stands_somewhere",
						calendar(HAS_NONE, "'all'", "'on'", SEALED, "null", "0", "null", "null")),
				Violation.of("google_calendar_failures_counted",
						calendar(HAS_NONE, "'all'", "'broken'", SEALED, "null", "-1", "null", "null")),
				Violation.of("google_calendar_held_until_a_moment",
						calendar(HAS_NONE, "'all'", "'broken'", SEALED, "null", "0", "gen_random_uuid()", "null")),
				Violation.of("google_calendar_held_until_a_moment",
						calendar(HAS_NONE, "'all'", "'broken'", SEALED, "null", "0", "null", "now()")),
				Violation.notNull("google_calendar", "competitor_id",
						calendar("null", "'all'", "'broken'", SEALED, "null", "0", "null", "null")),
				Violation.notNull("google_calendar", "contents",
						calendar(HAS_NONE, "null", "'broken'", SEALED, "null", "0", "null", "null")),
				Violation.notNull("google_calendar", "state",
						calendar(HAS_NONE, "'all'", "null", SEALED, "null", "0", "null", "null")),
				Violation.notNull("google_calendar", "sealed_grant",
						calendar(HAS_NONE, "'all'", "'broken'", "null", "null", "0", "null", "null")),
				Violation.notNull("google_calendar", "failures",
						calendar(HAS_NONE, "'all'", "'broken'", SEALED, "null", "null", "null", "null")),
				Violation.of("google_calendar_entry_pk", entry(HAS_ONE, "'btlr1'", A_DAY, A_HASH)),
				Violation.of("google_calendar_entry_calendar_fk", entry(HAS_NONE, "'btlr1'", A_DAY, A_HASH)),
				Violation.of("google_calendar_entry_id_shape", entry(HAS_ONE, "'btlw1'", A_DAY, A_HASH)),
				Violation.of("google_calendar_entry_id_shape", entry(HAS_ONE, "'btl1'", A_DAY, A_HASH)),
				Violation.of("google_calendar_entry_sent_is_a_sha256", entry(HAS_ONE, "'btlr2'", A_DAY, NO_HASH)),
				Violation.notNull("google_calendar_entry", "competitor_id", entry("null", "'btlr2'", A_DAY, A_HASH)),
				Violation.notNull("google_calendar_entry", "google_id", entry(HAS_ONE, "null", A_DAY, A_HASH)),
				Violation.notNull("google_calendar_entry", "day", entry(HAS_ONE, "'btlr2'", "null", A_HASH)),
				Violation.notNull("google_calendar_entry", "sent_sha256", entry(HAS_ONE, "'btlr2'", A_DAY, "null")),
				Violation.of("google_calendar_leaving_pk", leaving("138001", "1", SEALED, "now()")),
				Violation.of("google_calendar_leaving_grant_is_sealed", leaving("138002", "1", "'1//0g-abc'", "now()")),
				Violation.notNull("google_calendar_leaving", "id", leaving("null", "1", SEALED, "now()")),
				Violation.notNull("google_calendar_leaving", "member", leaving("138002", "null", SEALED, "now()")),
				Violation.notNull("google_calendar_leaving", "sealed_grant", leaving("138002", "1", "null", "now()")),
				Violation.notNull("google_calendar_leaving", "left_at", leaving("138002", "1", SEALED, "null")));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql(violation.sql()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	@Test
	void aRowThatBreaksNothingGoesIn() {
		assertThat(db.sql(start(HAS_NONE, A_HASH, ANOTHER, "'mine'", "'en'", "now()")).update()).isOne();
		assertThat(db.sql(calendar(HAS_NONE, "'mine'", "'connecting'", SEALED, "null", "3", "gen_random_uuid()", "now()"))
				.update()).isOne();
		assertThat(db.sql(entry(HAS_NONE, "'btlr1'", A_DAY, A_HASH)).update()).isOne();
		assertThat(db.sql(leaving("138002", "1", SEALED, "now()")).update()).isOne();
	}

	/** The floor under the list above, read out of the database. */
	@Test
	void everyConstraintOnTheFourTablesHasARowThatBreaksIt() {
		List<String> declared = db.sql("select con.conname from pg_constraint con join pg_class c on c.oid = con.conrelid"
				+ " where c.relname in (:tables)").param("tables", TABLES).query(String.class).list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(covered).isNotEmpty().containsExactlyInAnyOrderElementsOf(declared);
	}

	/** Google still has to be told, and by then he is nowhere else. */
	@Test
	void aDeletedMemberTakesEverythingOfItAndLeavesWhatGoogleIsToBeTold() {
		long member = db.sql("select id from competitor where member_number = '001381'").query(Long.class).single();
		db.sql("delete from competitor where id = ?").param(member).update();

		assertThat(db.sql("select (select count(*) from google_calendar where competitor_id = :id)"
						+ " + (select count(*) from google_calendar_entry where competitor_id = :id)"
						+ " + (select count(*) from google_calendar_start where competitor_id = :id)").param("id", member)
				.query(Long.class).single()).isZero();
		assertThat(db.sql("select sealed_grant || ' ' || calendar_id from google_calendar_leaving where member = ?")
				.param(member).query(String.class).list()).containsExactly("v1.Az09_- a-calendar");
	}

	private String leftBy(String what) {
		db.sql(what).update();

		return db.sql("select coalesce(string_agg(concat_ws(' ', sealed_grant, calendar_id, retry_at = '2027-01-01T10:00:00Z'),"
				+ " ', '), 'nothing') from google_calendar_leaving where member = " + HAS_ONE).query(String.class).single();
	}

	/** Another permission in its place is the end of the one that was there; anything else about the row is not. */
	@Test
	void aPermissionAnotherOneTakesThePlaceOfIsLeftAndNoOtherChangeIs() {
		assertThat(leftBy("update google_calendar set contents = 'mine', sealed_grant = " + SEALED)).isEqualTo("nothing");
		assertThat(leftBy("update google_calendar set sealed_grant = 'v1.another'")).isEqualTo("v1.Az09_- a-calendar");
	}

	/** While a calendar may be being made under it, Google is told only when that is over; one already seen is told at once. */
	@Test
	void whatIsLeftWhileItsCalendarIsBeingMadeWaitsForTheRunThatMakesIt() {
		String held = "held_by = gen_random_uuid(), held_until = '2027-01-01T10:00:00Z'";
		db.sql("update google_calendar set checked_at = now(), " + held).update();
		assertThat(leftBy("delete from google_calendar")).isEqualTo("v1.Az09_- a-calendar");

		db.sql("delete from google_calendar_leaving").update();
		db.sql(calendar(HAS_ONE, "'all'", "'connecting'", SEALED, "null", "0", "gen_random_uuid()", "'2027-01-01T10:00:00Z'"))
				.update();
		assertThat(leftBy("delete from google_calendar")).isEqualTo("v1.Az09_- t");
	}
}
