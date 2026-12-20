package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V124 OVER THE ROWS PRODUCTION HOLDS (CLAUDE.md of the repository, section 11: a constraint is measured over rows
 * that already stand, not only over rows a case writes after it). Measured read only on the production database of
 * 20.12.2026: eight rows of the trail, four cancellations and four changes of basis, every one with no reason,
 * because they were written before V121.
 *
 * <p>The shape is {@link ACancellationSaysWhyCarriedOverTest}'s: what the migration made is undone, one
 * {@code drop column ... cascade} for the one column V124 adds, so PostgreSQL takes the rule that hangs on it; the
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
		return db.sql("select (to_jsonb(t) - 'book_reached')::text from membership_change t order by t.id")
				.query(String.class).list();
	}

	@Test
	void everyRowOfTheTrailThatStoodComesOutAsItWentInAndRemembersNothing() {
		jdbc.execute("alter table membership_change drop column book_reached cascade");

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

		List<String> trail = rows();

		assertThat(trail).hasSize(4);

		jdbc.execute(migrationSql("124"));

		assertThat(rows()).as("V124 rewrote a row of the trail").containsExactlyElementsOf(trail);
		assertThat(db.sql("select count(*) from membership_change where book_reached is null")
				.query(Long.class).single())
				.as("a key of the book was written into a row nobody cancelled leaving a credit").isEqualTo(4);
		assertThat(db.sql("select convalidated from pg_constraint where conrelid = 'membership_change'::regclass"
						+ " and conname = 'membership_change_book_reached_by_a_credit_left'")
				.query(Boolean.class).single())
				.as("the rule is said to hold of the rows that stood").isTrue();
	}
}
