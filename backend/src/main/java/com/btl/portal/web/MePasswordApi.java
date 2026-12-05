package com.btl.portal.web;

import com.btl.portal.domain.account.BreachedPasswords;
import com.btl.portal.domain.account.PasswordPolicy;
import com.btl.portal.domain.account.SessionLife;
import com.btl.portal.domain.account.SignIn;
import com.btl.portal.domain.account.StoredPassword;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatANoticeSays;
import com.btl.portal.domain.mail.WhatANoticeSays.Notice;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.Postman;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;

/**
 * A MEMBER CHANGING HIS PASSWORD WHILE HE IS SIGNED IN, WHICH IS TWO THINGS AND NOT ONE.
 *
 * <p><b>Owner, PDL P28b, 5, 24.09.2026, choosing between offered outcomes with the cost of
 * each put to him:</b> „Promena lozinke dok je clan prijavljen trazi STARU lozinku i
 * ODJAVLJUJE SVE OSTALE SESIJE. Razlog: ako se lozinka menja zbog sumnje da je neko zna,
 * promena bez odjave ne resava nista." Both halves are his, both are here, and neither is
 * decoration:
 *
 * <ul>
 * <li><b>The old password is asked for</b>, so a cookie somebody else is holding is not by
 * itself enough to take the account away from its owner. A session is proof that somebody
 * signed in once; it is not proof that the person at the keyboard is the member.
 * <li><b>Every OTHER session ends</b>, so the borrowed laptop, the copied cookie and the
 * telephone left at a friend's stop being let in the moment the password moves. V18 names
 * this the first of the three reasons a session is a row and not a signed token - „a member
 * changes his password" - and this is the second route to act on it.
 * </ul>
 *
 * <p><b>AND THE SESSION THIS REQUEST CAME IN ON IS THE ONE THAT SURVIVES.</b> „Sve OSTALE"
 * is the whole of the difference from {@link PasswordResetApi}, which deletes every session
 * of the account including none of its own - it has none, because a reset hands back no
 * cookie and the member was never signed in on it. Here he is, and signing him out of the
 * browser he is typing in would answer 204 and then refuse him everything, which reads as a
 * portal that broke rather than as a portal that did what he asked. The row is told apart
 * by what the cookie he sent hashes to, which is the same key {@link SignOutApi} ends one
 * session by.
 *
 * <p><b>THE COOKIE IS READ RATHER THAN CARRIED ON {@link WhoIsAsking.Member}</b>, and that
 * is the shape {@link SignOutApi} already has. {@code Member} is handed to every controller
 * on every request, and its own javadoc gives the reason a field is not added to it lightly:
 * „anything in it is fetched on every request whether or not the route wants it". Exactly
 * one route needs to know WHICH session asked, so exactly one route asks.
 *
 * <p><b>IT IS NOT {@code required = false}, AND THAT IS A STATEMENT ABOUT THE CHAIN.</b>
 * {@link WhoIsAsking} authenticates a request out of that cookie and out of nothing else,
 * so a request that reaches this method carries one by construction: there is no branch here
 * for „no cookie", because there is no such request, and a branch nothing can reach is a
 * branch nothing can measure ({@link SignOutApi} says the same of its own dead line).
 *
 * <p><b>WHAT IS REFUSED AND WHAT IT IS TOLD, AND THE ORDER IS THE POINT.</b> The OLD
 * password is judged before the new one, which is {@link PasswordResetApi}'s own correction
 * of 12.09.2026 applied to the thing that stands in for its link: judged the other way
 * round, a member who typed his old password wrongly would be told whether his NEW one is on
 * the list of leaked passwords, which is an answer about a password the portal is not going
 * to store to somebody who has not yet proved he may store one.
 *
 * <ul>
 * <li><b>A field left out, the two new ones not agreeing, or a password shorter than
 * {@link PasswordPolicy#SHORTEST}</b> are one answer, {@link #THE_FORM_IS_NOT_COMPLETE},
 * for the reason {@link PasswordResetApi} gives for folding the same three together: the fix
 * the member makes is the same one for all of them.
 * <li><b>The old password not being the one stored</b> is {@link #THE_OLD_PASSWORD_IS_WRONG},
 * and it is its own answer because it is the one fault the member cannot fix by typing the
 * new password again.
 * <li><b>A new password that has already leaked</b> is {@link #THE_PASSWORD_HAS_LEAKED},
 * told apart for the identical reason {@link RegistrationApi} tells it apart: it is the one
 * fix nobody could have known about before pressing the button.
 * </ul>
 *
 * <p><b>AN ACCOUNT HOLDING NO PASSWORD AT ALL IS ANSWERED „THE OLD ONE IS WRONG", and that
 * branch is reachable rather than defensive.</b> V18 makes {@code password_hash} nullable
 * on purpose - the owner opens accounts for honorary members and invited moderators, and
 * „those people never registered, so nobody ever typed a password for them". Such an account
 * cannot sign in, so in the portal as it runs today it cannot be holding a session either;
 * what CAN hold one is a row written by hand, by a migration or by an import, and
 * {@link StoredPassword#matches} is not given a null to compare against in any case. So the
 * answer is the one every other wrong old password gets, and the case that holds it gives a
 * member a session and no hash.
 *
 * <p><b>WHAT ELSE THIS ROUTE DOES AND DELIBERATELY DOES NOT DO, each named rather than
 * discovered.</b>
 *
 * <ul>
 * <li><b>IT TELLS HIM BY POST, AND THAT IS ONE OF THE OWNER'S SIX MANDATORY MESSAGES.</b> PDL
 * P22, 11.08.2026: „Sest obaveznih mejlova u prvoj verziji: kreiranje naloga i potvrda mejla,
 * <b>promena lozinke</b>, unet rezultat, promenjen rezultat, dodatni zahtev za verifikaciju,
 * krupna izmena na portalu", and beside it „Sest mejlova iz spiska su obavezni i clan ih ne
 * moze iskljuciti." An earlier draft of this class claimed P22 „does not mention this", which
 * was false and was found by running {@code btl-produkt/odluke-za-resurs.py} over this route.
 * <p><b>It is a {@link WhatANoticeSays.Notice} and NOT a
 * {@link com.btl.portal.domain.mail.WhatTheMessageSays.Message}</b>, and that class says at
 * length why the two are apart: a message carries a link and a screen and a lifetime, and two
 * floors are built on every one of them having all three. This carries none, so folding it in
 * would have made both floors say less.
 * <p><b>AND IT CARRIES NO PASSWORD, OLD OR NEW.</b> PDL P9 says a notice „MORA da sadrzi staru
 * vrednost, jer ona nigde drugde ne prezivljava" - and that decision is about an administrator
 * changing somebody else's RESULT, where the old value is the old time on a race. Carried
 * across to a password it would mean posting the old one, which this portal cannot do (V18
 * keeps a BCrypt hash, „A stolen copy of this database lets nobody sign in as anybody") and
 * must not. What the notice carries instead is what really survives nowhere else: WHEN it
 * changed, and how many other devices were signed out by it.
 * <li><b>It does not touch {@code email_confirmed_at}.</b> {@link PasswordResetApi} writes
 * it in exactly one case - an account that had NO password, for which spending the link is
 * the first proof anybody has of the mailbox - and this route is the opposite case by
 * construction: reaching it at all means somebody signed in, which V6 and {@code SignIn}
 * already make conditional on that column.
 * <li><b>It hands back a new cookie for the SAME row.</b> Until 30.10.2026 the session that asked
 * was left untouched; the owner then chose, between the outcomes put to him after the security
 * review of PR 656 and with my recommendation, that the session that asked keeps its row and
 * gets a new secret in it, so the member stays signed in and a copy of the old cookie opens
 * nothing. It is still not a second row for the same browser, which is the shape this route
 * exists to avoid.
 * </ul>
 *
 * <p><b>AND A MEMBER WHOSE FEE HAS LAPSED IS TOLD THERE IS NO SUCH ADDRESS, BEFORE A BYTE OF HIS BODY
 * IS READ.</b> PDL P8 records the owner's choice of 11.10.2026, made between offered outcomes and
 * refining the list of 10.10.2026 that gives a member „lozinku" before he pays: „Istekao član po
 * odluci od 19.09.2026 dopire samo do obnove i svog profila: izmena podataka (`PUT /api/me`) i
 * lozinke (`PUT /api/me/password`) mu daje 404" (quoted in full on
 * {@link ActiveMemberOrAdministration}). Both are PDL's sentences; the choice is the owner's.
 * Somebody who never paid keeps this route, and so does an account that names no member, which has
 * not lapsed: a password belongs to the account and not to a member, which is why this class asks
 * only whether the member it names HAS lapsed ({@link ActiveMemberOrAdministration#hasLapsed}) and
 * never whether it names one.
 *
 * <p><b>The refusal is thrown, so it is answered by {@code sendError}, the road an address that maps
 * nothing is answered by</b> (ADL A8, 13.09.2026: the server need not give away even that an address
 * exists). <b>And the body is read by {@link WhatWasSent} after that question and not bound with
 * {@code @RequestBody}</b>: a body bound as an argument is read before the first line of the handler,
 * so a member who has lapsed would be told 400 for one that cannot be read while a body that reads is
 * told 404, and one request with a broken body would show him that a write lives here. What that
 * costs is what every route that reads its body this way names: a body this portal cannot read, a
 * text with a zero in it among them, is answered by this class as {@link #THE_FORM_IS_NOT_COMPLETE}
 * instead of by the container, with the same status.
 *
 * <p><b>It carries no {@link RightIsNeeded}</b>, for the same reason {@link MeWriteApi}
 * carries none: no box anybody could tick would let one member change another's password,
 * and changing his own is what every member does. So {@code PUT /api/me/password} is named
 * in {@code RightsAtTheDoorTest.ANSWERS_WITHOUT_A_RIGHT}, by method and path together.
 *
 * <p><b>And it is not on {@link ApiSecurity#READ_BY_ANYBODY}</b>, so a request arriving with
 * no session is answered 401 by the chain before this class runs. There is no condition here
 * about whether anybody is signed in, and there must not be one.
 *
 * <p><b>THE MAPPING SAYS WHAT IT CONSUMES</b>, which {@link TeamWriteApi} measured on
 * 19.09.2026: without it, a request arriving with no {@code Content-Type} is answered 415,
 * a number that says „this address is here and wants a different type", while an address
 * mapping nothing goes on saying 404.
 */
@RestController
class MePasswordApi {

	/**
	 * A field left out, the two new passwords not agreeing, or one that is too short.
	 *
	 * <p>Spelt the same as {@link PasswordResetApi#THE_FORM_IS_NOT_COMPLETE} and
	 * {@link RegistrationApi#THE_FORM_IS_NOT_COMPLETE}, because it is the same sentence
	 * about a form with three boxes instead of two or fourteen.
	 */
	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	/** The one fault typing the new password again does not fix. */
	static final String THE_OLD_PASSWORD_IS_WRONG = "theOldPasswordIsWrong";

	/** Long enough, and already known to have leaked. */
	static final String THE_PASSWORD_HAS_LEAKED = "thePasswordHasLeaked";

	private static final Logger LOG = LoggerFactory.getLogger(MePasswordApi.class);

	private final JdbcClient db;

	private final StoredPassword keeping;

	private final PasswordPolicy passwords;

	private final Postman postman;

	/** Who has lapsed, which is the one question this route asks about the member behind the account. */
	private final ActiveMemberOrAdministration readers;

	/**
	 * Written by hand rather than left on the method, and the reason is the notice.
	 *
	 * <p>With {@code @Transactional} on the handler the whole request is one transaction, so
	 * the only place left to send from would be INSIDE it - and {@link RegistrationApi}
	 * measured what that does: a request waiting on somebody else's SMTP server holds a
	 * connection out of a pool of ten. Held here, the writing is a transaction and the sending
	 * is after it, which is {@link EmailConfirmationApi#resend}'s own arrangement.
	 */
	private final TransactionTemplate inOneTransaction;

	/** The server's one clock ({@code WhatTimeItIs}): the lock is judged by it and the new secret's session dated by it. */
	private final Clock clock;

	/**
	 * Both are built here rather than injected, which is what {@link PasswordResetApi} and
	 * {@link RegistrationApi} already do with the same pair: neither is a bean anywhere in
	 * this portal, and the list of leaked passwords {@link PasswordPolicy} reads is loaded
	 * once by {@code BreachedPasswords.fromResource} and held in memory by the object it
	 * hands back.
	 */
	MePasswordApi(JdbcClient db, ActiveMemberOrAdministration readers, Postman postman,
			TransactionTemplate inOneTransaction, Clock clock) {
		this.db = db;
		this.clock = clock;
		this.readers = readers;
		this.postman = postman;
		this.inOneTransaction = inOneTransaction;
		this.keeping = new StoredPassword();
		this.passwords = new PasswordPolicy(BreachedPasswords.fromResource());
	}

	/**
	 * What the member types, which is three boxes.
	 *
	 * @param oldPassword    the one he is signing in with today
	 * @param password       the one he wants
	 * @param passwordRepeat the same again, which is the form's own guard against a typed
	 *                       password nobody can see; the server asks it too, for the reason
	 *                       {@link com.btl.portal.domain.registration.WhatRegistrationAsksFor}
	 *                       gives about every rule a form also carries - „the form is
	 *                       JavaScript in somebody else's browser"
	 */
	record Change(String oldPassword, String password, String passwordRepeat) {
	}

	/** Why the password could not be changed. */
	record Refused(String reason) {
	}

	/**
	 * @param asking  who the chain decided is asking, which is where the account comes from
	 *                and the only place it may come from
	 * @param carried the cookie this request arrived on, which names the one session that
	 *                survives
	 * @param sent    the body, which is not touched until the question about a lapsed fee is
	 *                answered (see the class note)
	 */
	@PutMapping(path = "/api/me/password", consumes = MediaType.APPLICATION_JSON_VALUE)
	ResponseEntity<Refused> change(@AuthenticationPrincipal WhoIsAsking.Member asking,
			@CookieValue(name = SessionCookie.NAME) String carried,
			WhatWasSent<Change> sent) throws IOException {

		/* A MEMBER WHOSE FEE HAS LAPSED (PDL P8, 11.10.2026; see the class note), ASKED FIRST,
		   before a byte of what he sent is looked at. Thrown, so that it goes down the road an
		   address that maps nothing goes down. */
		if (readers.hasLapsed(asking)) {
			throw nothingIsHere();
		}

		Change typed = sent.read();

		/* A BODY THAT CANNOT BE READ IS THE FORM NOT BEING FILLED IN: no box arrived at all, and
		   it is told so in the words every other fault of an incomplete form is told in. It is
		   answered before anything is written and before the old password is judged, so it is not
		   counted as a guess either. */
		if (typed == null) {
			return no(THE_FORM_IS_NOT_COMPLETE).refusal();
		}

		Done done = inOneTransaction.execute(committing -> write(asking.account(), carried, typed));

		/* THE NOTICE GOES AFTER THE COMMIT, AND NOTHING ABOUT IT CAN UNDO THE CHANGE.
		   `RegistrationApi` measured why at length and the reasoning carries over word for
		   word: a request that waits on somebody else's SMTP server with a transaction open
		   holds a connection out of a pool of ten. And the answer is already true by the time
		   the relay is asked - his password HAS changed and his other devices ARE signed out -
		   so a relay that is down must not turn that into a refusal. It is logged for the
		   operator instead; the way out for the member is the reset link, which is the road
		   this class sits beside. */
		if (done.refusal() == null) {
			tell(done);
		}

		if (done.refusal() != null) {
			return done.refusal();
		}

		ResponseEntity.HeadersBuilder<?> changed = ResponseEntity.noContent();

		if (done.newSecret() != null) {
			changed.header(HttpHeaders.SET_COOKIE, SessionCookie.carrying(done.newSecret()).toString());
		}

		return changed.build();
	}

	/**
	 * What one committed change leaves behind for the notice to be built from, or the refusal.
	 *
	 * <p>{@code EmailConfirmationApi.ToSend}'s own shape: the transaction hands back the facts
	 * rather than the message, so nothing under {@code domain.mail} is touched while a
	 * transaction is open and nothing about the relay reaches a decision.
	 *
	 */
	private record Done(ResponseEntity<Refused> refusal, long account, String address, Instant at,
			MailLanguage language, String newSecret) {
	}

	private Done write(long account, String carried, Change typed) {
		if (isNothing(typed.oldPassword()) || isNothing(typed.password())
				|| isNothing(typed.passwordRepeat())
				|| !typed.password().equals(typed.passwordRepeat())) {

			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		/* FOR UPDATE, the same guard `SignInApi` puts on the row it reads before deciding
		   whether to spend it: two requests racing this one must not both read the old hash
		   and both write over it, which would leave the loser's password stored and the
		   winner told 204 about one that is not there. */
		/* `.single()` AND NOT `.optional()`, AND THE DIFFERENCE IS A DEAD BRANCH RATHER THAN
		   A PREFERENCE. The row is the account of whoever got this far, already resolved once
		   by `WhoIsAsking` out of the session, so there is no request that reaches this line
		   and finds no row. An `.optional()` here left `isEmpty()` unreachable - measured, it
		   was the one branch the coverage gate named on an otherwise green run - and a branch
		   nothing can reach is a branch nothing can measure ({@code SignOutApi} says the same
		   of its own).

		   IT IS ALSO SAFE IN THE WAY `MemberOfAccount` WARNS ABOUT. That class reads a column
		   through `.list().get(0)` because `.single()` refuses a null RESULT, „Result value is
		   null but no null value expected", and the column it reads is nullable. Here the
		   result is a `Held`, which the mapper always builds; the nullable thing is a FIELD on
		   it, and that is what the line below asks about. */
		Held stored = db.sql("select password_hash, email, failed_sign_ins, locked_until,"
						+ " email_confirmed_at, mail_language from account where id = ? for update")
				.param(account)
				.query((row, one) -> new Held(row.getString(1), row.getString(2), row.getInt(3),
						row.getTimestamp(4) == null ? null : row.getTimestamp(4).toInstant(),
						row.getTimestamp(5) == null ? null : row.getTimestamp(5).toInstant(),
						MailLanguage.ofTheColumn(row.getString(6))))
				.single();

		/* AN ACCOUNT WITH NO PASSWORD AT ALL, which V18 makes a real state and the head of
		   this class says how one could be holding a session. `.optional()` answers empty
		   for a null column as well as for no row, and both are the same sentence here:
		   there is nothing stored for the old password to be. */
		/* THE OLD PASSWORD IS JUDGED BY `SignIn` AND NOT BY A SECOND COPY OF ITS RULE, and
		   that is the whole of what a security round on 25.09.2026 found missing here.

		   ADL A43.1, owner, 11.09.2026: „zakljucavanje | posle 10 neuspelih pokusaja, 15
		   minuta". THAT DECISION IS NOT A PROPERTY OF ONE ROUTE. Until this round only
		   `SignInApi` carried it out, so this address was an unlimited oracle: measured, 25
		   wrong old passwords in a row were 25 plain refusals, `failed_sign_ins` stayed at
		   nought, `locked_until` stayed null, and an account locked BY HAND went on answering
		   as though it were open. It also FORGOT misses on success, so a run of guesses here
		   wiped the count `SignInApi` was keeping.

		   That is a hole in the very thing this route asks for the old password FOR: „a cookie
		   somebody else is holding is not by itself enough to take the account away from its
		   owner" is only true while guessing costs something. Somebody with a stolen cookie
		   could guess without limit, without a trace and without ever meeting the lock.

		   WHY `SignIn.decide` AND NOT A CONDITION WRITTEN HERE. The rule has five branches -
		   no account, an unconfirmed address, a lock that has not run out, no password at all,
		   and a comparison - and every one of them decides whether a MISS IS COUNTED, which is
		   what keeps a stranger from shutting an account he does not own. A second copy would
		   be a second home for all five, free to disagree the day one is edited. Reusing it
		   costs one thing and it is written down: the counter is shared with signing in, so
		   ten misses HERE shut the front door too. That is the owner's own reading - the
		   decision names ten attempts and does not name a door.

		   THE THREE ANSWERS ARE ONE ANSWER, deliberately, and it is `SignIn`'s own reason: a
		   locked account, an account with no password and a wrong password are told apart by
		   nothing, or the refusal becomes a way of asking what state the account is in. */
		Instant now = clock.instant();
		SignIn.Outcome outcome = SignIn.decide(new SignIn.Account(stored.hash(), stored.misses(),
				stored.lockedUntil(), stored.addressConfirmedAt()), typed.oldPassword(), now);

		if (outcome == SignIn.Outcome.COUNT_THE_MISS) {
			int misses = SignIn.missesAfter(stored.misses());

			/* WRITTEN FROM INSIDE THE TRANSACTION AND STILL KEPT. `TransactionTemplate`
			   rolls back on an exception and not on a returned value, so a refusal returned
			   after this line commits it - which is what a counter is for. */
			db.sql("update account set failed_sign_ins = ?, locked_until = ? where id = ?")
					.params(misses, Optional.ofNullable(SignIn.lockedUntilAfter(misses, now))
							.map(Timestamp::from).orElse(null), account)
					.update();
		}

		if (outcome != SignIn.Outcome.WELCOME) {
			return no(THE_OLD_PASSWORD_IS_WRONG);
		}

		/* THE COUNT AND THE LOCK ARE CLEARED HERE, THE MOMENT THE OLD PASSWORD IS PROVED, AND
		   NOT ONLY WHEN A NEW ONE IS STORED.

		   `SignInApi` says why in one line about its own door: „they count guesses at an
		   account, and somebody who has just signed in was not guessing." Typing the old
		   password right is that same proof. Until this was moved, the forgetting rode on the
		   statement that stores the new password, so a member who proved his old one and then
		   chose a password the policy refuses - leaked, or too short - was answered 400 with his
		   count untouched: measured, nine misses stayed nine, and he was one slip from the lock
		   his own proof should have cleared. Both refusals of the policy, and not only the leaked
		   one, because the reason is the proof and not the refusal.

		   NEITHER HALF OPENS A DOOR THAT WAS SHUT. `SignIn.decide` above answers anything but
		   `WELCOME` with `THE_OLD_PASSWORD_IS_WRONG` before this line runs, so a lock that has
		   not yet run out ends the request there and this statement is never reached
		   (`anAccountThatIsShutStaysShutEvenForTheRightOldPassword`). What IS reached is a lock
		   that already ran out on its own, left standing on the row together with the count
		   that put it there, and both go, so the next miss starts from nought rather than from
		   somebody else's guessing (`changingThePasswordEndsALockSomebodyElseCaused`).

		   WRITTEN FROM INSIDE THE TRANSACTION AND KEPT on a refusal below, for the reason the
		   miss above is kept: `TransactionTemplate` rolls back on an exception and not on a
		   returned value. */
		db.sql("update account set failed_sign_ins = 0, locked_until = null where id = ?")
				.param(account)
				.update();

		PasswordPolicy.Verdict verdict = passwords.judge(typed.password());

		if (verdict == PasswordPolicy.Verdict.TOO_SHORT) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}
		if (verdict == PasswordPolicy.Verdict.BREACHED) {
			return no(THE_PASSWORD_HAS_LEAKED);
		}

		db.sql("update account set password_hash = ? where id = ?")
				.params(keeping.of(typed.password()), account)
				.update();

		/* EVERY OTHER SESSION ENDS HERE, AND IT ENDS AFTER THE PASSWORD IS WRITTEN. The
		   order is load bearing for exactly the reason `PasswordResetApi` writes out at
		   length beside its own pair of statements, and the reasoning carries over
		   unchanged: `SignInApi` is the only place under `src/main` that mints an
		   `account_session` row and it mints one AFTER reading `password_hash`, so written
		   in this order somebody still holding the old password either has his row in place
		   before this transaction commits - and the delete below takes it - or reads the new
		   hash and is not let in at all. In the other order there is a window with no cover.

		   AND THE CONDITION IS `<>` AND NOT `=`, which is the whole of what the owner's „sve
		   OSTALE" adds to the sentence `PasswordResetApi` already carries. The case that
		   holds it gives the member THREE sessions and requires the two he is not asking
		   from to be gone and the one he is asking from to go on answering. */
		db.sql("delete from account_session where account_id = ? and token_hash <> ?")
				.params(account, SecretToken.hashOf(carried))
				.update();

		/* AND THE ONE SESSION THAT SURVIVES GETS A NEW SECRET, and the member stays signed in on
		   it. The owner, 30.10.2026, choosing between the outcomes put to him after the security
		   review of PR 656 (with my recommendation): changing the password gives the current
		   session a new secret, the row is updated, the answer carries the new cookie, and the
		   member stays signed in. Somebody who copied the cookie this request arrived on is left
		   holding a secret nothing opens any more, which until today a password change did not
		   do for the very session it was asked from.

		   THE ROW IS FOUND BY THE SECRET THIS REQUEST CARRIES AND ITS ACCOUNT, never by the
		   account alone: the delete above has just left exactly one row of this account, but
		   naming it by what arrived is what keeps the new secret out of any other row whatever
		   the delete did.

		   IT IS RENEWED IN THE SAME STATEMENT, because the cookie handed out runs thirty days from
		   now and the row must end on the same day (`SessionCookie.LASTS`). And the cookie goes
		   only if the row was really rewritten, for `OneSessionCookie`'s reason: a session ended
		   elsewhere a moment ago (signed out in another tab) gets no cookie, and the password is
		   changed all the same. The route's cookie is also why the filter's own renewal stands
		   aside on this answer. */
		SecretToken fresh = SecretToken.fresh();
		boolean rotated = db.sql("update account_session set token_hash = ?, last_used_at = ?, expires_at = ?"
						+ " where account_id = ? and token_hash = ?")
				.params(fresh.hash(), Timestamp.from(now), Timestamp.from(SessionLife.renewedUntil(now)),
						account, SecretToken.hashOf(carried))
				.update() == 1;

		return new Done(null, account, stored.address(), now, stored.language(),
				rotated ? fresh.secret() : null);
	}

	/**
	 * What the decision needs off the account, read in one statement.
	 *
	 * <p>Three of the six are there for {@link SignIn} rather than for this route: the
	 * misses, the lock and the moment the address was confirmed are what its rule asks about,
	 * and reading them here is what lets that rule be called instead of rewritten. The language
	 * is the notice's, read with the address it goes to.
	 */
	private record Held(String hash, String address, int misses, Instant lockedUntil,
			Instant addressConfirmedAt, MailLanguage language) {
	}

	/**
	 * THE NOTICE, BUILT AND SENT ONLY ONCE THE CHANGE IS COMMITTED.
	 *
	 * <p>A relay that will not take it is a warning the member does not get, and nothing
	 * more: his password has changed and his other devices are signed out either way. So it
	 * is logged for whoever runs the portal rather than turned into an answer, which is the
	 * shape {@link RegistrationApi} and {@link EmailConfirmationApi} both settled on.
	 *
	 * <p><b>Neither password reaches this method</b>, and that is by construction rather than
	 * by care: {@link Done} carries an address, a moment and a count, and there is no field
	 * on it that could hold one.
	 */
	private void tell(Done done) {
		try {
			/* AN ACCOUNT THAT NAMES NO MEMBER (administration, a moderator who does not race) IS WRITTEN THE
			   WORDS WITH NO SEX, A MEMBER THE WORDS HE ALWAYS HAD (owner, 21.11.2026: „Samo nalozi bez profila.
			   Neka za članove ostane kako jeste"). */
			String moment = WhatANoticeSays.moment(done.at(), done.language());

			postman.send(TheSexOfAMember.ofTheAccount(db, done.account()).isPresent()
					? WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, done.language(), moment)
					: WhatANoticeSays.aboutToAnAccountThatNamesNoMember(Notice.THE_PASSWORD_HAS_CHANGED,
							done.language(), moment),
					done.address());
		}
		catch (MailException theRelayDidNotTakeIt) {
			/* THE ACCOUNT'S NUMBER AND NEVER ITS ADDRESS, which is what `RegistrationApi`,
			   `EmailConfirmationApi` and `PasswordResetApi` all put in the same sentence. An
			   address in a log is a member's own datum written somewhere the privacy policy
			   does not promise to keep it, and it buys nothing: whoever reads this line has
			   the database. */
			LOG.warn("the notice that account {} changed its password did not go out; the"
					+ " password IS changed and every other session IS ended", done.account(),
					theRelayDidNotTakeIt);
		}
	}

	/**
	 * Null, or nothing but spaces - and the second of those is a REFUSAL and never a
	 * trimming.
	 *
	 * <p><b>ADL, owner's decision of 21.09.2026: „Lozinka se ne podseca nigde. Razmak je
	 * legitiman znak u lozinki, pa je podsecanje tiha izmena tajne koju je covek izabrao."</b>
	 * Nothing in this class calls {@code strip} on a password: what is judged and what is
	 * stored is what he typed, space for space. What this method does is ask whether a box
	 * was filled in at all, which is the same question the portal's own form asks, and the
	 * boundary that follows is already recorded beside that decision - a password of nothing
	 * but spaces is refused as a box nobody answered rather than as one that is too short.
	 */
	private static boolean isNothing(String value) {
		return value == null || value.isBlank();
	}

	private static Done no(String reason) {
		return new Done(ResponseEntity.badRequest().body(new Refused(reason)), 0, null, null, null, null);
	}

	/**
	 * THE ANSWER FOR A MEMBER THIS ADDRESS IS NOT FOR, which carries nothing at all.
	 *
	 * <p>{@link ResponseStatusException} is answered by {@code sendError}, one call into the machinery
	 * an unmapped address already uses and not an imitation of it: a status written onto the response
	 * comes back as a shorter answer without the container's error document, and over a real socket
	 * that is an oracle for whether a route lives at the address. It is made here and thrown at the
	 * call site and not thrown from this method, because the coverage report counts a line whose call
	 * never comes back as not run ({@code ResultWriteApi} says the same of its own).
	 */
	private static ResponseStatusException nothingIsHere() {
		return new ResponseStatusException(HttpStatus.NOT_FOUND);
	}
}
