package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V132: the address a member asked to move to, until he confirms it. Every constraint has a row here that breaks it, the
 * floor under that list is read out of the catalogue, and the migration is run over accounts that stood before it.
 */
class EmailChangeTokenConstraintsTest extends DatabaseTest {

	/** The table this class answers for, read by {@code ConstraintsTest}. */
	static final List<String> TABLES = List.of("email_change_token");

	record Violation(String constraint, String evidence, String values) {
	}

	private static final String ONE = "(select id from account where email = 'prvi-promena@primer.rs')";

	private static final String TWO = "(select id from account where email = 'drugi-promena@primer.rs')";

	private static final String A = "repeat('a', 64)";

	private static final String B = "repeat('b', 64)";

	private static final String INTO = "insert into email_change_token (account_id, new_email, token_hash, session_hash,"
			+ " created_at, expires_at) values ";

	private static final String AN_HOUR = "now(), now() + interval '1 hour'";

	@Autowired
	JdbcTemplate jdbc;

	@BeforeEach
	void twoAccounts() {
		for (String email : List.of("prvi-promena@primer.rs", "drugi-promena@primer.rs")) {
			db.sql("insert into account (first_name, last_name, email, role_id) values ('Probni', 'Probic', ?,"
					+ " (select id from role where code = 'competitor'))").param(email).update();
		}
	}

	private static Violation notNull(String column, String values) {
		return new Violation("email_change_token_" + column + "_not_null", "column \"" + column + "\"", values);
	}

	static List<Violation> violations() {
		return List.of(
				named("pk", "(" + ONE + ", 'a@b.rs', " + A + ", " + A + ", " + AN_HOUR + "), (" + ONE + ", 'a@b.rs', " + B + ", "
						+ A + ", " + AN_HOUR + ")"),
				named("hash_unique", "(" + ONE + ", 'a@b.rs', " + A + ", " + A + ", " + AN_HOUR + "), (" + TWO + ", 'c@b.rs', " + A
						+ ", " + B + ", " + AN_HOUR + ")"),
				named("account_fk", "(-1, 'a@b.rs', " + A + ", " + A + ", " + AN_HOUR + ")"),
				named("email_shape", "(" + ONE + ", 'a b@b.rs', " + A + ", " + A + ", " + AN_HOUR + ")"),
				named("hash_shape", "(" + ONE + ", 'a@b.rs', 'abc', " + A + ", " + AN_HOUR + ")"),
				named("session_hash_shape", "(" + ONE + ", 'a@b.rs', " + A + ", 'abc', " + AN_HOUR + ")"),
				named("ends_after_it_began", "(" + ONE + ", 'a@b.rs', " + A + ", " + A + ", now(), now())"),
				notNull("account_id", "(null, 'a@b.rs', " + A + ", " + A + ", " + AN_HOUR + ")"),
				notNull("new_email", "(" + ONE + ", null, " + A + ", " + A + ", " + AN_HOUR + ")"),
				notNull("token_hash", "(" + ONE + ", 'a@b.rs', null, " + A + ", " + AN_HOUR + ")"),
				notNull("session_hash", "(" + ONE + ", 'a@b.rs', " + A + ", null, " + AN_HOUR + ")"),
				notNull("created_at", "(" + ONE + ", 'a@b.rs', " + A + ", " + A + ", null, now())"),
				notNull("expires_at", "(" + ONE + ", 'a@b.rs', " + A + ", " + A + ", now(), null)"));
	}

	private static Violation named(String name, String values) {
		return new Violation("email_change_token_" + name, "\"email_change_token_" + name + "\"", values);
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql(INTO + violation.values()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	/** The floor under the list above, read out of the database. */
	@Test
	void everyConstraintOnTheTableHasARowThatBreaksIt() {
		assertThat(violations().stream().map(Violation::constraint).collect(Collectors.toSet()))
				.isEqualTo(Set.copyOf(db.sql("select conname from pg_constraint"
						+ " where conrelid = 'email_change_token'::regclass").query(String.class).list()));
	}

	/** Section 11 of the repository's {@code CLAUDE.md}: the migration runs over accounts that stood before it, moves nobody,
	 *  and what waits goes with the account it waits for. */
	@Test
	void itRunsOverTheAccountsThatStandAndARequestGoesWithItsAccount() {
		jdbc.execute("drop table email_change_token cascade");
		jdbc.execute(migrationSql("132"));

		assertThat(db.sql("select count(*) from email_change_token").query(Integer.class).single()).isZero();
		db.sql(INTO + "(" + ONE + ", 'a@b.rs', " + A + ", " + A + ", " + AN_HOUR + "), (" + TWO + ", 'c@b.rs', " + B + ", " + A
				+ ", " + AN_HOUR + ")").update();

		db.sql("delete from account where email = 'prvi-promena@primer.rs'").update();

		assertThat(db.sql("select new_email from email_change_token").query(String.class).list()).containsExactly("c@b.rs");
		assertThat(db.sql("select count(*) from account where email = 'drugi-promena@primer.rs'").query(Integer.class).single())
				.isOne();
	}
}
