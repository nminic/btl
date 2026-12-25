package com.btl.portal.domain.page;

import com.btl.portal.domain.page.EnglishOfASection.Proposal;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.UnaryOperator;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Which lines of a section go to a translator, and what is made of its answer.
 *
 * <p>The English of a line never says what a translation of it would („EN: …”), so a line that was kept and one that was
 * translated cannot pass for each other; the line a case is about is never the first.
 */
class EnglishOfASectionTest {

	private static final String SR = """
			Uvodna reč.

			- prva stavka
			- druga stavka

			| Kategorija | Cena |
			|---|---|
			| Odrasli | 42 |

			[[gallery]]

			Završna reč.""";

	private static final String EN = """
			Opening word.

			- item one
			- item two

			| Category | Price |
			|---|---|
			| Adults | 42 |

			[[gallery]]

			Closing word.""";

	private static final Section STOOD = section("Cene", SR, "Prices", EN, true);

	private static Section section(String heading, String sr, String english, String en, boolean reviewed) {
		return new Section("cene", null, new Words(heading, sr), new Words(english, en), reviewed, "person");
	}

	/** What is asked of a draft that began from this version, or from one without the section, after these saves of it. */
	private static EnglishOfASection asked(Section stood, Section... saves) {
		PageText published = new PageText(NO_TITLE, stood == null ? List.of() : List.of(stood));
		PageDraft draft = PageDraft.begun(published);

		for (Section save : saves) {
			draft = draft.saved(Says.said(new PageText(NO_TITLE, List.of(save))), published);
		}

		return draft.englishOf("cene", published);
	}

	private static final PageText.Pair NO_TITLE = new PageText.Pair("", "");

	/** A reference to another box goes out as it stands and has to come back, wherever in the sentence. */
	@ParameterizedTest
	@CsvSource(delimiter = ';', value = {
			"Under Article [[#clan-58]] and section [[#s14]].; true",
			"Under section [[#s14]] and Article [[#clan-58]].; true",
			"Under Article 58 and section [[#s14]].; false",
			"Under Article [[#clan-5]] and section [[#s14]].; false",
			"Under Article [[#clan-58]], [[#clan-58]] and section [[#s14]].; false" })
	void aTranslationThatLostAReferenceIsNotAProposal(String answered, boolean used) {
		EnglishOfASection asked = asked(null, section("Cene", "Po članu [[#clan-58]] i sekciji [[#s14]].", "", "", false));

		assertThat(asked.texts()).containsExactly("Cene", "Po članu [[#clan-58]] i sekciji [[#s14]].");
		assertThat(asked.with(List.of("Prices", answered)).isPresent()).isEqualTo(used);
	}

	/** What a proposal says it changes, the heading first and what it leaves out last. */
	private static List<String> named(Proposal proposal) {
		List<String> named = new ArrayList<>();

		if (proposal.headingChanged() != null) {
			named.add("heading " + proposal.headingChanged().from() + " " + proposal.headingChanged().was());
		}

		proposal.changed().forEach(one -> named.add(one.line() + " " + one.from() + " " + one.was()));
		proposal.dropped().forEach(one -> named.add("dropped " + one));

		return named;
	}

	private static void isProposed(Proposal proposal, String heading, String body, boolean byAMachine, String... named) {
		assertThat(proposal.en()).isEqualTo(new Words(heading, body));
		assertThat(proposal.byAMachine()).isEqualTo(byAMachine);
		assertThat(named(proposal)).containsExactly(named);
	}

	private static EnglishOfASection asked(String sr) {
		return asked(STOOD, section("Cene", sr, "Prices", EN, false));
	}

	private static Optional<Proposal> answered(EnglishOfASection asked, UnaryOperator<String> translating) {
		return asked.with(asked.texts().stream().map(translating).toList());
	}

	private static Proposal translated(EnglishOfASection asked) {
		return answered(asked, text -> "EN: " + text).orElseThrow();
	}

	private static final int A_SECTION_AT_MOST = 20_000;

	/** What a pattern, a walk or a comparison begins at, begins again at, or looks far ahead from. */
	private static final List<String> BEGINNINGS = List.of("a", "in the Serbian language", "in the Serbian language ",
			"in the Serbian language\n", "in the Serbian language\n\n", " ", "\u00a0", "`", "``a", "\\", "*", "**", "_", "|", "|a",
			"| ", "[", "]", "[]", "[a](", "[a](/", "[a](https://a.", "[a](mailto:a@a.", "[a](/a)", "](", "](a", "(", ")", "#",
			"## ", "-", "- ", "1. ", "\n", "\n\n", "a\n", "a\n\n", "---\n", "@", "a@", "a@a.", "www.", "https://", "mailto:", "!",
			"https://a!", ".", "a.", "1", "č");

	private static final List<String> ENDS = List.of("", "a", "!a", ")", "]", "|", "`", "\n\n", "\n\nin the Serbian language");

	/**
	 * THE LONGEST SECTION THERE MAY BE IS READ UNDER A SECOND, WHATEVER STANDS IN IT (security review of PR 982, S1, where
	 * one of twenty thousand letters would have taken minutes): in Serbian and in English, in the draft and in the version
	 * it began from, sent whole or kept whole, and the answer to it, which is the text come back or twice as much.
	 */
	@Test
	void theLongestSectionIsReadUnderASecondWhateverStandsInIt() {
		for (String beginning : BEGINNINGS) {
			for (String end : ENDS) {
				String text = beginning.repeat((A_SECTION_AT_MOST - end.length()) / beginning.length()) + end;
				Section all = section("Naslov", text, "Heading", text, true);

				UnderASecond.is(() -> {
					EnglishOfASection kept = asked(all, all);
					EnglishOfASection sent = asked(null, all);
					kept.with(kept.texts());
					sent.with(sent.texts());
					sent.with(sent.texts().stream().map(one -> one + one).toList());
				}, () -> "a section of \"" + beginning.strip() + "\" that ends in \"" + end.strip() + "\"");
			}
		}
	}

	/** Four times and two hundred characters over; a translation is about as long as what it translates. */
	@Test
	void aTranslationManyTimesLongerThanItsOriginalIsNotOne() {
		EnglishOfASection asked = asked(SR.replace("druga stavka", "deset slova"));

		assertThat(asked.texts()).containsExactly("deset slova");
		assertThat(asked.with(List.of("x".repeat(244)))).isPresent();
		assertThat(asked.with(List.of("x".repeat(245)))).isEmpty();
	}

	/** A row has several, and one that is wrong is not made right by the next. */
	@Test
	void oneWrongCellOfARowIsEnough() {
		EnglishOfASection asked = asked(null, section("", "| Dan | Sat |", "", "", false));

		assertThat(asked.texts()).containsExactly("Dan", "Sat");
		assertThat(asked.with(List.of("Day", "Hour"))).isPresent();
		assertThat(asked.with(List.of("", "Hour"))).isEmpty();
		assertThat(asked.with(List.of("Day", ""))).isEmpty();
	}

	@Test
	void onlyTheLinesThatChangedAreSentAndTheOthersKeepTheirEnglish() {
		EnglishOfASection asked = asked(SR.replace("druga stavka", "nova stavka").replace("Odrasli | 42", "Odrasli | 43"));

		assertThat(asked.texts()).containsExactly("nova stavka", "Odrasli");
		isProposed(translated(asked), "Prices", EN.replace("item two", "EN: nova stavka").replace("Adults | 42", "EN: Odrasli | 43"),
				true, "4 translated - item two", "8 translated | Adults | 42 |");
	}

	@Test
	void whereNothingChangedNothingIsSentAndTheEnglishStands() {
		assertThat(asked(SR).texts()).isEmpty();
		isProposed(asked(SR).with(List.of()).orElseThrow(), "Prices", EN, false);
	}

	/** A line added in the middle moves the ones behind it, and each keeps its own English and not the one of its place. */
	@Test
	void aLineThatStandsElsewhereNowTakesItsEnglishWithIt() {
		EnglishOfASection asked = asked("Nova reč.\n" + SR.replace("- prva stavka\n", ""));

		assertThat(asked.texts()).containsExactly("Nova reč.");
		assertThat(translated(asked).en().body()).isEqualTo("EN: Nova reč.\n" + EN.replace("- item one\n", ""));
	}

	/** Of two lines that say the same one was cut and the other moved: one of the two English ones goes with it, once. */
	@Test
	void ofTwoLinesThatSayTheSameOneMovesAndTheOtherIsLeftOut() {
		Section stood = section("", "Da\nDa\nNe\nMožda", "", "Yes\nIndeed\nNo\nMaybe", true);
		EnglishOfASection asked = asked(stood, section("", "Ne\nMožda\nDa", "", "Yes\nIndeed\nNo\nMaybe", false));

		assertThat(asked.texts()).isEmpty();
		isProposed(asked.with(List.of()).orElseThrow(), "", "No\nMaybe\nYes", false, "dropped Indeed");
	}

	/** An item that became a paragraph is another line and not that one rewritten: its English is left out and not replaced. */
	@Test
	void aLineOfAnotherKindInItsPlaceDoesNotReplaceIt() {
		EnglishOfASection asked = asked(SR.replace("- druga stavka", "Ovde je sada pasus."));

		assertThat(asked.texts()).containsExactly("Ovde je sada pasus.");
		isProposed(translated(asked), "Prices", EN.replace("- item two", "EN: Ovde je sada pasus."), true, "4 translated null", "dropped - item two");
	}

	/** Two lines that say the same in Serbian were translated in two ways, each in its place; a third is what is known
	 *  to say it, and is not sent. */
	@Test
	void aLineRepeatedTakesTheEnglishOfEachOfThemInTurn() {
		Section stood = section("", "Da\nDa\nNe", "", "Yes\nIndeed\nNo", true);
		EnglishOfASection asked = asked(stood, section("", "Da\nDa\nDa\nNe", "", "", false));

		isProposed(asked.with(asked.texts()).orElseThrow(), "", "Yes\nIndeed\nYes\nNo", false, "1 version null", "2 version null",
				"3 version null", "4 version null");
	}

	@Test
	void theEnglishTheWriterRewroteBesideALineHeLeftAloneIsHis() {
		String his = EN.replace("Opening word.", "A word of welcome.").replace("Closing word.", "Goodbye then.");
		EnglishOfASection asked = asked(STOOD, section("Cene", SR.replace("druga stavka", "nova stavka"), "The fees", his, false));

		isProposed(translated(asked), "The fees", EN.replace("Opening word.", "A word of welcome.").replace("item two", "EN: nova stavka")
				.replace("Closing word.", "Goodbye then."), true, "4 translated - item two");
	}

	/** One longer, one more and one fewer than the version has: what a person typed is his however many lines there are
	 *  (review of PR 982, V1, where all of it was given back to the version). */
	@ParameterizedTest
	@CsvSource({"Prva|Druga|Treća, One|Two|Other|More", "Prva|Nova|Druga, One|Mine|Other", "Prva|Druga, One|Mine"})
	void whatTheWriterWroteIsHisHoweverManyLinesThereAre(String sr, String en) {
		Section stood = section("", "Prva\nDruga\nTreća", "", "One\nTwo\nThree", true);
		EnglishOfASection asked = asked(stood, section("", sr.replace('|', '\n'), "", en.replace('|', '\n'), false));

		assertThat(asked.texts()).isEmpty();
		isProposed(translated(asked), "", en.replace('|', '\n'), false);
	}

	/** Of a version published so, nothing is known; where the texts do not stand side by side, the lines that do not are
	 *  not; and what a person typed beside one another in one save he typed for one another. */
	@Test
	void anEnglishNobodyKnowsToFollowTheSerbianIsNotKept() {
		Section unread = new Section("cene", null, STOOD.sr(), STOOD.en(), false, "machine");
		Section shorter = section("Cene", SR, "Prices", EN.replace("- item two\n", ""), true);
		Section otherwise = section("Cene", SR, "Prices", EN.replace("- item two", "item two"), true);
		Section now = section("Cene", SR, "Prices", EN, false);

		assertThat(asked(null, section("Cene", SR, "", "", false)).texts()).hasSize(8).startsWith("Cene", "Uvodna reč.");
		assertThat(asked(null, now).texts()).isEmpty();
		assertThat(asked(unread, now).texts()).hasSize(8);
		isProposed(translated(asked(shorter, shorter)), "Prices", EN.replace("item two", "EN: druga stavka"), true, "4 translated null");
		assertThat(asked(otherwise, otherwise).texts()).containsExactly("druga stavka");
	}

	private static final String THE_ORIGINAL = "These terms are published in the Serbian language.";

	/** That the Serbian is the original is said in English alone, so nothing of the draft speaks for it. */
	@ParameterizedTest
	@CsvSource({"Prva||Druga||---||BTL, One||Two||*||---||BTL, Prva||Nova||Druga||---||BTL, One||EN: Nova||Two||*||---||BTL",
			"Prva||Druga, One||Two||*, Prva||Nova||Druga, One||EN: Nova||Two||*",
			"Prva||Druga||---||BTL, One||Two||*||---||BTL, Prva||Druga, One||Two||*"})
	void theLineThatStandsInTheEnglishAloneStaysAndTheOthersAreLaidBesideIt(String was, String english, String now, String then) {
		Section stood = section("", lines(was), "", lines(english), true);
		String his = lines(english).replace("These terms", "The terms");

		assertThat(translated(asked(stood, section("", lines(now), "", lines(english), false))).en().body())
				.isEqualTo(lines(then));
		assertThat(translated(asked(stood, section("", lines(now), "", his, false))).en().body())
				.as("as the writer has it now").isEqualTo(lines(then).replace("These terms", "The terms"));
		assertThat(translated(asked(stood, section("", lines(now), "", "", false))).en().body())
				.as("and where he emptied the English").isEqualTo(lines(then));
		assertThat(translated(asked(stood, section("", lines(was), "", lines(english).replace("Two", "Mine"), false)))
				.en().body()).as("and the line he rewrote is still his").isEqualTo(lines(english).replace("Two", "Mine"));
	}

	@Test
	void theLineThatStandsAloneStaysWhereAllOfTheOthersAreTranslated() {
		Section unread = section("", lines("Prva||---"), "", lines("One||*||---"), false);

		assertThat(translated(asked(unread, unread)).en().body()).isEqualTo(lines("EN: Prva||*||---"));
	}

	/** Where the Serbian says it too, as the rulebook does, it is a line like the others. */
	@Test
	void theLineThatBothSayIsNotAlone() {
		Section stood = section("", lines("Prva||Srpski je izvornik.||---"), "", lines("One||*||---"), true);
		EnglishOfASection asked = asked(stood, section("", lines("Prva||Izvornik je na srpskom.||---"), "", lines("One||*||---"), false));

		assertThat(translated(asked).en().body()).isEqualTo(lines("One||EN: Izvornik je na srpskom.||---"));
	}

	private static String lines(String said) {
		return said.replace('|', '\n').replace("*", THE_ORIGINAL);
	}

	@Test
	void theHeadingIsSentWhereItChangedOrWasNeverTranslated() {
		EnglishOfASection asked = asked(STOOD, section("Cenovnik", SR, "Prices", EN, false));
		assertThat(asked.texts()).containsExactly("Cenovnik");
		isProposed(translated(asked), "EN: Cenovnik", EN, true, "heading translated Prices");

		assertThat(asked(section("Cene", SR, " ", EN, true), section("Cene", SR, "", EN, false)).texts())
				.containsExactly("Cene");
		assertThat(translated(asked(STOOD, section("Cene", SR, "", EN, false))).en().heading()).isEqualTo("Prices");
	}

	/** The whole of a section, and every mark of it stays where it stood though the service was sent words alone. */
	@Test
	void theMarksAreNotSentAndStandWhereTheyStood() {
		String all = "## Naslov  \n  1. prva\n* druga\n|Reč| 12 |  Još reči |\n| - | --- |\n---\n[[gallery]]\n42.\n#bez razmaka\n2027. godina";
		EnglishOfASection asked = asked(null, section("7", all, "", "", false));

		assertThat(asked.texts()).containsExactly("Naslov", "prva", "druga", "Reč", "Još reči", "#bez razmaka", "godina");
		isProposed(translated(asked), "7",
				"## EN: Naslov\n  1. EN: prva\n* EN: druga\n|EN: Reč| 12 |  EN: Još reči |\n| - | --- |\n---\n[[gallery]]\n42.\n"
						+ "EN: #bez razmaka\n2027. EN: godina", true, "heading serbian null", "1 translated null", "2 translated null",
				"3 translated null", "4 translated null", "5 serbian null", "6 serbian null", "7 serbian null", "8 serbian null",
				"9 translated null", "10 translated null");
	}

	/** What a translation did to the marks inside the words, one at a time; the first line is the same without the fault. */
	@ParameterizedTest
	@CsvSource(delimiter = '#', quoteCharacter = '"', value = {
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # **Važno** # **Important** # true",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # **Važno** # **Važno # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # **Važno** # Važno # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # **Važno** # * *Važno* * # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # `10 km` # `6 miles` # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # `10 km` # 10 km # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # [cene](/cene) # [fees](/cene) # true",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # [cene](/cene) # [fees](/fees) # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # [cene](/cene) # [fees] (/cene) # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # [cene](/cene) # [](/cene) # false",
			"**Važno** je `10 km`, vidi [cene](/cene) i _ovo_ # _ovo_ # ovo # false",
			"Cena \\*bez\\* zvezdice i \\_crta # Cena # Fee # true",
			"Cena \\*bez\\* zvezdice i \\_crta # \\_crta # _crta # false",
			"Neparan ` znak # Neparan # Odd # true"})
	void aTranslationThatLostOrGainedAMarkIsRefused(String serbian, String from, String into, boolean taken) {
		EnglishOfASection asked = asked(SR.replace("druga stavka", serbian));

		assertThat(asked.texts()).containsExactly(serbian);
		assertThat(answered(asked, text -> text.replace(from, into)).isPresent()).isEqualTo(taken);
	}

	/** The words came back whole, and the line they stand in would be read as another kind, or as two. */
	@ParameterizedTest
	@CsvSource(delimiter = '#', value = {"druga stavka # nova stavka # one | two # true", "Odrasli # Stariji # one | two # false",
			"Završna reč. # Druga reč. # - a word # false", "Završna reč. # Druga reč. # 2027. was the year # false",
			"Završna reč. # Druga reč. # [[gallery]] # false", "Završna reč. # Druga reč. # '' # false",
			"Završna reč. # Druga reč. # '  ' # false", "Završna reč. # Druga reč. # ' Another word. ' # true"})
	void aTranslationThatWouldBeAnotherLineIsRefused(String was, String now, String into, boolean taken) {
		Optional<Proposal> proposal = answered(asked(SR.replace(was, now)), text -> into);

		assertThat(proposal.isPresent()).isEqualTo(taken);
		proposal.ifPresent(one -> assertThat(one.en().body()).contains(into.strip()));
	}

	@Test
	void aTranslationInTwoLinesIsRefusedInALineAndInAHeading() {
		assertThat(answered(asked(SR.replace("prva", "nova")), text -> "one\ntwo")).isEmpty();
		assertThat(answered(asked(STOOD, section("Nov naslov", SR, "", EN, false)), text -> "one\ntwo")).isEmpty();
	}
}
