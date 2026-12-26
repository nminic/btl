package com.btl.portal.web;

import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.token.SecretToken;
import com.btl.portal.mail.WhatFailed;
import com.btl.portal.mail.Postman;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.Objects;
import java.util.Optional;

/**
 * {@code POST /api/roster/{competitorId}/letter}: THE ADMINISTRATION SENDS ONE LETTER TO ONE MAN FROM THE COLUMN
 * AKCIJE OF THE SCREEN TAKMIČARI (owner, 19.12.2026 and 20.12.2026, phase 4 of the screen).
 *
 * <p><b>Three letters, all of them letters the portal already sends</b>: a new link to confirm the address, the link
 * to set a new password, and the reminder of an unpaid fee. The fourth letter of the column, the invitation, has its
 * own route ({@link MemberInvitationApi}), which the old screen Članovi uses too.
 * <ul>
 * <li><b>„Podsetnik za uplatu šalje administrator klikom, jednom čoveku po klik; portal sam ne šalje nijedan
 * podsetnik i nema automatske serije”</b> (owner, 19.12.2026). The letter is „postojeće pismo sa podacima za
 * uplatu” with its own first sentence (owner, 21.12.2026), {@link TheLetterAfterTheAddress#remind}.</li>
 * <li><b>„Reset koji šalje administracija koristi postojeće pismo i rok od jednog sata”</b> (owner, 21.12.2026): the
 * row and the letter of {@link PasswordResetApi}.</li>
 * <li><b>A new link to confirm</b>: the row of {@link TheMomentAConfirmationLinkEnds} and the letter of
 * {@link EmailConfirmationApi}, seven days from the sending.</li>
 * </ul>
 *
 * <p><b>WHO IS WRITTEN WHICH</b> is {@link WhichLetter}, the one the row is drawn by: a letter the row does not offer is
 * refused {@link #NOT_THIS_LETTER}, asked under the hold of his account.
 *
 * <p><b>„SERVER ODBIJA DRUGO SLANJE AKO JE U MEĐUVREMENU POSLATO NOVIJE”</b> (owner, 21.12.2026): the window sends the
 * key of the newest sending of that letter it showed ({@link Asked#lastSent}, nothing for „nikad”), and the route
 * refuses {@link #A_NEWER_ONE_WENT} when the newest is another. Asked and claimed under the hold of the account, so
 * two presses at once are put in a line and the second finds the first's claim.
 *
 * <p><b>A LETTER THE RELAY REFUSED IS NOT A LETTER THAT WENT</b> („Prozor kaže da pismo nije poslato; ne piše
 * „poslato” pre odgovora servera, i neuspeh ne pomera rok podsetnika”, the plan of 20.12.2026): the claim and the
 * link are written and committed before the letter goes, for the reason {@link MemberInvitationApi} gives, and both
 * are taken back when the relay refuses, which is answered 503 {@link #THE_POST_DID_NOT_TAKE_IT}.
 *
 * <p><b>Who may</b> is the administration over the members ({@link CompetitorApi#OVER_THE_MEMBERS}), the right of every
 * write on the member's row: a visitor is answered 401 by the chain, anybody signed in without it 404 (ADL A8).
 */
@RestController
class RosterLetterApi {

	private static final Logger LOG = LoggerFactory.getLogger(RosterLetterApi.class);

	/** The row does not offer this letter to him (any more). */
	static final String NOT_THIS_LETTER = "notThisLetter";

	/** The same letter went to him after the one the window showed. */
	static final String A_NEWER_ONE_WENT = "aNewerOneWent";

	/** The relay did not take the letter, the word {@link MemberInvitationApi} answers. */
	static final String THE_POST_DID_NOT_TAKE_IT = MemberInvitationApi.THE_POST_DID_NOT_TAKE_IT;

	private final JdbcClient db;

	private final TransactionTemplate inOneTransaction;

	private final Postman postman;

	private final Clock clock;

	private final TheLettersSent letters;

	private final TheLetterAfterTheAddress welcome;

	private final StatementApi statements;

	private final MembershipInvoice invoice;

	private final Portal portal;

	RosterLetterApi(JdbcClient db, TransactionTemplate inOneTransaction, Postman postman, Clock clock,
			TheLettersSent letters, TheLetterAfterTheAddress welcome, StatementApi statements, MembershipInvoice invoice,
			@Value("${btl.portal.address}") String portalAddress) {
		this.db = db;
		this.inOneTransaction = inOneTransaction;
		this.postman = postman;
		this.clock = clock;
		this.letters = letters;
		this.welcome = welcome;
		this.statements = statements;
		this.invoice = invoice;
		this.portal = new Portal(portalAddress);
	}

	/**
	 * @param kind     {@code confirmation}, {@code newPassword} or {@code reminder}, the words of {@link TheLettersSent.Kind}
	 * @param lastSent the key of the newest sending of that letter the window showed, nothing where it said „nikad”
	 */
	record Asked(String kind, Long lastSent) {
	}

	/** The address the letter went to, which the sentence after it names. */
	record Sent(String email) {
	}

	/** What the transaction decided: a refusal, or what goes once it has committed. */
	private record Decided(ResponseEntity<?> refused, long account, String address, MailLanguage language, long claim,
			String link, String linkHash, Instant endsAt) {

		static Decided refused(ResponseEntity<?> answer) {
			return new Decided(answer, 0, null, null, 0, null, null, null);
		}
	}

	@PostMapping("/api/roster/{competitorId}/letter")
	@RightIsNeeded(CompetitorApi.OVER_THE_MEMBERS)
	ResponseEntity<?> send(@PathVariable long competitorId, @RequestBody Asked asked) {
		Optional<TheLettersSent.Kind> kind = kindOf(asked.kind());

		if (kind.isEmpty()) {
			return ResponseEntity.badRequest().build();
		}

		Decided decided = Objects.requireNonNull(
				inOneTransaction.execute(committing -> decide(competitorId, kind.get(), asked.lastSent())));

		if (decided.refused() != null) {
			return decided.refused();
		}

		try {
			boolean went = switch (kind.get()) {
				case CONFIRMATION -> {
					postman.send(EmailConfirmationApi.theLetter(db, portal, decided.account(), decided.language(),
							decided.link(), decided.endsAt()), decided.address());
					yield true;
				}
				case NEW_PASSWORD -> {
					postman.send(PasswordResetApi.theLetter(db, portal, decided.account(), decided.language(),
							decided.link()), decided.address());
					yield true;
				}
				default -> welcome.remind(decided.account());
			};

			if (!went) {
				letters.forget(decided.claim());

				return conflict(NOT_THIS_LETTER);
			}
		} catch (MailException theRelayDidNotTakeIt) {
			/* An account and never an address in the log: an address is a personal datum (ADL A12). */
			LOG.warn("a letter ({}) to account {} from the column Akcije did not go out; nothing of it is kept ({})",
					kind.get().column(), decided.account(), WhatFailed.kindOf(theRelayDidNotTakeIt));
			letters.forget(decided.claim());
			takeBackTheLink(kind.get(), decided.linkHash());

			return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE)
					.body(new MeWriteApi.Refused(THE_POST_DID_NOT_TAKE_IT));
		}

		return ResponseEntity.ok(new Sent(decided.address()));
	}

	/** Whether his balance covers the fee of the season on sale, asked of the same invoice the letter is written from. */
	private boolean theBalanceCovers(long competitorId) {
		Balance.Settlement settled = invoice.forMember(competitorId).settled();

		return WhichLetter.balanceCovers(settled.fee(), settled.balance());
	}

	/** Whether he holds a membership of the season on sale, the one the row of the screen is about. */
	private boolean holdsTheSeasonOnSale(long competitorId) {
		return db.sql("select exists (select 1 from membership where competitor_id = ? and season = ?)")
				.param(competitorId).param(SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock)))
				.query(Boolean.class).single();
	}

	/** The three letters this route sends, by their words; the invitation is {@link MemberInvitationApi}'s. */
	private static Optional<TheLettersSent.Kind> kindOf(String word) {
		for (TheLettersSent.Kind kind : TheLettersSent.Kind.values()) {
			if (kind != TheLettersSent.Kind.INVITATION && kind != TheLettersSent.Kind.AFTER_THE_ADDRESS
					&& kind.column().equals(word)) {
				return Optional.of(kind);
			}
		}

		return Optional.empty();
	}

	private Decided decide(long competitorId, TheLettersSent.Kind kind, Long lastSent) {
		record Him(String memberNumber, Long account) {
		}

		Optional<Him> him = db.sql("select c.member_number, a.id from competitor c"
						+ " left join account a on a.competitor_id = c.id"
						+ " where c.id = ? and (c.member_number is not null or a.id is not null)")
				.param(competitorId)
				.query((row, i) -> new Him(row.getString(1), row.getObject(2, Long.class)))
				.optional();

		if (him.isEmpty()) {
			return Decided.refused(ResponseEntity.notFound().build());
		}

		if (him.get().account() == null) {
			return Decided.refused(conflict(NOT_THIS_LETTER));
		}

		/* THE ACCOUNT HELD FIRST, as every route that touches an account and its links holds it, and what the row offers
		   asked under the hold: a confirmation, a password or a payment in the same instant either commits before this
		   read and is found, or waits behind it. */
		record Held(long id, String email, MailLanguage language, String invitation, boolean confirmed) {
		}

		Optional<Held> locked = db.sql("select id, email, mail_language,"
						+ " case when password_hash is null then 'due' else 'passwordSet' end,"
						+ " email_confirmed_at is not null from account where id = ? for update")
				.param(him.get().account())
				.query((row, i) -> new Held(row.getLong(1), row.getString(2), MailLanguage.ofTheColumn(row.getString(3)),
						row.getString(4), row.getBoolean(5)))
				.optional();

		/* HIS ACCOUNT MAY BE DELETED BETWEEN THE TWO READS: the row then offers no letter. */
		if (locked.isEmpty()) {
			return Decided.refused(conflict(NOT_THIS_LETTER));
		}

		Held held = locked.get();

		boolean offered = kind == TheLettersSent.Kind.NEW_PASSWORD
				? WhichLetter.mayReset(held.invitation(), held.confirmed())
				: WhichLetter.onTheEnvelope(held.invitation(), held.confirmed(), him.get().memberNumber() != null,
						holdsTheSeasonOnSale(competitorId),
						kind == TheLettersSent.Kind.REMINDER && statements.paired().containsKey(competitorId),
						theBalanceCovers(competitorId))
						.filter(kind::equals).isPresent();

		if (!offered) {
			return Decided.refused(conflict(NOT_THIS_LETTER));
		}

		if (!Objects.equals(letters.newest(held.id(), kind).orElse(null), lastSent)) {
			return Decided.refused(conflict(A_NEWER_ONE_WENT));
		}

		long claim = letters.claim(held.id(), kind);

		return switch (kind) {
			case CONFIRMATION -> {
				SecretToken link = SecretToken.fresh();
				Instant endsAt = TheMomentAConfirmationLinkEnds.write(db, clock, held.id(), link);

				yield new Decided(null, held.id(), held.email(), held.language(), claim, link.secret(), link.hash(), endsAt);
			}
			case NEW_PASSWORD -> {
				SecretToken link = SecretToken.fresh();

				PasswordResetApi.theLinkWritten(db, clock, held.id(), link);

				yield new Decided(null, held.id(), held.email(), held.language(), claim, link.secret(), link.hash(), null);
			}
			default -> new Decided(null, held.id(), held.email(), held.language(), claim, null, null, null);
		};
	}

	/** The link of a letter the relay refused, which nobody was sent. */
	private void takeBackTheLink(TheLettersSent.Kind kind, String hash) {
		if (kind == TheLettersSent.Kind.CONFIRMATION) {
			db.sql("delete from email_verification_token where token_hash = ?").param(hash).update();
		} else if (kind == TheLettersSent.Kind.NEW_PASSWORD) {
			db.sql("delete from password_reset_token where token_hash = ?").param(hash).update();
		}
	}

	private static ResponseEntity<?> conflict(String reason) {
		return ResponseEntity.status(HttpStatus.CONFLICT).body(new MeWriteApi.Refused(reason));
	}
}
