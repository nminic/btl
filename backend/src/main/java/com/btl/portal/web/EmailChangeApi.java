package com.btl.portal.web;

import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.account.SignIn;
import com.btl.portal.domain.account.WhatAnAddressLooksLike;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatANoticeSays;
import com.btl.portal.domain.mail.WhatANoticeSays.Notice;
import com.btl.portal.domain.mail.WhatTheMessageSays;
import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.rights.TheNamedSuperadmin;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import com.btl.portal.mail.WhatFailed;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * A MEMBER MOVES THE ADDRESS HE SIGNS IN WITH, in two steps: he asks for it from inside, with his password, and the
 * address moves when the link sent to the NEW one is opened.
 *
 * <p>The owner, 24.09.2026 (PDL P28b): „adresu elektronske pošte član menja sam, ali mora da potvrdi novu”, because „Pošta
 * je ujedno prijava na portal, pa izmena bez potvrde znači preuzimanje naloga.” And 10.10.2026: „promena pošte od strane
 * člana traži trenutnu lozinku, stara adresa dobija obaveštenje, ostale sesije se odjavljuju, ne važi za nalog bez člana, a
 * superadmin ne menja adresu kroz portal”.
 *
 * <p><b>The account row is held first and its links are touched after</b>, the one order every route that touches an
 * address keeps ({@link EmailConfirmationApi}, {@link PasswordResetApi}, {@link MemberDataWriteApi}), so two of them in the
 * same instant stand one behind the other.
 *
 * <p><b>The session that asked gets a new secret, in the answer to the asking</b>, as {@link MePasswordApi} gives one at a
 * change of password (ADL, owner, 30.10.2026), so a copy of its cookie made before opens nothing afterwards. It happens
 * when the password is proven and not when the link is opened, because the link is often opened in another browser, and
 * that browser cannot be handed this one's cookie. The answer goes before the letter ({@link AnsweredBeforeTheLetter}).
 * A request whose session was ended while it was on its way changes nothing and sends nothing: it is answered 401.
 *
 * <p><b>Setting a password, by either road, and the administration's correction of the address take a waiting request
 * away</b> ({@link #forget}): whoever asked with the old password may be the one the new password is there to keep out.
 */
@RestController
class EmailChangeApi {

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	static final String THE_ADDRESS_IS_NOT_ONE = "theAddressIsNotOne";

	static final String THE_PASSWORD_IS_WRONG = "thePasswordIsWrong";

	static final String THE_ADDRESS_IS_ALREADY_HIS = "theAddressIsAlreadyHis";

	/** The owner, 08.09.2026 (ADL): „Registracija na već zauzetu adresu kaže da je zauzeta.” Said here too, and only to
	 *  somebody who has just proven his password. */
	static final String THE_ADDRESS_IS_TAKEN = "theAddressIsTaken";

	static final String THE_LINK_IS_NOT_VALID = "theLinkIsNotValid";

	static final String TOO_MANY_ATTEMPTS = "tooManyAttempts";

	private static final String SUPERADMIN = "superadmin";

	private static final Logger LOG = LoggerFactory.getLogger(EmailChangeApi.class);

	private final JdbcClient db;

	private final ActiveMemberOrAdministration readers;

	private final MemberOfAccount members;

	private final TheNamedSuperadmin superadmin;

	private final AttemptsAtTheDoor door;

	private final Postman postman;

	private final TransactionTemplate inOneTransaction;

	private final Portal portal;

	private final Clock clock;

	EmailChangeApi(JdbcClient db, ActiveMemberOrAdministration readers, MemberOfAccount members,
			TheNamedSuperadmin superadmin, AttemptsAtTheDoor door, Postman postman, TransactionTemplate inOneTransaction,
			@Value("${btl.portal.address}") String address, Clock clock) {
		this.db = db;
		this.readers = readers;
		this.members = members;
		this.superadmin = superadmin;
		this.door = door;
		this.postman = postman;
		this.inOneTransaction = inOneTransaction;
		this.portal = new Portal(address);
		this.clock = clock;
	}

	record Asked(String email, String password) {
	}

	record Opened(String token) {
	}

	record Refused(String reason) {
	}

	/** What a waiting request leaves when something else has made it void. Called under the hold on the account's row. */
	static void forget(JdbcClient db, long account) {
		db.sql("delete from email_change_token where account_id = ?").param(account).update();
	}

	/**
	 * HE ASKS. Nothing about the account moves here, and the answer is empty.
	 *
	 * <p>Who may is asked before a byte of the body is read: an account with no member, a member whose fee has lapsed (PDL
	 * P8) and the superadmin are answered that the address does not exist.
	 */
	@PutMapping(path = "/api/me/email", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<Refused> ask(@AuthenticationPrincipal WhoIsAsking.Member asking,
			@CookieValue(name = SessionCookie.NAME) String carried, WhatWasSent<Asked> sent,
			HttpServletResponse response) throws IOException {
		if (SUPERADMIN.equals(asking.role()) || members.competitorId(asking.account()) == null || readers.hasLapsed(asking)) {
			throw nothingIsHere();
		}

		Asked typed = sent.read();

		if (typed == null || isNothing(typed.email()) || isNothing(typed.password())) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		String address = WhatAnAddressLooksLike.asItIsStored(typed.email());

		if (!WhatAnAddressLooksLike.itDoes(address)) {
			return no(THE_ADDRESS_IS_NOT_ONE);
		}

		/* BEFORE THE PASSWORD IS HASHED, and every request that is filled in counts, whatever it is answered: a taken
		   address is said to be taken, so without this an account could ask the portal about one address after another.
		   The letters to the new address are counted further in, where one is about to be written. */
		Optional<ResponseEntity<Refused>> tooMany = door.aChangeOfAddress(asking.account(), new Refused(TOO_MANY_ATTEMPTS));

		if (tooMany.isPresent()) {
			return tooMany.orElseThrow();
		}

		/* WHICH SESSION THIS IS, by the key that outlives a change of its secret, read before the wait for the account. */
		long session = db.sql("select id from account_session where account_id = ? and token_hash = ?")
				.params(asking.account(), SecretToken.hashOf(carried)).query(Long.class).optional().orElse(0L);

		Written done = inOneTransaction.execute(
				committing -> write(asking.account(), session, carried, address, typed.password()));

		if (done.refusal() != null) {
			return done.refusal();
		}

		AnsweredBeforeTheLetter.with(response, done.newSecret());

		/* THE LINK GOES TO THE NEW ADDRESS AND TO NO OTHER: that whoever asked reads it is what is being proven. */
		try {
			postman.send(WhatTheMessageSays.about(Message.CONFIRM_THE_NEW_ADDRESS, done.language(), portal, done.link()), address);
		} catch (MailException theRelayDidNotTakeIt) {
			LOG.warn("the link by which account {} confirms its new address did not go out; the address has not moved and"
					+ " asking again sends another ({})", asking.account(), WhatFailed.kindOf(theRelayDidNotTakeIt));
		}

		/* The answer has gone. */
		return null;
	}

	private record Written(ResponseEntity<Refused> refusal, MailLanguage language, String link, String newSecret) {
	}

	private record Held(String hash, String address, int misses, Instant lockedUntil, Instant confirmedAt,
			MailLanguage language) {
	}

	private Written write(long account, long asked, String carried, String address, String password) {
		Held stored = db.sql("select password_hash, email, failed_sign_ins, locked_until, email_confirmed_at, mail_language"
						+ " from account where id = ? for update")
				.param(account)
				.query((row, one) -> new Held(row.getString(1), row.getString(2), row.getInt(3), instant(row.getTimestamp(4)),
						instant(row.getTimestamp(5)), MailLanguage.ofTheColumn(row.getString(6))))
				.optional()
				.orElseThrow(EmailChangeApi::nothingIsHere);

		/* SIGNED OUT WHILE THIS WAS ON ITS WAY: a new password, a correction by the administration or the member's own
		   press of „Odjava" ended the session, so nothing is changed and no letter goes (finding N6 of the review of PR
		   1022). A second request from the same cookie still finds it: only its secret has changed. */
		if (db.sql("select id from account_session where id = ? for update").param(asked).query(Long.class).list().isEmpty()) {
			return refusal(ResponseEntity.status(HttpStatus.UNAUTHORIZED).build());
		}

		/* THE SAME QUESTION AND THE SAME COUNT AS THE DOOR HE SIGNS IN AT (`MePasswordApi`), so a borrowed session is no
		   way to try passwords. The count is committed with the refusal. */
		Instant now = clock.instant();
		SignIn.Outcome outcome = SignIn.decide(new SignIn.Account(stored.hash(), stored.misses(), stored.lockedUntil(),
				stored.confirmedAt()), password, now);

		if (outcome == SignIn.Outcome.COUNT_THE_MISS) {
			int misses = SignIn.missesAfter(stored.misses());

			db.sql("update account set failed_sign_ins = ?, locked_until = ? where id = ?")
					.params(misses, Optional.ofNullable(SignIn.lockedUntilAfter(misses, now)).map(Timestamp::from).orElse(null),
							account)
					.update();
		}

		if (outcome != SignIn.Outcome.WELCOME) {
			return refusal(no(THE_PASSWORD_IS_WRONG));
		}

		db.sql("update account set failed_sign_ins = 0, locked_until = null where id = ?").param(account).update();

		if (address.equals(WhatAnAddressLooksLike.asItIsStored(stored.address()))) {
			return refusal(no(THE_ADDRESS_IS_ALREADY_HIS));
		}

		/* AN ADDRESS THE SETTINGS NAME IS THE SUPERADMIN'S whether anybody holds it yet or not (owner, 23.10.2026), and is
		   answered as any other address that is somebody's. */
		if (superadmin.names(address) || db.sql("select count(*) from account where lower(email) = ?")
				.param(address).query(Long.class).single() > 0) {
			return refusal(taken());
		}

		/* AT MOST SO MANY LETTERS AN HOUR TO ONE ADDRESS, whoever asks, so it is counted only where a letter is about to
		   be written: after the password, and for an address that may be moved to. */
		Optional<ResponseEntity<Refused>> tooMany = door.aLetterToANewAddress(address, new Refused(TOO_MANY_ATTEMPTS));

		if (tooMany.isPresent()) {
			return refusal(tooMany.orElseThrow());
		}

		/* THE SESSION THAT ASKED GETS A NEW SECRET (see the head of this class), in the statement `MePasswordApi` does it
		   with and for its reasons. It is not found where the same cookie asked a second time in the same instant; no cookie is
		   handed out then, and a waiting request keeps naming the session it named. */
		SecretToken session = SecretToken.fresh();
		boolean rotated = db.sql("update account_session set token_hash = ?, last_used_at = ?, expires_at = ?"
						+ " where account_id = ? and token_hash = ?")
				.params(session.hash(), Timestamp.from(now), Timestamp.from(SessionLife.renewedUntil(now)), account,
						SecretToken.hashOf(carried))
				.update() == 1;

		SecretToken link = SecretToken.fresh();

		db.sql("insert into email_change_token (account_id, new_email, token_hash, session_hash, created_at, expires_at)"
						+ " values (?, ?, ?, ?, ?, ?) on conflict (account_id) do update set new_email = excluded.new_email,"
						+ " token_hash = excluded.token_hash, session_hash = case when cast(? as boolean)"
						+ " then excluded.session_hash else email_change_token.session_hash end,"
						+ " created_at = excluded.created_at, expires_at = excluded.expires_at")
				.params(account, address, link.hash(), rotated ? session.hash() : SecretToken.hashOf(carried), Timestamp.from(now),
						Timestamp.from(now.plus(Message.CONFIRM_THE_NEW_ADDRESS.lasts())), rotated)
				.update();

		return new Written(null, stored.language(), link.secret(), rotated ? session.secret() : null);
	}

	/**
	 * THE LINK IS OPENED, by whoever reads the new address, signed in or not: the secret is what lets him in.
	 *
	 * <p>A link that ran out, was used, was replaced by a newer one or never existed is one answer. An address somebody took
	 * while the link waited is another, because only that one is mended by choosing a different address.
	 */
	@PostMapping(path = "/api/email-change", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<Refused> open(@CookieValue(name = SessionCookie.NAME, required = false) String carried,
			WhatWasSent<Opened> sent) throws IOException {
		Opened typed = sent.read();

		if (typed == null || isNothing(typed.token())) {
			return no(THE_LINK_IS_NOT_VALID);
		}

		Moved moved;

		/* THE INDEX DECIDES WHETHER THE ADDRESS IS TAKEN (`account_email_unique`), because two accounts may wait for the
		   same one. Caught out here, with the transaction already taken back. */
		try {
			moved = inOneTransaction.execute(committing -> move(SecretToken.hashOf(typed.token())));
		} catch (DuplicateKeyException somebodyTookIt) {
			return taken();
		}

		if (moved == null) {
			return no(THE_LINK_IS_NOT_VALID);
		}

		try {
			postman.send(WhatANoticeSays.about(Notice.THE_ADDRESS_HAS_CHANGED, moved.language(),
					WhatANoticeSays.moment(moved.at(), moved.language())), moved.oldAddress());
		} catch (MailException theRelayDidNotTakeIt) {
			LOG.warn("the notice to the old address of account {} did not go out; the address HAS moved and every other"
					+ " session IS ended ({})", moved.account(), WhatFailed.kindOf(theRelayDidNotTakeIt));
		}

		ResponseEntity.HeadersBuilder<?> done = ResponseEntity.noContent();

		/* A BROWSER WHOSE OWN SESSION THIS ENDED IS TOLD SO, as `PasswordResetApi` tells it. */
		if (carried != null && moved.ended().contains(SecretToken.hashOf(carried))) {
			done.header(HttpHeaders.SET_COOKIE, SessionCookie.gone().toString());
		}

		return done.build();
	}

	private record Waiting(long account, String newAddress, String sessionThatAsked, String oldAddress,
			MailLanguage language) {
	}

	private record Moved(long account, String oldAddress, MailLanguage language, Instant at, List<String> ended) {
	}

	/** Moves the address the link was sent for, or answers null where the link opens nothing. */
	private Moved move(String token) {
		/* The account is held first and the request is read again after the wait: a new request, a new password or a
		   correction may have taken it away meanwhile. */
		db.sql("select id from account where id = (select account_id from email_change_token where token_hash = ?) for update")
				.param(token).query(Long.class).list();

		Instant now = clock.instant();
		Waiting waiting = db.sql("select t.account_id, t.new_email, t.session_hash, a.email, a.mail_language"
						+ " from email_change_token t join account a on a.id = t.account_id"
						+ " where t.token_hash = ? and t.expires_at > ?")
				.params(token, Timestamp.from(now))
				.query((row, one) -> new Waiting(row.getLong(1), row.getString(2), row.getString(3), row.getString(4),
						MailLanguage.ofTheColumn(row.getString(5))))
				.optional()
				.orElse(null);

		/* The settings may have come to name either address while the link waited. */
		if (waiting == null || superadmin.names(waiting.oldAddress()) || superadmin.names(waiting.newAddress())) {
			return null;
		}

		db.sql("update account set email = ? where id = ?").params(waiting.newAddress(), waiting.account()).update();

		/* EVERY LINK THAT WAS SENT TO THE OLD ADDRESS IS OVER, or whoever reads that mailbox could still set a password. */
		forget(db, waiting.account());
		db.sql("delete from email_verification_token where account_id = ?").param(waiting.account()).update();
		db.sql("delete from password_reset_token where account_id = ?").param(waiting.account()).update();

		List<String> ended = db.sql("delete from account_session where account_id = ? and token_hash <> ? returning token_hash")
				.params(waiting.account(), waiting.sessionThatAsked()).query(String.class).list();

		return new Moved(waiting.account(), waiting.oldAddress(), waiting.language(), now, ended);
	}

	private static Instant instant(Timestamp at) {
		return at == null ? null : at.toInstant();
	}

	private static boolean isNothing(String value) {
		return value == null || value.isBlank();
	}

	private static Written refusal(ResponseEntity<Refused> answer) {
		return new Written(answer, null, null, null);
	}

	private static ResponseEntity<Refused> no(String reason) {
		return ResponseEntity.badRequest().body(new Refused(reason));
	}

	private static ResponseEntity<Refused> taken() {
		return ResponseEntity.status(HttpStatus.CONFLICT).body(new Refused(THE_ADDRESS_IS_TAKEN));
	}

	private static ResponseStatusException nothingIsHere() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}
}
