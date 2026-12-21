package com.btl.portal.web;

import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.token.SecretToken;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;

/**
 * THE ROW BEHIND AN INVITATION OF A MEMBER THE ADMINISTRATION ENTERED, WRITTEN IN ONE PLACE.
 *
 * <p>The owner, 23.10.2026 (PDL „Poruka posle potvrde adrese i rok nedovršene registracije"): „Link
 * pozivnice člana kog je upisala administracija važi 7 dana, kao link za potvrdu (ranije 1 sat)".
 * The row is still a {@code password_reset_token}, because the invitation is the reset's road with
 * another occasion (ADL A53), and that column's default stays the hour of a forgotten password
 * (owner, 11.09.2026). So the invitation's seven days are written onto its row when it is minted,
 * and they are read from {@link Message#INVITED_AS_A_MEMBER}, which
 * {@code HowLongALinkLastsMatchesTheSchemaTest} ties to how long a confirmation lasts.
 *
 * <p><b>Three routes mint it, and all three come here</b>: entering members in a group
 * ({@code CompetitorWriteApi}), correcting the address of a member who has no password
 * ({@code MemberDataWriteApi}, PDL 23.10.2026), and the administration sending a new invitation from
 * the member's row ({@code MemberInvitationApi}, PDL 25.10.2026). {@code GroupEntryTest},
 * {@code AnInvitationLastsWhatItSaysTest} and {@code MemberInvitationApiTest} measure the row each route writes.
 *
 * <p>The moderator's invitation is not this: it lasts the hour it always did, because the decision
 * is about a member.
 *
 * <p><b>THE LETTER SAYS THE MOMENT THE LINK ENDS, AND THE ROW ENDS THEN</b> (the owner, 20.11.2026, of
 * the letter that confirms an address: „Ispravi tekst da kaže tačan rok"; the invitation is the same
 * question, PENDING 20.11.2026): seven days from the sending, whatever day of the entry it is. Until 21.12.2026
 * the fourteenth day after the entry shortened it, because the entry was deleted then; „Ni upis preko pozivnice …
 * se više ne briše sam” (owner, 19.12.2026), carried out with phase 4 of the screen Takmičari, and the fourteen days
 * went with it.
 */
final class AnInvitationOfAMember {

	private AnInvitationOfAMember() {
	}

	/** Which moment an invitation sent at {@code sentAt} ends. */
	static Instant of(Instant sentAt) {
		return sentAt.plus(Message.INVITED_AS_A_MEMBER.lasts());
	}

	/**
	 * Writes the row the secret half of {@code invitation} opens, for {@code account}, ending at the
	 * moment {@link #of} gives, and returns that moment for the letter to say.
	 */
	static Instant mint(JdbcClient db, Clock clock, long account, SecretToken invitation) {
		Instant sentAt = clock.instant();
		Instant endsAt = of(sentAt);

		/* `created_at` by the same reading as its end, and not left to V18's `now()`: V18 holds
		   `expires_at > created_at`, so an end by this clock and a beginning by the database's would
		   refuse the row on a pinned day behind the machine's (`WhatTimeItIs`). */
		db.sql("insert into password_reset_token (account_id, token_hash, created_at, expires_at)"
						+ " values (?, ?, ?, ?)")
				.params(account, invitation.hash(), Timestamp.from(sentAt), Timestamp.from(endsAt))
				.update();

		return endsAt;
	}
}
