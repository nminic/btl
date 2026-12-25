package com.btl.portal.domain.mail;

import java.util.ResourceBundle;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.mail.WhatTheWelcomeSays.Letter;
import com.btl.portal.domain.membership.Basis;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE SIX LETTERS AFTER A CONFIRMED ADDRESS: WHICH ONE GOES, AND THAT EACH SAYS WHAT WAS DECIDED.
 *
 * <p>D and E are the owner's own words (PDL 23.10.2026, „Poruke D i E glase doslovno"), F and G his
 * choice of 24.10.2026, B and C his example A to E of 23.10.2026 with the amounts filled in. Each is
 * held whole, as a snapshot: proza portala se drži snimkom celog teksta.
 */
class WhatTheWelcomeSaysTest {

	private static final Portal PORTAL = new Portal("https://balkanskatrkackaliga.net");

	private static final String TAIL = "Balkanska trkačka liga";

	private static final String HELLO =
			"Hvala što si potvrdio svoju adresu, dobrodošao u Balkansku trkačku ligu.";

	private static Optional<Letter> nothingOwedYet(boolean euro) {
		return WhatTheWelcomeSays.which(null, false, false, false, euro);
	}

	@Test
	void aSeasonHeAlreadyHoldsIsToldByHowHeHoldsIt() {
		assertThat(WhatTheWelcomeSays.which(Basis.FEE_EXEMPT, false, true, false, false))
				.contains(Letter.FREED_OF_THE_FEE);
		assertThat(WhatTheWelcomeSays.which(Basis.BALANCE, false, true, true, true))
				.contains(Letter.PAID_FROM_THE_BALANCE);
		assertThat(WhatTheWelcomeSays.which(Basis.PAYMENT, false, true, false, false))
				.contains(Letter.PAID);
	}

	/**
	 * A HELD SEASON IS SAID EVEN WHERE EVERYTHING ELSE WOULD SAY NOTHING: a fee of nought and a number
	 * are reasons to say nothing about money, and a member who holds the season is told no money.
	 */
	@Test
	void aHeldSeasonIsToldWhateverTheFeeAndTheNumberSay() {
		assertThat(WhatTheWelcomeSays.which(Basis.PAYMENT, true, true, true, false)).contains(Letter.PAID);
	}

	@Test
	void serbiaIsSentTheSlipAndAbroadIsSentPayPal() {
		assertThat(nothingOwedYet(false)).contains(Letter.WITH_A_SLIP);
		assertThat(nothingOwedYet(true)).contains(Letter.WITH_PAYPAL);
	}

	@Test
	void aBalanceThatReachesTheWholeFeeIsToldSoInEitherMoney() {
		assertThat(WhatTheWelcomeSays.which(null, false, false, true, false)).contains(Letter.THE_BALANCE_COVERS);
		assertThat(WhatTheWelcomeSays.which(null, false, false, true, true)).contains(Letter.THE_BALANCE_COVERS);
	}

	/** The owner, 24.10.2026: nothing for a fee of nought, nothing for a member with a number. */
	@Test
	void aFeeOfNoughtAndANumberWithNoSeasonAreToldNothing() {
		assertThat(WhatTheWelcomeSays.which(null, true, false, false, false)).isEmpty();
		assertThat(WhatTheWelcomeSays.which(null, true, false, true, true)).isEmpty();
		assertThat(WhatTheWelcomeSays.which(null, false, true, false, false)).isEmpty();
		assertThat(WhatTheWelcomeSays.which(null, false, true, true, true)).isEmpty();
	}

	@Test
	void dAndFAreTheOwnersWordsAndPromiseNothingMore() {
		Said d = WhatTheWelcomeSays.about(Letter.FREED_OF_THE_FEE, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN);
		Said f = WhatTheWelcomeSays.about(Letter.PAID, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN);

		assertThat(d.subject()).isEqualTo("Član si lige za 2027. godinu");
		assertThat(d.body()).isEqualTo(String.join("\n", HELLO, "",
				"Članarina za 2027. godinu je izmirena.",
				"", TAIL));

		assertThat(f.subject()).isEqualTo("Član si lige za 2027. godinu");
		assertThat(f.body()).isEqualTo(String.join("\n", HELLO, "",
				"Tvoja članarina za 2027. godinu je plaćena.", "", TAIL));
	}

	@Test
	void eAndGAreTheOwnersWordsWithTheLinkToHisPage() {
		Said e = WhatTheWelcomeSays.about(Letter.PAID_FROM_THE_BALANCE, MailLanguage.SERBIAN, 2028, PORTAL, Gender.MAN);
		Said g = WhatTheWelcomeSays.about(Letter.THE_BALANCE_COVERS, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN);

		assertThat(e.subject()).isEqualTo("Članarina za 2028. godinu je izmirena");
		assertThat(e.body()).isEqualTo(String.join("\n", HELLO, "",
				"Članarinu za 2028. godinu pokrio je tvoj balans iz programa preporuke. Stanje balansa je na"
						+ " strani Moja članarina: https://balkanskatrkackaliga.net/moja-clanarina",
				"", TAIL));

		assertThat(g.subject()).isEqualTo("Balans pokriva članarinu za 2027. godinu");
		assertThat(g.body()).isEqualTo(String.join("\n", HELLO, "",
				"Tvoj balans iz programa preporuke pokriva članarinu za 2027. godinu. Aktiviraj članstvo"
						+ " jednim klikom na strani Moja članarina: https://balkanskatrkackaliga.net/moja-clanarina",
				"", TAIL));
	}

	@Test
	void bIsTheExampleWithItsFactsFilledIn() {
		Said b = WhatTheWelcomeSays.withASlip(MailLanguage.SERBIAN, Gender.MAN, 2027,
				"Sportsko udruženje BTL, Bulevar Arsenija Čarnojevića 77, 11070 Novi Beograd",
				"105-0000000003284-71", "3.600,00 RSD", "Članarina za 2027. godinu", PORTAL);

		assertThat(b.subject()).isEqualTo("Uplatnica za članarinu za 2027. godinu");
		assertThat(b.body()).isEqualTo(String.join("\n", HELLO, "",
				"Članarinu za 2027. godinu možeš da uplatiš skeniranjem QR koda iz HTML verzije ovog pisma u"
						+ " aplikaciji svoje banke, ili ručno, sa ovim podacima:",
				"",
				"Primalac: Sportsko udruženje BTL, Bulevar Arsenija Čarnojevića 77, 11070 Novi Beograd",
				"Račun: 105-0000000003284-71",
				"Iznos: 3.600,00 RSD",
				"Svrha uplate: Članarina za 2027. godinu",
				"",
				"Uplata za prvu sezonu nema poziv na broj, jer članski broj dobijaš tek nakon što uplata"
						+ " bude evidentirana.",
				"",
				"Iste podatke uvek možeš naći i na strani Moja članarina:"
						+ " https://balkanskatrkackaliga.net/moja-clanarina",
				"", TAIL));
	}

	/**
	 * THE QR CODE IS IN THE BODY OF THE LETTER (owner, 21.12.2026, PDL „QR kod za plaćanje u pismu ide u telo pisma, ne kao
	 * prilog": (a) HTML „sa istim tekstom kao danas i QR slikom u telu", (b) „QR koda iz priloga” postaje „QR koda ispod”,
	 * a u tekstualnom delu rečenica kaže da je QR u HTML verziji pisma). The HTML version is the plain letter word for word
	 * but for that one phrase, with the picture in a paragraph of its own under the sentence about the reference, and the
	 * text version has no picture and no empty paragraph where it would be. Both languages, a member with and one with no
	 * number, and the three things that must be gone: the attachment, and the word for it, in either version.
	 */
	@Test
	void theHtmlOfBIsTheSameLetterWithThePictureBelowAndTheTextSaysWhereTheCodeIs() {
		for (MailLanguage in : MailLanguage.values()) {
			boolean serbian = in == MailLanguage.SERBIAN;

			for (String reference : new String[] {null, "2028000004"}) {
				Said text = WhatTheWelcomeSays.withASlip(in, Gender.MAN, 2027, "R", "A", "1,00 RSD", "P", PORTAL, reference);
				String html = WhatTheWelcomeSays.withASlipForHtml(in, Gender.MAN, 2027, "R", "A", "1,00 RSD", "P", PORTAL,
						reference);

				assertThat(html).as("the picture is a paragraph of its own, under the sentence about the reference")
						.contains("\n\n" + WhatTheWelcomeSays.THE_PICTURE + "\n\n")
						.containsOnlyOnce(WhatTheWelcomeSays.THE_PICTURE);
				assertThat(text.body()).as("no picture and no hole where it is").doesNotContain(WhatTheWelcomeSays.THE_PICTURE)
						.doesNotContain("\n\n\n");
				assertThat(html.replace("\n\n" + WhatTheWelcomeSays.THE_PICTURE, "")
						.replace(serbian ? "QR koda ispod" : "QR code below",
								serbian ? "QR koda iz HTML verzije ovog pisma" : "QR code in the HTML version of this letter"))
						.as("the same letter word for word").isEqualTo(text.body());
				assertThat(html).contains(serbian ? "skeniranjem QR koda ispod u aplikaciji svoje banke"
						: "scanning the QR code below with your banking app");
				assertThat(text.body()).contains(serbian ? "skeniranjem QR koda iz HTML verzije ovog pisma u aplikaciji"
						: "scanning the QR code in the HTML version of this letter with your banking app");
				assertThat(html).doesNotContain(serbian ? "iz priloga" : "attachment")
						.doesNotContain(serbian ? "HTML verzije" : "HTML version");
				assertThat(text.body()).doesNotContain(serbian ? "iz priloga" : "attachment");
			}
		}

		assertThat(WhatTheWelcomeSays.pictureIs(MailLanguage.SERBIAN)).isEqualTo("IPS QR kod za uplatu članarine");
		assertThat(WhatTheWelcomeSays.pictureIs(MailLanguage.ENGLISH)).isEqualTo("IPS QR code for the membership payment");
		assertThat(WhatTheWelcomeSays.withASlipForHtml(MailLanguage.SERBIAN, Gender.WOMAN, 2027, "R", "A", "1,00 RSD", "P",
				PORTAL, null)).startsWith("Hvala što si potvrdila svoju adresu, dobrodošla");
	}

	@Test
	void cIsTheExampleWithItsFactsFilledIn() {
		Said c = WhatTheWelcomeSays.withPayPal(MailLanguage.SERBIAN, Gender.MAN, 2027, "info@balkanskatrkackaliga.net",
				"32,00 EUR", "Sportsko udruženje BTL", PORTAL);

		assertThat(c.subject()).isEqualTo("Podaci za uplatu članarine za 2027. godinu");
		assertThat(c.body()).isEqualTo(String.join("\n", HELLO, "",
				"Članarinu za 2027. godinu uplaćuješ preko PayPal-a:",
				"",
				"PayPal adresa: info@balkanskatrkackaliga.net",
				"Iznos (sa uračunatom taksom): 32,00 EUR",
				"",
				"PayPal adresa je poslovna, na Sportsko udruženje BTL. Kursnu razliku i naknadu banke plaća"
						+ " uplatilac.",
				"",
				"Uplatu ćemo prepoznati po tvom imenu. Članski broj dobijaš kad uplata bude evidentirana.",
				"",
				"Iste podatke uvek možeš naći i na strani Moja članarina:"
						+ " https://balkanskatrkackaliga.net/moja-clanarina",
				"", TAIL));
	}

	/**
	 * THE ENGLISH LETTER LEADS TO THE ENGLISH PAGE, names the season and keeps the Serbian signature,
	 * for every one of the six (PDL P18; „Jezik mejlova", 10.10.2026).
	 */
	@ParameterizedTest
	@EnumSource(Letter.class)
	void everyLetterIsWrittenInEnglishTooAndLeadsToTheEnglishPage(Letter letter) {
		Said english = switch (letter) {
			case WITH_A_SLIP -> WhatTheWelcomeSays.withASlip(MailLanguage.ENGLISH, Gender.MAN, 2027, "R", "A",
					"3,600.00 RSD", "Članarina za 2027. godinu", PORTAL);
			case WITH_PAYPAL -> WhatTheWelcomeSays.withPayPal(MailLanguage.ENGLISH, Gender.MAN, 2027, "P", "32.00 EUR",
					"U", PORTAL);
			default -> WhatTheWelcomeSays.about(letter, MailLanguage.ENGLISH, 2027, PORTAL, Gender.MAN);
		};
		Said serbian = switch (letter) {
			case WITH_A_SLIP -> WhatTheWelcomeSays.withASlip(MailLanguage.SERBIAN, Gender.MAN, 2027, "R", "A",
					"3.600,00 RSD", "Članarina za 2027. godinu", PORTAL);
			case WITH_PAYPAL -> WhatTheWelcomeSays.withPayPal(MailLanguage.SERBIAN, Gender.MAN, 2027, "P", "32,00 EUR",
					"U", PORTAL);
			default -> WhatTheWelcomeSays.about(letter, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN);
		};

		assertThat(english.subject()).contains("2027").isNotEqualTo(serbian.subject());
		assertThat(english.body())
				.startsWith("Thank you for confirming your address, and welcome to BTL.")
				.contains("2027")
				.endsWith("\n\n" + TAIL)
				.doesNotContain("https://balkanskatrkackaliga.net/moja-clanarina");

		if (letter != Letter.FREED_OF_THE_FEE && letter != Letter.PAID) {
			assertThat(english.body()).contains("https://balkanskatrkackaliga.net/en/moja-clanarina");
		}
	}

	/**
	 * A REMINDER IS THE SAME LETTER WITH A FIRST SENTENCE OF ITS OWN (owner, 21.12.2026, Takmičari faza 4, (b)): the
	 * thanks for a confirmed address goes, the season the reminder is about stands in its place, and every other line,
	 * the subject included, is the letter as it was. Asked of both letters that carry the most below their first line
	 * and in both languages, with the season of the reminder another than the one the letter names, so an opening that
	 * read the letter's own season would say 2027.
	 */
	@Test
	void aReminderIsTheLetterWithItsOwnFirstSentenceAndNothingElseChanged() {
		Said slip = WhatTheWelcomeSays.withASlip(MailLanguage.SERBIAN, Gender.WOMAN, 2027, "R", "A", "3.600,00 RSD",
				"Članarina za 2027. godinu", PORTAL);
		Said payPal = WhatTheWelcomeSays.withPayPal(MailLanguage.ENGLISH, Gender.MAN, 2027, "P", "32.00 EUR", "U", PORTAL);

		Said reminded = WhatTheWelcomeSays.asAReminder(slip, MailLanguage.SERBIAN, 2028);
		Said remindedInEnglish = WhatTheWelcomeSays.asAReminder(payPal, MailLanguage.ENGLISH, 2028);

		assertThat(reminded.subject()).isEqualTo(slip.subject());
		assertThat(reminded.body()).isEqualTo("Podsećamo te da članarina za 2028. godinu još nije uplaćena."
				+ slip.body().substring(slip.body().indexOf('\n')));
		assertThat(remindedInEnglish.subject()).isEqualTo(payPal.subject());
		assertThat(remindedInEnglish.body()).isEqualTo("A reminder that your membership fee for 2028 has not been paid yet."
				+ payPal.body().substring(payPal.body().indexOf('\n')));
		assertThat(reminded.body()).doesNotContain("Hvala što si potvrdi");
		assertThat(remindedInEnglish.body()).doesNotContain("Thank you for confirming");
	}

	/**
	 * A LETTER SENT BECAUSE AN ACTIVATION CONFIRMED THE ADDRESS HAS A FIRST SENTENCE OF A WELCOME (owner, 20.12.2026,
	 * chosen with my recommendation: „Kad aktiviranje potvrdi adresu, prva rečenica pisma dobrodošlice glasi „Dobrodošao u
	 * Balkansku trkačku ligu, drago nam je što si sa nama.” (engleski: „Welcome to BTL, we are glad to have you with
	 * us.”), umesto „Hvala što si potvrdio svoju adresu, dobrodošao u Balkansku trkačku ligu.”; ostatak pisma ostaje isti”).
	 * Asked of all six letters, both languages and both sexes, with the HTML words too: the thanks are gone, the rest is
	 * the letter as it was, and the subject is untouched. The feminine form is mine, from the rule of 21.11.2026.
	 */
	@Test
	void aLetterSentAfterAnActivationBeginsWithTheWelcomeAndNothingElseChanges() {
		for (MailLanguage in : MailLanguage.values()) {
			for (Gender reader : Gender.values()) {
				String expected = in == MailLanguage.ENGLISH ? "Welcome to BTL, we are glad to have you with us."
						: (reader == Gender.WOMAN ? "Dobrodošla" : "Dobrodošao") + " u Balkansku trkačku ligu, drago nam je što si sa nama.";

				for (Said letter : new Said[] {
						WhatTheWelcomeSays.about(Letter.FREED_OF_THE_FEE, in, 2027, PORTAL, reader),
						WhatTheWelcomeSays.about(Letter.PAID, in, 2027, PORTAL, reader),
						WhatTheWelcomeSays.about(Letter.PAID_FROM_THE_BALANCE, in, 2027, PORTAL, reader),
						WhatTheWelcomeSays.about(Letter.THE_BALANCE_COVERS, in, 2027, PORTAL, reader),
						WhatTheWelcomeSays.withASlip(in, reader, 2027, "R", "A", "1,00 RSD", "P", PORTAL),
						WhatTheWelcomeSays.withPayPal(in, reader, 2027, "P", "1,00 EUR", "R", PORTAL)}) {
					Said welcomed = WhatTheWelcomeSays.asAWelcome(letter, in, reader);

					assertThat(welcomed.subject()).isEqualTo(letter.subject());
					assertThat(welcomed.body()).isEqualTo(expected + letter.body().substring(letter.body().indexOf('\n')));
					assertThat(welcomed.body()).doesNotContain(in == MailLanguage.ENGLISH ? "Thank you for confirming"
							: "potvrdi");
				}

				String html = WhatTheWelcomeSays.withASlipForHtml(in, reader, 2027, "R", "A", "1,00 RSD", "P", PORTAL, null);

				assertThat(WhatTheWelcomeSays.asAWelcome(html, in, reader))
						.isEqualTo(expected + html.substring(html.indexOf('\n')));
			}
		}

		assertThatThrownBy(() -> WhatTheWelcomeSays.asAWelcome("x\ny", MailLanguage.SERBIAN, null))
				.isInstanceOf(NullPointerException.class).hasMessage("reader");
	}

	/**
	 * THE SENTENCE ABOUT THE REFERENCE, FOR BOTH LETTERS THAT CARRY ONE, IN BOTH LANGUAGES, FOR A MAN WITH NO NUMBER AND
	 * FOR A MEMBER WITH ONE (owner, 21.12.2026, tačka g): the first has the sentence the letters always had, the second
	 * his own, with his reference in it, and each is the letter as it was in every other line. The words are mine, so
	 * they are written out here the way the proofreader reads them.
	 */
	@Test
	void aMemberWithANumberIsToldHisReferenceWhereAManWithNoneIsToldHeHasNone() {
		for (MailLanguage in : MailLanguage.values()) {
			boolean serbian = in == MailLanguage.SERBIAN;
			Said slipOf = WhatTheWelcomeSays.withASlip(in, Gender.MAN, 2027, "R", "A", "1,00 RSD", "P", PORTAL);
			Said slipHis = WhatTheWelcomeSays.withASlip(in, Gender.MAN, 2027, "R", "A", "1,00 RSD", "P", PORTAL,
					"2028000004");
			Said payPalOf = WhatTheWelcomeSays.withPayPal(in, Gender.MAN, 2027, "P", "1,00 EUR", "U", PORTAL);
			Said payPalHis = WhatTheWelcomeSays.withPayPal(in, Gender.MAN, 2027, "P", "1,00 EUR", "U", PORTAL,
					"2028000004");

			assertThat(slipOf.body()).contains(serbian
					? "Uplata za prvu sezonu nema poziv na broj, jer članski broj dobijaš tek nakon što uplata bude"
							+ " evidentirana."
					: "The payment for your first season has no reference number, because you get your member number only"
							+ " after the payment is recorded.");
			assertThat(payPalOf.body()).contains(serbian ? "Uplatu ćemo prepoznati po tvom imenu."
					: "We will recognise the payment by your name.");
			assertThat(slipHis.body()).contains(serbian
					? "Poziv na broj je 2028000004: čine ga godina i tvoj članski broj, a po njemu prepoznajemo tvoju uplatu."
					: "The reference number is 2028000004: it is the year followed by your member number, and we recognise"
							+ " your payment by it.");
			assertThat(payPalHis.body()).contains(serbian
					? "U napomenu uplate upiši 2028000004: čine ga godina i tvoj članski broj, a po njemu prepoznajemo tvoju"
							+ " uplatu."
					: "Put 2028000004 in the note of the payment: it is the year followed by your member number, and we"
							+ " recognise your payment by it.");
			assertThat(slipHis.body()).doesNotContain(serbian ? "Uplata za prvu sezonu" : "The payment for your first season");
			assertThat(payPalHis.body()).doesNotContain(serbian ? "Članski broj dobijaš" : "You get your member number");
			assertThat(slipHis.subject()).isEqualTo(slipOf.subject());
			assertThat(payPalHis.subject()).isEqualTo(payPalOf.subject());
		}

		assertThat(WhatTheWelcomeSays.referenceOf(2028, "000004")).isEqualTo("2028000004");
	}

	/**
	 * The letters a reminder may be are the two that carry the data for a payment; the three that say a season is his
	 * are not, and nor is the one that says the balance covers the fee (owner, 21.12.2026, tačka l: „Pismo „balans
	 * pokriva” (bez podataka za uplatu) se ne računa kao slanje podsetnika, ni za prozor ni za rok”).
	 */
	@Test
	void onlyTheLettersThatAskForMoneyAreReminders() {
		assertThat(WhatTheWelcomeSays.ASKING_FOR_MONEY)
				.containsExactlyInAnyOrder(Letter.WITH_A_SLIP, Letter.WITH_PAYPAL);
	}

	@Test
	void anAmountIsWrittenAsItsReaderWritesOne() {
		assertThat(WhatTheWelcomeSays.amount(new BigDecimal("3600"), "RSD", MailLanguage.SERBIAN))
				.isEqualTo("3.600,00 RSD");
		assertThat(WhatTheWelcomeSays.amount(new BigDecimal("1234567.5"), "RSD", MailLanguage.SERBIAN))
				.isEqualTo("1.234.567,50 RSD");
		assertThat(WhatTheWelcomeSays.amount(new BigDecimal("3600"), "RSD", MailLanguage.ENGLISH))
				.isEqualTo("3,600.00 RSD");
		assertThat(WhatTheWelcomeSays.amount(new BigDecimal("32"), "EUR", MailLanguage.SERBIAN))
				.isEqualTo("32,00 EUR");
	}

	@Test
	void theLineOverTheCodeIsInTheReadersLanguage() {
		assertThat(WhatTheWelcomeSays.caption(MailLanguage.SERBIAN)).isEqualTo("IPS QR kod za uplatu");
		assertThat(WhatTheWelcomeSays.caption(MailLanguage.ENGLISH)).isEqualTo("IPS QR code for the payment");
	}

	@Test
	void aLetterThatCarriesAPaymentIsNotAskedForWithoutIt() {
		assertThatThrownBy(() -> WhatTheWelcomeSays.about(Letter.WITH_A_SLIP, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN))
				.isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> WhatTheWelcomeSays.about(Letter.WITH_PAYPAL, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN))
				.isInstanceOf(IllegalArgumentException.class);
	}

	/**
	 * THE WORDS BEHIND EVERY LETTER ARE THERE, IN BOTH LANGUAGES, AND THERE ARE NO OTHERS: the shape
	 * {@code WhatTheMessageSaysTest} holds its own dictionary to, read off the enum and the bundle.
	 */
	@Test
	void everyLetterHasItsWordsInBothLanguagesAndThereAreNoOthers() {
		for (MailLanguage in : MailLanguage.values()) {
			Set<String> expected = Arrays.stream(Letter.values())
					.flatMap(one -> Stream.of(one.key() + ".subject", one.key() + ".body"))
					.collect(Collectors.toSet());

			expected.add(Letter.WITH_A_SLIP.key() + ".caption");
			/* THE FIRST SENTENCE OF A REMINDER, which replaces the first sentence of a letter that asks for money (owner,
			   21.12.2026, Takmičari faza 4, (b)); a sentence and not a letter, so it is no seventh key of Letter. */
			expected.add("reminder.opening");
			/* THE FIRST SENTENCE OF A LETTER SENT AFTER AN ACTIVATION (owner, 20.12.2026), and where the QR code is, in the words
			   of the sentence that names it, and what the picture is called to a reader who cannot see it (owner, 21.12.2026). */
			expected.addAll(Set.of("activation.opening", Letter.WITH_A_SLIP.key() + ".codeBelow",
					Letter.WITH_A_SLIP.key() + ".codeInTheHtml", Letter.WITH_A_SLIP.key() + ".codeAlt"));
			/* THE SENTENCE ABOUT THE REFERENCE of the two letters that ask for money: the one they always had, for a man with
			   no number, and the two for a member who has one (21.12.2026, tačka g). */
			expected.addAll(Set.of(Letter.WITH_A_SLIP.key() + ".noNumber", Letter.WITH_PAYPAL.key() + ".noNumber",
					"reminder.slipHisNumber", "reminder.payPalHisNumber"));

			assertThat(WhatTheWelcomeSays.words(in).keySet())
					.as("the words in %s and the six letters no longer name the same things", in)
					.isEqualTo(expected);
		}
	}

	/**
	 * THE SEX OF WHO READS PICKS THE PARTICIPLE (owner, 21.11.2026: „po polu primaoca"). The dictionary of
	 * the words a woman reads is held here: exactly the six bodies, every one with the holes of the
	 * masculine one and other words, and no subject, because none of the six carries a participle.
	 */
	@Test
	void theWordsAWomanReadsAreTheSixBodiesWithTheSameHolesAndOtherWords() {
		ResourceBundle man = WhatTheWelcomeSays.words(MailLanguage.SERBIAN);
		ResourceBundle woman = WhatTheWelcomeSays.wordsForAWoman(MailLanguage.SERBIAN);

		assertThat(woman.keySet()).containsExactlyInAnyOrderElementsOf(
				Stream.concat(Arrays.stream(Letter.values()).map(one -> one.key() + ".body"), Stream.of("activation.opening"))
						.toList());

		for (String key : woman.keySet()) {
			assertThat(woman.getString(key)).as(key).isNotEqualTo(man.getString(key));
			assertThat(new java.text.MessageFormat(woman.getString(key), java.util.Locale.ROOT)
					.getFormatsByArgumentIndex().length).as("holes of %s", key)
					.isEqualTo(new java.text.MessageFormat(man.getString(key), java.util.Locale.ROOT)
							.getFormatsByArgumentIndex().length);
		}

		assertThat(WhatTheWelcomeSays.wordsForAWoman(MailLanguage.ENGLISH)).isNull();
	}

	@Test
	void aWomanIsGreetedInTheFeminineAndAManInTheMasculineInEveryOneOfTheSixLetters() {
		for (Said her : new Said[] {
				WhatTheWelcomeSays.about(Letter.FREED_OF_THE_FEE, MailLanguage.SERBIAN, 2027, PORTAL, Gender.WOMAN),
				WhatTheWelcomeSays.about(Letter.PAID, MailLanguage.SERBIAN, 2027, PORTAL, Gender.WOMAN),
				WhatTheWelcomeSays.about(Letter.PAID_FROM_THE_BALANCE, MailLanguage.SERBIAN, 2027, PORTAL, Gender.WOMAN),
				WhatTheWelcomeSays.about(Letter.THE_BALANCE_COVERS, MailLanguage.SERBIAN, 2027, PORTAL, Gender.WOMAN),
				WhatTheWelcomeSays.withASlip(MailLanguage.SERBIAN, Gender.WOMAN, 2027, "R", "A", "1,00 RSD", "P", PORTAL),
				WhatTheWelcomeSays.withPayPal(MailLanguage.SERBIAN, Gender.WOMAN, 2027, "P", "1,00 EUR", "R", PORTAL)}) {
			assertThat(her.body()).startsWith("Hvala što si potvrdila svoju adresu, dobrodošla u Balkansku")
					.doesNotContain("potvrdio").doesNotContain("dobrodošao");
		}

		for (Said him : new Said[] {
				WhatTheWelcomeSays.about(Letter.FREED_OF_THE_FEE, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN),
				WhatTheWelcomeSays.about(Letter.PAID, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN),
				WhatTheWelcomeSays.about(Letter.PAID_FROM_THE_BALANCE, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN),
				WhatTheWelcomeSays.about(Letter.THE_BALANCE_COVERS, MailLanguage.SERBIAN, 2027, PORTAL, Gender.MAN),
				WhatTheWelcomeSays.withASlip(MailLanguage.SERBIAN, Gender.MAN, 2027, "R", "A", "1,00 RSD", "P", PORTAL),
				WhatTheWelcomeSays.withPayPal(MailLanguage.SERBIAN, Gender.MAN, 2027, "P", "1,00 EUR", "R", PORTAL)}) {
			assertThat(him.body()).startsWith("Hvala što si potvrdio svoju adresu, dobrodošao u Balkansku")
					.doesNotContain("potvrdila").doesNotContain("dobrodošla");
		}

		assertThat(WhatTheWelcomeSays.about(Letter.PAID, MailLanguage.ENGLISH, 2027, PORTAL, Gender.WOMAN))
				.isEqualTo(WhatTheWelcomeSays.about(Letter.PAID, MailLanguage.ENGLISH, 2027, PORTAL, Gender.MAN));
		assertThatThrownBy(() -> WhatTheWelcomeSays.about(Letter.PAID, MailLanguage.SERBIAN, 2027, PORTAL, null))
				.isInstanceOf(NullPointerException.class).hasMessage("reader");
	}
}
