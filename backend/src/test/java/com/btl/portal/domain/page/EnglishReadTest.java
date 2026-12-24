package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** WHAT THE WRITER SAYS OF AN ENGLISH, AND WHAT COMES OF IT ({@link EnglishRead}). */
class EnglishReadTest {

	/** The same examples the screen is asked about ({@code englishRead.test.ts}), so that the two do not come to differ. */
	private static final Path WHAT_THE_SCREEN_COUNTS_ON = Path.of("..", "frontend", "src", "test", "englishRead.json");

	private static Section section(Words sr, Words en, boolean reviewed, String origin) {
		return new Section("s1", null, sr, en, reviewed, origin);
	}

	private static Section section(String sr, String en) {
		return section(new Words("Naslov", sr), new Words("Heading", en), true, "person");
	}

	private static PageText page(Section... sections) {
		return new PageText(new Pair("", ""), List.of(sections));
	}

	private static Section saved(PageDraft draft) {
		return draft.text().sections().getFirst();
	}

	private static Words words(JsonNode of) {
		assertThat(of.size()).isEqualTo(2);

		return new Words(of.get(0).asString(), of.get(1).asString());
	}

	private static void isOf(JsonNode node, String... fields) {
		assertThat(node.propertyNames()).as("%s", node).containsExactlyInAnyOrder(fields);
	}

	@Test
	void everyExampleOfTheScreenIsAnsweredAsItCountsOn() throws IOException {
		JsonNode examples = new ObjectMapper().readTree(Files.readString(WHAT_THE_SCREEN_COUNTS_ON, StandardCharsets.UTF_8));
		Set<List<Object>> met = new HashSet<>();

		for (JsonNode example : examples) {
			isOf(example, "says", "version", "saves");
			JsonNode begins = example.path("version");
			PageText version = page();

			if (!begins.isNull()) {
				isOf(begins, "sr", "en", "reviewed");
				version = page(section(words(begins.path("sr")), words(begins.path("en")), begins.path("reviewed").booleanValue(), "person"));
			}

			PageDraft draft = PageDraft.begun(version);
			int at = 0;

			for (JsonNode save : example.path("saves")) {
				isOf(save, "over", "sr", "en", "by", "read", "then");
				isOf(save.path("then"), "reviewed", "by");
				String over = save.path("over").asString();
				assertThat(over).isIn("draft", "version");
				EnglishRead read = EnglishRead.named(save.path("read").asString()).orElseThrow();

				draft = ("version".equals(over) ? PageDraft.begun(version) : draft).saved(Says.of(read,
						page(section(words(save.path("sr")), words(save.path("en")), false, save.path("by").asString()))), version);

				assertThat(List.of(saved(draft).englishReviewed(), saved(draft).englishOrigin())).as("%s, save %d", example.path("says"), ++at)
						.isEqualTo(List.of(save.path("then").path("reviewed").booleanValue(), save.path("then").path("by").asString()));
				met.add(List.of(read, saved(draft).englishReviewed()));
			}

			assertThat(at).as("%s", example.path("says")).isPositive();
		}

		assertThat(examples.size()).isPositive();
		assertThat(met).as("each of the three with both answers").hasSize(6);
	}

	/**
	 * Each of the three, with either language changed or not, over a section that was not reviewed and over one that was;
	 * and the same sent once more, which only „Pregledano” makes anything else of. The words are none of the version's.
	 */
	@ParameterizedTest
	@CsvSource({
			"SAID,    false, false, true,  true,  true",
			"SAID,    true,  false, false, false, true",
			"SAID,    false, true,  true,  true,  true",
			"SAID,    true,  true,  true,  true,  true",
			"WRITTEN, false, false, false, true,  ",
			"WRITTEN, true,  false, false, false, ",
			"WRITTEN, false, true,  true,  true,  ",
			"WRITTEN, true,  true,  false, false, ",
			"NO,      false, false, false, true,  ",
			"NO,      true,  false, false, false, ",
			"NO,      false, true,  false, false, ",
			"NO,      true,  true,  false, false, ",
	})
	void whatHeSaysIsAnswerableToWhatTheSaveChanges(EnglishRead read, boolean anotherSerbian, boolean anotherEnglish, boolean whereItWasNot,
			boolean whereItWas, Boolean onceMore) {
		PageText version = page(section("Prvi.", "The first."));

		for (boolean stood : List.of(false, true)) {
			PageDraft before = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page(section("Drugi.", "The first."))), version)
					.saved(Says.of(stood ? EnglishRead.SAID : EnglishRead.NO, page(section("Drugi.", "The first."))), version);
			assertThat(saved(before).englishReviewed()).isEqualTo(stood);
			PageDraft.Sent sent = Says.of(read, page(section(anotherSerbian ? "Treći." : "Drugi.", anotherEnglish ? "The third." : "The first.")));
			boolean expected = stood ? whereItWas : whereItWasNot;

			PageDraft after = before.saved(sent, version);

			assertThat(saved(after).englishReviewed()).as("it was: %s", stood).isEqualTo(expected);
			assertThat(saved(after.saved(sent, version)).englishReviewed()).as("it was: %s, and once more", stood)
					.isEqualTo(onceMore == null ? expected : onceMore);
		}
	}

	/** An English a machine wrote, whatever is said short of „Pregledano”, over a mark that stood and over none. */
	@ParameterizedTest
	@CsvSource({"SAID, true, person", "WRITTEN, false, machine", "NO, false, machine"})
	void aMachinesEnglishIsReviewedByNothingButThatWord(EnglishRead read, boolean reviewed, String by) {
		PageText version = page(section("Prvi.\n\nDrugi.", "The first.\n\nThe second."));
		PageText proposed = page(section(new Words("Naslov", "Prvi.\n\nTreći."), new Words("Heading", "The first.\n\nThe third."), true, "machine"));

		for (EnglishRead before : List.of(EnglishRead.NO, EnglishRead.SAID)) {
			PageText behind = page(section("Prvi.\n\nTreći.", "The first.\n\nThe second."));
			PageDraft draft = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, behind), version).saved(Says.of(before, behind), version);
			PageDraft taken = draft.saved(Says.of(read, proposed), version);

			assertThat(saved(taken).englishReviewed()).as("after %s", before).isEqualTo(reviewed);
			assertThat(taken.beside().get("s1").body().lines().getLast().by()).as("after %s", before).isEqualTo(by);
		}
	}

	private static Section three(String second, String firstInEnglish, String secondInEnglish) {
		return section("Prvi red.\n\n" + second + "\n\nTreći red.", firstInEnglish + "\n\n" + secondInEnglish + "\n\nThe third line.");
	}

	/**
	 * The English and the Serbian of a paragraph change in one save, and which of the two was last the words do not say
	 * (review of PR 985, round 2, V2): the paragraph waits until somebody types in just that English, or reads the whole.
	 */
	@ParameterizedTest
	@CsvSource({"NO", "WRITTEN"})
	void anEnglishThatCameWithItsSerbianIsNotKnownToSayIt(EnglishRead read) {
		PageText version = page(three("Cena je 4.800.", "The first line.", "The price is 4,800."));
		PageDraft both = PageDraft.begun(version).saved(Says.of(read, page(three("Cena je 8.000.", "The first line.", "The price is now 4,800."))), version);
		assertThat(saved(both).englishReviewed()).isFalse();

		PageDraft another = both.saved(Says.of(EnglishRead.WRITTEN, page(three("Cena je 8.000.", "The very first line.", "The price is now 4,800."))), version);
		assertThat(saved(another).englishReviewed()).as("another paragraph put right says nothing of it").isFalse();

		PageDraft unsaid = another.saved(Says.of(EnglishRead.NO, page(three("Cena je 8.000.", "The very first line.", "The price is 8,000."))), version);
		assertThat(saved(unsaid).englishReviewed()).as("and neither does a change of it that nobody vouches for").isFalse();

		PageDraft itself = unsaid.saved(Says.of(EnglishRead.WRITTEN, page(three("Cena je 8.000.", "The very first line.", "The price is 8,000 now."))), version);
		assertThat(saved(itself).englishReviewed()).isTrue();
	}

	/** The one Serbian line that is left, over the English of the other: a word put right in it does not make it say the first. */
	@Test
	void theEnglishOfALineThatWentIsNotReadBesideAnother() {
		PageText version = page(three("Cena je 4.800.", FIRST, "The price is 4,800."));
		PageDraft other = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page(section("Prvi red.", "The price is 4,800."))), version);

		assertThat(saved(other.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The price is 4,800 now."))), version))
				.englishReviewed()).isFalse();

		PageDraft alone = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page(three("Cena je 4.800.", "", "The price is 4,800."))), version);

		assertThat(saved(alone.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The price is 4,800 now."))), version))
				.englishReviewed()).as("its own Serbian went in the save he typed in it").isFalse();

		PageDraft read = PageDraft.begun(version).saved(Says.of(EnglishRead.SAID, page(section("Prvi red.", FIRST + "\n\nThe price was 4,800."))), version);

		assertThat(saved(read).englishReviewed()).as("he read them as they stand together").isTrue();
		assertThat(saved(read.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The price was 4,800."))), version))
				.englishReviewed()).as("and took out the one that said the Serbian").isFalse();
	}

	/** What nobody read is not read by being taken out and typed again. */
	@Test
	void aPairThatNobodyReadIsNoSurerWhenItComesBack() {
		String serbian = "Prvi red.";
		PageText version = page(section(serbian, FIRST));
		PageDraft draft = PageDraft.begun(version);

		for (boolean stands : List.of(true, false, true)) {
			draft = draft.saved(Says.of(EnglishRead.NO, page(section(serbian + (stands ? "\n\nCena je 8.000." : ""),
					FIRST + (stands ? "\n\nThe price is 8,000." : "")))), version);
		}

		assertThat(saved(draft.saved(Says.of(EnglishRead.WRITTEN,
				page(section(serbian + "\n\nCena je 8.000.", "The very first line.\n\nThe price is 8,000."))), version)).englishReviewed()).isFalse();
	}

	/** He typed a line while the ones around it stood in another order: of which Serbian it was is no surer once they are back. */
	@Test
	void aLineTypedWhileTheOthersWereInAnotherOrderIsNotKnownToBeOfItsOwn() {
		String serbian = "Prvi red.\n\nDrugi stoji tu.\n\nCena je 4.800.";
		PageText version = page(section(serbian, FIRST + "\n\nThe second stands here.\n\nThe price is 4,800."));
		PageDraft draft = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page(section(serbian, FIRST + "\n\nThe second stands here."))), version)
				.saved(Says.of(EnglishRead.WRITTEN, page(section(serbian, "The second stands here.\n\n" + FIRST + "\n\nIt costs 4,800 now."))), version)
				.saved(Says.of(EnglishRead.WRITTEN, page(section(serbian, FIRST + "\n\nThe second stands here.\n\nIt costs 4,800 now."))), version);

		assertThat(saved(draft).englishReviewed()).isFalse();
	}

	/** The heading is a text of its own, and typed before its Serbian as easily. */
	@Test
	void aHeadingThatNobodyReadIsNotReadWithTheWords() {
		PageText version = page(section(new Words("Cenovnik", "Prvi red."), new Words("Price list", FIRST), true, PageText.BY_A_PERSON));
		PageDraft draft = PageDraft.begun(version).saved(Says.of(EnglishRead.NO,
				page(section(new Words("Cenovnik lige", "Prvi red."), new Words("Price list of the league", FIRST), false, PageText.BY_A_PERSON))), version);

		assertThat(saved(draft.saved(Says.of(EnglishRead.WRITTEN,
				page(section(new Words("Cenovnik lige", "Prvi red."), new Words("Price list of the league", "The very first line."), false, PageText.BY_A_PERSON))), version))
				.englishReviewed()).isFalse();
		assertThat(saved(draft.saved(Says.of(EnglishRead.WRITTEN,
				page(section(new Words("Cenovnik lige", "Prvi red."), new Words("The price list of the league", FIRST), false, PageText.BY_A_PERSON))), version))
				.englishReviewed()).isTrue();
	}

	/** A section taken out and put back with another Serbian over the English of the version: that word is of the old one. */
	@Test
	void aSectionThatComesBackIsReadAgainstTheVersion() {
		PageText version = page(section("Prvi red.", FIRST));
		PageDraft without = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page()), version);

		assertThat(saved(without.saved(Says.of(EnglishRead.SAID, page(section("Prvi, nov red.", FIRST))), version)).englishReviewed()).isFalse();
		assertThat(saved(without.saved(Says.of(EnglishRead.NO, page(section("Prvi red.", FIRST))), version)).englishReviewed()).isTrue();
	}

	/** Every line of it was written for its Serbian, and one of them by a machine: whoever the screen says wrote it now. */
	@Test
	void aMachinesLineIsNotReadBecauseAPersonTypedInAnother() {
		PageText version = page(three("Cena je 4.800.", FIRST, "The price is 4,800."));
		Section changed = three("Cena je 8.000.", FIRST, "The price is 4,800.");
		Section proposed = three("Cena je 8.000.", FIRST, "The price is 8,000.");
		PageDraft taken = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page(changed)), version)
				.saved(Says.of(EnglishRead.WRITTEN, page(proposed.by(PageText.BY_A_MACHINE))), version);
		PageDraft typed = taken.saved(Says.of(EnglishRead.WRITTEN, page(three("Cena je 8.000.", "The very first line.", "The price is 8,000."))), version);

		assertThat(saved(typed).englishReviewed()).isFalse();
		assertThat(saved(typed).englishOrigin()).isEqualTo(PageText.BY_A_MACHINE);
	}

	/** He put the Serbian back under an English that is not touched: nothing was typed, whatever the screen says. */
	@Test
	void nothingIsReadByASerbianThatIsPutBack() {
		PageText version = page(three("Cena je 4.800.", FIRST, "The price is 4,800."));
		Section right = three("Cena je 4.800.", "The very first line.", "The price is 4,800.");
		PageDraft reviewed = PageDraft.begun(version).saved(Says.of(EnglishRead.WRITTEN, page(right)), version);
		PageDraft away = reviewed.saved(Says.of(EnglishRead.NO, page(three("Cena je 8.000.", "The very first line.", "The price is 4,800."))), version);

		assertThat(saved(reviewed).englishReviewed()).isTrue();
		assertThat(saved(away).englishReviewed()).isFalse();
		assertThat(saved(away.saved(Says.of(EnglishRead.WRITTEN, page(right)), version)).englishReviewed()).isFalse();
	}

	/** He read a section where one Serbian line has no English yet. Which line the other English is of stays a guess, and the
	 *  mark he gave stands over it. */
	@Test
	void whatHeReadStaysReadWhereALineStandsByItsPlace() {
		PageText version = page(section("Prvi red.", FIRST));
		PageText one = page(section("Prvi red.\n\nCena je 4.800.\n\nCena je 8.000.", FIRST + LEFT));
		PageDraft read = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, one), version).saved(Says.of(EnglishRead.SAID, one), version);
		PageText more = page(section("Prvi red.\n\nCena je 4.800.\n\nCena je 8.000.", "The very first line." + LEFT));

		assertThat(saved(read).englishReviewed()).isTrue();
		assertThat(saved(read.saved(Says.of(EnglishRead.WRITTEN, more), version)).englishReviewed()).isTrue();
	}

	/** Not known to have been written for its Serbian, it is his all the same: it stands beside it and is not proposed anew. */
	@Test
	void whatNobodyReadKeepsItsWordsAndItsPlace() {
		PageText version = page(three("Cena je 4.800.", "The first line.", "The price is 4,800."));
		PageDraft typed = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page(three("Cena je 8.000.", "The first line.", "The price is 8,000."))), version);
		PageDraft after = typed.saved(Says.of(EnglishRead.WRITTEN, page(three("Cena je 8.000.", "The very first line.", "The price is 8,000."))), version);

		assertThat(saved(after).englishReviewed()).as("another line speaks for itself alone").isFalse();
		assertThat(saved(after).en()).isEqualTo(three("Cena je 8.000.", "The very first line.", "The price is 8,000.").en());
		assertThat(saved(after).englishOrigin()).isEqualTo(PageText.BY_A_PERSON);
		assertThat(after.englishOf("s1", version).texts()).isEmpty();
	}

	/** What was once written for just that Serbian says it again, with whatever word it is sent. */
	@Test
	void aPairThatIsKnownIsKnownHoweverItComesBack() {
		PageText version = page(three("Cena je 4.800.", "The first line.", "The price is 4,800."));
		PageDraft away = PageDraft.begun(version).saved(Says.of(EnglishRead.NO, page(three("Cena je 4.800.", "The first line.", "The price is 8,000."))), version);
		PageDraft back = away.saved(Says.of(EnglishRead.NO, page(three("Cena je 4.800.", "The very first line.", "The price is 4,800."))), version);

		assertThat(saved(back).englishReviewed()).as("the first line was typed, and nobody says after what").isFalse();
		assertThat(saved(back.saved(Says.of(EnglishRead.WRITTEN, page(three("Cena je 4.800.", "The first of the lines.", "The price is 4,800."))), version))
				.englishReviewed()).isTrue();
	}

	private static final String FIRST = "The first line.";
	private static final String ORIGINAL = "\n\nThe Serbian is the original.";
	private static final String LEFT = "\n\nThe price is 4,800.";

	/**
	 * A line added in both languages whose Serbian went before the save is, for the server, a line typed in English alone.
	 * Nobody read it against anything, so it neither raises the mark nor lets one stand until he says that he did.
	 */
	@Test
	void whatIsTypedBesideNoSerbianIsReadOnlyWhenHeSaysSo() {
		PageText version = page(section("Prvi red.", FIRST + ORIGINAL));
		PageDraft begun = PageDraft.begun(version);
		PageDraft left = begun.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The very first line." + ORIGINAL + LEFT))), version);

		assertThat(saved(begun.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The very first line." + ORIGINAL))), version))
				.englishReviewed()).as("the sentence that was read with the version is in nobody's way").isTrue();
		assertThat(saved(left).englishReviewed()).as("the mark stood, and a line is left").isFalse();
		assertThat(saved(left.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The first of the lines." + ORIGINAL + LEFT))), version))
				.englishReviewed()).as("and stays left").isFalse();
		assertThat(saved(left.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The first of the lines." + ORIGINAL))), version))
				.englishReviewed()).as("taken out").isTrue();

		PageDraft behind = begun.saved(Says.of(EnglishRead.NO, page(section("Prvi, nov red.", FIRST + ORIGINAL))), version);
		PageText right = page(section("Prvi, nov red.", "The first, new line." + ORIGINAL + LEFT));

		assertThat(saved(behind.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi, nov red.", "The first, new line." + ORIGINAL))), version))
				.englishReviewed()).as("what the version says alone is left of nothing").isTrue();
		assertThat(saved(behind.saved(Says.of(EnglishRead.WRITTEN, right), version)).englishReviewed()).isFalse();

		PageDraft read = left.saved(Says.of(EnglishRead.SAID, left.text()), version);

		assertThat(saved(read).englishReviewed()).isTrue();
		assertThat(saved(read.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The first of the lines." + ORIGINAL + LEFT))), version))
				.englishReviewed()).as("read once, it is no longer in doubt").isTrue();

		PageText two = page(three("Cena je 4.800.", FIRST, "The price is 4,800."));
		PageText cut = page(section("Prvi red.", FIRST + LEFT));
		PageDraft gone = PageDraft.begun(two).saved(Says.of(EnglishRead.NO, cut), two);

		assertThat(saved(gone).englishReviewed()).as("its Serbian went").isFalse();
		assertThat(saved(gone.saved(Says.of(EnglishRead.SAID, cut), two)
				.saved(Says.of(EnglishRead.WRITTEN, page(section("Prvi red.", "The very first line." + LEFT))), two))
				.englishReviewed()).as("he read it as it stands without").isTrue();
	}

	@Test
	void onlyTheThreeAreKnownAndOnlyInSmallLetters() {
		assertThat(List.of("said", "written", "no")).extracting(one -> EnglishRead.named(one).orElseThrow()).containsExactly(EnglishRead.values());
		assertThat(EnglishRead.named("SAID")).isEmpty();
		assertThat(EnglishRead.named("")).isEmpty();
		assertThat(EnglishRead.named(null)).isEmpty();
	}
}
