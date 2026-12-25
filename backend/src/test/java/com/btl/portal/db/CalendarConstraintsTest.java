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

/**
 * THE TWO TABLES OF V134, a row that breaks each of their constraints, and what a deleted member takes with him. What
 * the triggers write is measured where it is read ({@code MyCalendarApiTest}).
 */
class CalendarConstraintsTest extends DatabaseTest {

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

	static final List<String> TABLES = List.of("calendar_address", "calendar_cancelled");

	private static final String A_SALT = "'" + "a".repeat(43) + "'";

	private static final String A_HASH = "'" + "1".repeat(64) + "'";

	private static final String NOW = "clock_timestamp()";

	private static String memberNumbered(String number) {
		return "(select id from competitor where member_number = '" + number + "')";
	}

	private static final String HAS_ONE = memberNumbered("001341");

	private static final String HAS_NONE = memberNumbered("001342");

	private static String address(String... values) {
		return "insert into calendar_address (competitor_id, contents, salt, token_hash, contents_since, changed_at)"
				+ " values (" + String.join(", ", values) + ")";
	}

	private static String cancelled(String... values) {
		return "insert into calendar_cancelled (id, event_id, competitor_id, name, first_day, last_day, cancelled_at)"
				+ " values (" + String.join(", ", values) + ")";
	}

	private static final String A_DAY = "date '2027-05-05'";

	@BeforeEach
	void oneCalendarAndOneCancellation() {
		for (String number : List.of("001341", "001342")) {
			db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
					+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name,"
					+ " address, shirt_size, health_statement_at) values ('" + number + "', 'Probni', 'Zeljko', 'M',"
					+ " date '1990-01-01', (select id from place where rank = 1), 2027, '0011223344" + number + "',"
					+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')").update();
		}

		db.sql(address(HAS_ONE, "'mine'", "'" + "b".repeat(43) + "'", "'" + "2".repeat(64) + "'", NOW, NOW)).update();
		db.sql(cancelled("134001", "134001", HAS_ONE, "'Obrisana'", A_DAY, A_DAY, NOW)).update();
		db.sql(cancelled("134002", "134001", "null", "'Obrisana'", A_DAY, A_DAY, NOW)).update();
	}

	static List<Violation> violations() {
		return List.of(
				Violation.of("calendar_address_pk", address(HAS_ONE, "'mine'", A_SALT, A_HASH, NOW, NOW)),
				Violation.of("calendar_address_competitor_fk", address("999999", "'mine'", A_SALT, A_HASH, NOW, NOW)),
				Violation.of("calendar_address_token_hash_unique",
						address(HAS_NONE, "'mine'", A_SALT, "'" + "2".repeat(64) + "'", NOW, NOW)),
				Violation.of("calendar_address_contents_known", address(HAS_NONE, "'some'", A_SALT, A_HASH, NOW, NOW)),
				Violation.of("calendar_address_salt_shape",
						address(HAS_NONE, "'mine'", "'" + "a".repeat(42) + "'", A_HASH, NOW, NOW)),
				Violation.of("calendar_address_salt_shape",
						address(HAS_NONE, "'mine'", "'" + "a".repeat(42) + "+'", A_HASH, NOW, NOW)),
				Violation.of("calendar_address_token_hash_is_a_sha256",
						address(HAS_NONE, "'mine'", A_SALT, "'" + "g".repeat(64) + "'", NOW, NOW)),
				Violation.notNull("calendar_address", "competitor_id", address("null", "'mine'", A_SALT, A_HASH, NOW, NOW)),
				Violation.notNull("calendar_address", "contents", address(HAS_NONE, "null", A_SALT, A_HASH, NOW, NOW)),
				Violation.notNull("calendar_address", "salt", address(HAS_NONE, "'mine'", "null", A_HASH, NOW, NOW)),
				Violation.notNull("calendar_address", "token_hash", address(HAS_NONE, "'mine'", A_SALT, "null", NOW, NOW)),
				Violation.notNull("calendar_address", "contents_since",
						address(HAS_NONE, "'mine'", A_SALT, A_HASH, "null", NOW)),
				Violation.notNull("calendar_address", "changed_at",
						address(HAS_NONE, "'mine'", A_SALT, A_HASH, NOW, "null")),
				Violation.of("calendar_cancelled_pk", cancelled("134001", "134009", "null", "'Druga'", A_DAY, A_DAY, NOW)),
				Violation.of("calendar_cancelled_once",
						cancelled("134009", "134001", HAS_ONE, "'Druga'", A_DAY, A_DAY, NOW)),
				/* once for the whole calendar too, where the member is nobody: two nobodies are the same nobody */
				Violation.of("calendar_cancelled_once",
						cancelled("134009", "134001", "null", "'Druga'", A_DAY, A_DAY, NOW)),
				Violation.of("calendar_cancelled_days_in_order",
						cancelled("134009", "134009", "null", "'Druga'", A_DAY, "date '2027-05-04'", NOW)),
				Violation.notNull("calendar_cancelled", "id",
						cancelled("null", "134009", "null", "'Druga'", A_DAY, A_DAY, NOW)),
				Violation.notNull("calendar_cancelled", "event_id",
						cancelled("134009", "null", "null", "'Druga'", A_DAY, A_DAY, NOW)),
				Violation.notNull("calendar_cancelled", "name",
						cancelled("134009", "134009", "null", "null", A_DAY, A_DAY, NOW)),
				Violation.notNull("calendar_cancelled", "first_day",
						cancelled("134009", "134009", "null", "'Druga'", "null", A_DAY, NOW)),
				Violation.notNull("calendar_cancelled", "last_day",
						cancelled("134009", "134009", "null", "'Druga'", A_DAY, "null", NOW)),
				Violation.notNull("calendar_cancelled", "cancelled_at",
						cancelled("134009", "134009", "null", "'Druga'", A_DAY, A_DAY, "null")));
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
		assertThat(db.sql(address(HAS_NONE, "'whole'", A_SALT, A_HASH, NOW, NOW)).update()).isOne();
		assertThat(db.sql(cancelled("134009", "134001", HAS_NONE, "'Druga'", A_DAY, A_DAY, NOW)).update()).isOne();
		assertThat(db.sql(cancelled("134010", "134010", "null", "'Druga'", A_DAY, A_DAY, NOW)).update()).isOne();
	}

	/** The floor under the list above, read out of the database. */
	@Test
	void everyConstraintOnTheTwoTablesHasARowThatBreaksIt() {
		String tables = " in ('calendar_address'::regclass, 'calendar_cancelled'::regclass)";
		List<String> declared = db.sql("select con.conname from pg_constraint con where con.conrelid" + tables
						+ " union all "
						+ "select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid" + tables + " and idx.indisunique"
						+ " and not exists (select 1 from pg_constraint own where own.conindid = idx.indexrelid)")
				.query(String.class)
				.list();
		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(covered).isNotEmpty().containsExactlyInAnyOrderElementsOf(declared);
	}

	/** His calendar and what HE was told; what the whole calendar was told is nobody's and stays. */
	@Test
	void aDeletedMemberTakesHisCalendarAndWhatItWasTold() {
		db.sql("delete from competitor where member_number = '001341'").update();

		/* THIS CASE'S OWN ROWS: other classes delete events of theirs and commit, and each leaves what the whole
		   calendar is told. */
		assertThat(db.sql("select count(*) from calendar_address where token_hash = '" + "2".repeat(64) + "'")
				.query(Long.class).single()).isZero();
		assertThat(db.sql("select id from calendar_cancelled where id in (134001, 134002)").query(Long.class).list())
				.containsExactly(134002L);
	}
}
