package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;

import com.btl.portal.domain.season.SeasonClock;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZonedDateTime;

/**
 * A MEMBERSHIP OF ONE SEASON ON ONE OF THE THREE BASES, written the way the schema takes each.
 *
 * <p>Since V62 the basis of a membership has one home, the {@code membership} row of a season
 * (PDL P8, 18.10.2026, „Osnov clanstva ima jedan dom"). A case that used to give a member a basis
 * by writing the per-person column now gives him a ROW, and a row on each basis carries the
 * evidence the schema asks of it: a recognised payment of his for that season
 * ({@code membership_basis_says_whether_a_payment_is_named}, V22), a line in his book
 * ({@code membership_basis_says_whether_a_book_entry_is_named}, V38), or who freed him and when
 * ({@code membership_free_of_the_fee_says_who} and {@code ..._says_when}, V35). Written once here so
 * that every case asks for a basis in one call and none of them writes a row the schema would refuse
 * for a reason that is not the case's own.
 */
final class HeldOn {

	private HeldOn() {
	}

	/**
	 * @param basis one of the three words of {@code membership_basis_known}; anything else is refused
	 *              here rather than by the database, so a misspelt fixture says so in its own words
	 */
	static void season(JdbcClient db, long competitor, int season, String basis) {
		season(db, competitor, season, basis, AUTUMN_OF_THE_FIRST_SALE);
	}

	/** The moment every membership written without one was activated: before any 31 March. */
	static final Instant AUTUMN_OF_THE_FIRST_SALE = Instant.parse("2026-10-20T10:00:00Z");

	/**
	 * The same row, activated at a moment the case names: the payment booked, the balance spent or
	 * the exemption decided then, which is what the right to rank is read off
	 * ({@code WhenASeasonWasActivated}).
	 *
	 * @return the payment or the line of the book the row names, or nothing for an exemption
	 */
	static Long season(JdbcClient db, long competitor, int season, String basis, Instant activated) {
		Timestamp at = Timestamp.from(activated);

		switch (basis) {
			case "payment" -> {
				long payment = db.sql("insert into payment (competitor_id, season, price_row_id, amount,"
								+ " currency, fee, method, state, recorded_at, recorded_by_name, received)"
								+ " values (?, ?, (select id from price_row order by sort_order limit 1),"
								+ " 30.00, 'EUR', 3.00, 'ips', 'recorded', ?,"
								+ " 'Blagajnik Probni', 33.00) returning id")
						.params(competitor, season, at).query(Long.class).single();
				db.sql("insert into membership (competitor_id, season, basis, payment_id)"
								+ " values (?, ?, 'payment', ?)")
						.params(competitor, season, payment).update();

				return payment;
			}
			case "feeExempt" -> {
				db.sql("insert into membership (competitor_id, season, basis,"
								+ " decided_by_name, decided_at) values (?, ?, 'feeExempt', 'Moderator Probni', ?)")
						.params(competitor, season, at).update();

				return null;
			}
			case "balance" -> {
				long entry = db.sql("insert into balance_entry (competitor_id, amount, currency, reason,"
								+ " season, occurred_at, recorded_by_name) values (?, -30.00, 'EUR',"
								+ " 'membership', ?, ?, 'Blagajnik Probni')"
								+ " returning id")
						.params(competitor, season, at).query(Long.class).single();
				db.sql("insert into membership (competitor_id, season, basis, balance_entry_id)"
								+ " values (?, ?, 'balance', ?)")
						.params(competitor, season, entry).update();

				return entry;
			}
			default -> throw new IllegalArgumentException("no basis is called " + basis);
		}
	}

	/**
	 * A SEASON THAT MAKES HIM ACTIVE AT THIS MOMENT, freed of the fee, unless he already holds it.
	 *
	 * <p>Since AF-1 a member is active by the rows he holds ({@link AMemberIsActive}, PDL 13.09.2026), so a
	 * case that wants a member in good standing gives him a row, and the season is the earliest one that
	 * counts at the moment the case reads its clock at ({@link SeasonClock#seasonsAMemberIsActiveIn}), so the
	 * case does not go stale when the calendar moves on. The activation is {@link #AUTUMN_OF_THE_FIRST_SALE},
	 * so the season ranks as a season held from its start does.
	 *
	 * @param db         the database
	 * @param competitor the member
	 * @param at         the moment the case's clock reads
	 */
	static void activeAt(JdbcClient db, long competitor, ZonedDateTime at) {
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
						+ " values (?, ?, 'feeExempt', 'Moderator Probni', ?) on conflict do nothing")
				.params(competitor, theSeasonThatCountsAt(at),
						Timestamp.from(AUTUMN_OF_THE_FIRST_SALE))
				.update();
	}

	/**
	 * The one season {@link #activeAt} gives a member who holds none, at this moment.
	 *
	 * @param at the moment the case's clock reads
	 */
	static int theSeasonThatCountsAt(ZonedDateTime at) {
		return SeasonClock.seasonsAMemberIsActiveIn(at).first();
	}

	/**
	 * A SEASON A ROW OF WHICH MAKES NOBODY ACTIVE AT THIS MOMENT: the one after the last that counts.
	 *
	 * <p>For the member whose fee has lapsed and who holds a row all the same. Written as a number it
	 * goes stale: a row of 2028 counts from 21 November 2027, when the season 2028 goes on sale, and
	 * the lapsed member of the case is an active one from that day.
	 *
	 * @param at the moment the case's clock reads
	 */
	static int aSeasonThatDoesNotCountAt(ZonedDateTime at) {
		return SeasonClock.seasonsAMemberIsActiveIn(at).last() + 1;
	}

	/** {@link #activeAt(JdbcClient, long, ZonedDateTime)}, for the member who carries this number. */
	static void activeAt(JdbcClient db, String memberNumber, ZonedDateTime at) {
		activeAt(db, db.sql("select id from competitor where member_number = ?").param(memberNumber)
				.query(Long.class).single(), at);
	}
}
