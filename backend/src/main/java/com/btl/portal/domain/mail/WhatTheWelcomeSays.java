package com.btl.portal.domain.mail;

import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.membership.Basis;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.MessageFormat;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.ResourceBundle;
import java.util.Set;

/**
 * THE LETTER A MEMBER IS SENT THE MOMENT HIS ADDRESS IS CONFIRMED, AND WHICH OF SIX IT IS.
 *
 * <p>The owner, 23.10.2026 (PDL „Poruka posle potvrde adrese i rok nedovršene registracije"): once
 * his address is confirmed, a member from Serbia is sent the payment details with the IPS QR code
 * in the body of the letter (since 21.12.2026; first attached) and a member from abroad the PayPal details with no code, and in the owner's own words
 * „oslobođen ili pokriven balansom dobija poruku na koji je način njegova članarina izmirena". On
 * 24.10.2026 he chose, with my recommendation, F, for a member whose payment was recorded before he confirmed, and G, for a
 * balance that covers the whole fee while the membership has not been taken out of it yet; and he
 * chose that nothing is sent for a fee of nought, nor to a member who already has a number and no
 * membership of the season on sale.
 *
 * <p>The words live in {@code mail/welcome.properties} and {@code mail/welcome-en.properties}, and
 * follow the language of the account they go to (PDL P18, 03.10.2026).
 */
public final class WhatTheWelcomeSays {

	/**
	 * Where „Moja članarina" is, after the language. The page is {@code MEMBERSHIP_ADDRESS} in
	 * {@code frontend/src/app/routes.ts}, and {@code postedAddresses.json} promises it is served.
	 *
	 * <p><b>Not the „/sr/clanarina" of the owner's example</b>, which is an address no screen
	 * answers: the example names the page by its title, and the link has to be the page's own.
	 */
	public static final String MEMBERSHIP_PAGE = "/moja-clanarina";

	/**
	 * THE PARAGRAPH THAT HOLDS THE PICTURE in the words of the HTML version of a letter: the words are plain, and this
	 * is the one paragraph of them that the postman turns into the picture the letter carries in its body (owner,
	 * 21.12.2026, „QR kod za plaćanje u pismu ide u telo pisma, ne kao prilog").
	 */
	public static final String THE_PICTURE = "<<picture>>";

	private WhatTheWelcomeSays() {
	}

	/** The six, by the letter of the example each one is. */
	public enum Letter {

		/** B: from Serbia, the slip and the code, a picture in the body of the HTML version. */
		WITH_A_SLIP("welcomeWithASlip"),

		/** C: from abroad, PayPal and no code. */
		WITH_PAYPAL("welcomeWithPayPal"),

		/** D: the Managing Board freed him of the fee for the season on sale. */
		FREED_OF_THE_FEE("welcomeFreedOfTheFee"),

		/** E: the season on sale is already his, taken out of his balance. */
		PAID_FROM_THE_BALANCE("welcomePaidFromTheBalance"),

		/** F: the season on sale is already his, on a payment recorded before he confirmed. */
		PAID("welcomePaid"),

		/** G: his balance covers the whole fee, and the membership has not been taken out of it. */
		THE_BALANCE_COVERS("welcomeTheBalanceCovers");

		private final String key;

		Letter(String key) {
			this.key = key;
		}

		public String key() {
			return key;
		}
	}

	/**
	 * WHICH LETTER, OR NONE, and the order of the questions is the order of the decisions.
	 *
	 * <ol>
	 * <li><b>A season he already holds is said by how he holds it</b>: freed (D), on his balance (E),
	 * on a payment (F). Nothing about money is asked of him then, because there is none to pay.
	 * <li><b>A fee of nought is said by nothing</b> (owner, 24.10.2026): a slip for 0,00 is not a slip.
	 * <li><b>Nor is anything said to a member who already has a number</b> (owner, 24.10.2026): every
	 * one of the letters that ask for money tells him he has none.
	 * <li><b>A balance that reaches the whole fee</b> is G, whatever his money: he lets himself in with
	 * one press and sends nothing.
	 * <li><b>And the rest is told how to pay, by his money</b>: dinars are Serbia and the slip (B), euro
	 * is everywhere else and PayPal (C), the pairing the page makes ({@code methodsFor}).
	 * </ol>
	 *
	 * @param holds               the basis of his membership of the season on sale, or {@code null}
	 *                            when he holds none
	 * @param feeIsNothing        the fee that applies to him is nought
	 * @param hasANumber          he already carries a member number
	 * @param coveredByTheBalance his balance reaches the whole fee today
	 * @param paysInEuro          his money is the euro, which is his country's answer
	 */
	public static Optional<Letter> which(Basis holds, boolean feeIsNothing, boolean hasANumber,
			boolean coveredByTheBalance, boolean paysInEuro) {

		if (holds != null) {
			return Optional.of(switch (holds) {
				case FEE_EXEMPT -> Letter.FREED_OF_THE_FEE;
				case BALANCE -> Letter.PAID_FROM_THE_BALANCE;
				case PAYMENT -> Letter.PAID;
			});
		}

		if (feeIsNothing || hasANumber) {
			return Optional.empty();
		}

		if (coveredByTheBalance) {
			return Optional.of(Letter.THE_BALANCE_COVERS);
		}

		return Optional.of(paysInEuro ? Letter.WITH_PAYPAL : Letter.WITH_A_SLIP);
	}

	/**
	 * THE LETTERS THAT ASK FOR MONEY, the ones a reminder of an unpaid fee is (owner, 19.12.2026: „Podsetnik je
	 * postojeće pismo sa podacima za uplatu”): B and C. D, E and F say a season is already his, and there is
	 * nothing to remind him of. <b>G, the letter that says his balance covers the fee, is not one</b>: it has no data
	 * for a payment, and the owner, 21.12.2026, Takmičari faza 4, tačka l: „Pismo „balans pokriva” (bez podataka za
	 * uplatu) se ne računa kao slanje podsetnika, ni za prozor ni za rok.” So it is written down nowhere as a
	 * reminder, and the column Akcije has no reminder to send to a man whose balance covers the fee.
	 */
	public static final Set<Letter> ASKING_FOR_MONEY = EnumSet.of(Letter.WITH_A_SLIP, Letter.WITH_PAYPAL);

	/**
	 * A LETTER SENT AGAIN AS A REMINDER: its first sentence, the thanks for a confirmed address, is the reminder's own
	 * (owner, 21.12.2026, chosen with my recommendation, „Podsetnik za neuplaćenu članarinu dobija svoju prvu
	 * rečenicu”; the words are mine and go to the proofreader), and the rest of the letter is as it is. Every letter
	 * that asks for money begins with that one sentence and an empty line, and the reminder keeps the empty line.
	 */
	public static Said asAReminder(Said letter, MailLanguage in, int season) {
		return new Said(letter.subject(), asAReminder(letter.body(), in, season), letter.about());
	}

	/** The same, for the words of the HTML version, which begin as the plain ones do. */
	public static String asAReminder(String words, MailLanguage in, int season) {
		return reopened(words, new MessageFormat(words(in).getString("reminder.opening"), Locale.ROOT)
				.format(new Object[] {String.valueOf(season)}));
	}

	/**
	 * A LETTER SENT WHEN THE ACTIVATION OF THE MEMBERSHIP CONFIRMED THE ADDRESS: its first sentence is not a thanks for
	 * a confirmed address, because the member confirmed nothing (owner, 20.12.2026, chosen with my recommendation:
	 * „Kad aktiviranje potvrdi adresu, prva rečenica pisma dobrodošlice glasi „Dobrodošao u Balkansku trkačku ligu, drago
	 * nam je što si sa nama.""; „ostatak pisma ostaje isti"). A woman reads the feminine one, as everywhere else.
	 */
	public static Said asAWelcome(Said letter, MailLanguage in, Gender reader) {
		return new Said(letter.subject(), asAWelcome(letter.body(), in, reader), letter.about());
	}

	/** The same, for the words of the HTML version. */
	public static String asAWelcome(String words, MailLanguage in, Gender reader) {
		Objects.requireNonNull(reader, "reader");

		return reopened(words, reader.words(words(in), wordsForAWoman(in), "activation.opening"));
	}

	/** The first sentence of the words changed for another, and the empty line after it and everything below kept. */
	private static String reopened(String words, String opening) {
		return opening + words.substring(words.indexOf('\n'));
	}

	/** The reference a payment of this member for this season is recognised by: the season and his number, ten digits. */
	public static String referenceOf(int season, String memberNumber) {
		return season + memberNumber;
	}

	/** The address of „Moja članarina" in the reader's language, built like every other link. */
	public static String membershipPage(Portal portal, MailLanguage in) {
		return portal.address() + in.prefix() + MEMBERSHIP_PAGE;
	}

	/**
	 * A LETTER THAT NAMES NOTHING BUT THE SEASON AND THE PAGE: D, E, F and G.
	 *
	 * @throws IllegalArgumentException for B and C, which carry the slip and are asked for by
	 *                                  {@link #withASlip} and {@link #withPayPal}
	 */
	public static Said about(Letter letter, MailLanguage in, int season, Portal portal, Gender reader) {
		if (letter == Letter.WITH_A_SLIP || letter == Letter.WITH_PAYPAL) {
			throw new IllegalArgumentException(letter + " carries a payment and is asked for with it");
		}

		return written(letter, in, reader, String.valueOf(season), membershipPage(portal, in));
	}

	/** B, with the payee and the amount written out beside the code in the body, for a man with no number. */
	public static Said withASlip(MailLanguage in, Gender reader, int season, String recipient, String account,
			String amount, String purpose, Portal portal) {
		return withASlip(in, reader, season, recipient, account, amount, purpose, portal, null);
	}

	/**
	 * B for a member who may carry a member number: the sentence about the reference is the one that says he has none
	 * yet, or, for a member with one, the one that gives him his own ({@link #aboutTheReference}).
	 *
	 * @param reference the season and his member number written together, or {@code null} for a man with no number
	 */
	public static Said withASlip(MailLanguage in, Gender reader, int season, String recipient, String account,
			String amount, String purpose, Portal portal, String reference) {
		ResourceBundle words = words(in);

		/* THE PLAIN TEXT HAS NO PICTURE (owner, 21.12.2026, (b): „u tekstualnom delu rečenica kaže da je QR u HTML verziji
		   pisma"): the place of the picture is empty and the sentence says where the code is. */
		return written(Letter.WITH_A_SLIP, in, reader, String.valueOf(season), recipient, account, amount,
				purpose, membershipPage(portal, in), aboutTheReference(Letter.WITH_A_SLIP, in, reference),
				words.getString("welcomeWithASlip.codeInTheHtml"), "");
	}

	/**
	 * THE WORDS OF B FOR ITS HTML VERSION: the same letter, word for word, with the picture in the place the sentence
	 * about the code says it is (owner, 21.12.2026, (a) „pismo dobija HTML deo sa istim tekstom kao danas i QR slikom u
	 * telu", (b) „QR koda ispod"). The place is the paragraph {@link #THE_PICTURE}, under the sentence about the
	 * reference and over the line about the page.
	 */
	public static String withASlipForHtml(MailLanguage in, Gender reader, int season, String recipient, String account,
			String amount, String purpose, Portal portal, String reference) {
		ResourceBundle words = words(in);

		return written(Letter.WITH_A_SLIP, in, reader, String.valueOf(season), recipient, account, amount,
				purpose, membershipPage(portal, in), aboutTheReference(Letter.WITH_A_SLIP, in, reference),
				words.getString("welcomeWithASlip.codeBelow"), "\n\n" + THE_PICTURE).body();
	}

	/** What a reader who cannot see the picture of B is told it is. */
	public static String pictureIs(MailLanguage in) {
		return words(in).getString(Letter.WITH_A_SLIP.key() + ".codeAlt");
	}

	/**
	 * C, with the PayPal address, the amount with the processing fee already in it, and whose the
	 * address is, in the name of the association. The owner chose these words, „PayPal adresa" and
	 * the note that it is a business address of the association, with my recommendation (PDL
	 * 24.10.2026), as a choice of their own.
	 */
	public static Said withPayPal(MailLanguage in, Gender reader, int season, String paypal, String amount,
			String recipient, Portal portal) {
		return withPayPal(in, reader, season, paypal, amount, recipient, portal, null);
	}

	/** C for a member who may carry a member number; {@code reference} is as in {@link #withASlip}. */
	public static Said withPayPal(MailLanguage in, Gender reader, int season, String paypal, String amount,
			String recipient, Portal portal, String reference) {
		return written(Letter.WITH_PAYPAL, in, reader, String.valueOf(season), paypal, amount,
				membershipPage(portal, in), recipient, aboutTheReference(Letter.WITH_PAYPAL, in, reference));
	}

	/**
	 * THE SENTENCE ABOUT THE REFERENCE, one of the two the letters that ask for money carry (B in {@code {6}}, C in
	 * {@code {5}}): for a man with no member number the one that says why there is none (the slip's in the owner's words, 25.12.2026,
	 * „Uplata za prvu sezonu nema poziv na broj, jer članski broj dobijaš tek nakon što uplata bude evidentirana."), and for a
	 * member who has one his own, with his reference in it (owner, 21.12.2026, Takmičari faza 4, tačka g; „isto
	 * pismo, ali član sa brojem dobija svoju rečenicu o pozivu na broj (svoj članski broj) umesto „članski broj još
	 * nemaš"; ostatak pisma isti").
	 */
	private static String aboutTheReference(Letter letter, MailLanguage in, String reference) {
		ResourceBundle words = words(in);

		if (reference == null) {
			return words.getString(letter.key() + ".noNumber");
		}

		return new MessageFormat(words.getString(letter == Letter.WITH_A_SLIP ? "reminder.slipHisNumber"
				: "reminder.payPalHisNumber"), Locale.ROOT).format(new Object[] {reference});
	}

	/** The first of the three lines under the code, „IPS QR kod za uplatu". */
	public static String caption(MailLanguage in) {
		return words(in).getString(Letter.WITH_A_SLIP.key() + ".caption");
	}

	/**
	 * AN AMOUNT AS A READER OF THAT LANGUAGE WRITES IT: „3.600,00 RSD" and „3,600.00 RSD".
	 *
	 * <p>Written here and not left to a {@link Locale}, for the reason {@code WhatTheMessageSays}
	 * gives about its own words: the machine the server runs on must not join in deciding what a
	 * member reads.
	 */
	public static String amount(BigDecimal amount, String currency, MailLanguage in) {
		DecimalFormatSymbols symbols = new DecimalFormatSymbols(Locale.ROOT);
		boolean serbian = in == MailLanguage.SERBIAN;

		symbols.setGroupingSeparator(serbian ? '.' : ',');
		symbols.setDecimalSeparator(serbian ? ',' : '.');

		return new DecimalFormat("#,##0.00", symbols).format(amount.setScale(2, RoundingMode.UNNECESSARY))
				+ " " + currency;
	}

	private static Said written(Letter letter, MailLanguage in, Gender reader, Object... values) {
		Objects.requireNonNull(reader, "reader");

		ResourceBundle words = words(in);
		ResourceBundle woman = wordsForAWoman(in);

		return new Said(
				new MessageFormat(reader.words(words, woman, letter.key() + ".subject"), Locale.ROOT).format(values),
				new MessageFormat(reader.words(words, woman, letter.key() + ".body"), Locale.ROOT).format(values),
				WhatItIsAbout.PAYMENT);
	}

	/**
	 * THE WORDS A WOMAN READS, only where they differ (owner, 21.11.2026: „po polu primaoca"). A
	 * dictionary of its own because the floor over {@code mail/welcome} demands exactly the keys of
	 * {@link Letter}. None for English, which has no participle to agree.
	 */
	static ResourceBundle wordsForAWoman(MailLanguage in) {
		return in == MailLanguage.ENGLISH ? null : ResourceBundle.getBundle("mail/welcome-female", Locale.ROOT);
	}

	/**
	 * THE WORDS OF ONE LANGUAGE, IN A DICTIONARY OF THEIR OWN: {@code mail/welcome} and
	 * {@code mail/welcome-en}, the shape {@code WhatAResultChangeSays} gives its own.
	 *
	 * <p>Not {@code mail/sr}: the floor over that one requires it to hold exactly the messages that
	 * carry a link, and the floor over this one requires exactly these six. One dictionary per floor.
	 * Package visible, and by this name, because {@code EveryMailIsAMandatoryOneTest} asks every class
	 * here for {@code words} and reads what comes back.
	 */
	static ResourceBundle words(MailLanguage in) {
		return ResourceBundle.getBundle(in == MailLanguage.ENGLISH ? "mail/welcome-en" : "mail/welcome",
				Locale.ROOT);
	}
}
