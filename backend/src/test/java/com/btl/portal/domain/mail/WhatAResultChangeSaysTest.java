package com.btl.portal.domain.mail;

import com.btl.portal.domain.mail.WhatAResultChangeSays.Run;
import com.btl.portal.domain.mail.WhatAResultChangeSays.Told;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.MessageFormat;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Locale;
import java.util.ResourceBundle;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE WORDS OF THE THREE MESSAGES A MEMBER GETS ABOUT HIS OWN RESULT.
 *
 * <p>Every case here sweeps {@code Told.values()} or the dictionary's own key set, so nothing
 * in this file is a list somebody has to remember to extend. A fourth occasion, or a set of
 * words nothing sends, fails on the day it is written.
 */
class WhatAResultChangeSaysTest {

	/** The one run every case is about, with a figure of its own on every axis so that two
	 *  of them cannot be confused in a rendered text. */
	private static final Run A_RUN = new Run("Dugi maraton", LocalDate.of(2027, 5, 5),
			new BigDecimal("42.2035"), 350, 410, 12000, new BigDecimal("123.45"));

	/** And a second, different in every figure, for the message that carries two. */
	private static final Run ANOTHER_RUN = new Run("Kratka trka", LocalDate.of(2026, 11, 9),
			new BigDecimal("9.5"), 12, 7, 2645, new BigDecimal("8.10"));

	/** A run of an unscored race, which has no points to tell (`Run#points`, PDL 15.11.2026). */
	private static final Run AN_UNSCORED_RUN = new Run("Plivanje", LocalDate.of(2027, 5, 6),
			new BigDecimal("3"), 0, 0, 3600, null);

	/** And a second, for the message that carries two. */
	private static final Run ANOTHER_UNSCORED_RUN = new Run("Plivanje", LocalDate.of(2027, 5, 6),
			new BigDecimal("3.5"), 0, 40, 3500, null);

	private static ResourceBundle words() {
		return ResourceBundle.getBundle("notices/results", Locale.ROOT);
	}

	/** The dictionary of one language, as the class itself reads it. */
	private static ResourceBundle words(MailLanguage in) {
		return WhatAResultChangeSays.words(in);
	}

	/**
	 * EVERY OCCASION HAS ITS WORDS AND EVERY WORD HAS ITS OCCASION.
	 *
	 * <p>Both directions, because they fail differently, and this is
	 * {@code WhatTheMessageSaysTest}'s own sentence one dictionary along: an occasion with no
	 * words behind it throws when somebody tries to send it, which is the worst possible
	 * moment; a set of words nothing sends is a text somebody will edit believing a member
	 * reads it.
	 *
	 * <p>Neither side is typed out here: the keys come off the enum and the rest comes off the
	 * bundle itself.
	 */
	@Test
	void everyOccasionHasItsWordsAndEveryWordHasItsOccasion() {
		Set<String> expected = Arrays.stream(Told.values())
				.flatMap(one -> Stream.of(one.key() + ".subject", one.key() + ".body"))
				.collect(Collectors.toSet());

		assertThat(words().keySet())
				.as("the words and the occasions no longer name the same things")
				.isEqualTo(expected);

		/* AND EVERY LANGUAGE, EACH EXACT OVER THE WHOLE SET: the owner's answer of 10.10.2026, Q3,
		   is that these follow the language of the letter, so an occasion with no English words
		   throws for exactly the member who chose English. */
		for (MailLanguage in : MailLanguage.values()) {
			assertThat(words(in).keySet())
					.as("the words in %s and the occasions no longer name the same things", in)
					.isEqualTo(expected);
		}

		assertThat(words(MailLanguage.SERBIAN).getString("resultEntered.subject"))
				.as("the Serbian dictionary the class reads is not notices/results")
				.isEqualTo(words().getString("resultEntered.subject"));
	}

	/**
	 * AND EACH TAKES AS MANY FACTS AS ITS WORDS REALLY HAVE HOLES FOR.
	 *
	 * <p>{@code MessageFormat} says nothing about a mismatch and both directions reach a
	 * member: a body with a hole nobody fills renders the literal „{1}" into his letter, and a
	 * body with one hole handed two values drops the second without a word - which, on the
	 * message about a change, would be the new value or the OLD one going missing. The count
	 * is declared on the enum and the holes are counted off the dictionary, so the two cannot
	 * drift.
	 */
	@ParameterizedTest
	@EnumSource(Told.class)
	void everyOccasionTakesAsManyFactsAsItsWordsHaveHolesFor(Told told) {
		for (MailLanguage in : MailLanguage.values()) {
			int holes = new MessageFormat(words(in).getString(told.key() + ".body"), Locale.ROOT)
					.getFormatsByArgumentIndex().length;

			assertThat(holes)
					.as("%s says it takes %d facts and its words in %s have %d holes", told,
							told.facts(), in, holes)
					.isEqualTo(told.facts());
		}
	}

	/**
	 * AND NOT ONE OF THEM CARRIES A LINK.
	 *
	 * <p><b>This is my own reasoning rather than a sentence out of the journal, and it is
	 * marked as mine.</b> Searched on 25.09.2026 through {@code PDL.md} and {@code ADL.md} for
	 * a rule that a notice may not carry one; what is there under „bez veze" is about a NAME
	 * printed without a link to a profile, which is a different thing. So the reason this case
	 * exists is the one the class itself rests on: this message is the league's only record of
	 * a result that may no longer exist, and a link into the portal about a deleted row is an
	 * address that answers nothing. A member who keeps the letter for two years must be able
	 * to read the figures out of it and not out of a page.
	 *
	 * <p>It is measured over the WHOLE formatted text, subject and body, and not over the
	 * dictionary: a hole is filled with a run, and a run one day carrying a link would put one
	 * into a message nobody edited.
	 */
	@Test
	void notOneOfThemCarriesALink() {
		for (Said said : everyOneOfThem()) {
			assertThat(said.subject() + "\n" + said.body())
					.as("a message that is the record of a deleted row points at a page instead")
					.doesNotContain("://");
		}
	}

	/**
	 * WHAT EACH OF THE FOUR SAYS, WORD FOR WORD, IN BOTH LANGUAGES, AND THAT NONE OF THEM ADVISES
	 * KEEPING IT (PDL P18, 18.10.2026).
	 *
	 * <p>The owner: "Liniju ... izbacite iz svih poruka", chosen for every message and every
	 * mail, in both languages. These are the portal's own sentences, so they are held as a
	 * snapshot of the whole text and not as a pattern over what they must not say: a pattern has
	 * to be right about sentences nobody has written yet, and a snapshot is not asked to. The
	 * run in the middle is written by {@link WhatAResultChangeSays#inWords}, which has its own
	 * case, so what is measured here is the prose around it and where each message stops.
	 */
	@Test
	void theFourMessagesSayExactlyWhatTheyWereDecidedToSayAndStopAtTheLeague() {
		for (MailLanguage in : MailLanguage.values()) {
			String run = WhatAResultChangeSays.inWords(A_RUN, in);
			String other = WhatAResultChangeSays.inWords(ANOTHER_RUN, in);
			boolean serbian = in == MailLanguage.SERBIAN;

			assertThat(WhatAResultChangeSays.entered(A_RUN, in, Gender.MAN).body())
					.as("the message about a result that was sent, in %s", in)
					.isEqualTo(lines(
							serbian ? "Primili smo rezultat koji si poslao:"
									: "We have received the result you sent:",
							"",
							run,
							"",
							serbian ? "Bodovi su konačni kad rezultat bude potvrđen."
									: "Points are final once the result is confirmed.",
							"",
							"Balkanska trkačka liga"));

			assertThat(WhatAResultChangeSays.changed(A_RUN, ANOTHER_RUN, in, Gender.MAN).body())
					.as("the message about a change, in %s", in)
					.isEqualTo(lines(
							serbian ? "Zatražio si izmenu svog rezultata."
									: "You have asked for a change to your result.",
							"",
							serbian ? "Stara vrednost:" : "Old value:",
							run,
							"",
							serbian ? "Nova vrednost:" : "New value:",
							other,
							"",
							serbian ? "Izmena se vidi u poretku kad bude potvrđena."
									: "The change shows in the standings once it is confirmed.",
							"",
							"Balkanska trkačka liga"));

			assertThat(WhatAResultChangeSays.approved(A_RUN, in).body())
					.as("the message about an approval, in %s", in)
					.isEqualTo(serbian
							? lines("Tvoj rezultat je verifikovan:", "", run, "", "Balkanska trkačka liga")
							: lines("Your result has been verified:", "", run, "", "Balkanska trkačka liga"));

			assertThat(WhatAResultChangeSays.deleted(A_RUN, in).body())
					.as("the message about a deletion, in %s", in)
					.isEqualTo(serbian
							? lines("Sa portala je obrisan tvoj rezultat:", "", run, "", "Balkanska trkačka liga")
							: lines("Your result has been deleted from the portal:", "", run, "", "Balkanska trkačka liga"));
		}
	}

	/**
	 * THE TWO MESSAGES OF THE EVENT PAGE, WORD FOR WORD, IN BOTH LANGUAGES (PDL P9, 18.10.2026).
	 *
	 * <p>The words are a proposal the owner reviews with the pull request („[OTVORENO 18.10.2026]
	 * Reči poruka za rezultat pre 2027, za godinu bez članstva i za izmenu"), so they are held as a
	 * snapshot of the whole text, for the reason the case above gives. The third words of that
	 * decision, for a year without a membership, were approved and then made unreachable by the
	 * owner's later answers, and are gone.
	 */
	@Test
	void theTwoMessagesOfTheEventPageSayExactlyWhatTheyWereProposedToSay() {
		for (MailLanguage in : MailLanguage.values()) {
			String run = WhatAResultChangeSays.inWords(A_RUN, in);
			String other = WhatAResultChangeSays.inWords(ANOTHER_RUN, in);
			boolean serbian = in == MailLanguage.SERBIAN;

			Said before = WhatAResultChangeSays.enteredBeforeTheLeague(A_RUN, in);

			assertThat(before.subject()).isEqualTo(serbian ? "Unet ti je rezultat"
					: "A result has been entered for you");
			assertThat(before.body())
					.as("the message about a run before the first season, in %s", in)
					.isEqualTo(lines(
							serbian ? "Liga ti je unela rezultat:" : "The league has entered a result for you:",
							"",
							run,
							"",
							serbian ? "Trka je održana pre prve zvanične sezone lige (2027). Rezultat je upisan"
									+ " u tvoju istoriju."
									: "The race was run before the first official season of the league (2027)."
									+ " The result is entered in your history.",
							"",
							"Balkanska trkačka liga"));

			Said changed = WhatAResultChangeSays.changedByTheLeague(A_RUN, ANOTHER_RUN, in);

			assertThat(changed.subject()).isEqualTo(serbian ? "Tvoj rezultat je izmenjen"
					: "Your result has been changed");
			assertThat(changed.body())
					.as("the message about a change the league made, in %s", in)
					.isEqualTo(lines(
							serbian ? "Liga je izmenila tvoj rezultat." : "The league has changed your result.",
							"",
							serbian ? "Stara vrednost:" : "Old value:",
							run,
							"",
							serbian ? "Nova vrednost:" : "New value:",
							other,
							"",
							serbian ? "Izmena važi odmah." : "The change takes effect at once.",
							"",
							"Balkanska trkačka liga"));
		}
	}

	/**
	 * THE TWO MESSAGES FOR A FROZEN SEASON, WORD FOR WORD, IN BOTH LANGUAGES (PDL P9, 18.10.2026,
	 * the owner's sentence of 18.10.2026 („Liga vam je unela rezultat: {rezultat}. …"), whose second
	 * sentence the owner rewrote on 10.11.2026 as „Rezultat je upisan u vašu istoriju. Tabela
	 * zamrznute sezone {sezona} ostaje ista."
	 * and „za odobrenje uz odgovarajući glagol").
	 *
	 * <p>Held as a snapshot of the whole text because it is the owner's own sentence. The season is
	 * the run's own, written as four digits, and the verb is the entry's in one and the approval's
	 * in the other: an approval that said „unela" would tell the member the league typed it in.
	 */
	@Test
	void theTwoMessagesForAFrozenSeasonSayTheOwnersSentenceWithTheVerbOfTheirOccasion() {
		for (MailLanguage in : MailLanguage.values()) {
			String run = WhatAResultChangeSays.inWords(A_RUN, in);
			boolean serbian = in == MailLanguage.SERBIAN;
			String sentence = serbian
					? "Rezultat je upisan u tvoju istoriju. Tabela zamrznute sezone 2027 ostaje ista."
					: "The result is entered in your history. The table of the frozen season 2027 stays"
					+ " the same.";

			Said entered = WhatAResultChangeSays.enteredInAFrozenSeason(A_RUN, in);

			assertThat(entered.subject()).isEqualTo(serbian ? "Unet ti je rezultat"
					: "A result has been entered for you");
			assertThat(entered.body())
					.as("the message about a run entered in a frozen season, in %s", in)
					.isEqualTo(lines(
							serbian ? "Liga ti je unela rezultat:" : "The league has entered a result for you:",
							"", run, "", sentence, "", "Balkanska trkačka liga"));

			Said approved = WhatAResultChangeSays.approvedInAFrozenSeason(A_RUN, in);

			assertThat(approved.subject()).isEqualTo(serbian ? "Verifikovan ti je rezultat"
					: "A result has been verified for you");
			assertThat(approved.body())
					.as("the message about a run approved in a frozen season, in %s", in)
					.isEqualTo(lines(
							serbian ? "Verifikovan ti je rezultat:"
									: "A result has been verified for you:",
							"", run, "", sentence, "", "Balkanska trkačka liga"));
		}
	}

	/** THE SEASON IN BOTH IS THE RUN'S, never a constant and never „2.027". */
	@Test
	void theSeasonOfAFrozenSeasonMessageIsTheSeasonOfTheRun() {
		Run ofTheNextYear = new Run("Zimska trka", LocalDate.of(2028, 2, 1), BigDecimal.TEN, 0, 0,
				3600, BigDecimal.ONE);

		assertThat(WhatAResultChangeSays.enteredInAFrozenSeason(ofTheNextYear, MailLanguage.SERBIAN)
				.body()).contains("Tabela zamrznute sezone 2028 ostaje ista").doesNotContain("2027").doesNotContain("2.028");
		assertThat(WhatAResultChangeSays.approvedInAFrozenSeason(ofTheNextYear, MailLanguage.ENGLISH)
				.body()).contains("The table of the frozen season 2028 stays the same").doesNotContain("2027");
	}

	/**
	 * THE LIST THE SWEEPS READ IS EVERY OCCASION, EACH THROUGH ITS OWN METHOD: as many messages as
	 * {@link Told} has constants and no two alike, so an occasion added without a method on that
	 * list, or a method that reached for another occasion's words, fails here.
	 */
	@Test
	void theMessagesTheSweepsReadAreEveryOccasionOnce() {
		for (MailLanguage in : MailLanguage.values()) {
			Said[] all = everyOneOfThem(in);

			assertThat(all).hasSize(Told.values().length);
			assertThat(Stream.of(all).map(one -> one.subject() + one.body()).distinct().count())
					.isEqualTo(Told.values().length);
		}
	}

	/**
	 * THE POINTS OF A RUN IN A SERBIAN MESSAGE: TWO DECIMALS AND THE COMMA (PDL P18, 18.10.2026).
	 *
	 * <p>A figure with decimals, one with a single decimal that must keep its second, a whole
	 * number that must keep both noughts, and one that has to round, which is the four
	 * shapes {@code toPlainString} writes four different ways and a decimal comma never does.
	 */
	@Test
	void pointsAreWrittenWithTwoDecimalsAndTheComma() {
		assertThat(WhatAResultChangeSays.pointsInWords(new BigDecimal("98.45"))).isEqualTo("98,45");
		assertThat(WhatAResultChangeSays.pointsInWords(new BigDecimal("98.4"))).isEqualTo("98,40");
		assertThat(WhatAResultChangeSays.pointsInWords(new BigDecimal("100"))).isEqualTo("100,00");
		assertThat(WhatAResultChangeSays.pointsInWords(new BigDecimal("98.455"))).isEqualTo("98,46");
	}

	private static String lines(String... each) {
		return String.join("\n", each);
	}

	/** AND NONE OF THEM IS EMPTY OR LEAVES A HOLE UNFILLED. */
	@Test
	void everyOneOfThemIsFilledIn() {
		for (Said said : everyOneOfThem()) {
			assertThat(said.subject()).isNotBlank().doesNotContain("{");
			assertThat(said.body()).isNotBlank().doesNotContain("{");
		}
	}

	/**
	 * THE MESSAGE ABOUT A CHANGE CARRIES BOTH RUNS, AND THE OLD ONE FIRST.
	 *
	 * <p>The two runs differ in every figure, so this cannot pass on a class that wrote one of
	 * them into both halves - which is the mutation the whole increment exists against.
	 */
	@Test
	void theMessageAboutAChangeCarriesTheOldRunBeforeTheNewOne() {
		for (MailLanguage in : MailLanguage.values()) {
			String body = WhatAResultChangeSays.changed(A_RUN, ANOTHER_RUN, in, Gender.MAN).body();

			assertThat(body.indexOf("Dugi maraton"))
					.as("the old run is missing in %s, or it comes after the new one", in)
					.isGreaterThanOrEqualTo(0)
					.isLessThan(body.indexOf("Kratka trka"));
		}
	}

	/**
	 * ONE RUN IN WORDS, WITH EVERY FIGURE IN THE SHAPE A PERSON READS IT.
	 *
	 * <p>The comma is Serbian's decimal mark and is SET rather than asked of a locale, so this
	 * is what says the machine's locale data cannot change what a member reads. The length is
	 * shown at two decimals although it is stored at four - the owner's own split of
	 * 19.09.2026, „prikazuje zaokruzeno na dve ili manje decimala" - so 42,2035 reads 42,20.
	 */
	@Test
	void oneRunIsWrittenOutTheWayAPersonReadsIt() {
		assertThat(WhatAResultChangeSays.inWords(A_RUN))
				.isEqualTo("Dugi maraton, 05.05.2027, 42,20 km, uspon 350 m, spust 410 m,"
						+ " vreme 3:20:00, 123,45 bodova");

		/* The second run is what says the first is not simply being echoed: a shorter time, a
		   length that rounds UP rather than down, and a minute and a second that both need
		   padding. */
		assertThat(WhatAResultChangeSays.inWords(ANOTHER_RUN))
				.isEqualTo("Kratka trka, 09.11.2026, 9,50 km, uspon 12 m, spust 7 m,"
						+ " vreme 0:44:05, 8,10 bodova");
	}

	/**
	 * THE NOUN AGREES WITH THE TWO DECIMALS (owner, 27.12.2026: „Mislim da treba da piše 2.23 boda. Obrati pažnju na
	 * gramatiku."), over the thirteen numbers the proofreader judged. The table is the screen's own file, so the letter
	 * and the page cannot be held to two.
	 */
	@Test
	void theNounBesideThePointsAgreesWithTheirTwoDecimals() throws IOException {
		JsonNode cases = new ObjectMapper().readTree(Files.readString(
				Path.of("..", "frontend", "src", "i18n", "pointsForms.cases.json"), StandardCharsets.UTF_8));

		assertThat(cases).hasSize(13);
		cases.forEach(one -> {
			Run run = new Run("Dugi maraton", LocalDate.of(2027, 5, 5), BigDecimal.TEN, 0, 0, 3600,
					one.get("points").decimalValue());

			assertThat(WhatAResultChangeSays.inWords(run)).endsWith(
					" vreme 1:00:00, " + one.get("written").asString() + " " + one.get("bod").asString());
			assertThat(WhatAResultChangeSays.inWords(run, MailLanguage.ENGLISH))
					.endsWith(one.get("written").asString().replace(',', '.') + " points");
		});
	}

	/** The noun agrees with the figure that is written, not with the number before it was rounded. */
	@Test
	void theNounReadsTheFigureAsItIsWritten() {
		Run run = new Run("Dugi maraton", LocalDate.of(2027, 5, 5), BigDecimal.TEN, 0, 0, 3600,
				new BigDecimal("2.205"));

		assertThat(WhatAResultChangeSays.inWords(run)).endsWith(", 2,21 bod");
	}

	/** „6:00:00" and „0:01:01": the hours are however many there are and the rest is padded,
	 *  because a race of a hundred and twelve hours is a real thing in this league while
	 *  {@code 3:2:5} is not a time anybody writes. */
	/**
	 * AND IN ENGLISH, THE SAME FIGURES IN ENGLISH WORDS, with the decimal point the English page
	 * writes and the day in words.
	 *
	 * <p>Asked of the whole line, because a line that kept the Serbian comma or the Serbian
	 * „uspon" would still contain every figure.
	 */
	@Test
	void oneRunIsWrittenOutTheWayAnEnglishReaderReadsIt() {
		assertThat(WhatAResultChangeSays.inWords(A_RUN, MailLanguage.ENGLISH))
				.isEqualTo("Dugi maraton, 5 May 2027, 42.20 km, ascent 350 m, descent 410 m,"
						+ " time 3:20:00, 123.45 points");
		assertThat(WhatAResultChangeSays.inWords(ANOTHER_RUN, MailLanguage.ENGLISH))
				.isEqualTo("Kratka trka, 9 November 2026, 9.50 km, ascent 12 m, descent 7 m,"
						+ " time 0:44:05, 8.10 points");
		assertThat(WhatAResultChangeSays.inWords(A_RUN, MailLanguage.SERBIAN))
				.isEqualTo(WhatAResultChangeSays.inWords(A_RUN));
	}

	/**
	 * EVERY OCCASION IN ENGLISH IS ENGLISH, carries the run in English words, and is signed the way
	 * the owner chose (10.10.2026, Q5: „potpis „Balkanska trkačka liga", u prozi BTL").
	 */
	@Test
	void everyOccasionInEnglishIsEnglishAndSignedAsTheOwnerChose() {
		for (Said said : everyOneOfThem(MailLanguage.ENGLISH)) {
			assertThat(said.body())
					/* The run of a scored race, or of an unscored one (AN_UNSCORED_RUN), in English words. */
					.containsAnyOf("ascent 350 m", "ascent 0 m")
					.endsWith("Balkanska trkačka liga")
					.doesNotContain("uspon")
					.doesNotContain("Sačuvajte");
		}

		for (Said said : everyOneOfThem(MailLanguage.SERBIAN)) {
			assertThat(said.body()).containsAnyOf("uspon 350 m", "uspon 0 m").doesNotContain("ascent");
		}
	}

	@Test
	void theClockPadsWhatReadsWrongUnpaddedAndNothingElse() {
		assertThat(WhatAResultChangeSays.asAClock(21600)).isEqualTo("6:00:00");
		assertThat(WhatAResultChangeSays.asAClock(61)).isEqualTo("0:01:01");
		assertThat(WhatAResultChangeSays.asAClock(403200)).isEqualTo("112:00:00");
	}

	/** „05.05.2027", „01.02.2027" and „19.11.2026": the day and the month are padded and nothing
	 *  else is, so the notice about a closed category, which writes the day of a run through this
	 *  method, and the letter about the same approval cannot spell it two ways. */
	@Test
	void aDayIsWrittenWithItsDayAndItsMonthPadded() {
		assertThat(WhatAResultChangeSays.asADay(LocalDate.of(2027, 5, 5))).isEqualTo("05.05.2027");
		assertThat(WhatAResultChangeSays.asADay(LocalDate.of(2027, 2, 1))).isEqualTo("01.02.2027");
		assertThat(WhatAResultChangeSays.asADay(LocalDate.of(2026, 11, 19))).isEqualTo("19.11.2026");
	}

	/** A run that is not there at all is refused here rather than rendered as „null". */
	@Test
	void nothingIsWrittenAboutARunThatIsNotThere() {
		assertThatThrownBy(() -> WhatAResultChangeSays.entered(null, MailLanguage.SERBIAN, Gender.MAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.changed(null, A_RUN, MailLanguage.SERBIAN, Gender.MAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.changed(A_RUN, null, MailLanguage.SERBIAN, Gender.MAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.deleted(null, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.approved(null, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.approved(A_RUN, null))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.enteredBeforeTheLeague(null, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.enteredInAFrozenSeason(null, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.approvedInAFrozenSeason(null, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.changedByTheLeague(null, A_RUN, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.changedByTheLeague(A_RUN, null, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.inWords(A_RUN, null))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> new Run(null, LocalDate.now(), BigDecimal.ONE, 0, 0, 1,
				BigDecimal.ONE)).isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> new Run("Trka", null, BigDecimal.ONE, 0, 0, 1, BigDecimal.ONE))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> new Run("Trka", LocalDate.now(), null, 0, 0, 1, BigDecimal.ONE))
				.isInstanceOf(NullPointerException.class);
		/* NO POINTS IS NOT „NOT THERE": it is a run of an unscored race (Run#points), told below. */
	}

	/**
	 * A RUN OF AN UNSCORED RACE IS WRITTEN WITHOUT POINTS IN BOTH LANGUAGES, AND THE TWO MESSAGES ABOUT SENDING
	 * IT IN AND ASKING TO CHANGE IT ARE THEIR OWN: no sentence about points being final, and the change shows
	 * on his profile (PDL, 15.11.2026, the owner's words on the questions of steps 2b and 3). The run in the
	 * line ends with its time; everything before it is what a scored run says.
	 */
	@Test
	void aRunOfAnUnscoredRaceNamesNoPointsAndHasItsOwnTwoMessages() {
		assertThat(WhatAResultChangeSays.inWords(AN_UNSCORED_RUN, MailLanguage.SERBIAN))
				.isEqualTo("Plivanje, 06.05.2027, 3,00 km, uspon 0 m, spust 0 m, vreme 1:00:00");
		assertThat(WhatAResultChangeSays.inWords(AN_UNSCORED_RUN, MailLanguage.ENGLISH))
				.endsWith("time 1:00:00").doesNotContain("points");

		Said entered = WhatAResultChangeSays.entered(AN_UNSCORED_RUN, MailLanguage.SERBIAN, Gender.MAN);

		assertThat(entered.subject()).isEqualTo("Primili smo tvoj rezultat");
		assertThat(entered.body()).isEqualTo(String.join("\n", "Primili smo rezultat koji si poslao:", "",
				"Plivanje, 06.05.2027, 3,00 km, uspon 0 m, spust 0 m, vreme 1:00:00", "", "Balkanska trkačka liga"));
		assertThat(WhatAResultChangeSays.changed(AN_UNSCORED_RUN, ANOTHER_UNSCORED_RUN, MailLanguage.SERBIAN, Gender.MAN).body())
				.contains("Izmena se vidi na tvom profilu kad bude potvrđena.").doesNotContain("poretku")
				.doesNotContain("bod");
		assertThat(WhatAResultChangeSays.changed(AN_UNSCORED_RUN, ANOTHER_UNSCORED_RUN, MailLanguage.ENGLISH, Gender.MAN).body())
				.contains("The change shows on your profile once it is confirmed.").doesNotContain("standings")
				.doesNotContain("points");
		assertThat(WhatAResultChangeSays.approved(AN_UNSCORED_RUN, MailLanguage.SERBIAN).body()).doesNotContain("bod");
		assertThat(WhatAResultChangeSays.entered(A_RUN, MailLanguage.SERBIAN, Gender.MAN).body())
				.as("a scored run lost the sentence about its points")
				.contains("Bodovi su konačni kad rezultat bude potvrđen.").contains("123,45 bodova");
	}

	/** All three, built through the three methods a caller really uses rather than through
	 *  the enum, so a method that reached for the wrong occasion is visible here too. */
	private static Said[] everyOneOfThem() {
		return Stream.of(MailLanguage.values()).flatMap(in -> Stream.of(everyOneOfThem(in)))
				.toArray(Said[]::new);
	}

	private static Said[] everyOneOfThem(MailLanguage in) {
		return new Said[] {
				WhatAResultChangeSays.entered(A_RUN, in, Gender.MAN),
				WhatAResultChangeSays.entered(AN_UNSCORED_RUN, in, Gender.MAN),
				WhatAResultChangeSays.changed(A_RUN, ANOTHER_RUN, in, Gender.MAN),
				WhatAResultChangeSays.changed(AN_UNSCORED_RUN, ANOTHER_UNSCORED_RUN, in, Gender.MAN),
				WhatAResultChangeSays.deleted(A_RUN, in),
				WhatAResultChangeSays.approved(A_RUN, in),
				WhatAResultChangeSays.enteredBeforeTheLeague(A_RUN, in),
				WhatAResultChangeSays.changedByTheLeague(A_RUN, ANOTHER_RUN, in),
				WhatAResultChangeSays.enteredInAFrozenSeason(A_RUN, in),
				WhatAResultChangeSays.approvedInAFrozenSeason(A_RUN, in)};
	}

	/**
	 * THE SEX OF WHO READS DECIDES THE PARTICIPLE (owner, 21.11.2026: „po polu primaoca").
	 *
	 * <p>The feminine words are a dictionary of their own, so that the floor over the masculine one,
	 * which demands exactly the keys of {@link Told}, stays what it was. THIS is the floor over the
	 * feminine one: every key it holds is a key of the masculine one, with the same holes and other
	 * words, and the four occasions that carry a participle are the ones it holds.
	 */
	@Test
	void theWordsAWomanReadsAreFourOfTheMasculineKeysWithTheSameHolesAndOtherWords() {
		ResourceBundle man = words();
		ResourceBundle woman = WhatAResultChangeSays.wordsForAWoman(MailLanguage.SERBIAN);

		assertThat(woman.keySet()).containsExactlyInAnyOrder("resultEntered.body", "resultEnteredUnscored.body",
				"resultChanged.body", "resultChangedUnscored.body");

		for (String key : woman.keySet()) {
			assertThat(man.containsKey(key)).as(key).isTrue();
			assertThat(woman.getString(key)).as(key).isNotEqualTo(man.getString(key));
			assertThat(new MessageFormat(woman.getString(key), Locale.ROOT).getFormatsByArgumentIndex().length)
					.as("holes of %s", key)
					.isEqualTo(new MessageFormat(man.getString(key), Locale.ROOT).getFormatsByArgumentIndex().length);
		}

		assertThat(WhatAResultChangeSays.wordsForAWoman(MailLanguage.ENGLISH)).isNull();
	}

	/**
	 * THE READER'S SEX, AND NOBODY ELSE'S, PICKS THE WORDS: the same run, the same language, and a
	 * woman reads „poslala" where a man reads „poslao". The two are asked of every occasion that has
	 * words for a woman, so a method that forgot to pass the reader on (and wrote everybody in the
	 * masculine) fails on the woman, and one that always wrote the feminine fails on the man.
	 */
	@Test
	void aWomanReadsTheFeminineAndAManTheMasculineAndEnglishCaresForNeither() {
		assertThat(WhatAResultChangeSays.entered(A_RUN, MailLanguage.SERBIAN, Gender.WOMAN).body())
				.contains("koji si poslala:").doesNotContain("poslao");
		assertThat(WhatAResultChangeSays.entered(A_RUN, MailLanguage.SERBIAN, Gender.MAN).body())
				.contains("koji si poslao:").doesNotContain("poslala");
		assertThat(WhatAResultChangeSays.entered(AN_UNSCORED_RUN, MailLanguage.SERBIAN, Gender.WOMAN).body())
				.contains("koji si poslala:");
		assertThat(WhatAResultChangeSays.changed(A_RUN, ANOTHER_RUN, MailLanguage.SERBIAN, Gender.WOMAN).body())
				.startsWith("Zatražila si izmenu svog rezultata.").contains("u poretku");
		assertThat(WhatAResultChangeSays.changed(A_RUN, ANOTHER_RUN, MailLanguage.SERBIAN, Gender.MAN).body())
				.startsWith("Zatražio si izmenu svog rezultata.");
		assertThat(WhatAResultChangeSays.changed(AN_UNSCORED_RUN, ANOTHER_UNSCORED_RUN, MailLanguage.SERBIAN,
				Gender.WOMAN).body()).startsWith("Zatražila si").contains("na tvom profilu");

		assertThat(WhatAResultChangeSays.entered(A_RUN, MailLanguage.ENGLISH, Gender.WOMAN))
				.isEqualTo(WhatAResultChangeSays.entered(A_RUN, MailLanguage.ENGLISH, Gender.MAN));
	}

	@Test
	void anOccasionWithWordsForAWomanIsNotAskedForWithoutAReaderAndOneWithoutIsNot() {
		assertThatThrownBy(() -> WhatAResultChangeSays.said(Told.A_RESULT_WAS_ENTERED, MailLanguage.SERBIAN, "x"))
				.isInstanceOf(IllegalStateException.class).hasMessageContaining("resultEntered");
		assertThatThrownBy(() -> WhatAResultChangeSays.entered(A_RUN, MailLanguage.SERBIAN, null))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatAResultChangeSays.changed(A_RUN, ANOTHER_RUN, MailLanguage.SERBIAN, null))
				.isInstanceOf(NullPointerException.class);
		assertThat(WhatAResultChangeSays.said(Told.A_RESULT_WAS_DELETED, MailLanguage.SERBIAN, "x").subject())
				.isEqualTo("Tvoj rezultat je obrisan");
	}

	@Test
	void theColumnNamesTheReadersSexAndNothingElseDoes() {
		assertThat(Gender.ofTheColumn("M")).isEqualTo(Gender.MAN);
		assertThat(Gender.ofTheColumn("F")).isEqualTo(Gender.WOMAN);
		assertThat(Gender.MAN.letter()).isEqualTo("M");
		assertThat(Gender.WOMAN.letter()).isEqualTo("F");
		assertThatThrownBy(() -> Gender.ofTheColumn("X")).isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> Gender.ofTheColumn(null)).isInstanceOf(NullPointerException.class);
	}
}
