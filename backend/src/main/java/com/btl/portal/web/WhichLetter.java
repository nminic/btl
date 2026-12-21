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
 * čeka potvrdu” (owner, 19.12.2026), and never for a man who already holds the season on sale. <b>It goes to a man who
 * carries a member number too</b> (owner, 21.12.2026, Takmičari faza 4, tačka g: „Podsetnik ide i bivšem članu sa
 * članskim brojem: isto pismo, ali član sa brojem dobija svoju rečenicu o pozivu na broj”), who has no season on
 * sale: for him „holds the season” is what stops the letter, where for a man with no number there is nothing to hold.</li>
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
	 * @param holdsTheSeason whether he already holds a membership of the season on sale
	 * @param paymentWaits whether a line of a bank statement waits paired with him
	 */
	static Optional<TheLettersSent.Kind> onTheEnvelope(String invitation, boolean confirmed, boolean numbered,
			boolean holdsTheSeason, boolean paymentWaits) {
		if ("noAccount".equals(invitation)) {
			return Optional.empty();
		}

		if ("due".equals(invitation)) {
			return numbered ? Optional.of(TheLettersSent.Kind.INVITATION) : Optional.empty();
		}

		if (!confirmed) {
			return Optional.of(TheLettersSent.Kind.CONFIRMATION);
		}

		return holdsTheSeason || paymentWaits ? Optional.empty() : Optional.of(TheLettersSent.Kind.REMINDER);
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
