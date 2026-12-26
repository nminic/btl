package com.btl.portal.web;

import com.btl.portal.domain.account.EmailConfirmation;
import com.btl.portal.domain.account.EmailConfirmation.Outcome;
import com.btl.portal.domain.account.WhatAnAddressLooksLike;
import com.btl.portal.domain.mail.Gender;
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
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.util.Optional;

/**
 * CONFIRMING THE ADDRESS, WHICH IS THE HALF OF REGISTRATION {@code RegistrationApi}
 * COULD NOT FINISH BY ITSELF.
 *
 * <p>PDL, owner, 31.07.2026: "Potvrda adrese elektronske poste je prva, i uslov za sve
 * ostalo. Dok adresa nije potvrdjena, nema pristupa portalu ni placanja." Registration
 * writes the account and the token and leaves {@code email_confirmed_at} empty on
 * purpose (V6); {@link com.btl.portal.domain.account.SignIn} already refuses such an
 * account in the same breath as one that is locked. This class is the other end of
 * that link: the one place that fills the column in, and the one place that mails a
 * fresh token when the first message never arrived.
 *
 * <p><b>TWO ROUTES AND NOT ONE, because they take different secrets.</b> Confirming
 * asks for the 256 bit token out of the link - a secret nobody could guess - and
 * resending asks for the address itself, because a member standing in front of an
 * empty inbox has nothing else to offer. Registration already wrote what "the screen
 * after registration" needs, in words PDL of 29.07.2026 chose before this class
 * existed: "Zato ekran posle registracije mora da racuna na nezeljenu postu... plus
 * dugme za ponovno slanje potvrde." {@code RegistrationApi}'s own comment named this
 * the increment that fills the button in.
 *
 * <p><b>RESENDING NEVER SAYS WHETHER THE ADDRESS BELONGS TO ANYBODY, AND THAT IS A
 * DIFFERENT ANSWER FROM REGISTRATION'S OWN.</b> {@code RegistrationApi} tells a second
 * registration at a taken address that it is taken - the owner's own choice of
 * 08.09.2026, weighed against the cost of a person left stuck with no account and no
 * way to make one. Asking for the link again carries no such cost: mistyping the
 * address here loses nothing but a moment, since nothing was ever promised at the
 * address that was actually typed. Absent a decision that says otherwise, this route
 * therefore falls back to the shape every OTHER lookup by address in this portal
 * already has - {@link com.btl.portal.domain.account.SignIn}'s "every no is the same
 * no" - and answers 204 whether the address belongs to nobody, to somebody already
 * confirmed, or to somebody waiting on exactly this message. <b>No decision of the
 * owner's covers this specific question and none was invented for it; see the PR this
 * class shipped with for the question actually asked of him.</b>
 *
 * <p><b>The one answer beside 204 is 429, and it is no exception to the above</b> (owner,
 * 21.11.2026: three letters of confirmation per address in an hour). The count is kept by the
 * address as typed and before the lookup, so the fourth request within the hour is refused alike
 * for an address nobody holds, one already confirmed and one waiting on this letter
 * ({@link AttemptsAtTheDoor}).
 *
 * <p><b>What that uniformity does NOT close: a network timing difference.</b> The
 * branch that finds an unconfirmed account calls the mail relay before answering; the
 * other two branches do not, and a relay is slower than a row that is never read.
 * {@link com.btl.portal.domain.account.SignIn} closes the equivalent gap for a
 * password by comparing against a dummy hash so every branch costs the same CPU work.
 * Doing the same here would mean opening a real SMTP conversation on every call just
 * to throw the message away, against a relay whose own honest latency already varies
 * far more than the difference being hidden. Named here rather than silently assumed
 * away; nobody has asked for it and it is not built.
 *
 * <p><b>Carries neither {@link RightIsNeeded} nor {@link OnlyTheSuperadmin}</b>: nobody
 * signed in is ever asking, so there is no box to tick that would let one in. Named
 * beside {@code /api/registration} in {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT},
 * for the identical reason.
 */
@RestController
class EmailConfirmationApi {

	private static final Logger LOG = LoggerFactory.getLogger(EmailConfirmationApi.class);

	/**
	 * The one reason a confirmation is refused. There is only the one: the token this
	 * route was handed does not point at a row that is still live, whether because it
	 * never did, because somebody already spent it on a different link, or because its
	 * seven days (V72; V6 gave twenty four hours) ran out. Registration tells three reasons apart because
	 * three different fields need three different fixes; a token is not a field
	 * anybody edits, so there is nothing here for a second reason to say that this one
	 * does not already cover.
	 */
	static final String THE_LINK_IS_NOT_VALID = "theLinkIsNotValid";

	/**
	 * More attempts for one address within the hour than the owner allows (21.11.2026), by {@link #resend}, answered 429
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

	private final TheLetterAfterTheAddress welcome;

	private final Clock clock;

	private final AttemptsAtTheDoor door;

	EmailConfirmationApi(JdbcClient db, Postman postman, TransactionTemplate inOneTransaction,
			TheLetterAfterTheAddress welcome, Clock clock, AttemptsAtTheDoor door,
			@Value("${btl.portal.address}") String address, TheLettersSent letters) {
		this.clock = clock;
		this.door = door;
		this.db = db;
		this.postman = postman;
		this.letters = letters;
		this.inOneTransaction = inOneTransaction;
		this.welcome = welcome;
		/* THIS IS NO LONGER THE ONLY CONSTRUCTOR THAT DOES THIS, and the comment on
		   `WhatTheMessageSays.Portal` that used to say so is corrected in the same
		   commit that adds this line, together with the one in
		   `application.properties` that made the same claim. Both said "RegistrationApi's
		   constructor is the only line"; a second and third line making the same
		   promise at start up is not a hole in that sentence; a sentence that no longer
		   describes the code is. */
		this.portal = new Portal(address);
	}

	/** What the link in the message sends back. */
	record Typed(String token) {
	}

	/** What the "send it again" button sends. */
	record ResendTyped(String email) {
	}

	/** Why a confirmation was refused. */
	record Refused(String reason) {
	}

	/**
	 * A link and the account it names, read together so {@link EmailConfirmation}
	 * can see both halves of its own question at once.
	 */
	private record Confirmable(long account, EmailConfirmation.Link link) {
	}

	/**
	 * THE LINK ITSELF: a token, and nothing that names an account.
	 *
	 * <p><b>No session comes out of this either</b>, for the same reason
	 * {@code RegistrationApi} hands none back: confirming the address is not signing
	 * in, and the member typed no password here for a cookie to stand in for.
	 */
	@PostMapping("/api/email-confirmation")
	ResponseEntity<Refused> confirm(@RequestBody Typed typed) {
		Confirmed done = inOneTransaction.execute(committing -> confirming(typed));

		/* THE LETTER ABOUT HIS MEMBERSHIP GOES ONLY ONCE THE CONFIRMATION HAS COMMITTED, and only
		   if THIS request was the one that confirmed it (owner, 23.10.2026: once the address is
		   confirmed the portal writes to him about his membership; `TheLetterAfterTheAddress`). A second press on the link
		   answers 204 as it always did and sends nothing. */
		if (done.firstConfirmed() != null) {
			welcome.sendTo(done.firstConfirmed());
		}

		return done.answer();
	}

	/**
	 * What the confirmation answers, and the account whose address it confirmed for the first time,
	 * or {@code null} where it confirmed nothing new.
	 */
	private record Confirmed(ResponseEntity<Refused> answer, Long firstConfirmed) {
	}

	/**
	 * THE CONFIRMATION ITSELF, IN ONE TRANSACTION, in exactly the order it always had: the account
	 * first, then the link. It was the whole of a {@code @Transactional} method until the letter
	 * after it had to wait for the commit, which a method that IS the transaction cannot.
	 */
	private Confirmed confirming(Typed typed) {
		if (typed.token() == null || typed.token().isBlank()) {
			return new Confirmed(no(), null);
		}

		/* THE TOKEN IS HASHED BEFORE IT IS EVER COMPARED, and never the other way
		   round: the row holds only what the link hashes to (V6), so a comparison
		   against the column has to start from the same hash or it compares nothing
		   that is actually in the table. */
		String hash = SecretToken.hashOf(typed.token());

		/* THE ACCOUNT IS LOCKED FIRST, AND THE LINK IS READ AGAIN UNDER THAT LOCK (22.10.2026,
		   the security review of PR 633). The administration may correct an address that is
		   not yet confirmed (`MemberDataWriteApi`), and that correction retires every link the
		   old address was sent. Read once, without the lock, a link opened in the same instant
		   was found alive, and the `update` below then waited for the correction and wrote the
		   moment over the NEW address - which a man who reads only the old mailbox would then
		   have confirmed for somebody else. So the account named by the link is held, and only
		   then is the link asked about: a correction that got there first has deleted it, and
		   the answer is the one any dead link gets.

		   THE ACCOUNT BEFORE THE LINK, and every route that touches both keeps that order
		   (`PasswordResetApi` too), so two of them never hold one each and wait for the other. */
		db.sql("select id from account where id ="
						+ " (select account_id from email_verification_token where token_hash = ?) for update")
				.param(hash).query(Long.class).list();

		/* THE ACCOUNT'S OWN `email_confirmed_at` TRAVELS WITH THE LINK, joined in
		   rather than asked in a second query, because `EmailConfirmation.decide`
		   has to see it BEFORE it asks whether this particular link has run out -
		   see the class comment there for why an address already confirmed through
		   some OTHER, still-live link must be told "already done" rather than "ask
		   for another", even on a link whose own day has since passed. Judging
		   expiry first, the way a query filtering on `expires_at > now()` alone
		   does, is the identical mistake `PasswordResetApi`'s security review named
		   for its own link: a rule this route's own domain class already states
		   correctly, rewritten one field short in SQL. */
		Optional<Confirmable> found = db.sql(
						"select t.account_id, t.expires_at, a.email_confirmed_at"
								+ " from email_verification_token t"
								+ " join account a on a.id = t.account_id"
								+ " where t.token_hash = ?")
				.param(hash)
				.query((row, i) -> new Confirmable(row.getLong(1),
						new EmailConfirmation.Link(row.getTimestamp(2).toInstant(),
								row.getTimestamp(3) == null ? null : row.getTimestamp(3).toInstant())))
				.optional();

		Outcome outcome = EmailConfirmation.decide(found.map(Confirmable::link).orElse(null), clock.instant());

		if (outcome != Outcome.CONFIRM_IT && outcome != Outcome.ALREADY_DONE) {
			return new Confirmed(no(), null);
		}

		Long firstConfirmed = null;

		if (outcome == Outcome.CONFIRM_IT) {
			/* AND ONLY WHILE IT IS STILL EMPTY. `decide` has already refused a link
			   whose account was confirmed by the time this query read it, but that
			   read and this write are two round trips to the database with nothing
			   between them holding the row - two requests racing two different, both
			   still-unconfirmed-when-read live links must not both write the moment.
			   What guards that is the same it always was: the column, checked again,
			   atomically, right here.

			   AND THIS IS THE FIRST CONFIRMATION OF THE ADDRESS, which is the one fact the letter
			   after it turns on. `decide` answered CONFIRM_IT because the column was empty, and it was
			   read under the hold the first statement of this method took on the account, so nothing
			   can have written the moment between that read and this write. */
			db.sql("update account set email_confirmed_at = now()"
							+ " where id = ? and email_confirmed_at is null")
					.param(found.orElseThrow().account()).update();

			firstConfirmed = found.orElseThrow().account();
		}

		return new Confirmed(ResponseEntity.noContent().build(), firstConfirmed);
	}

	/**
	 * ASKING FOR THE LINK AGAIN, which never says more than "if there was something to
	 * do, it is done" - see the class comment for why silence is the answer here and
	 * not the exception {@code RegistrationApi} made of itself.
	 */
	@PostMapping("/api/email-confirmation/resend")
	ResponseEntity<Refused> resend(@RequestBody ResendTyped typed) {
		/* AN ADDRESS NO ACCOUNT CAN HOLD IS ANSWERED 204 AT ONCE, NEITHER COUNTED NOR LOOKED UP
		   (security review of PR 763, 21.11.2026). `account_email_shape` (V6) lets no row carry
		   anything but this shape, so the answer is the one a lookup would have given and says
		   nothing more. It closes two holes the count had: a key of half a megabyte, kept in memory
		   for every request, and a letter `İ` that Java folds into two characters and PostgreSQL's
		   `lower()` into one, so the count and the lookup disagreed about which address it was and
		   the allowance of three could be spent again. Only ASCII passes the shape, and on ASCII the
		   two folds agree. */
		if (typed.email() == null
				|| !WhatAnAddressLooksLike.itDoes(WhatAnAddressLooksLike.asItIsStored(typed.email()))) {

			return ResponseEntity.noContent().build();
		}

		/* COUNTED BY THE ADDRESS AS TYPED, BEFORE IT IS LOOKED UP, so the fourth request within the
		   hour is the same 429 for an address nobody holds, one already confirmed and one waiting on
		   this very letter, and the refusal tells nobody which of the three it was. */
		Optional<ResponseEntity<Refused>> tooMany = door.aConfirmationLetter(typed.email(), new Refused(TOO_MANY_ATTEMPTS));

		if (tooMany.isPresent()) {
			return tooMany.orElseThrow();
		}

		ToSend made = inOneTransaction.execute(committing -> write(typed));

		if (made != null) {
			send(made);
		}

		return ResponseEntity.noContent().build();
	}

	/**
	 * What one committed resend leaves for the message to be built from, or
	 * {@code null} when there is nothing to send - an address nobody holds, an address
	 * already confirmed, or no address at all. {@code RegistrationApi}'s {@code Made}
	 * carries an answer too, because its answer varies; this route's never does, so
	 * there is nothing here but what the letter needs.
	 */
	private record ToSend(long account, String address, String link, MailLanguage language, Instant endsAt) {
	}

	/** Only ever asked with an address of the shape an account can hold; {@link #resend} sees to it. */
	private ToSend write(ResendTyped typed) {
		/* `lower(email) = lower(?)` AND NOT A FOLDED VALUE COMPARED WITH `=`, the same
		   choice `SignInApi` makes and for the same reason: this is a lookup over rows
		   this route did not write, so the floor under a row that reached the table
		   some other way - by hand, by a migration, by a route older than the fold -
		   has to be the database's own `lower()` and not a second fold in Java that
		   could disagree with the unique index by one character. */
		String address = WhatAnAddressLooksLike.withoutTheSpacesAround(typed.email());

		/* THE LANGUAGE OFF THE SAME ROW AS THE ADDRESS, in the same statement: the letter is
		   written in the language of the account it goes to (owner, PDL P18, 03.10.2026). */
		/* FOR UPDATE, AND IT IS WHAT KEEPS A LINK FROM BEING MINTED FOR AN ADDRESS THAT HAS JUST
		   STOPPED BEING THE ACCOUNT'S (22.10.2026, the security review of PR 633). Read without it,
		   a resend for the old address found the account while the administration's correction
		   (`MemberDataWriteApi`) was moving it, and wrote its link after the correction had retired
		   every other: a live link, mailed to the old address, to confirm the new one. Held, the
		   lookup waits for the correction and PostgreSQL asks the row again as it now stands, so the
		   old address matches nothing and nothing is written or sent. */
		Optional<Found> found = db.sql("select id, email, mail_language from account"
						+ " where lower(email) = lower(?) and email_confirmed_at is null for update")
				.param(address)
				.query((row, i) -> new Found(row.getLong(1), row.getString(2),
						MailLanguage.ofTheColumn(row.getString(3))))
				.optional();

		if (found.isEmpty()) {
			return null;
		}

		SecretToken link = SecretToken.fresh();

		/* A FRESH ROW, NEVER A REUSED ONE. V6 gives `account_id` no unique key
		   precisely so a second link can be issued without retiring the first - ADL-posta
		   asked for the resend button on the strength of that column shape before this
		   route existed to use it. */
		/* THE LINK ENDS AT THE MOMENT `TheMomentAConfirmationLinkEnds` GIVES, seven days from now, and the letter
		   says that same moment. */
		Instant endsAt = TheMomentAConfirmationLinkEnds.write(db, clock, found.orElseThrow().id(), link);

		return new ToSend(found.orElseThrow().id(), found.orElseThrow().email(), link.secret(),
				found.orElseThrow().language(), endsAt);
	}

	private record Found(long id, String email, MailLanguage language) {
	}

	/**
	 * THE MESSAGE, SENT AFTER THE COMMIT, for the identical reason
	 * {@code RegistrationApi} gives at length: a relay waiting inside an open
	 * transaction holds a connection out of a pool of ten, and this row is worth
	 * nothing to anybody who is not the one connection waiting on it.
	 */
	/** The letter with a link to confirm an address, in the words its account is written ({@link #send}). */
	static Said theLetter(JdbcClient db, Portal portal, long account, MailLanguage language, String link,
			Instant endsAt) {
		Optional<Gender> sex = TheSexOfAMember.ofTheAccount(db, account);

		return sex.isPresent()
				? WhatTheMessageSays.about(Message.CONFIRM_THE_ADDRESS, language, portal, link, endsAt, sex.get())
				: WhatTheMessageSays.aboutToAnAccountThatNamesNoMember(Message.CONFIRM_THE_ADDRESS, language, portal, link,
						endsAt);
	}

	private void send(ToSend made) {
		try {
			/* AN ACCOUNT THAT NAMES NO MEMBER (a moderator who does not race, invited and not yet through
			   the link) HAS NO SEX, and the letter has words for a woman and for a man. He is written the
			   words of {@code mail/sr-no-member}, in „ti" with no verb that has a sex (owner, 22.11.2026),
			   and the route does what it did for everybody: an answer that differed would tell whoever asks
			   that this address is such an account. */
			postman.send(theLetter(db, portal, made.account(), made.language(), made.link(), made.endsAt()),
					made.address());
			letters.went(made.account(), TheLettersSent.Kind.CONFIRMATION);
		} catch (MailException theRelayDidNotTakeIt) {
			LOG.warn("a resent confirmation message for account {} did not go out; the token is"
					+ " written and asking again is what gets him out of it ({})",
					made.account(), WhatFailed.kindOf(theRelayDidNotTakeIt));
		}
	}

	private static ResponseEntity<Refused> no() {
		return ResponseEntity.badRequest().body(new Refused(THE_LINK_IS_NOT_VALID));
	}
}
