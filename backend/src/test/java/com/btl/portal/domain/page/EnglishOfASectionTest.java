package com.btl.portal.domain.page;

import com.btl.portal.domain.page.EnglishOfASection.Proposal;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.function.UnaryOperator;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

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

	private static EnglishOfASection asked(String sr) {
		return EnglishOfASection.of(section("Cene", sr, "Prices", EN, false), STOOD);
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

				assertTimeoutPreemptively(Duration.ofSeconds(1), () -> {
					EnglishOfASection kept = EnglishOfASection.of(all, all);
					EnglishOfASection sent = EnglishOfASection.of(all, null);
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
		EnglishOfASection asked = EnglishOfASection.of(section("", "| Dan | Sat |", "", "", false), null);

		assertThat(asked.texts()).containsExactly("Dan", "Sat");
		assertThat(asked.with(List.of("Day", "Hour"))).isPresent();
		assertThat(asked.with(List.of("", "Hour"))).isEmpty();
		assertThat(asked.with(List.of("Day", ""))).isEmpty();
	}

	@Test
	void onlyTheLinesThatChangedAreSentAndTheOthersKeepTheirEnglish() {
		EnglishOfASection asked = asked(SR.replace("druga stavka", "nova stavka").replace("Odrasli | 42", "Odrasli | 43"));

		assertThat(asked.texts()).containsExactly("nova stavka", "Odrasli");
		assertThat(translated(asked)).isEqualTo(new Proposal(new Words("Prices",
				EN.replace("item two", "EN: nova stavka").replace("Adults | 42", "EN: Odrasli | 43")), false, List.of(4, 8)));
	}

	@Test
	void whereNothingChangedNothingIsSentAndTheEnglishStands() {
		assertThat(asked(SR).texts()).isEmpty();
		assertThat(asked(SR).with(List.of())).contains(new Proposal(new Words("Prices", EN), false, List.of()));
	}

	/** A line added in the middle moves the ones behind it, and each keeps its own English and not the one of its place. */
	@Test
	void aLineThatStandsElsewhereNowTakesItsEnglishWithIt() {
		EnglishOfASection asked = asked("Nova reč.\n" + SR.replace("- prva stavka\n", ""));

		assertThat(asked.texts()).containsExactly("Nova reč.");
		assertThat(translated(asked).en().body()).isEqualTo("EN: Nova reč.\n" + EN.replace("- item one\n", ""));
	}

	/** Two lines that say the same in Serbian were translated in two ways, each in its place; a third is a new one. */
	@Test
	void aLineRepeatedTakesTheEnglishOfEachOfThemInTurn() {
		Section stood = section("", "Da\nDa\nNe", "", "Yes\nIndeed\nNo", true);
		EnglishOfASection asked = EnglishOfASection.of(section("", "Da\nDa\nDa\nNe", "", "", false), stood);

		assertThat(asked.texts()).containsExactly("Da");
		assertThat(translated(asked).en().body()).isEqualTo("Yes\nIndeed\nEN: Da\nNo");
	}

	@Test
	void theEnglishTheWriterRewroteBesideALineHeLeftAloneIsHis() {
		String his = EN.replace("Opening word.", "A word of welcome.").replace("Closing word.", "- an item now");
		EnglishOfASection asked = EnglishOfASection.of(
				section("Cene", SR.replace("druga stavka", "nova stavka"), "The fees", his, false), STOOD);

		assertThat(translated(asked)).isEqualTo(new Proposal(new Words("The fees", EN.replace("Opening word.", "A word of welcome.")
				.replace("item two", "EN: nova stavka")), false, List.of(4)));
	}

	/** Each of the three texts one line longer in turn: what stands at a place is not what stood there. */
	@ParameterizedTest
	@CsvSource({"Prva|Druga|Treća, One|Two|Other|More", "Prva|Nova|Druga, One|Mine|Other", "Prva|Druga, One|Mine"})
	void whatTheWriterWroteIsReadOnlyWhereTheLinesStillStandSideBySide(String sr, String en) {
		Section stood = section("", "Prva\nDruga\nTreća", "", "One\nTwo\nThree", true);
		EnglishOfASection asked = EnglishOfASection.of(
				section("", sr.replace('|', '\n'), "", en.replace('|', '\n'), false), stood);

		assertThat(translated(asked).en().body()).isEqualTo(sr.replace('|', '\n').replace("Prva", "One").replace("Druga", "Two")
				.replace("Treća", "Three").replace("Nova", "EN: Nova"));
	}

	@Test
	void anEnglishNobodyKnowsToFollowTheSerbianIsNotKept() {
		Section unread = new Section("cene", null, STOOD.sr(), STOOD.en(), false, "machine");
		Section shorter = section("Cene", SR, "Prices", EN.replace("- item two\n", ""), true);
		Section otherwise = section("Cene", SR, "Prices", EN.replace("- item two", "item two"), true);
		Section now = section("Cene", SR, "Prices", EN, false);

		assertThat(EnglishOfASection.of(now, null).texts()).hasSize(8).startsWith("Cene", "Uvodna reč.");
		assertThat(EnglishOfASection.of(now, unread).texts()).hasSize(8);
		assertThat(EnglishOfASection.of(now, shorter).texts()).hasSize(7).doesNotContain("Cene");
		assertThat(EnglishOfASection.of(now, otherwise).texts()).hasSize(7);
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

		assertThat(translated(EnglishOfASection.of(section("", lines(now), "", lines(english), false), stood)).en().body())
				.isEqualTo(lines(then));
		assertThat(translated(EnglishOfASection.of(section("", lines(now), "", his, false), stood)).en().body())
				.as("as the writer has it now").isEqualTo(lines(then).replace("These terms", "The terms"));
		assertThat(translated(EnglishOfASection.of(section("", lines(now), "", "", false), stood)).en().body())
				.as("and where he emptied the English").isEqualTo(lines(then));
		assertThat(translated(EnglishOfASection.of(section("", lines(was), "", lines(english).replace("Two", "Mine"), false), stood))
				.en().body()).as("and the line he rewrote is still his").isEqualTo(lines(english).replace("Two", "Mine"));
	}

	@Test
	void theLineThatStandsAloneStaysWhereAllOfTheOthersAreTranslated() {
		Section unread = section("", lines("Prva||---"), "", lines("One||*||---"), false);

		assertThat(translated(EnglishOfASection.of(unread, unread)).en().body()).isEqualTo(lines("EN: Prva||*||---"));
	}

	/** Where the Serbian says it too, as the rulebook does, it is a line like the others. */
	@Test
	void theLineThatBothSayIsNotAlone() {
		Section stood = section("", lines("Prva||Srpski je izvornik.||---"), "", lines("One||*||---"), true);
		EnglishOfASection asked = EnglishOfASection.of(
				section("", lines("Prva||Izvornik je na srpskom.||---"), "", lines("One||*||---"), false), stood);

		assertThat(translated(asked).en().body()).isEqualTo(lines("One||EN: Izvornik je na srpskom.||---"));
	}

	private static String lines(String said) {
		return said.replace('|', '\n').replace("*", THE_ORIGINAL);
	}

	@Test
	void theHeadingIsSentWhereItChangedOrWasNeverTranslated() {
		EnglishOfASection asked = EnglishOfASection.of(section("Cenovnik", SR, "Prices", EN, false), STOOD);
		assertThat(asked.texts()).containsExactly("Cenovnik");
		assertThat(translated(asked)).isEqualTo(new Proposal(new Words("EN: Cenovnik", EN), true, List.of()));

		assertThat(EnglishOfASection.of(section("Cene", SR, "", EN, false), section("Cene", SR, " ", EN, true)).texts())
				.containsExactly("Cene");
		assertThat(translated(EnglishOfASection.of(section("Cene", SR, "", EN, false), STOOD)).en().heading()).isEqualTo("Prices");
	}

	/** The whole of a section, and every mark of it stays where it stood though the service was sent words alone. */
	@Test
	void theMarksAreNotSentAndStandWhereTheyStood() {
		String all = "## Naslov  \n  1. prva\n* druga\n|Reč| 12 |  Još reči |\n| - | --- |\n---\n[[gallery]]\n42.\n#bez razmaka\n2027. godina";
		EnglishOfASection asked = EnglishOfASection.of(section("7", all, "", "", false), null);

		assertThat(asked.texts()).containsExactly("Naslov", "prva", "druga", "Reč", "Još reči", "#bez razmaka", "godina");
		assertThat(translated(asked)).isEqualTo(new Proposal(new Words("7",
				"## EN: Naslov\n  1. EN: prva\n* EN: druga\n|EN: Reč| 12 |  EN: Još reči |\n| - | --- |\n---\n[[gallery]]\n42.\n"
						+ "EN: #bez razmaka\n2027. EN: godina"), false, List.of(1, 2, 3, 4, 9, 10)));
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
		assertThat(answered(EnglishOfASection.of(section("Nov naslov", SR, "", EN, false), STOOD), text -> "one\ntwo")).isEmpty();
	}
}
