package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V126 OVER THE ROWS PRODUCTION HOLDS (CLAUDE.md of the repository, section 11: a constraint is measured over rows
 * that already stand, not only over rows a case writes after it). Measured read only on the production database of
 * 20.12.2026: eight rows of the trail, four cancellations and four changes of basis, every one with no reason,
 * because they were written before V121; and a book of 21 lines, 19 rewards, one membership and one reversal, with no
 * surplus (QA: 15, 1, 1). V126 also gives every surplus the line of a statement it came from (owner, 20.12.2026,
 * „Jedan bankovni prenos daje najviše jedan višak”), and its rules are measured over lines of those three shapes; the
 * trigger of one standing surplus a line fires on an insert only, so it has nothing to say of lines already there.
 *
 * <p>The shape is {@link ACancellationSaysWhyCarriedOverTest}'s: what the migration made is undone, one
 * {@code drop column ... cascade} for the one column V126 adds, so PostgreSQL takes the rule that hangs on it; the
 * rows are written as the real database holds them, and the migration itself runs, asked of Flyway
 * ({@link #migrationSql}). That every row comes out as it went in, with the column empty and the rule validated, is
 * the proof that the undoing was whole and that nothing standing refuses the rule.
 */
class ACancellationRemembersTheBookCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private long competitor(String number, String code) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender,"
						+ " birth_date, place_id, city, country_id, first_season,"
						+ " referral_code, referred_by, bio, profile_hidden,"
						+ " birthday_shown, father_name, address, shirt_size, health_statement_at)"
						+ " values (?, 'Probni', 'Clan', 'M', date '1982-02-02', " + A_TOWN + ", null,"
						+ " null, 2027, ?, null, '', false, 'none', 'Otac', 'Ulica 1',"
						+ " 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, code).query(Long.class).single();
	}

	/**
	 * A row of the trail as production holds it: no reason, written before V121. The rule that a cancellation says why
	 * is NOT VALID over those rows, so it is taken off while they are written and put back as V121 left it.
	 */
	private void trail(long competitor, String action, String before, String after) {
		db.sql("insert into membership_change (competitor_id, season, action, basis_before, basis_after,"
						+ " decided_by, decided_by_name, decided_at) values (?, 2027, ?, ?, ?, null, 'Nikola Probni',"
						+ " timestamptz '2026-11-10 09:00:00+00')")
				.params(competitor, action, before, after).update();
	}

	private List<String> rows() {
		return db.sql("select (to_jsonb(t) - 'book_reached' - 'freed_statement_line_id')::text from membership_change t order by t.id")
				.query(String.class).list();
	}

	private List<String> book() {
		return db.sql("select (to_jsonb(t) - 'statement_line_id')::text from balance_entry t order by t.id")
				.query(String.class).list();
	}

	/** One line of the book as production holds them: no line of a statement, which no column could say yet. */
	private void line(long competitor, String amount, String reason, Long referred, Integer season) {
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, referred_competitor_id, season,"
						+ " occurred_at, recorded_by_name) values (?, ?::numeric, 'RSD', ?, ?, ?,"
						+ " timestamptz '2026-11-10 09:00:00+00', 'Nikola Probni')")
				.params(competitor, amount, reason, referred, season).update();
	}

	@Test
	void everyRowOfTheTrailAndEveryLineOfTheBookThatStoodComesOutAsItWentIn() {
		jdbc.execute("alter table membership_change drop column book_reached cascade");
		jdbc.execute("alter table balance_entry drop column statement_line_id cascade");
		jdbc.execute("drop function a_line_has_one_standing_surplus() cascade");
		jdbc.execute("alter table membership_change drop column freed_statement_line_id cascade");
		jdbc.execute("drop function a_line_is_freed_only_while_its_surplus_stands() cascade");

		long first = competitor("009101", "00112233445566f1");
		long second = competitor("009102", "00112233445566f2");

		/* THE FOUR SHAPES THE TRAIL OF PRODUCTION HOLDS, two of each member: a payment and an exemption cancelled
		   with no reason, and the two changes of basis. */
		jdbc.execute("alter table membership_change drop constraint membership_change_a_cancellation_says_why");
		trail(first, "cancelled", "payment", null);
		trail(first, "basisChanged", "payment", "feeExempt");
		trail(second, "cancelled", "feeExempt", null);
		trail(second, "basisChanged", "feeExempt", "payment");
		jdbc.execute("alter table membership_change add constraint membership_change_a_cancellation_says_why"
				+ " check (action <> 'cancelled' or reason is not null) not valid");

		/* THE THREE REASONS THE BOOK OF PRODUCTION HOLDS: a reward, a membership spent off the balance, and its
		   reversal. */
		line(first, "600.00", "referral", second, null);
		line(second, "-600.00", "membership", null, 2027);
		line(second, "600.00", "reversal", null, 2027);

		List<String> trail = rows();
		List<String> book = book();

		assertThat(trail).hasSize(4);
		assertThat(book).hasSize(3);

		jdbc.execute(migrationSql("126"));

		assertThat(rows()).as("V126 rewrote a row of the trail").containsExactlyElementsOf(trail);
		assertThat(book()).as("V126 rewrote a line of the book").containsExactlyElementsOf(book);
		assertThat(db.sql("select count(*) from balance_entry where statement_line_id is not null")
				.query(Long.class).single()).as("a line of the book was given a line of a statement").isZero();

		for (String rule : List.of("balance_entry_statement_line_fk",
				"balance_entry_only_a_surplus_and_its_reversal_name_a_line")) {
			assertThat(db.sql("select convalidated from pg_constraint where conrelid = 'balance_entry'::regclass"
							+ " and conname = ?").param(rule).query(Boolean.class).single())
					.as(rule).isTrue();
		}
		assertThat(db.sql("select convalidated from pg_constraint where conrelid = 'membership_change'::regclass"
						+ " and conname = 'membership_change_only_an_error_frees_a_line'").query(Boolean.class).single())
				.isTrue();
		assertThat(db.sql("select count(*) from membership_change where freed_statement_line_id is not null")
				.query(Long.class).single()).as("a row of the trail was made to free a line").isZero();
		assertThat(db.sql("select count(*) from membership_change where book_reached is null")
				.query(Long.class).single())
				.as("a key of the book was written into a row nobody cancelled leaving a credit").isEqualTo(4);
		assertThat(db.sql("select convalidated from pg_constraint where conrelid = 'membership_change'::regclass"
						+ " and conname = 'membership_change_book_reached_by_a_pass_that_ended'")
				.query(Boolean.class).single())
				.as("the rule is said to hold of the rows that stood").isTrue();
	}
}
