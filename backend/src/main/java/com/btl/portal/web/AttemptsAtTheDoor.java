package com.btl.portal.web;

import com.btl.portal.domain.account.WhatAnAddressLooksLike;
import com.btl.portal.domain.attempts.AttemptsPerHour;
import com.btl.portal.domain.attempts.TheNetworkAsking;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.Duration;
import java.util.Optional;

/**
 * THE THREE DOORS THAT MAKE THE PORTAL SEND A LETTER TO AN ADDRESS THE CALLER NAMES, AND HOW OFTEN
 * EACH OPENS.
 *
 * <p>Owner, 21.11.2026 (ADL): „Ograničenje broja pokušaja: najviše 5 registracija sa jedne IP adrese
 * na sat, i najviše 3 ponovna slanja poruke za potvrdu po jednoj adresi na sat." The same day, the
 * same three an hour for {@code POST /api/password-reset/request}, by the address too, with the answer
 * still saying nothing about whether the address belongs to anybody.
 *
 * <p><b>A member asking to move his address is counted twice</b>: by his account ({@code aChangeOfAddress}) and by the
 * new address the letter would go to ({@code aLetterToANewAddress}), the same number an hour as a letter of confirmation,
 * because many accounts can name one stranger's mailbox (finding S2 of the security review of PR 1015).
 *
 * <p><b>Three separate counts.</b> Registering does not spend the allowance of the letter of
 * confirmation and neither spends that of the new password: they are three different things somebody
 * does, and one bucket for all would let a run of one shut the other two.
 *
 * <p><b>And one door that sends no letter</b>: the English of a section of a written page, which the portal pays for in
 * the free characters of its translator (security review of PR 982, S3, 23.12.2026). Counted by the account that asks,
 * and only where something would be sent; the number is not the owner's word.
 *
 * <p><b>And one that is Google's</b>: a member who connects the calendar on his Google account or changes what goes into it,
 * the two counted together and by the member (security review of PR 1065, S1, 26.12.2026). Google counts the requests of the
 * whole portal, so one member in a loop would leave the calendars of all the others unwritten. Not the owner's number either.
 *
 * <p><b>Every attempt counts, whatever comes of it</b> (owner, through the coordinator, 21.11.2026:
 * the decision is about „broja pokušaja"). A registration refused for a field left empty or for an
 * address already taken spends the allowance exactly as one that is written does; a request for a
 * letter to an address nobody holds spends it exactly as one that sends. That second half is what
 * keeps the answer silent: the fourth request for any address is refused with the same 429 whether
 * there is an account behind it or not, so the refusal says nothing that 204 did not.
 *
 * <p><b>The one count that is not of attempts</b> is that of the letters to a new address (finding N2 of the review of PR
 * 1022): it is taken only where such a letter is about to be written, so that wrong passwords cannot shut an address for
 * whoever it belongs to. What it would tell is told only to somebody who has already proven his password.
 *
 * <p><b>The numbers are settings, so QA meets what production meets</b> (owner, 21.11.2026: on QA the
 * same limit, through the settings). Neither stack overrides them, so both run with
 * {@code application.properties}.
 *
 * <p><b>The counts live in memory, and a restart of the backend forgets them</b> - see
 * {@link AttemptsPerHour}, which says what that costs and why it was chosen.
 */
@Component
class AttemptsAtTheDoor {

	/**
	 * THE HEADER THE PORTAL'S OWN NGINX WRITES, and the only place this server learns who is asking.
	 *
	 * <p>{@code frontend/nginx.conf} works it out: {@code CF-Connecting-IP} when the request reached
	 * the edge proxy from one of Cloudflare's own addresses, and otherwise the address the edge proxy
	 * saw. {@code frontend/nginx-to-backend.conf} then SETS it on every request it passes on, which
	 * replaces whatever a caller sent under the same name. Nothing else reaches this server: neither
	 * stack publishes the backend's port. QA publishes the frontend's nginx on loopback
	 * ({@code 127.0.0.1:8081}, for an SSH tunnel), and a request through it is one that nginx has written
	 * the header of.
	 *
	 * <p>Absent, which is a request that did not come through nginx (a test, the tunnel), the address
	 * of the connection itself is counted instead.
	 */
	static final String THE_CALLERS_ADDRESS = "X-Btl-Client-Address";

	/** How many keys each count keeps at once; {@link AttemptsPerHour} says why there is a ceiling. */
	static final int MOST_REMEMBERED = 100_000;

	private static final long A_SECOND = Duration.ofSeconds(1).toNanos();

	private final Clock clock;

	private final AttemptsPerHour registrations;

	private final AttemptsPerHour confirmationLetters;

	private final AttemptsPerHour newPasswordLetters;

	private final AttemptsPerHour proposals;

	private final AttemptsPerHour addressChanges;

	private final AttemptsPerHour newAddressLetters;

	private final AttemptsPerHour calendarsOnGoogle;

	AttemptsAtTheDoor(Clock clock,
			@Value("${btl.attempts.registrations-per-hour}") int registrations,
			@Value("${btl.attempts.confirmation-letters-per-hour}") int confirmationLetters,
			@Value("${btl.attempts.new-password-letters-per-hour}") int newPasswordLetters,
			@Value("${btl.attempts.page-proposals-per-hour}") int proposals,
			@Value("${btl.attempts.address-changes-per-hour}") int addressChanges,
			@Value("${btl.attempts.google-calendar-per-hour}") int calendarsOnGoogle) {

		this.clock = clock;
		this.registrations = new AttemptsPerHour(registrations, MOST_REMEMBERED);
		this.confirmationLetters = new AttemptsPerHour(confirmationLetters, MOST_REMEMBERED);
		this.newPasswordLetters = new AttemptsPerHour(newPasswordLetters, MOST_REMEMBERED);
		this.proposals = new AttemptsPerHour(proposals, MOST_REMEMBERED);
		this.addressChanges = new AttemptsPerHour(addressChanges, MOST_REMEMBERED);
		this.newAddressLetters = new AttemptsPerHour(confirmationLetters, MOST_REMEMBERED);
		this.calendarsOnGoogle = new AttemptsPerHour(calendarsOnGoogle, MOST_REMEMBERED);
	}

	/** A registration, counted by the network it comes from; empty when it is let in. */
	<T> Optional<ResponseEntity<T>> aRegistration(HttpServletRequest asking, T refused) {
		String written = Optional.ofNullable(asking.getHeader(THE_CALLERS_ADDRESS)).orElse(asking.getRemoteAddr());

		/* AN ADDRESS THAT IS NOT ONE IS COUNTED AS WHAT IT SAYS, rather than let through uncounted.
		   nginx never writes such a thing - Cloudflare's header is an address and so is the edge
		   proxy's - so this is a request that came some other way, and an uncounted one is exactly
		   what a script would arrange. */
		String key = TheNetworkAsking.of(written).orElse(written);

		return refusedIf(registrations.knock(key, clock.instant()), refused);
	}

	/** A request for the letter that confirms an address, counted by that address; empty when let in. */
	<T> Optional<ResponseEntity<T>> aConfirmationLetter(String typed, T refused) {
		return refusedIf(confirmationLetters.knock(WhatAnAddressLooksLike.asItIsStored(typed), clock.instant()),
				refused);
	}

	/** A request for the letter with a new password's link, counted by that address; empty when let in. */
	<T> Optional<ResponseEntity<T>> aNewPasswordLetter(String typed, T refused) {
		return refusedIf(newPasswordLetters.knock(WhatAnAddressLooksLike.asItIsStored(typed), clock.instant()),
				refused);
	}

	/** A request for the English of a section of a page, counted by the account; empty when it is let in. */
	<T> Optional<ResponseEntity<T>> aProposal(long account, T refused) {
		return refusedIf(proposals.knock(Long.toString(account), clock.instant()), refused);
	}

	/** A member asking to move his address, counted by the account; empty when it is let in. */
	<T> Optional<ResponseEntity<T>> aChangeOfAddress(long account, T refused) {
		return refusedIf(addressChanges.knock(Long.toString(account), clock.instant()), refused);
	}

	/** A letter asked for to an address an account wants to move to, counted by that address; empty when let in. */
	<T> Optional<ResponseEntity<T>> aLetterToANewAddress(String typed, T refused) {
		return refusedIf(newAddressLetters.knock(WhatAnAddressLooksLike.asItIsStored(typed), clock.instant()), refused);
	}

	/** A member connecting the calendar on Google, or changing what goes into it, counted by him; empty when he is let in. */
	<T> Optional<ResponseEntity<T>> aCalendarOnGoogle(long member, T refused) {
		return refusedIf(calendarsOnGoogle.knock(Long.toString(member), clock.instant()), refused);
	}

	/** How many keys the counts keep between them for the letters, which is what strangers can make them grow with. */
	int keysRemembered() {
		return registrations.keysRemembered() + confirmationLetters.keysRemembered()
				+ newPasswordLetters.keysRemembered() + newAddressLetters.keysRemembered();
	}

	/**
	 * 429 with the reason and {@code Retry-After}, the seconds until the oldest attempt still counting
	 * runs out, rounded up so that a client which waits exactly that long is let in.
	 */
	private static <T> Optional<ResponseEntity<T>> refusedIf(Optional<Duration> wait, T refused) {
		return wait.map(left -> ResponseEntity.status(429)
				.header(HttpHeaders.RETRY_AFTER, Long.toString(Math.ceilDiv(left.toNanos(), A_SECOND)))
				.body(refused));
	}

}
