package com.btl.portal.web;

import java.util.Optional;

/**
 * WHICH LETTER STANDS IN THE COLUMN AKCIJE, WRITTEN ONCE FOR THE ROW AND FOR THE ROUTE THAT SENDS IT.
 *
 * <p>The column has three fixed places, „✉ pismo (podsetnik za uplatu, nova potvrda maila ili nova pozivnica), ↻ reset
 * lozinke, × obriši prijavu ili profil” (the plan of 20.12.2026; owner, 20.12.2026, „Akcije usvajam”). {@link RosterApi}
 * draws a row by it and {@link RosterLetterApi} refuses a letter it does not name, so the row and the route cannot
 * disagree about who is written what.
 *
 * <p><b>THE FIRST PLACE, AND WHICH OF THE THREE LETTERS IT HOLDS</b> (derived, the owner accepted the derivations of
 * the phase on 21.12.2026):
 * <ol>
 * <li><b>the invitation</b>, for an account with no password: „Nova pozivnica za člana kog je upisala administracija a
 * koji nema lozinku: Ikonica ✉ u koloni Akcije, umesto pisma; reset lozinke se tada ne nudi” (the plan). The invitation
 * is addressed by the member number ({@link MemberInvitationApi}), so an account with none has no letter here;</li>
 * <li><b>a new link to confirm the address</b>, for an address not confirmed: „Ko nije potvrdio adresu dobija postojeći
 * mejl za potvrdu adrese” (owner, 20.11.2026);</li>
 * <li><b>the reminder of an unpaid fee</b>, for the rest: „Podsetnik za uplatu nije primenljiv dok postoji uplata koja
 * čeka potvrdu” (owner, 19.12.2026), and never for a man who carries a member number, because every letter that asks
 * for money tells him „članski broj još nemaš” and the owner chose on 24.10.2026 that such a man is sent none of them.
 * Whether a man who was a member gets a letter of his own is a question put to the owner, not decided here.</li>
 * </ol>
 *
 * <p>Whether a reminder has a letter to send at all (a season already held, a fee of nought) is asked once more by the
 * letter itself ({@code TheLetterAfterTheAddress#remind}), when it goes.
 */
final class WhichLetter {

	private WhichLetter() {
	}

	/**
	 * @param invitation   {@code noAccount}, {@code due} (an account with no password) or {@code passwordSet}
	 * @param confirmed    whether the account's address is confirmed
	 * @param numbered     whether he carries a member number
	 * @param paymentWaits whether a line of a bank statement waits paired with him
	 */
	static Optional<TheLettersSent.Kind> onTheEnvelope(String invitation, boolean confirmed, boolean numbered,
			boolean paymentWaits) {
		if ("noAccount".equals(invitation)) {
			return Optional.empty();
		}

		if ("due".equals(invitation)) {
			return numbered ? Optional.of(TheLettersSent.Kind.INVITATION) : Optional.empty();
		}

		if (!confirmed) {
			return Optional.of(TheLettersSent.Kind.CONFIRMATION);
		}

		return numbered || paymentWaits ? Optional.empty() : Optional.of(TheLettersSent.Kind.REMINDER);
	}

	/**
	 * „Reset lozinke”: an account that has a password and a confirmed address. An account with none is offered the
	 * invitation instead (the plan of 20.12.2026), and an address not confirmed is offered a new link to confirm it
	 * (the draft of the plan, the unconfirmed row „✉ · ×”).
	 */
	static boolean mayReset(String invitation, boolean confirmed) {
		return "passwordSet".equals(invitation) && confirmed;
	}
}
