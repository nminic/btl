package com.btl.portal.web;

import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.account.SignIn;
import com.btl.portal.domain.account.WhatAnAddressLooksLike;
import com.btl.portal.domain.token.SecretToken;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;

/**
 * Signing in, which is the first thing on this server that writes anything.
 *
 * <p><b>Every no is the same no.</b> An address nobody has, a wrong password, an
 * account with no password, an account whose address nobody has confirmed, an
 * account that is shut: all five come back 401 with nothing in the body. Told apart,
 * this endpoint becomes a way of asking the portal who its members are, and it must
 * not answer that to somebody who is not one. {@link SignIn} keeps the difference
 * that matters - what the server does next - without ever putting it in the answer.
 *
 * <p><b>The fourth of those five arrived with B58</b>, which is the increment that
 * made it possible for an account to exist at all: registration writes one whose
 * address nobody has confirmed yet, and PDL, owner of 31.07.2026, says what that
 * account may do until he does - "Dok adresa nije potvrdjena, nema pristupa portalu
 * ni placanja." Until there was a registration path there was no such row, and the
 * rule had nothing to be true about.
 *
 * <p><b>The whole thing is one transaction.</b> Two people signing in at the same
 * address at the same moment must not both read nine misses and both write ten;
 * the row is read for update so the second waits for the first.
 */
@RestController
class SignInApi {

	private final JdbcClient db;

	/** The server's one clock ({@code WhatTimeItIs}): the lock and the session are both judged by it. */
	private final Clock clock;

	SignInApi(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;
	}

	/** What the form sends. Both are required, and a blank password is refused
	 *  before any comparison rather than compared against and found wanting. */
	record Typed(@NotBlank String email, @NotBlank String password) {
	}

	private record Found(long id, String passwordHash, int failedSignIns, Instant lockedUntil,
			Instant addressConfirmedAt) {
	}

	@PostMapping("/api/sign-in")
	@Transactional
	ResponseEntity<Void> signIn(@RequestBody Typed typed) {
		/* No check for the whole form being absent: `@RequestBody` is required, so a
		   request with no body is turned away with 400 before this method runs at all.
		   A check for it was written here and removed, because a branch nothing can
		   reach is a branch nothing can measure - `aRequestWithNoFormAtAllNeverReachesUs`
		   is what holds that guarantee instead. */
		if (typed.email() == null || typed.password() == null
				|| typed.email().isBlank() || typed.password().isBlank()) {
			return no();
		}

		/* FOR UPDATE, so two people typing at one address at one moment cannot both
		   read nine misses and both write ten. */
		/* `email_confirmed_at` IS READ HERE AND IS NOT A CONDITION OF THE QUERY, and the
		   difference is the whole of it. Written as `and email_confirmed_at is not null`
		   the row would simply not be found, an unconfirmed account would take the same
		   road as an address nobody has, and the FOR UPDATE above would stop locking the
		   row this request is about. Read as a column, `SignIn` decides - which is where
		   every other rule about getting in already lives, and the only place a case can
		   measure this one without a database. */
		/* AND IT IS `lower(email)` ON BOTH SIDES, WHICH IS THE INDEX'S OWN QUESTION.
		   `account_email_unique` is written over `lower(email)` because the owner decided
		   on 08.09.2026 that one address is one account whatever case it is typed in -
		   so asking `email = ?` here was asking a DIFFERENT question from the one that
		   decides whether a second account may exist, and the gap between the two is a
		   person with nowhere to go. Measured 14.09.2026: registered as
		   `Novi.Clan@primer.rs` and typed back in lower case, this answered 401; asked to
		   register again, the other route answered 409. Both correct, and together a
		   locked door at an address nobody else can ever have.

		   `RegistrationApi` now writes the address folded, so for every row this portal
		   makes `email = ?` would have been enough. This is the floor under the rows it
		   did not make - a migration, a hand at the console, a route written before that
		   sentence - and it is the database's own `lower()` rather than a second fold
		   written in Java, so it cannot disagree with the index by one character.

		   The spaces come off for the same reason `WhatAnAddressLooksLike` takes them off
		   at registration: a pasted address carrying one is invisible to the person, who
		   would retype the same thing and be refused again. */
		Optional<Found> found = db.sql("select id, password_hash, failed_sign_ins, locked_until,"
						+ " email_confirmed_at"
						+ " from account where lower(email) = lower(?) for update")
				.param(WhatAnAddressLooksLike.withoutTheSpacesAround(typed.email()))
				.query((row, one) -> new Found(row.getLong(1), row.getString(2), row.getInt(3),
						row.getTimestamp(4) == null ? null : row.getTimestamp(4).toInstant(),
						row.getTimestamp(5) == null ? null : row.getTimestamp(5).toInstant()))
				.optional();

		Instant now = clock.instant();
		SignIn.Account account = found
				.map(one -> new SignIn.Account(one.passwordHash(), one.failedSignIns(),
						one.lockedUntil(), one.addressConfirmedAt()))
				.orElse(null);

		return switch (SignIn.decide(account, typed.password(), now)) {
			case WELCOME -> welcome(found.orElseThrow().id(), now);
			case COUNT_THE_MISS -> countTheMiss(found.orElseThrow(), now);
			case DO_NOTHING -> no();
		};
	}

	private ResponseEntity<Void> welcome(long account, Instant now) {
		SecretToken session = SecretToken.fresh();

		/* The misses are forgotten and the lock with them: they count guesses at an
		   account, and somebody who has just signed in was not guessing. */
		db.sql("update account set failed_sign_ins = 0, locked_until = null where id = ?")
				.param(account).update();

		/* THE MOMENTS ARE WRITTEN HERE AND NOT LEFT TO V18's DEFAULTS. Those are the database's
		   `now()`, and the session is judged by `WhoIsAsking` against this server's clock: with the
		   day pinned a year ahead of the machine (`WhatTimeItIs`), a row the database dated would
		   have run out the moment it was written. The thirty days are `SessionLife.LASTS`, the same
		   number every renewal writes. */
		db.sql("insert into account_session (account_id, token_hash, created_at, last_used_at, expires_at)"
						+ " values (?, ?, ?, ?, ?)")
				.params(account, session.hash(), Timestamp.from(now), Timestamp.from(now),
						Timestamp.from(SessionLife.renewedUntil(now)))
				.update();

		return ResponseEntity.noContent()
				.header(HttpHeaders.SET_COOKIE, SessionCookie.carrying(session.secret()).toString())
				.build();
	}

	private ResponseEntity<Void> countTheMiss(Found account, Instant now) {
		int misses = SignIn.missesAfter(account.failedSignIns());

		db.sql("update account set failed_sign_ins = ?, locked_until = ? where id = ?")
				.params(misses,
						Optional.ofNullable(SignIn.lockedUntilAfter(misses, now))
								.map(java.sql.Timestamp::from).orElse(null),
						account.id())
				.update();

		return no();
	}

	/** The one answer to every way of not getting in. */
	private static ResponseEntity<Void> no() {
		return ResponseEntity.status(401).build();
	}
}
