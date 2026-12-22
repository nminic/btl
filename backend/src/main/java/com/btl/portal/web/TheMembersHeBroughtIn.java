package com.btl.portal.web;

/**
 * WHOM A MEMBER IS COUNTED AS HAVING BROUGHT IN, written once, for every place that counts them or names them.
 *
 * <p><b>The decision.</b> The owner, 06.11.2026, chosen among the options offered with the assistant's recommendation:
 * „Broj dovedenih članova broji svakoga ko je ikad imao članarinu, ne samo one kojima članarina sada važi”. Ever held
 * is a row of {@code membership} for any season, the home of membership (PDL, 13.09.2026); a season cancelled leaves
 * no row and is not counted. And the owner, 21.12.2026 (Takmičari, phase 5, P1): „„N preporuka” u administraciji
 * broji isto kao strana „Moja članarina”: samo one koji su ikad imali članstvo (odluka od 06.11.2026), a prozor
 * Preporuke ih navodi; jedan broj na oba mesta”.
 *
 * <p><b>WHY A CLASS AND NOT A CLAUSE IN EACH QUERY.</b> Until phase 5b the same fact had two homes that did not
 * agree: {@link MeApi} counted those who ever held a membership, and {@link RosterApi} counted everybody who came
 * through the link, members or not. Three readers now ask it, the member's own answer ({@link MeApi},
 * {@code referredCount}), the column of the administration ({@link RosterApi}, {@code referrals}) and the window
 * that names them ({@link RosterBookApi#referrals}), and all three are handed these words, so the number beside the
 * row and the list under it cannot part. {@code RosterBookApiTest} holds the three to one number over one arrangement
 * in which every other way of counting answers a different one.
 */
final class TheMembersHeBroughtIn {

	/** The alias every reader gives the competitor who came in: {@code competitor brought}. */
	static final String BROUGHT = "brought";

	/** Whether {@code brought} ever held a membership, of any season and on any basis. */
	static final String EVER_A_MEMBER = "exists(select 1 from membership ever where ever.competitor_id = brought.id)";

	private TheMembersHeBroughtIn() {
	}

	/**
	 * How many members the competitor in {@code referrer} brought in, as a whole number: cast, because
	 * {@code count(*)} is a bigint and what comes back is read as a number that fits the portal's own type.
	 *
	 * @param referrer the column holding the referrer's key in the query this is written into, e.g. {@code c.id}
	 */
	static String countOf(String referrer) {
		return "cast((select count(*) from competitor " + BROUGHT + " where " + BROUGHT + ".referred_by = " + referrer
				+ " and " + EVER_A_MEMBER + ") as integer)";
	}
}
