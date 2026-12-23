package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.List;
import java.util.function.Supplier;

/**
 * SEVERAL MEMBERS HELD BY ONE TRANSACTION, IN THE ORDER OF THEIR KEYS, BEFORE IT WRITES ANYTHING ABOUT THEM.
 *
 * <p>Every writer that holds the rows of two or more members takes them in this order, so no two of them can each hold
 * what the other waits for: the save of a league's results ({@link ResultsByTheLeagueApi}, in one statement), an
 * activation that pays a referrer ({@link BalanceBook#holdHisAccountAndTheOlderReferrerFirst}), the deletion of a
 * member ({@link CompetitorWriteApi#holdHimAndEveryMemberHisGoingTouches}), and every act that ends a racing pair
 * ({@link PairWriteApi}, a cancellation in {@link MemberMembershipApi} and the turn of the year in
 * {@link ASeasonBegins}).
 *
 * <p><b>And the members before their pair</b> (finding S3 of the review of PR 953, measured as {@code deadlock
 * detected}). Deleting a member deletes his pairs by {@code on delete cascade}, after his row and his partners' are
 * held. An act that deleted the pair and only then named the other half in a message held the pair and waited for the
 * member, while the deletion held the member and waited for the pair. Both halves first, then the pair, is the
 * deletion's own order.
 */
final class MembersHeldInTheOrderOfTheirKeys {

	private MembersHeldInTheOrderOfTheirKeys() {
	}

	/**
	 * A member and how hard he is held: {@code 1} he is only named ({@code FOR KEY SHARE}, which another writer that
	 * names him passes); {@code 2} his row is written ({@code FOR NO KEY UPDATE}); {@code 3} his row goes, or the act
	 * decides about him ({@code FOR UPDATE}).
	 */
	record Touched(long member, int strength) {
	}

	/**
	 * Whom the act touches is read, held, and read again, and held again from the start when the reading changed.
	 * Another transaction may write a row that names a new member between the reading and the holds. Holding only the
	 * newcomer would take one row out of the order, so the pass goes back to the savepoint, which lets every hold of it
	 * go, and takes all of them again in order. Each further pass needs such a row written in the instant before the
	 * holds were granted, so the loop ends.
	 *
	 * @param whom the members, each once, in the order of their keys, read from the database at every call
	 */
	static void hold(JdbcClient db, Supplier<List<Touched>> whom) {
		while (true) {
			db.sql("savepoint before_the_members_were_held").update();

			List<Touched> read = whom.get();

			for (Touched one : read) {
				db.sql("select id from competitor where id = ? " + switch (one.strength()) {
							case 1 -> "for key share";
							case 2 -> "for no key update";
							default -> "for update";
						})
						.param(one.member()).query(Long.class).optional();
			}

			if (whom.get().equals(read)) {
				db.sql("release savepoint before_the_members_were_held").update();

				return;
			}

			db.sql("rollback to savepoint before_the_members_were_held").update();
		}
	}
}
