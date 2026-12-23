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
 * V131: what every request for the English of a page sent. Every constraint has a row here that breaks it, the floor under
 * that list is read out of the catalogue, and the row outlives the account it was written for.
 */
class PageTranslationRequestConstraintsTest extends DatabaseTest {

	static final List<String> TABLES = List.of("page_translation_request");

	record Violation(String constraint, String evidence, String values) {
	}

	private static final String THE_ACCOUNT = "(select id from account where email = 'predlog@primer.rs')";

	private static final String INTO = "insert into page_translation_request (id, account_id, asked_at, characters) values ";

	@Autowired
	JdbcTemplate jdbc;

	@BeforeEach
	void anAccount() {
		db.sql("insert into account (first_name, last_name, email, role_id)"
				+ " values ('Predlog', 'Probni', 'predlog@primer.rs', (select id from role where code = 'moderator'))").update();
	}

	static List<Violation> violations() {
		String good = "(1, " + THE_ACCOUNT + ", now(), 1)";

		return List.of(
				new Violation("page_translation_request_pk", "page_translation_request_pk", good + ", " + good),
				new Violation("page_translation_request_account_fk", "page_translation_request_account_fk", "(1, -1, now(), 1)"),
				new Violation("page_translation_request_sent_something", "page_translation_request_sent_something",
						"(1, " + THE_ACCOUNT + ", now(), 0)"),
				new Violation("page_translation_request_id_not_null", "column \"id\"", "(null, " + THE_ACCOUNT + ", now(), 1)"),
				new Violation("page_translation_request_asked_at_not_null", "column \"asked_at\"", "(1, " + THE_ACCOUNT + ", null, 1)"),
				new Violation("page_translation_request_characters_not_null", "column \"characters\"",
						"(1, " + THE_ACCOUNT + ", now(), null)"));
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
						+ " where conrelid = 'page_translation_request'::regclass").query(String.class).list()));
	}

	/** Section 11 of the repository's {@code CLAUDE.md}: the migration runs over accounts that stood before it. */
	@Test
	void itRunsOverTheAccountsThatStandAndARowOutlivesTheOneThatAsked() {
		jdbc.execute("drop table page_translation_request cascade");
		jdbc.execute(migrationSql("131"));

		assertThat(db.sql("select count(*) from page_translation_request").query(Integer.class).single()).isZero();
		assertThat(db.sql(INTO + "(1, " + THE_ACCOUNT + ", now(), 20150)").update()).isOne();

		db.sql("delete from account where email = 'predlog@primer.rs'").update();

		assertThat(db.sql("select coalesce(account_id::text, 'nobody') || ' ' || characters from page_translation_request")
				.query(String.class).single()).isEqualTo("nobody 20150");
	}
}
