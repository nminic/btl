package com.btl.portal.web;

import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.token.SecretToken;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;

/**
 * THE MOMENT A LINK TO CONFIRM AN ADDRESS STOPS WORKING, WORKED OUT AND WRITTEN IN ONE PLACE, AND THE
 * SAME MOMENT IS WHAT THE LETTER SAYS.
 *
 * <p>The owner, 23.10.2026 (PDL „Poruka posle potvrde adrese i rok nedovršene registracije"): „Link za
 * potvrdu adrese važi 7 dana”, and 20.11.2026: „Ispravi tekst da kaže tačan rok". So the moment is written
 * onto the row ({@code expires_at}) and handed back to the caller, which gives the same instant to the letter,
 * and the portal and the letter cannot say two things.
 *
 * <p><b>SEVEN DAYS FROM THE SENDING, WHATEVER DAY OF THE ACCOUNT'S LIFE IT IS.</b> Until 21.12.2026 the link ended
 * at the earlier of seven days from the sending and fourteen from the registration, because the registration was
 * deleted on its fourteenth day (24.10.2026, „Rok nepotvrđene prijave"). The owner decided on 19.12.2026
 * „Nepotvrđena prijava se ne briše sama”, and with it „Link za potvrdu adrese i link pozivnice i dalje važe 7 dana od
 * slanja; gornja granica od 14 dana od registracije otpada” (derived and told the same day), carried out with phase 4
 * of the screen Takmičari (owner, 21.12.2026, „Brisanje nepotvrđene prijave se gasi u fazi 4”). The length is
 * {@link Message#CONFIRM_THE_ADDRESS}'s, whose {@code lasts} the schema is asked to agree with.
 *
 * <p>Four routes mint this link and all four come here ({@code RegistrationApi},
 * {@code EmailConfirmationApi.resend}, the administration correcting an address in
 * {@code MemberDataWriteApi}, and the column Akcije in {@code RosterLetterApi}), so that the rule is not written
 * four times.
 */
final class TheMomentAConfirmationLinkEnds {

	private TheMomentAConfirmationLinkEnds() {
	}

	/** Which moment a link sent at {@code sentAt} ends. */
	static Instant of(Instant sentAt) {
		return sentAt.plus(Message.CONFIRM_THE_ADDRESS.lasts());
	}

	/**
	 * Writes the row the secret half of {@code link} opens, for {@code account}, ending at the moment
	 * {@link #of} gives, and returns that moment for the letter to say.
	 */
	static Instant write(JdbcClient db, Clock clock, long account, SecretToken link) {
		Instant endsAt = of(clock.instant());

		db.sql("insert into email_verification_token (account_id, token_hash, expires_at) values (?, ?, ?)")
				.params(account, link.hash(), Timestamp.from(endsAt)).update();

		return endsAt;
	}
}
