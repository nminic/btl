package com.btl.portal.web;

import com.btl.portal.domain.account.BreachedPasswords;
import com.btl.portal.domain.account.PasswordPolicy;
import com.btl.portal.domain.account.PasswordReset;
import com.btl.portal.domain.account.PasswordReset.Outcome;
import com.btl.portal.domain.account.StoredPassword;
import com.btl.portal.domain.account.WhatAnAddressLooksLike;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatTheMessageSays;
import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.WhatFailed;
import com.btl.portal.mail.Postman;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * A FORGOTTEN PASSWORD, PDL's OWN WORDS: "standardnim postupkom: link na mejl, pa
 * unos nove lozinke i ponavljanje u novom prozoru. Prijava bez lozinke se ne uvodi."
 *
 * <p>Three sentences and this class is all three: a link mailed on request, a screen
 * that asks for the new password twice, and deliberately no session at the end of it
 * - the member types his new password here and signs in with it afterwards, through
 * {@code SignInApi}, exactly like anybody else. "Prijava bez lozinke se ne uvodi"
 * rules out a shortcut this route could otherwise have taken for free.
 *
 * <p><b>THIS IS ALSO THE ONLY WAY SOME ACCOUNTS EVER GET A PASSWORD AT ALL.</b> V18,
 * on why {@code password_hash} is nullable: the owner opens accounts for honorary
 * members himself, and "those people never registered, so nobody ever typed a
 * password for them; they set one through the reset link, which is exactly what the
 * table below is for." <b>Since 18.09.2026 a second kind of account comes in by this
 * road</b>: „Nov moderator dobija pozivnicu na mejl, a lozinku postavlja sam... istim
 * mehanizmom koji obnova lozinke vec nosi" (owner, PDL P28a), so an invitation is a
 * row in the same table with another occasion behind it (ADL A53), and the screen and
 * the request that spend it are these.
 *
 * <p><b>THIS ROUTE ASKS NOTHING ABOUT {@code email_confirmed_at} WHEN IT DECIDES, AND
 * WRITES IT IN ONE CASE WHEN IT IS DONE.</b> ~~An account this route hands a fresh
 * password to is not, by that alone, one {@code SignIn} will let in: the address still
 * has to be confirmed on its own road, exactly as it does for every other account.~~
 * That was true until 19.09.2026 and the owner overturned it, on three offered
 * outcomes: „Potvrda adrese se upisuje u trenutku kad se TOKEN POTROSI. Moderator
 * otvori vezu iz pozivnice i postavi lozinku; tog trenutka je dokazao da cita tu
 * postu, pa se adresa obelezava potvrdjenom." So:
 *
 * <ul>
 * <li><b>Nothing here REQUIRES a confirmation</b>, unlike
 * {@code EmailConfirmationApi.resend}'s own lookup, and that half is unchanged: asking
 * for a link and having proved you read the mailbox are two different facts, and V6
 * keeps them apart for registration's own reasons.
 * <li><b>And when a link is spent on an account that had NO PASSWORD AT ALL, the
 * address is confirmed by that act</b>, because for such an account this is the first
 * proof anybody has of the mailbox rather than a second one. The condition is written
 * on the password and never on a role; the note beside the statement says why, and
 * says what it deliberately does not change.
 * </ul>
 *
 * <p><b>REQUESTING A RESET NEVER SAYS WHETHER THE ADDRESS BELONGS TO ANYBODY</b>, for
 * the reasons {@link EmailConfirmationApi} gives at the same point about its own
 * resend button - no decision of the owner's covers this question either, both are
 * asked of him together, and absent an answer this falls back to the same shape
 * every other lookup by address in this portal already has.
 *
 * <p><b>Carries neither {@link RightIsNeeded} nor {@link OnlyTheSuperadmin}</b>, for
 * the identical reason {@link EmailConfirmationApi} carries neither: nobody signed in
 * is ever asking. Named beside {@code /api/registration} in
 * {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT}.
 */
@RestController
class PasswordResetApi {

	private static final Logger LOG = LoggerFactory.getLogger(PasswordResetApi.class);

	/**
	 * Mirrors {@code RegistrationApi.THE_FORM_IS_NOT_COMPLETE}: a blank field, the two
	 * passwords not agreeing, or a password shorter than {@link PasswordPolicy#SHORTEST}.
	 * The reset screen has exactly two fields where registration has fourteen, but the
	 * fix a member makes for any of these three is the same one - type the password
	 * again - so it is one reason here for the same cause it is one reason there.
	 */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** Mirrors {@code RegistrationApi.THE_PASSWORD_HAS_LEAKED}, told apart from the
	 *  reason above for the identical reason it is told apart there: it is the one
	 *  fix the member could not have known about before he pressed the button. */
	static final String THE_PASSWORD_HAS_LEAKED = "thePasswordHasLeaked";

	/** Mirrors {@code EmailConfirmationApi.THE_LINK_IS_NOT_VALID}: the token this
	 *  route was handed does not point at a row that is still live and unspent. */
	static final String THE_LINK_IS_NOT_VALID = "theLinkIsNotValid";

	/**
	 * More attempts for one address within the hour than the owner allows (21.11.2026), by {@link #request}, answered 429
	 * with {@code Retry-After}. {@link AttemptsAtTheDoor} counts; this route only says so, and says it
	 * for an address nobody holds exactly as for one somebody does.
	 */
	static final String TOO_MANY_ATTEMPTS = "tooManyAttempts";

	private final JdbcClient db;

	private final Postman postman;

	/** When each letter went (V128, `TheLettersSent`). */
	private final TheLettersSent letters;

	private final TransactionTemplate inOneTransaction;

	private final Portal portal;

	private final PasswordPolicy passwords;

	private final StoredPassword keeping;

	private final TheLetterAfterTheAddress welcome;

	private final AttemptsAtTheDoor door;

	/** The server's one clock ({@code WhatTimeItIs}): a link is given its end by it and judged by it. */
	private final Clock clock;

	PasswordResetApi(JdbcClient db, Postman postman, TransactionTemplate inOneTransaction,
			TheLetterAfterTheAddress welcome, AttemptsAtTheDoor door, Clock clock,
			@Value("${btl.portal.address}") String address, TheLettersSent letters) {
		this.db = db;
		this.clock = clock;
		this.door = door;
		this.postman = postman;
		this.letters = letters;
		this.inOneTransaction = inOneTransaction;
		this.welcome = welcome;
		/* A THIRD CONSTRUCTOR THAT BUILDS A `Portal` OUT OF CONFIGURATION, beside
		   `RegistrationApi`'s and `EmailConfirmationApi`'s; see the note in
		   `EmailConfirmationApi` for the two comments elsewhere corrected to say so. */
		this.portal = new Portal(address);
		/* READ ONCE AT START UP, the same reasoning `RegistrationApi` gives for its own
		   copy: read per request the leaked password list would be a file opened and
		   parsed while somebody waits, and a missing or empty resource fails the server
		   at start up instead of silently accepting every leaked password there is. */
		this.passwords = new PasswordPolicy(BreachedPasswords.fromResource());
		this.keeping = new StoredPassword();
	}

	/** What the "forgot your password" form sends. */
	record RequestTyped(String email) {
	}

	/** What the screen after the link sends: the token, and the password twice. */
	record ResetTyped(String token, String password, String passwordRepeat) {
	}

	/** Why a reset was refused. */
	record Refused(String reason) {
	}

	/**
	 * ASKING FOR THE LINK, which never says more than "if there was something to do,
	 * it is done" - see the class comment - or, past three requests for one address within
	 * the hour, 429, which is the same for every address and so says no more than 204 did.
	 */
	@PostMapping("/api/password-reset/request")
	ResponseEntity<Refused> request(@RequestBody RequestTyped typed) {
		/* AN ADDRESS NO ACCOUNT CAN HOLD IS ANSWERED 204 AT ONCE, NEITHER COUNTED NOR LOOKED UP, for
		   the reason `EmailConfirmationApi.resend` gives at length (security review of PR 763). */
		if (typed.email() == null
				|| !WhatAnAddressLooksLike.itDoes(WhatAnAddressLooksLike.asItIsStored(typed.email()))) {

			return ResponseEntity.noContent().build();
		}

		/* COUNTED BY THE ADDRESS AS TYPED, BEFORE IT IS LOOKED UP (owner, 21.11.2026: three an hour,
		   and the answer says nothing about whether the address exists). */
		Optional<ResponseEntity<Refused>> tooMany = door.aNewPasswordLetter(typed.email(),
				new Refused(TOO_MANY_ATTEMPTS));

		if (tooMany.isPresent()) {
			return tooMany.orElseThrow();
		}

		ToSend made = inOneTransaction.execute(committing -> write(typed));

		if (made != null) {
			send(made);
		}

		return ResponseEntity.noContent().build();
	}

	private record ToSend(long account, String address, String link, MailLanguage language) {
	}

	/**
	 * An account by the address somebody typed, and the address as the row
	 * actually carries it - the same split {@code EmailConfirmationApi.Found}
	 * makes for its own resend, and for the identical reason: the two can differ
	 * (case, a fold Postgres and Java do not agree on for every code point) and
	 * only the row's own spelling is a mailbox anybody can read.
	 */
	private record Found(long id, String email, MailLanguage language) {
	}

	/** Only ever asked with an address of the shape an account can hold; {@link #request} sees to it. */
	private ToSend write(RequestTyped typed) {
		/* NEITHER CONFIRMED NOR UNCONFIRMED IS ASKED HERE, unlike
		   `EmailConfirmationApi.resend`'s own lookup - see the class comment for why a
		   reset is not conditioned on `email_confirmed_at` in either direction. */
		String address = WhatAnAddressLooksLike.withoutTheSpacesAround(typed.email());

		/* AND THE LANGUAGE OFF THE SAME ROW, in the same statement as the address it goes to.

		   FOR UPDATE (22.10.2026, the security review of PR 633), for the reason
		   `EmailConfirmationApi.resend` gives at length: without it a request for the old address,
		   read while the administration was correcting it, wrote a live link after the correction
		   had retired every other, and mailed it to the old address. Held, the lookup waits and is
		   asked again of the row as it now stands. */
		Optional<Found> found = db.sql("select id, email, mail_language from account"
						+ " where lower(email) = lower(?) for update")
				.param(address)
				.query((row, i) -> new Found(row.getLong(1), row.getString(2),
						MailLanguage.ofTheColumn(row.getString(3))))
				.optional();

		if (found.isEmpty()) {
			return null;
		}

		SecretToken link = SecretToken.fresh();

		/* A FRESH ROW, NEVER A REUSED ONE - `account_id` carries no unique key here
		   either (V18), for the same reason V6 gives for the confirmation token: a
		   second link must be issuable without retiring the first. */
		/* AND ITS MOMENTS ARE WRITTEN HERE, not left to V18's `now()` and `now() + interval '1 hour'`:
		   those are the database's clock, the link is judged below by this server's, and V18 holds the
		   two against each other (`expires_at > created_at`, `used_at >= created_at`), so a beginning
		   by one clock and an end by the other refuses the row on a pinned day behind the machine's.
		   The hour is the one the letter tells him (`Message.SET_A_NEW_PASSWORD`). */
		theLinkWritten(db, clock, found.orElseThrow().id(), link);

		/* SENT TO THE ROW'S OWN SPELLING, NOT TO WHAT WAS TYPED - the same choice
		   `RegistrationApi.theLinkToSend` makes and for the same reason, stated
		   there at length: a message addressed to what was typed rather than to
		   what the account carries can end up at a mailbox the account does not
		   live at, which is a message this portal sent to nowhere on request
		   rather than a member's own mistake. */
		return new ToSend(found.orElseThrow().id(), found.orElseThrow().email(), link.secret(),
				found.orElseThrow().language());
	}

	/**
	 * THE ROW OF A LINK TO SET A NEW PASSWORD, written in one place for the two routes that send one: the member who
	 * forgot his and the column Akcije of the screen Takmičari (owner, 21.12.2026: „Reset koji šalje administracija
	 * koristi postojeće pismo i rok od jednog sata”).
	 */
	static void theLinkWritten(JdbcClient db, Clock clock, long account, SecretToken link) {
		Instant now = clock.instant();

		db.sql("insert into password_reset_token (account_id, token_hash, created_at, expires_at)"
						+ " values (?, ?, ?, ?)")
				.params(account, link.hash(), Timestamp.from(now), Timestamp.from(now.plus(Message.SET_A_NEW_PASSWORD.lasts())))
				.update();
	}

	/** The letter with a link to set a new password, in the words its account is written ({@link #send}). */
	static Said theLetter(JdbcClient db, Portal portal, long account, MailLanguage language, String link) {
		return TheSexOfAMember.ofTheAccount(db, account).isPresent()
				? WhatTheMessageSays.about(Message.SET_A_NEW_PASSWORD, language, portal, link)
				: WhatTheMessageSays.aboutToAnAccountThatNamesNoMember(Message.SET_A_NEW_PASSWORD, language, portal, link);
	}

	private void send(ToSend made) {
		try {
			/* AN ACCOUNT THAT NAMES NO MEMBER IS WRITTEN THE WORDS WITH NO SEX, A MEMBER THE WORDS HE ALWAYS HAD
			   (owner, 21.11.2026: „Samo nalozi bez profila. Neka za članove ostane kako jeste"). Which of the
			   two is asked of the row, the way `EmailConfirmationApi` asks it; the answer to whoever asked for
			   the link is the same in both cases, so this tells nobody which kind of account an address is. */
			postman.send(theLetter(db, portal, made.account(), made.language(), made.link()), made.address());
			letters.went(made.account(), TheLettersSent.Kind.NEW_PASSWORD);
		} catch (MailException theRelayDidNotTakeIt) {
			LOG.warn("a password reset message for account {} did not go out; asking again is"
					+ " what gets him another one ({})", made.account(), WhatFailed.kindOf(theRelayDidNotTakeIt));
		}
	}

	/**
	 * A live token, read as {@link PasswordReset} needs to see it, together with
	 * the account it opens - the account is not part of the domain question and
	 * is carried here only so this route has it once {@code decide} says yes.
	 */
	private record LiveToken(long account, PasswordReset.Link link) {
	}

	/**
	 * SETTING THE NEW PASSWORD, which hands back no session - see the class comment
	 * for why "prijava bez lozinke se ne uvodi" rules that out on its own.
	 */
	@PostMapping("/api/password-reset")
	ResponseEntity<Refused> reset(@RequestBody ResetTyped typed,
			@CookieValue(name = SessionCookie.NAME, required = false) String carried) {

		Reset done = inOneTransaction.execute(committing -> resetting(typed, carried));

		/* AN ADDRESS THIS RESET CONFIRMED FOR THE FIRST TIME IS TOLD ABOUT ITS MEMBERSHIP, after the
		   commit, exactly as `EmailConfirmationApi.confirm` tells one it confirmed (owner, 23.10.2026:
		   once the address is confirmed the portal writes to him about his membership). This is the member the
		   administration entered: setting his password through the invitation is what confirms his
		   address (PDL 19.09.2026), so this is his moment of confirming it. */
		if (done.firstConfirmed() != null) {
			welcome.sendTo(done.firstConfirmed());
		}

		return done.answer();
	}

	/**
	 * What the reset answers, and the account whose address it confirmed for the first time, or
	 * {@code null} where it confirmed nothing.
	 */
	private record Reset(ResponseEntity<Refused> answer, Long firstConfirmed) {
	}

	/**
	 * THE RESET ITSELF, IN ONE TRANSACTION, statement for statement what the {@code @Transactional}
	 * method was before the letter after it had to wait for the commit.
	 */
	private Reset resetting(ResetTyped typed, String carried) {
		if (typed.password() == null || typed.passwordRepeat() == null
				|| !typed.password().equals(typed.passwordRepeat())) {
			return new Reset(no(THE_FORM_IS_NOT_COMPLETE), null);
		}

		boolean noToken = typed.token() == null || typed.token().isBlank();

		/* THE ACCOUNT THE LINK NAMES IS LOCKED BEFORE THE LINK ITSELF (22.10.2026, the security
		   review of PR 633), the order `EmailConfirmationApi.confirm` keeps too. The administration's
		   correction of an address not yet confirmed (`MemberDataWriteApi`) holds the account while
		   it retires this table's rows; a spend that held the link first and then waited for the
		   account would be the other half of a deadlock, and PostgreSQL would end one of the two in
		   an error. Held in this order, a spend that comes second finds the link already gone. */
		if (!noToken) {
			db.sql("select id from account where id ="
							+ " (select account_id from password_reset_token where token_hash = ?) for update")
					.param(SecretToken.hashOf(typed.token())).query(Long.class).list();
		}

		/* FOR UPDATE, the same guard `SignInApi` puts on the row it reads before
		   deciding whether to spend it: two requests racing the same token must not
		   both read a live link and both spend it. PostgreSQL re-evaluates a second
		   transaction's own read once the lock is released, so the request that
		   unblocks second sees the first one's `used_at` and `PasswordReset.decide`
		   correctly refuses it.

		   NOTHING IN THIS QUERY'S OWN `WHERE` JUDGES WHETHER THE LINK IS LIVE, unlike
		   the query this replaced. `expires_at` and `used_at` are read exactly as the
		   row holds them and handed to `PasswordReset.decide` whole, because that
		   class and not a second copy of its rule in SQL is what decides whether a
		   link still opens anything - see the class comment on why writing the same
		   rule twice is how it fell out of the cascade the first time. */
		Optional<LiveToken> found = noToken ? Optional.empty()
				: db.sql("select account_id, expires_at, used_at from password_reset_token"
								+ " where token_hash = ? for update")
						.param(SecretToken.hashOf(typed.token()))
						.query((row, i) -> new LiveToken(row.getLong(1), new PasswordReset.Link(
								row.getTimestamp(2).toInstant(),
								row.getTimestamp(3) == null ? null : row.getTimestamp(3).toInstant())))
						.optional();

		/* THE LINK IS JUDGED BEFORE THE PASSWORD - `PasswordReset.decide` says so
		   and this route now asks it rather than judging the password first and the
		   link second, which used to let anybody run a password past the breach
		   list with no token at all: a dead link and a leaked password answered
		   differently from a dead link and a fine one, and neither answer said
		   anything about the link. */
		Outcome outcome = PasswordReset.decide(found.map(LiveToken::link).orElse(null),
				typed.password(), passwords, clock.instant());

		if (outcome == Outcome.THE_LINK_IS_NO_GOOD) {
			return new Reset(no(THE_LINK_IS_NOT_VALID), null);
		}
		if (outcome == Outcome.THE_PASSWORD_IS_TOO_SHORT) {
			return new Reset(no(THE_FORM_IS_NOT_COMPLETE), null);
		}
		if (outcome == Outcome.THE_PASSWORD_HAS_BEEN_BREACHED) {
			return new Reset(no(THE_PASSWORD_HAS_LEAKED), null);
		}

		long account = found.orElseThrow().account();

		/* WHETHER THIS RESET IS ABOUT TO CONFIRM THE ADDRESS FOR THE FIRST TIME, read before the
		   statement below writes it and under the hold the first statement of this method took on
		   the account, so the answer is still true when that statement runs: an account with no
		   password and no confirmed address, which is exactly the case that statement confirms. */
		boolean confirmsTheAddress = db.sql("select password_hash is null and email_confirmed_at is null"
						+ " from account where id = ?")
				.param(account).query(Boolean.class).single();

		/* EVERY LIVE TOKEN OF THIS ACCOUNT IS SPENT HERE, NOT ONLY THE ONE THAT WAS
		   USED. A second link mailed earlier - or a minute later by somebody racing
		   this same request - and never opened is exactly as good as this one until
		   this moment; left alone it would still set a password after this request
		   already has, which is one finished reset undoing another rather than a
		   member's own second thought. */
		/* `used_at` BY THE SERVER'S CLOCK, which is the one every `created_at` of these rows is
		   written by: V18 asks `used_at >= created_at`, and the database's `now()` on a pinned day
		   ahead of the machine's would be earlier than the link it spends. */
		db.sql("update password_reset_token set used_at = ?"
						+ " where account_id = ? and used_at is null")
				.params(Timestamp.from(clock.instant()), account).update();

		/* THE LOCK IS LIFTED HERE TOO, and that is a choice this route makes rather
		   than a rule the schema states. A reset link is mailed to the same address a
		   member signs in with, so completing one is at least as strong a proof of who
		   is asking as the ten guesses `SignIn.ENOUGH_MISSES_TO_LOCK` was ever meant to
		   stop; leaving the lock in place would tell a member who just proved exactly
		   that to come back in fifteen minutes anyway. What stops that race is
		   `SignInApi.signIn`'s `for update`, not this paragraph. */
		/* AND AN ACCOUNT THAT HAD NO PASSWORD AT ALL HAS ITS ADDRESS CONFIRMED BY THIS,
		   which is the owner's decision of 19.09.2026 and the only line of this route that
		   moved for it: „Potvrda adrese se upisuje u trenutku kad se TOKEN POTROSI.
		   Moderator otvori vezu iz pozivnice i postavi lozinku; tog trenutka je dokazao da
		   cita tu postu, pa se adresa obelezava potvrdjenom."

		   WHY IT IS `password_hash is null` AND NOT A WORD ABOUT MODERATORS. What the
		   column records is that somebody reads that mailbox, and spending a link is that
		   proof whoever holds it. The reason it is not written for EVERY reset is that a
		   reset is asked for by somebody who already has a password and has already been
		   through his own road; the accounts with no password are the ones V18 names -
		   „the owner opens accounts for honorary members... they set one through the reset
		   link, which is exactly what the table below is for" - and since 18.09.2026 the
		   invited moderator, for whom this IS that road. A condition naming a role would
		   put a rule about moderators inside a resource that has never heard of them, and
		   would refuse the same proof from the honorary member for a reason that has
		   nothing to do with the proof.

		   WHAT IT DOES NOT CHANGE, and it is measured rather than asserted
		   (`PasswordResetApiTest.aPlainResetLeavesAnUnconfirmedAddressUnconfirmed`): for an
		   account that HAS a password the expression below reads it and writes nothing, so
		   an ordinary forgotten password goes through this route exactly as it did before,
		   down to the column.

		   `coalesce` AND NOT A BARE `now()`: an address already confirmed keeps the moment
		   it was confirmed at, so this can never move a fact that is already recorded. The
		   old value is read here and not the new one - PostgreSQL evaluates every SET
		   expression against the row as it stands - so the password being written in the
		   same statement does not make the condition false underneath itself. */
		db.sql("update account set password_hash = ?, failed_sign_ins = 0, locked_until = null,"
						+ " email_confirmed_at = case when password_hash is null"
						+ "   then coalesce(email_confirmed_at, now()) else email_confirmed_at end"
						+ " where id = ?")
				.params(keeping.of(typed.password()), account).update();

		/* EVERY SESSION OF THIS ACCOUNT ENDS HERE, AND IT ENDS AFTER THE PASSWORD IS
		   WRITTEN. THE ORDER OF THESE TWO STATEMENTS IS LOAD BEARING AND NOTHING
		   MEASURES IT - this sentence is all there is, and it says so rather than
		   pretending otherwise. Moving this delete above the update three lines up
		   passes the whole gate: measured 18.09.2026, 1909 cases, no failures, "All
		   coverage checks have been met".

		   WHY THE ORDER CARRIES ANYTHING. `SignInApi` is the only place under
		   `src/main` that mints an `account_session` row, and it mints one after
		   reading `password_hash`. This route is one transaction (`inOneTransaction`)
		   against PostgreSQL at its default `read committed` - nothing in this portal
		   sets an isolation level anywhere - so a sign in racing it reads whichever of
		   the two states has committed, never a half of this one. Written in this
		   order, an attacker still holding the old password either signs in before this
		   transaction commits, in which case his row is already there for the delete
		   below to take, or reads the new hash and is not let in at all. In the other
		   order there is a window with no cover: he reads the OLD hash, this delete
		   runs and finds nothing of his, and his session row commits AFTER it. That row
		   then outlives the reset it was supposed to end, and it does not age out on
		   its own either: `SessionLife.LASTS` runs thirty days from the LAST use, and
		   `WhoIsAsking` renews that whenever a use is more than `RENEW_AFTER` (one day)
		   since the last renewal - so a cookie used once a day never expires at all.
		   That is precisely the case V18 says a session is a row for.

		   AND WHY THERE IS NO GUARD, which is a price rather than an oversight, and
		   worth stating exactly. It is NOT that the portal cannot run two transactions
		   at once: `PaymentNumberConcurrencyTest` already does, with two threads, a
		   `CyclicBarrier`, a class deliberately outside the test transaction and a
		   `finally` that deletes its own rows. That arrangement reaches a race between
		   two requests. This one is inside THIS transaction, between two of its
		   statements, and no barrier a test can hold reaches in here: measuring it means
		   taking a lock on the `account` row from a second connection so this route
		   blocks on the update, waiting on `pg_stat_activity` until it really is
		   blocked, inserting a session in that gap and only then letting go. That is a
		   fixture with more moving parts than the statement it watches, and one that
		   reads as flaky on a slower machine, where flaky gets muted. So the cost is
		   written down instead: whoever swaps these two statements gets a green build,
		   and this comment is the only thing in his way. If it is ever worth a case,
		   the lock-and-wait above is the shape, and the file named is where its
		   scaffolding already lives.

		   V18 names this the first of the three reasons a session is a row and not a
		   signed token: "a member changes his password". Whoever is holding a cookie
		   this member did not just mint - a borrowed computer, a copied profile -
		   stops being let in the moment this member proves he can still read his own
		   mailbox and picks a new password; a reset is the one defence a member
		   locked out by a stolen cookie has; it bought him nothing while a row nobody
		   deleted kept answering 200. */
		List<String> ended = db.sql("delete from account_session where account_id = ? returning token_hash")
				.param(account).query(String.class).list();

		EmailChangeApi.forget(db, account);

		/* AND THE BROWSER THAT ASKED IS TOLD ITS OWN SESSION IS OVER, IF IT WAS ONE OF THEM. The
		   reset may be asked from a browser signed in as this member, or as somebody else entirely,
		   or as nobody; only in the first case did this statement just end the session it carries,
		   and only then is its cookie replaced by one that is over - `SignOutApi`'s cookie, for
		   `SignOutApi`'s reason, a cookie nothing will ever open again. Another member's session in
		   that browser is alive and is none of this reset's business, so it is not touched.

		   The question is asked of the rows this delete really took, by what the cookie hashes to,
		   and not of who `WhoIsAsking` decided was asking: a session that had already run out is
		   no one's request, and its row still went here. */
		boolean itsOwnSessionEnded = carried != null && ended.contains(SecretToken.hashOf(carried));

		ResponseEntity.HeadersBuilder<?> done = ResponseEntity.noContent();

		if (itsOwnSessionEnded) {
			done.header(HttpHeaders.SET_COOKIE, SessionCookie.gone().toString());
		}

		return new Reset(done.build(), confirmsTheAddress ? account : null);
	}

	private static ResponseEntity<Refused> no(String reason) {
		return ResponseEntity.badRequest().body(new Refused(reason));
	}
}
