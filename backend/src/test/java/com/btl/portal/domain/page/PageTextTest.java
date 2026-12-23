package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Change;
import com.btl.portal.domain.page.PageText.DateLine;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A page as it is edited: what changed, whether its English was read again, and the line of the last change.
 *
 * <p>Three sections everywhere, so that „the section” is never the only one, and the one a case is about is never the
 * first. The Serbian and the English of a section never say the same.
 */
class PageTextTest {

	private static final Section A = section("a", "Prva", "First");
	private static final Section B = section("b", "Druga", "Second");
	private static final Section C = section("c", "Treća", "Third");

	private static Section section(String key, String sr, String en) {
		return new Section(key, null, new Words(sr, sr + " tekst"), new Words(en, en + " text"), true, "person");
	}

	private static Section with(Section one, String sr, String en, boolean reviewed) {
		return new Section(one.key(), one.gallery(), new Words(one.sr().heading(), sr), new Words(one.en().heading(), en),
				reviewed, one.englishOrigin());
	}

	private static PageText page(Section... sections) {
		return new PageText(new Pair("Naslov", "Title"), Arrays.asList(sections));
	}

	@Test
	void nothingIsAChangeWhereNothingChanged() {
		assertThat(page(A, B, C).changesFrom(page(A, B, C))).isEmpty();
		assertThat(page(A, B, C).saysTheSameAs(page(A, B, C))).isTrue();
	}

	@Test
	void aChangeNamesTheLanguageItIsIn() {
		assertThat(page(A, with(B, "novo", "Second text", true), C).changesFrom(page(A, B, C)))
				.containsExactly(new Change("b", "Druga", "changed", List.of("sr")));
		assertThat(page(A, with(B, "Druga tekst", "new", true), C).changesFrom(page(A, B, C)))
				.containsExactly(new Change("b", "Druga", "changed", List.of("en")));
		assertThat(page(A, with(B, "novo", "new", true), C).changesFrom(page(A, B, C)))
				.containsExactly(new Change("b", "Druga", "changed", List.of("sr", "en")));
	}

	@Test
	void aSectionThatOnlyStandsElsewhereMovedAndOneThatWasAddedInFrontOfItDidNotMoveIt() {
		assertThat(page(A, C, B).changesFrom(page(A, B, C))).containsExactly(
				new Change("c", "Treća", "moved", List.of()), new Change("b", "Druga", "moved", List.of()));

		Section d = section("d", "Četvrta", "Fourth");

		assertThat(page(d, A, B, C).changesFrom(page(A, B, C)))
				.containsExactly(new Change("d", "Četvrta", "new", List.of("sr", "en")));
	}

	@Test
	void aDeletedSectionIsSaidByTheNameItHadAndAMovedOneWhoseWordsChangedIsChanged() {
		assertThat(page(A, C).changesFrom(page(A, B, C)))
				.containsExactly(new Change("b", "Druga", "deleted", List.of("sr", "en")));
		assertThat(page(A, with(C, "novo", "Third text", true), B).changesFrom(page(A, B, C))).containsExactly(
				new Change("c", "Treća", "changed", List.of("sr")), new Change("b", "Druga", "moved", List.of()));
	}

	@Test
	void theTitleIsAChangeOfItsOwnInTheLanguageItIsIn() {
		PageText before = page(A, B);

		assertThat(new PageText(new Pair("Nov naslov", "Title"), before.sections()).changesFrom(before))
				.containsExactly(new Change(null, "Nov naslov", "title", List.of("sr")));
		assertThat(new PageText(new Pair("Naslov", "New title"), List.of(B, A)).changesFrom(before)).containsExactly(
				new Change(null, "Naslov", "title", List.of("en")), new Change("b", "Druga", "moved", List.of()),
				new Change("a", "Prva", "moved", List.of()));
	}

	@Test
	void anotherDrawingIsSaidBesideWhateverElseChangedInItsSection() {
		PageText before = page(drawing(A, "prices"), drawing(B, "ducats"), C);

		assertThat(page(drawing(A, "ducats"), drawing(B, "prices"), C).changesFrom(before)).containsExactly(
				new Change("a", "Prva", "drawing", List.of()), new Change("b", "Druga", "drawing", List.of()));
		assertThat(page(drawing(with(A, "novo", "First text", true), null), drawing(B, "ducats"), drawing(C, "prices")).changesFrom(before))
				.containsExactly(new Change("a", "Prva", "changed", List.of("sr")), new Change("a", "Prva", "drawing", List.of()),
						new Change("c", "Treća", "drawing", List.of()));
	}

	private static Section drawing(Section one, String gallery) {
		return new Section(one.key(), gallery, one.sr(), one.en(), one.englishReviewed(), one.englishOrigin());
	}

	/** Every draft begins without it, and one that has it back says nothing new either. */
	@Test
	void theLineOfTheLastChangeIsNotAChangeOnEitherSide() {
		PageText dated = page(A, with(B, "Druga tekst\n\nPoslednja izmena: 21.11.2026.", "Second text\n\nLast amended: 21.11.2026.", true));

		assertThat(page(A, B).changesFrom(dated)).isEmpty();
		assertThat(dated.changesFrom(page(A, B))).isEmpty();
		assertThat(page(A, with(B, "novo", "Second text", true)).changesFrom(dated))
				.containsExactly(new Change("b", "Druga", "changed", List.of("sr")));
	}

	@Test
	void aTitleAReviewAndADrawingEachMakeAnotherTextAndTheOriginOfTheEnglishDoesNot() {
		PageText before = page(A, B, C);

		assertThat(new PageText(new Pair("Naslov", "Other"), before.sections()).saysTheSameAs(before)).isFalse();
		assertThat(page(A, with(B, "Druga tekst", "Second text", false), C).saysTheSameAs(before)).isFalse();
		assertThat(page(A, new Section("b", "ducats", B.sr(), B.en(), true, "person"), C).saysTheSameAs(before)).isFalse();
		assertThat(page(A, new Section("b", null, B.sr(), B.en(), true, "machine"), C).saysTheSameAs(before)).isTrue();
	}

	private static PageText ending(String sr, String en) {
		return page(with(A, "Tekst\nPoslednja izmena: 1.1.2020.", "Text\nLast amended: 1.1.2020.", true),
				with(C, sr, en, true));
	}

	@Test
	void theLineOfTheLastChangeGoesOnlyFromTheEndOfThePageAndInBothLanguages() {
		PageText.Undated undated = ending("BTL\nPoslednja izmena: 28.11.2026.", "League\nLast amended: 28.11.2026.").undated();

		assertThat(undated.text()).isEqualTo(ending("BTL", "League"));
		assertThat(undated.takenOut()).containsExactly(new DateLine("sr", "Poslednja izmena: 28.11.2026."),
				new DateLine("en", "Last amended: 28.11.2026."));
	}

	@Test
	void aLineThatIsNotInItsExactShapeIsLeftWhereItIs() {
		for (String notIt : List.of("BTL\nPoslednja izmena: juče.", "BTL\nPoslednja izmena: 28.11.2026.\n",
				"BTL\nPoslednja izmena: 28.11.2026. i to je to", "BTL, Poslednja izmena: 28.11.2026.",
				"BTL\nLast amended: 28.11.2026.")) {
			PageText.Undated undated = ending(notIt, "League\nLast amended: 28.11.2026.").undated();

			assertThat(undated.text().sections().getLast().sr().body()).isEqualTo(notIt);
			assertThat(undated.takenOut()).extracting(DateLine::language).containsExactly("en");
		}
	}

	@Test
	void aSectionThatIsNothingButTheLineIsLeftEmptyAndAPageOfNoSectionsHasNone() {
		assertThat(ending("Poslednja izmena: 2.3.2027.", "x").undated().text()).isEqualTo(ending("", "x"));
		assertThat(page().undated().takenOut()).isEmpty();
	}

	@Test
	void theDatesMissingAreTheOnesTheVersionEndsWithAndTheDraftDoesNot() {
		PageText version = ending("BTL\nPoslednja izmena: 28.11.2026.", "League\nLast amended: 27.11.2026.");

		assertThat(version.datesMissingFrom(version)).isEmpty();
		assertThat(version.datesMissingFrom(ending("BTL", "League\nLast amended: 1.1.2027.")))
				.containsExactly(new DateLine("sr", "Poslednja izmena: 28.11.2026."));
		assertThat(ending("BTL", "League").datesMissingFrom(version)).isEmpty();
	}

	/** The mark after a save, with the draft remembering all that it could have since the version. */
	private static boolean known(PageText sent, PageText saved, PageText published) {
		return PageDraft.begun(published).saved(saved, published).saved(sent, published).text().sections().get(1).englishReviewed();
	}

	@Test
	void theEnglishIsNoLongerReviewedFromTheSaveThatChangesOnlyTheSerbian() {
		PageText published = page(A, B, C);
		PageText changed = page(A, with(B, "novo", "Second text", true), C);

		assertThat(known(changed, published, published)).as("a mark that stood before the change says nothing of it").isFalse();
		assertThat(PageDraft.begun(published).saved(changed, published).text().sections()).extracting(Section::englishReviewed)
				.as("and only that section loses it").containsExactly(true, false, true);
	}

	@Test
	void itIsReviewedAgainWhenItChangesTooOrWhenSomebodySaysSoAfterwards() {
		PageText published = page(A, B, C);
		PageText saved = page(A, with(B, "novo", "Second text", false), C);

		assertThat(known(page(A, with(B, "novo", "new", false), C), saved, published)).isTrue();
		assertThat(known(page(A, with(B, "novo", "Second text", true), C), saved, published)).isTrue();
		assertThat(known(page(A, with(B, "novo", "Second text", false), C), saved, published)).isFalse();
	}

	@Test
	void theMarkSentWithAnotherSerbianOverTheSameEnglishIsNeverBelieved() {
		PageText published = page(A, B, C);
		PageText sent = page(A, with(B, "treće", "Second text", true), C);

		assertThat(known(sent, page(A, B, C), published)).as("it stood before").isFalse();
		assertThat(known(sent, page(A, with(B, "novo", "Second text", false), C), published))
				.as("it did not stand, and the screen may not have heard of that yet (review of PR 985, V1)").isFalse();
		assertThat(known(sent, sent, published)).as("said in the save after").isTrue();
	}

	/**
	 * Which of the two languages a save changes, always with the mark: over a section whose English was behind, and over
	 * one that was read. Whoever changes both has the English before him; only where he put another sentence in the place
	 * of one in both languages, and the mark had stood already, can it be that he took one out and brought another.
	 */
	@ParameterizedTest
	@CsvSource({
			"novo,  Second text, false, true",
			"treće, Second text, false, false",
			"novo,  other text,  false, true",
			"treće, other text,  false, true",
			"novo,  Second text, true,  true",
			"treće, Second text, true,  false",
			"novo,  other text,  true,  true",
			"treće, other text,  true,  false",
	})
	void theMarkIsAnswerableToWhatTheSaveChanges(String serbian, String english, boolean stood, boolean stands) {
		PageText published = page(A, B, C);
		PageDraft behind = PageDraft.begun(published).saved(page(A, with(B, "novo", "Second text", false), C), published);
		PageDraft before = stood ? behind.saved(page(A, with(B, "novo", "Second text", true), C), published) : behind;
		assertThat(before.text().sections().get(1).englishReviewed()).isEqualTo(stood);

		PageDraft after = before.saved(page(A, with(B, serbian, english, true), C), published);

		assertThat(after.text().sections().get(1).englishReviewed()).isEqualTo(stands);
	}

	@Test
	void aTextBroughtBackToThePublishedOneIsKnownAsWellAsThatOneWas() {
		PageText published = page(A, B, C);
		PageText stale = page(A, with(B, "Druga tekst", "Second text", false), C);
		PageText saved = page(A, with(B, "novo", "Second text", false), C);

		assertThat(known(page(A, with(B, "Druga tekst", "Second text", false), C), saved, published)).isTrue();
		assertThat(known(page(A, with(B, "Druga tekst", "Second text", false), C), saved, stale)).isFalse();
		assertThat(known(page(A, with(B, "Druga tekst", "Second text", true), C), saved, stale)).as("said with another Serbian").isFalse();
		assertThat(known(page(A, with(B, "Druga tekst", "Second text", true), C), stale, stale)).isTrue();
	}

	/** Back to words that nobody had read when they were published, under a mark that was set over others. */
	@Test
	void theMarkOverOtherWordsIsNotOneOverThePublishedOnes() {
		PageText stale = page(A, with(B, "Druga tekst", "Second text", false), C);
		PageText back = page(A, with(B, "Druga tekst", "Second text", true), C);
		PageDraft read = PageDraft.begun(stale).saved(back, stale);

		assertThat(read.saved(back, stale).text().sections().get(1).englishReviewed()).as("it stands while nothing changes").isTrue();
		assertThat(reviewedAfter(read, page(A, with(B, "Druga tekst", "other text", true), C), back, stale)).as("another English").isFalse();
		assertThat(reviewedAfter(PageDraft.begun(stale).saved(page(A, with(B, "novo", "Second text", false), C), stale),
				page(A, with(B, "novo", "Second text", true), C), back, stale)).as("another Serbian").isFalse();
	}

	private static boolean reviewedAfter(PageDraft draft, PageText first, PageText then, PageText published) {
		PageDraft read = draft.saved(first, published);
		assertThat(read.text().sections().get(1).englishReviewed()).isTrue();

		return read.saved(then, published).text().sections().get(1).englishReviewed();
	}

	/** The Serbian changes a second time under an English that was already behind, and nobody says that it holds. */
	@Test
	void anEnglishThatWasBehindStaysBehindWhenTheSerbianChangesAgain() {
		PageText saved = page(A, with(B, "novo", B.en().body(), false), C);

		assertThat(known(page(A, with(B, "još novije", B.en().body(), false), C), saved, page(A, B, C))).isFalse();
	}

	/** What is known about the published English is known about THOSE words, not about others beside the same Serbian. */
	@Test
	void anotherEnglishBesideThePublishedSerbianIsNotWhatWasReviewed() {
		PageText saved = page(A, with(B, B.sr().body(), "other words", false), C);

		assertThat(known(saved, saved, page(A, B, C))).isFalse();
	}

	private static PageText translated(boolean saidToBeRead) {
		return page(A, new Section("b", null, new Words("Druga", "novo"), new Words("Second", "proposed"), saidToBeRead, "machine"), C);
	}

	/**
	 * A proposal that was taken is not one that was read. The mark that stood before it speaks of the English that stood
	 * then; the one set over it, in the same save or in a later one, is the word of somebody who has it in front of him.
	 */
	@Test
	void theEnglishOfAMachineIsReviewedOnlyWhenSomebodySaysSo() {
		PageText published = page(A, B, C);
		PageText behind = page(A, with(B, "novo", "Second text", false), C);

		assertThat(known(translated(false), behind, published)).isFalse();
		assertThat(known(translated(true), published, published)).as("a mark that stood before it").isFalse();
		assertThat(known(translated(true), behind, published)).as("set over it").isTrue();
		assertThat(known(translated(true), translated(false), published)).as("set over it afterwards").isTrue();
		assertThat(known(translated(false), translated(false), published)).isFalse();
		assertThat(known(translated(false), page(A), published)).as("in a section that is new").isFalse();
		assertThat(known(translated(true), page(A), published)).isTrue();
	}

	@Test
	void aSectionThatWasNotThereIsWrittenByWhoeverWritesIt() {
		assertThat(known(page(A, with(B, "x", "y", false)), page(A), page(A))).isTrue();
		assertThat(known(page(A, with(B, "x\n\nz", "y", true)), page(A), page(A))).as("a line of it has no English").isFalse();
	}

	/** Brought back from the version it was taken out of: what is known of the version, and the word of whoever brings it. */
	@Test
	void aSectionBroughtBackIsKnownAsWellAsThePublishedOne() {
		PageText stale = page(A, with(B, "Druga tekst", "Second text", false), C);

		assertThat(known(page(A, B, C), page(A, C), page(A, B, C))).isTrue();
		assertThat(known(page(A, with(B, "Druga tekst", "Second text", false), C), page(A, C), stale)).isFalse();
		assertThat(known(page(A, B, C), page(A, C), stale)).isTrue();
	}
}
