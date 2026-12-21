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
 * V128: EVERY LETTER OF FOUR KINDS THAT WENT. Every constraint on the table has a row here that breaks it, the floor
 * under that list is read out of the catalogue, and the rows the portal really writes go in.
 */
class LetterSentConstraintsTest extends DatabaseTest {

	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String sql) {
			return new Violation(constraint, constraint, sql);
		}

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	static final List<String> TABLES = List.of("letter_sent");

	private static final String THE_ACCOUNT = "(select id from account where email = 'pismo@primer.rs')";

	@BeforeEach
	void anAccount() {
		db.sql("insert into account (first_name, last_name, email, role_id)"
				+ " values ('Pismo', 'Probno', 'pismo@primer.rs', (select id from role where code = 'competitor'))").update();
	}

	static List<Violation> violations() {
		return List.of(
				Violation.of("letter_sent_pk",
						"insert into letter_sent (id, account_id, kind, sent_at) values (1, " + THE_ACCOUNT
								+ ", 'reminder', now()), (1, " + THE_ACCOUNT + ", 'reminder', now())"),
				Violation.of("letter_sent_account_fk",
						"insert into letter_sent (account_id, kind, sent_at) values (-1, 'reminder', now())"),
				Violation.of("letter_sent_kind_known",
						"insert into letter_sent (account_id, kind, sent_at) values (" + THE_ACCOUNT + ", 'welcome', now())"),
				new Violation("letter_sent_id_not_null", "column \"id\"",
						"insert into letter_sent (id, account_id, kind, sent_at) values (null, " + THE_ACCOUNT
								+ ", 'reminder', now())"),
				new Violation("letter_sent_account_id_not_null", "column \"account_id\"",
						"insert into letter_sent (account_id, kind, sent_at) values (null, 'reminder', now())"),
				new Violation("letter_sent_kind_not_null", "column \"kind\"",
						"insert into letter_sent (account_id, kind, sent_at) values (" + THE_ACCOUNT + ", null, now())"),
				new Violation("letter_sent_sent_at_not_null", "column \"sent_at\"",
						"insert into letter_sent (account_id, kind, sent_at) values (" + THE_ACCOUNT + ", 'reminder', null)"));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql(violation.sql()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	/**
	 * THE FIFTH WORD (owner, 21.12.2026, tačka k): the letter after the address is written under a word of its own, so
	 * the work list can leave it out and the window of the reminder can read it. The constraint that rejects 'welcome'
	 * accepts exactly this one more.
	 */
	@Test
	void theLetterAfterTheAddressHasAWordOfItsOwn() {
		assertThat(db.sql("insert into letter_sent (account_id, kind, sent_at) values (" + THE_ACCOUNT
				+ ", 'afterTheAddress', now())").update()).isEqualTo(1);
	}

	/** The floor under the list above, read out of the database. */
	@Test
	void everyConstraintOnTheseTablesHasARowThatBreaksIt() {
		String literals = TABLES.stream().map(name -> "'" + name + "'").collect(Collectors.joining(", "));
		String relations = " = any (array[" + literals + "]::regclass[])";

		List<String> declared = db
				.sql("select con.conname from pg_constraint con where con.conrelid" + relations
						+ " union all "
						+ "select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid" + relations + " and idx.indisunique"
						+ " and not exists (select 1 from pg_constraint own where own.conindid = idx.indexrelid)")
				.query(String.class)
				.list();

		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());

		assertThat(declared).isNotEmpty();
		assertThat(covered)
				.as("every constraint on %s needs a row above that breaks it", TABLES)
				.containsExactlyInAnyOrderElementsOf(declared);
	}

	/** Every kind the portal writes goes in, and an account that goes takes its letters with it. */
	@Test
	void theRowsThePortalWritesGoInAndGoWithTheirAccount() {
		for (String kind : List.of("confirmation", "invitation", "newPassword", "reminder")) {
			db.sql("insert into letter_sent (account_id, kind, sent_at) values (" + THE_ACCOUNT + ", ?, now())")
					.param(kind).update();
		}

		assertThat(db.sql("select count(*) from letter_sent").query(Long.class).single()).isEqualTo(4);

		db.sql("delete from account where email = 'pismo@primer.rs'").update();

		assertThat(db.sql("select count(*) from letter_sent").query(Long.class).single()).isZero();
	}
}
