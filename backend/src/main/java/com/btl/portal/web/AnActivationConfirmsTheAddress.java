package com.btl.portal.web;

import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * AN ACTIVATED MEMBERSHIP CONFIRMS THE MEMBER'S ADDRESS.
 *
 * <p>The owner, 19.12.2026 (PDL, „Ekran „Takmičari” u administraciji”), in his words: „Kad nekom odobrim
 * clanarinu, svakako ga racunaj kao da je adresa e-poste potvrdjena tom akcijom. moze?” Recorded with it: it
 * holds for every activation, „uplata, oslobođenje, balans, ponovno aktiviranje”, and, derived by the
 * coordinator, „Nalog bez adrese ili bez naloga se ne dira; potvrda se ne poništava stornom.”
 *
 * <p><b>Called beside every {@code insert into membership} an administrator's act writes</b>:
 * {@link BookingAPayment} (a payment from the row, from the old payments screen, from a line of a statement and
 * over an exemption), {@link GrantingASeason} (an exemption and an activation from the balance, from either
 * screen) and {@code MemberMembershipApi.reactivated}. The fourth statement that writes a membership,
 * {@code MyMembershipWriteApi.letHimIn}, is the member's own activation from his balance; he is signed in, and
 * nobody whose address is unconfirmed signs in ({@code SignIn.decide}), so his address is confirmed already and
 * nothing is called there. <b>The boundary, written down rather than found:</b> nothing makes a fifth statement
 * call this; the members who held a season before this rule are confirmed by V122.
 *
 * <p><b>Only an empty column is written</b>, so an address confirmed earlier keeps its moment, the shape of
 * {@code PasswordResetApi} („{@code coalesce} and not a bare {@code now()}”). A competitor with no account
 * matches no row. Nothing empties the column again, so a cancellation leaves it as it is.
 *
 * <p><b>No letter goes with it.</b> {@link TheLetterAfterTheAddress} is sent by the two roads that confirm an
 * address the member himself proved; this road is the administration's, and a letter at an activation was
 * never decided. Open in the report of the branch: a member activated before he confirmed no longer meets the
 * letters of 24.10.2026 that waited for that confirmation.
 */
final class AnActivationConfirmsTheAddress {

	private AnActivationConfirmsTheAddress() {
	}

	/**
	 * @param competitor {@code competitor.id} of the member whose season was just written, in the caller's
	 *                   transaction
	 */
	static void of(JdbcClient db, long competitor) {
		db.sql("update account set email_confirmed_at = now() where competitor_id = ? and email_confirmed_at is null")
				.param(competitor).update();
	}
}
