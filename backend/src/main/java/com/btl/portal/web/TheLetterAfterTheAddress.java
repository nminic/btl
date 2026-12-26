package com.btl.portal.web;

import com.btl.portal.domain.balance.Balance;
import com.btl.portal.domain.mail.Gender;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.mail.WhatTheWelcomeSays;
import com.btl.portal.domain.mail.WhatTheWelcomeSays.Letter;
import com.btl.portal.domain.payment.IpsPicture;
import com.btl.portal.domain.payment.IpsSlip;
import com.btl.portal.mail.Postman;
import com.btl.portal.mail.WhatFailed;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mail.MailException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;
import java.util.Optional;

/**
 * THE LETTER A MEMBER IS SENT THE MOMENT HIS ADDRESS IS CONFIRMED FOR THE FIRST TIME.
 *
 * <p>The owner, 23.10.2026 (PDL „Poruka posle potvrde adrese i rok nedovršene registracije"): once
 * the address is confirmed, the portal writes to the member about his membership. Which of the six letters it is,
 * {@link WhatTheWelcomeSays#which} decides; this class reads what that needs and sends it.
 *
 * <p><b>THERE ARE THREE WAYS AN ADDRESS IS CONFIRMED, AND ALL THREE CALL THIS, EACH ONLY WHEN IT WAS THE
 * ONE THAT CONFIRMED IT.</b> {@code EmailConfirmationApi.confirm} writes the moment for a member who
 * registered; {@code PasswordResetApi.reset} writes it for an account with no password, the member
 * the administration entered (PDL 19.09.2026); and since 19.12.2026 an activation of his membership
 * writes it ({@link AnActivationConfirmsTheAddress}; owner: „Pismo posle prve potvrde ... odlazi pri
 * aktiviranju kad adresa pre toga nije bila potvrđena”). Each asks whether ITS statement was the one that
 * moved the column from empty, and calls this once if it was - so a second press on the link, a
 * second link spent after the first, or a link spent after the activation, sends nothing. No statement
 * anywhere empties the column again, so the moment is one per account.
 *
 * <p><b>AFTER THE CONFIRMATION HAS COMMITTED, IN A TRANSACTION OF ITS OWN, AND THE LETTER AFTER
 * THAT.</b> The confirmation is the member's and does not wait on this, nor fail with it: a relay
 * that will not take the letter is logged and nothing else happens, the shape
 * {@code MemberDataWriteApi} and {@code EmailConfirmationApi.resend} give a link they send. The
 * transaction here exists because a slip writes a promise (owner, 27.09.2026), and the letter goes
 * out only once that promise is committed, for the same reason a link is sent only once its row is.
 *
 * <p><b>THE AMOUNT IS THE SERVER'S, MINUS THE BALANCE, AT THE JUNIOR PRICE WHERE IT APPLIES</b>
 * (owner, 26.09.2026, chosen with my recommendation: the code is minted on the amount less the
 * balance; PDL 24.10.2026), worked out by
 * {@link MembershipInvoice} exactly as {@code GET /api/me/membership} works it out, and promised the
 * same way the first time it is shown. The page „Moja članarina" quotes the full price of the period
 * today; that is the page's fault against the same decision and is mended on its own.
 */
@Component
class TheLetterAfterTheAddress {

	private static final Logger LOG = LoggerFactory.getLogger(TheLetterAfterTheAddress.class);

	private final JdbcClient db;

	private final TransactionTemplate inOneTransaction;

	private final MembershipInvoice invoice;

	private final Postman postman;

	private final TheLettersSent letters;

	private final Portal portal;

	/**
	 * A SIXTH CONSTRUCTOR THAT BUILDS A {@code Portal} OUT OF CONFIGURATION; {@code WhatTheMessageSays}
	 * says why it is never built out of anything that arrived with a request, and why the number of
	 * such constructors is not counted anywhere.
	 */
	TheLetterAfterTheAddress(JdbcClient db, TransactionTemplate inOneTransaction,
			MembershipInvoice invoice, Postman postman, TheLettersSent letters,
			@Value("${btl.portal.address}") String address) {
		this.db = db;
		this.inOneTransaction = inOneTransaction;
		this.invoice = invoice;
		this.postman = postman;
		this.letters = letters;
		this.portal = new Portal(address);
	}

	/**
	 * THE NAME THE QR CODE CARRIES IN THE LETTER, written once: the Content-ID of the picture and the {@code cid:} the
	 * HTML shows it by are both made out of this one value ({@link Postman.Slip}), lower-case in the shape
	 * {@code local@domain} (RFC 2392).
	 */
	static final String QR_CONTENT_ID = "ips-qr@btl.mail";

	/** What goes out, to whom, and the slip's picture, with the HTML that shows it, where there is one. */
	private record Written(String to, Said said, Postman.Slip slip, boolean asksForMoney) {
	}

	/** WHY THE LETTER IS WRITTEN, which decides its first sentence. */
	private enum Why {

		/** The member confirmed his address: the thanks for it are the first sentence. */
		THE_MEMBER_CONFIRMED,

		/** The activation of his membership confirmed it (owner, 20.12.2026): the welcome is the first sentence. */
		THE_ACTIVATION_CONFIRMED,

		/** The administration reminds him of an unpaid fee: the reminder is the first sentence. */
		A_REMINDER
	}

	/** The account, as much of it as the letter needs. */
	private record Reader(String address, MailLanguage language, Long member, Gender gender, boolean confirmed) {
	}

	/**
	 * Called once an address has been confirmed by the member and that confirmation has committed.
	 *
	 * @param account the account whose address was confirmed by the caller's own statement
	 */
	void sendTo(long account) {
		sendTo(account, Why.THE_MEMBER_CONFIRMED);
	}

	/**
	 * Called once the ACTIVATION of a membership has confirmed the address and that has committed: the same letter,
	 * with the first sentence of a welcome, because the member has not thanked anybody for confirming anything (owner,
	 * 20.12.2026: „Kad aktiviranje potvrdi adresu, prva rečenica pisma dobrodošlice glasi „Dobrodošao u Balkansku
	 * trkačku ligu, drago nam je što si sa nama.""; „ostatak pisma ostaje isti").
	 *
	 * <p>Nothing goes to an address that is not confirmed after all: a booking refused at its last step is taken back to
	 * a savepoint ({@code PaymentApi.booked}), the confirmation with it, and the refusal is then committed.
	 */
	void sendAfterAnActivation(long account) {
		sendTo(account, Why.THE_ACTIVATION_CONFIRMED);
	}

	/**
	 * The letter is written in one transaction and the row of its sending in another; the send itself is in neither, so
	 * nothing is held while the relay is waited for.
	 */
	private void sendTo(long account, Why why) {
		/* WHATEVER STOPS IT, NOT ONLY THE POST: it is sent after what confirmed the address has committed, so a fault
		   here has nothing to undo and would only answer as failed what was done (review of PR 992, N2). */
		try {
			Written letter = inOneTransaction.execute(writing -> written(account, why));

			if (letter == null) {
				return;
			}

			if (letter.slip() == null) {
				postman.send(letter.said(), letter.to());
			} else {
				postman.sendWith(letter.said(), letter.to(), letter.slip());
			}

			/* „Pismo sa podacima za uplatu koje ode posle potvrde adrese računa se kao slanje podsetnika u prozoru
			   „poslednje slanje”” (owner, 21.12.2026, Takmičari faza 4, tačka i), and (k): „(i) važi samo za prozor
			   „poslednje slanje”: ... pismo posle potvrde adrese se ne računa za rok radne liste”. So it is written under
			   a word of its own, which the window reads and the work list does not. Written once the relay has taken it,
			   through the one place every other route writes, and only for a letter that has the data for a payment: the
			   three that say a season is already his are no reminder of anything, and (l): „Pismo „balans pokriva”
			   (bez podataka za uplatu) se ne računa kao slanje podsetnika, ni za prozor ni za rok”. */
			if (letter.asksForMoney()) {
				inOneTransaction.executeWithoutResult(writing -> letters.wentAfterTheAddress(account));
			}
		} catch (MailException theRelayDidNotTakeIt) {
			LOG.warn("the letter after the address of account {} was confirmed did not go out; the"
					+ " same facts stand on his membership page ({})", account, WhatFailed.kindOf(theRelayDidNotTakeIt));
		} catch (RuntimeException theLetterFailed) {
			LOG.warn("the letter after the address of account {} was confirmed did not go out; the"
					+ " same facts stand on his membership page", account, theLetterFailed);
		}
	}

	/**
	 * THE REMINDER OF AN UNPAID FEE, sent by the administration from the column Akcije (owner, 19.12.2026: „Podsetnik
	 * je postojeće pismo sa podacima za uplatu; šalje ga administrator klikom”), with its own first sentence instead
	 * of the thanks for a confirmed address (owner, 21.12.2026, „Podsetnik za neuplaćenu članarinu dobija svoju prvu
	 * rečenicu”). Only a letter that asks for money is a reminder: none of the letters that say a season is already
	 * his, and nothing where the letter after the address would say nothing.
	 *
	 * <p>Sent HERE and not left to the caller, and a relay that does not take it is thrown to the caller, which says
	 * so on the screen („Prozor kaže da pismo nije poslato”, the plan of 20.12.2026).
	 *
	 * @return whether there was a reminder to send; {@code false} sends nothing
	 * @throws MailException when the relay did not take it
	 */
	boolean remind(long account) {
		Written letter = inOneTransaction.execute(writing -> written(account, Why.A_REMINDER));

		if (letter == null) {
			return false;
		}

		if (letter.slip() == null) {
			postman.send(letter.said(), letter.to());
		} else {
			postman.sendWith(letter.said(), letter.to(), letter.slip());
		}

		return true;
	}

	/**
	 * Whom the letter is for, with his account held against deletion until the letter is written out; empty for an account
	 * that is gone by now.
	 */
	private Optional<Reader> readerOf(long account) {
		return db.sql("select a.email, a.mail_language, a.competitor_id, c.gender, a.email_confirmed_at is not null from account a"
				+ " left join competitor c on c.id = a.competitor_id where a.id = ? for key share of a")
				.param(account)
				.query((row, i) -> new Reader(row.getString(1), MailLanguage.ofTheColumn(row.getString(2)),
						row.getObject(3, Long.class), row.getString(4) == null ? null : Gender.ofTheColumn(row.getString(4)),
						row.getBoolean(5)))
				.optional();
	}

	private Written written(long account, Why why) {
		boolean asAReminder = why == Why.A_REMINDER;
		Optional<Reader> found = readerOf(account);

		if (found.isEmpty()) {
			return null;
		}

		Reader reader = found.get();

		/* AN ACCOUNT THAT NAMES NO MEMBER HAS NO MEMBERSHIP TO BE TOLD ABOUT: a moderator who does
		   not race, invited and taking his account over through the same link. `GET
		   /api/me/membership` answers him 404 for the same sentence. */
		if (reader.member() == null || why == Why.THE_ACTIVATION_CONFIRMED && !reader.confirmed()) {
			return null;
		}

		long me = reader.member();
		MembershipInvoice.Invoice owed = invoice.forMember(me);
		Balance.Settlement today = owed.settled();

		/* A MEMBER WHO ALREADY HAS A NUMBER is sent no letter when his address is confirmed (owner, 24.10.2026), but
		   is reminded of an unpaid fee, in the same letter with his own sentence about the reference (owner,
		   21.12.2026, Takmicari faza 4, tacka g), so the question „has he a number" is put to `which` only for the
		   letter after the address. */
		Letter letter = WhatTheWelcomeSays.which(owed.holds(), today.fee().isNothing(),
				!asAReminder && owed.numberHeAlreadyHas() != null, today.coveredByTheBalance(),
				today.fee().currency().isEuro()).orElse(null);

		if (letter == null || asAReminder && !WhatTheWelcomeSays.ASKING_FOR_MONEY.contains(letter)) {
			return null;
		}

		MailLanguage in = reader.language();
		String reference = owed.numberHeAlreadyHas() == null ? null
				: WhatTheWelcomeSays.referenceOf(owed.season(), owed.numberHeAlreadyHas().written());
		Written written = writtenOut(letter, reader, me, owed, in, reference);

		return switch (why) {
			case THE_MEMBER_CONFIRMED -> written;
			case A_REMINDER -> new Written(written.to(), WhatTheWelcomeSays.asAReminder(written.said(), in, owed.season()),
					re(written.slip(), html -> WhatTheWelcomeSays.asAReminder(html, in, owed.season())), written.asksForMoney());
			case THE_ACTIVATION_CONFIRMED -> new Written(written.to(),
					WhatTheWelcomeSays.asAWelcome(written.said(), in, reader.gender()),
					re(written.slip(), html -> WhatTheWelcomeSays.asAWelcome(html, in, reader.gender())), written.asksForMoney());
		};
	}

	/** The HTML version of a letter with its first sentence changed the way the plain one was, or none where there is none. */
	private static Postman.Slip re(Postman.Slip slip, java.util.function.UnaryOperator<String> reopened) {
		return slip == null ? null : new Postman.Slip(reopened.apply(slip.html()), slip.language(), slip.contentId(),
				slip.name(), slip.alt(), slip.drawn());
	}

	/** @param reference the reference of a member who has a number, {@code null} for one who has none */
	private Written writtenOut(Letter letter, Reader reader, long me, MembershipInvoice.Invoice owed, MailLanguage in,
			String reference) {

		if (letter == Letter.WITH_A_SLIP) {
			Balance.Settlement slip = invoice.asTheSlipPromises(me, owed);
			String purpose = IpsSlip.purpose(owed.season());
			String amount = WhatTheWelcomeSays.amount(slip.toTransfer().amount(),
					slip.toTransfer().currency().name(), in);
			String payload = IpsSlip.payload(owed.season(), slip.toTransfer().amount(), owed.payer(), reference);

			return new Written(reader.address(),
					WhatTheWelcomeSays.withASlip(in, reader.gender(), owed.season(), IpsSlip.recipientAsWritten(),
							IpsSlip.accountAsWritten(), amount, purpose, portal, reference),
					new Postman.Slip(
							WhatTheWelcomeSays.withASlipForHtml(in, reader.gender(), owed.season(), IpsSlip.recipientAsWritten(),
									IpsSlip.accountAsWritten(), amount, purpose, portal, reference),
							in.code(), QR_CONTENT_ID, "uplatnica-" + owed.season() + ".png", WhatTheWelcomeSays.pictureIs(in),
							() -> IpsPicture.png(payload, List.of(WhatTheWelcomeSays.caption(in), purpose, amount))),
					true);
		}

		if (letter == Letter.WITH_PAYPAL) {
			Balance.Settlement slip = invoice.asTheSlipPromises(me, owed);
			String amount = WhatTheWelcomeSays.amount(
					slip.toTransfer().amount().add(MembershipInvoice.processingOn(slip, owed)),
					slip.toTransfer().currency().name(), in);

			return new Written(reader.address(), WhatTheWelcomeSays.withPayPal(in,
					reader.gender(), owed.season(), IpsSlip.PAYPAL_ADDRESS, amount, IpsSlip.RECIPIENT_NAME, portal, reference),
					null, true);
		}

		return new Written(reader.address(),
				WhatTheWelcomeSays.about(letter, in, owed.season(), portal, reader.gender()), null,
				/* The three that are left, a season already his and the balance that covers the fee, carry no data for a
				   payment (owner, 21.12.2026, tačka l). */
				false);
	}
}
