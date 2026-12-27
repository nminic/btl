package com.btl.portal.db;

import com.btl.portal.domain.mail.WhatItIsAbout;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V148: HOW MANY LETTERS WENT AND WERE REFUSED EACH DAY. Every constraint has a row here that breaks it and the floor under that
 * list is read out of the catalogue.
 *
 * <p>The migration makes a table and changes nothing that stands, so there is no row of an earlier database it could refuse
 * (CLAUDE.md, section 11).
 */
class MailCountConstraintsTest extends DatabaseTest {

	/** Read by the floor of {@code ConstraintsTest}: the tables this class claims. */
	static final List<String> TABLES = List.of("mail_count");

	record Violation(String constraint, String evidence, String values) {

		@Override
		public String toString() {
			return constraint + ": " + values;
		}
	}

	private static final String A_DAY = "date '2031-07-01'";

	static List<Violation> violations() {
		return List.of(
				new Violation("mail_count_pk", "mail_count_pk",
						"(" + A_DAY + ", 'account', 1, 0, 0), (" + A_DAY + ", 'account', 2, 0, 0)"),
				new Violation("mail_count_kind_known", "mail_count_kind_known", "(" + A_DAY + ", 'other', 1, 0, 0)"),
				new Violation("mail_count_counts_up", "mail_count_counts_up", "(" + A_DAY + ", 'account', 1, -1, 0)"),
				new Violation("mail_count_copies_of_what_went", "mail_count_copies_of_what_went",
						"(" + A_DAY + ", 'account', 1, 0, 2)"),
				new Violation("mail_count_day_not_null", "column \"day\"", "(null, 'account', 1, 0, 0)"),
				new Violation("mail_count_kind_not_null", "column \"kind\"", "(" + A_DAY + ", null, 1, 0, 0)"),
				new Violation("mail_count_sent_not_null", "column \"sent\"", "(" + A_DAY + ", 'account', null, 0, 0)"),
				new Violation("mail_count_refused_not_null", "column \"refused\"", "(" + A_DAY + ", 'account', 1, null, 0)"),
				new Violation("mail_count_copies_not_null", "column \"copies\"", "(" + A_DAY + ", 'account', 1, 0, null)"));
	}

	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		assertThatThrownBy(() -> db.sql("insert into mail_count (day, kind, sent, refused, copies) values " + violation.values())
				.update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	@Test
	void everyConstraintOnTheTableHasARowThatBreaksIt() {
		List<String> declared = db.sql("select conname from pg_constraint where conrelid = 'mail_count'::regclass")
				.query(String.class).list();

		assertThat(declared).isNotEmpty();
		assertThat(violations().stream().map(Violation::constraint).toList()).containsExactlyInAnyOrderElementsOf(declared);
	}

	/**
	 * THE THREE WORDS OF THE CODE ARE THE THREE THE TABLE TAKES, and the migration wrote one row for each of them, with nothing in
	 * it, on one day: the day the counting began. The rows are read back from the migration itself and not from what is in the
	 * table, which other cases of this build have written into.
	 */
	@Test
	void theMigrationBeginsTheCountWithEachOfTheThreeWords() {
		db.sql("drop table mail_count").update();
		db.sql(migrationSql("148")).update();

		assertThat(db.sql("select kind || ' ' || sent || ' ' || refused || ' ' || copies from mail_count"
				+ " where day = (now() at time zone 'Europe/Belgrade')::date").query(String.class).list())
				.containsExactlyInAnyOrderElementsOf(Arrays.stream(WhatItIsAbout.values()).map(one -> one.code() + " 0 0 0").toList());
		assertThat(db.sql("select count(*) from mail_count").query(Long.class).single()).isEqualTo(3);
	}
}
