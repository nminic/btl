package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * V121 OVER THE ROWS PRODUCTION HOLDS (CLAUDE.md of the repository, section 11: a constraint is measured over rows
 * that already stand, not only over rows a case writes after it). Measured read only on the production database of
 * 19.12.2026: thirty payments, every one {@code recorded} and none with a reference, and eight rows of the trail,
 * four of them cancellations with no reason, because no reason existed.
 *
 * <p>The shape is {@code MembershipCarriedOverTest}'s and {@code TheReversedStateGoesOverThePaymentsAlreadyThereTest}'s:
 * what the migration made is undone, the rows are written as the real database holds them, and the migration itself
 * runs, asked of Flyway ({@link #migrationSql}). The undoing is one {@code drop column ... cascade} per column V121
 * adds, so PostgreSQL takes whatever hangs on them, and the three rules V121 rewrote are put back as they stood.
 * That a row which stood comes out as it went in is the proof that the undoing was whole: any rule left standing
 * would have refused it.
 */
class ACancellationSaysWhyCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private static final String A_PRICE_ROW = "(select id from price_row order by sort_order limit 1)";

	private void whatV121Did() {
		jdbc.execute("drop trigger payment_cancelled_is_kept_as_it_was on payment");
		jdbc.execute("drop function a_cancelled_payment_is_kept_as_it_was()");
		jdbc.execute("alter table payment drop column cancelled_by_change cascade");
		jdbc.execute("alter table payment drop constraint payment_state_known");
		jdbc.execute("alter table payment add constraint payment_state_known check (state in ('awaited', 'recorded'))");
		jdbc.execute("drop index payment_one_living_a_season");
		jdbc.execute("alter table payment add constraint payment_one_a_season unique (competitor_id, season)");
		jdbc.execute("drop index payment_living_reference_unique");
		jdbc.execute("alter table payment add constraint payment_reference_unique unique (reference)");
		jdbc.execute("alter table membership_change drop column reason cascade");
		jdbc.execute("alter table membership_change drop column note cascade");
		jdbc.execute("alter table membership_change drop constraint membership_change_only_a_reactivation_starts_from_nothing");
		jdbc.execute("alter table membership_change alter column basis_before set not null");
		jdbc.execute("alter table membership_change drop constraint membership_change_action_known");
		jdbc.execute("alter table membership_change add constraint membership_change_action_known"
				+ " check (action in ('cancelled', 'basisChanged'))");
	}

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

	private void paid(long competitor) {
		long payment = db.sql("insert into payment (competitor_id, season, reference, price_row_id, amount,"
						+ " currency, fee, method, state, recorded_at, recorded_by, recorded_by_name, received)"
						+ " values (?, 2027, null, " + A_PRICE_ROW + ", 4200.00, 'RSD', 0, 'ips', 'recorded',"
						+ " timestamptz '2026-11-02 09:00:00+00', null, 'Blagajnik Probni', 4200.00) returning id")
				.param(competitor).query(Long.class).single();
		db.sql("insert into membership (competitor_id, season, basis, payment_id) values (?, 2027, 'payment', ?)")
				.params(competitor, payment).update();
	}

	private void trail(long competitor, String action, String before, String after) {
		db.sql("insert into membership_change (competitor_id, season, action, basis_before, basis_after,"
						+ " decided_by, decided_by_name, decided_at) values (?, 2027, ?, ?, ?, null, 'Nikola Probni',"
						+ " timestamptz '2026-11-10 09:00:00+00')")
				.params(competitor, action, before, after).update();
	}

	private List<String> rows(String table) {
		return db.sql("select (to_jsonb(t) - 'reason' - 'note' - 'cancelled_by_change')::text from " + table
						+ " t order by t.id")
				.query(String.class).list();
	}

	private boolean validated(String table, String constraint) {
		return Boolean.TRUE.equals(db.sql("select convalidated from pg_constraint where conrelid = ?::regclass"
						+ " and conname = ?")
				.params(table, constraint).query(Boolean.class).single());
	}

	@Test
	void everyPaymentAndEveryTrailThatStoodComesOutAsItWentIn() {
		whatV121Did();

		long first = competitor("009001", "00112233445566e1");
		long second = competitor("009002", "00112233445566e2");
		paid(first);
		paid(second);
		/* THE FOUR SHAPES THE TRAIL OF PRODUCTION HOLDS: a payment cancelled and an exemption cancelled, with no
		   reason, and the two changes of basis. */
		trail(first, "cancelled", "payment", null);
		trail(first, "basisChanged", "payment", "feeExempt");
		trail(second, "cancelled", "feeExempt", null);
		trail(second, "basisChanged", "feeExempt", "payment");

		List<String> payments = rows("payment");
		List<String> trail = rows("membership_change");

		assertThat(payments).hasSize(2);
		assertThat(trail).hasSize(4);

		jdbc.execute(migrationSql("121"));

		assertThat(rows("payment")).as("V121 rewrote, added or took a payment").containsExactlyElementsOf(payments);
		assertThat(rows("membership_change")).as("V121 rewrote a row of the trail").containsExactlyElementsOf(trail);
		assertThat(db.sql("select count(*) from payment where state = 'recorded' and cancelled_by_change is null")
				.query(Long.class).single()).isEqualTo(2);
		assertThat(db.sql("select count(*) from membership_change where reason is null and note is null")
				.query(Long.class).single())
				.as("a reason was written into a cancellation nobody gave one for").isEqualTo(4);

		/* EVERY RULE VALIDATED BUT THE ONE THAT CANNOT BE: the cancellations of before had no reason to give. */
		for (String rule : List.of("payment_state_known", "payment_a_cancellation_is_named",
				"payment_cancelled_by_change_fk")) {
			assertThat(validated("payment", rule)).as(rule).isTrue();
		}
		for (String rule : List.of("membership_change_reason_known", "membership_change_only_a_cancellation_says_why",
				"membership_change_another_reason_is_explained", "membership_change_note_not_blank",
				"membership_change_a_reversed_payment_held_money", "membership_change_a_balance_is_left_two_ways",
				"membership_change_action_known",
				"membership_change_only_a_reactivation_starts_from_nothing")) {
			assertThat(validated("membership_change", rule)).as(rule).isTrue();
		}
		assertThat(validated("membership_change", "membership_change_a_cancellation_says_why"))
				.as("the rule over the cancellations of before is said to hold of them").isFalse();

		/* AND FROM THE MIGRATION ON, A CANCELLATION SAYS WHY. */
		assertThatThrownBy(() -> trail(first, "cancelled", "payment", null))
				.hasMessageContaining("membership_change_a_cancellation_says_why");
	}
}
