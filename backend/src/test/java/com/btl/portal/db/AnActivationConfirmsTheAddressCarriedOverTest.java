package com.btl.portal.db;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V122 OVER THE ACCOUNTS PRODUCTION HOLDS (the repository's {@code CLAUDE.md}, section 11). Measured read only on
 * the production database of 19.12.2026: three accounts unconfirmed whose member holds a season (one on an
 * exemption, two on a payment), none unconfirmed without one, no member holding a season with no account.
 *
 * <p>V122 adds no rule and changes no column, so there is nothing of the schema to undo: the rows are written as
 * the real database could hold them, every confirmation the migration made is taken back first (the shape of
 * {@code ACancellationSaysWhyCarriedOverTest}, which runs its migration over rows written after it is undone), and
 * the migration itself runs, asked of Flyway ({@link #migrationSql}).
 *
 * <p><b>The axes</b> (owner, 19.12.2026, „Kad nekom odobrim clanarinu, svakako ga racunaj kao da je adresa e-poste
 * potvrdjena tom akcijom”, and the coordinator's derivation recorded with it, „Nalog bez adrese ili bez naloga se ne
 * dira”): an unconfirmed account whose member holds a payment, one whose member holds an exemption, one whose
 * member holds nothing (left as it is), an account of nobody's member (a moderator who does not race, left as it
 * is), an account confirmed long ago whose member holds a season (its moment kept), and a member with a season and
 * no account at all (nothing written anywhere). The accounts that must stay empty are written between the ones
 * that must be confirmed, so no answer is the first or the last row of anything.
 */
class AnActivationConfirmsTheAddressCarriedOverTest extends DatabaseTest {

	@Autowired
	JdbcTemplate jdbc;

	private static final String A_TOWN = "(select id from place where rank = 1)";

	private static final String A_PRICE_ROW = "(select id from price_row order by sort_order limit 1)";

	private static final String LONG_AGO = "2026-09-05 08:00:00+00";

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

	private void exempt(long competitor) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values (?, 2027, 'feeExempt', 'Nikola Probni', timestamptz '2026-11-03 09:00:00+00')")
				.param(competitor).update();
	}

	private void account(String email, String role, Long competitor) {
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id)"
						+ " values ('Probni', 'Nalog', ?, (select id from role where code = ?), ?)")
				.params(email, role, competitor).update();
	}

	private List<String> confirmed() {
		return db.sql("select email || ' ' || coalesce(to_char(email_confirmed_at at time zone 'UTC',"
						+ " 'YYYY-MM-DD HH24:MI'), '-') from account order by id")
				.query(String.class).list();
	}

	@Test
	void anAccountWhoseMemberHoldsASeasonIsConfirmedAndNoOtherIsTouched() {
		long nothingHeld = competitor("009101", "00112233445566f1");
		long paid = competitor("009102", "00112233445566f2");
		long exempt = competitor("009103", "00112233445566f3");
		long confirmedLongAgo = competitor("009104", "00112233445566f4");
		long noAccount = competitor("009105", "00112233445566f5");

		paid(paid);
		account("bez-clanstva@primer.rs", "competitor", nothingHeld);
		account("platio@primer.rs", "competitor", paid);
		account("moderator@primer.rs", "moderator", null);
		exempt(exempt);
		account("oslobodjen@primer.rs", "competitor", exempt);
		paid(confirmedLongAgo);
		account("davno@primer.rs", "competitor", confirmedLongAgo);
		paid(noAccount);

		/* EVERY CONFIRMATION THE MIGRATION MADE IS TAKEN BACK, and the one of long ago is written as it stood. */
		db.sql("update account set email_confirmed_at = null").update();
		db.sql("update account set email_confirmed_at = cast(? as timestamptz) where competitor_id = ?")
				.params(LONG_AGO, confirmedLongAgo).update();

		assertThat(confirmed()).containsExactly("bez-clanstva@primer.rs -", "platio@primer.rs -",
				"moderator@primer.rs -", "oslobodjen@primer.rs -", "davno@primer.rs 2026-09-05 08:00");

		jdbc.execute(migrationSql("122"));

		List<String> after = confirmed();

		assertThat(after).as("an account whose member holds nothing, or of nobody's member, was confirmed")
				.contains("bez-clanstva@primer.rs -", "moderator@primer.rs -");
		assertThat(after).as("an address confirmed long ago moved").contains("davno@primer.rs 2026-09-05 08:00");
		assertThat(after).filteredOn(one -> one.startsWith("platio@") || one.startsWith("oslobodjen@"))
				.as("a member who holds a season, on a payment or on an exemption, is still unconfirmed")
				.hasSize(2)
				.noneMatch(one -> one.endsWith(" -"));
		assertThat(db.sql("select count(*) from account").query(Long.class).single())
				.as("an account was written for the member who has none").isEqualTo(5);
	}
}
