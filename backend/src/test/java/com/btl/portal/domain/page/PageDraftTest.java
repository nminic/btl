package com.btl.portal.domain.page;

import com.btl.portal.domain.page.EnglishBeside.Line;
import com.btl.portal.domain.page.EnglishOfASection.Proposal;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What a draft remembers of its English from one save to the next. Whatever a writer does, over the real pages, is
 * {@link com.btl.portal.web.TheEnglishStaysWithItsSerbianTest}; here is each thing it remembers, alone.
 */
class PageDraftTest {

	private static final String SR = "Prvi pasus o trkama.\n\nDrugi pasus o ligi.\n\nTreći pasus o timu.";

	private static final String EN = "First paragraph on races.\n\nSecond paragraph on the league.\n\nThird paragraph on the team.";

	private static final PageText VERSION = page(section("Naslov", SR, "Heading", EN, true, "person"));

	private static Section section(String srHeading, String sr, String enHeading, String en, boolean reviewed, String origin) {
		return new Section("s1", null, new Words(srHeading, sr), new Words(enHeading, en), reviewed, origin);
	}

	private static PageText page(Section... sections) {
		return new PageText(new Pair("", ""), List.of(sections));
	}

	private static PageDraft saved(PageDraft draft, String sr, String en, boolean reviewed, String origin) {
		return draft.saved(page(section("Naslov", sr, "Heading", en, reviewed, origin)), VERSION);
	}

	private static PageDraft saved(PageDraft draft, String sr, String en) {
		return saved(draft, sr, en, false, "person");
	}

	private static Section of(PageDraft draft) {
		return draft.text().sections().getFirst();
	}

	private static List<Line> linesOf(PageDraft draft) {
		return draft.beside().get("s1").body().lines();
	}

	private static Proposal proposed(PageDraft draft) {
		EnglishOfASection asked = draft.englishOf("s1", VERSION);
		return asked.with(asked.texts().stream().map(text -> "EN: " + text).toList()).orElseThrow();
	}

	private static PageDraft taken(PageDraft draft) {
		return saved(draft, of(draft).sr().body(), proposed(draft).en().body(), false, "machine");
	}

	@Test
	void aSaveOfWhatStandsRemembersWhatWasRemembered() {
		PageDraft draft = PageDraft.begun(VERSION);

		assertThat(saved(draft, SR, EN).beside()).isEqualTo(draft.beside());
	}

	/** A person who says that he read the section read every line of it, and a line he wrote himself was never unread. */
	@Test
	void sayingThatTheEnglishWasReadMakesEveryLineSomebodys() {
		PageDraft draft = taken(saved(PageDraft.begun(VERSION), SR.replace("ligi", "sezoni"), EN));
		assertThat(linesOf(draft)).extracting(Line::by).containsExactly("version", "machine", "version");

		PageDraft read = saved(draft, of(draft).sr().body(), of(draft).en().body(), true, "machine");

		assertThat(linesOf(read)).extracting(Line::by).containsExactly("version", "person", "version");
		assertThat(of(read).englishReviewed()).isTrue();
		assertThat(proposed(saved(read, of(draft).sr().body() + "\n\nNov.", of(draft).en().body())).en().body())
				.isEqualTo(of(draft).en().body() + "\n\nEN: Nov.");
	}

	/** Taken, read and said to be read in one save; and what was left under another Serbian is held to be right too. */
	@Test
	void theProposalCanBeTakenAndReadInOneSave() {
		String serbian = SR.replace("ligi", "sezoni").replace("timu", "ekipi");
		PageDraft draft = saved(PageDraft.begun(VERSION), serbian, EN);
		String english = proposed(draft).en().body();

		PageDraft both = saved(draft, serbian, english, true, "machine");
		assertThat(linesOf(both)).extracting(Line::by).containsExactly("version", "person", "person");
		assertThat(linesOf(both)).extracting(Line::writtenFor).containsExactlyElementsOf(serbian.lines().filter(one -> !one.isEmpty()).toList());

		PageDraft stays = saved(draft, serbian, EN, true, "person");
		assertThat(proposed(stays).changed()).isEmpty();
		assertThat(stays.englishOf("s1", VERSION).texts()).isEmpty();
	}

	/** Somebody who only read it again, without a change of a word, and somebody who takes that word back. */
	@Test
	void whatWasReadOnceIsReadAgainOnlyWhenItIsSaid() {
		PageDraft stale = saved(PageDraft.begun(VERSION), SR.replace("ligi", "sezoni"), EN);
		PageDraft read = saved(stale, SR.replace("ligi", "sezoni"), EN, true, "person");
		PageDraft again = saved(read, SR.replace("ligi", "sezoni").replace("timu", "ekipi"), EN, true, "person");

		assertThat(stale.englishOf("s1", VERSION).texts()).containsExactly("Drugi pasus o sezoni.");
		assertThat(again.englishOf("s1", VERSION).texts()).as("he had said so before this change").containsExactly("Treći pasus o ekipi.");
	}

	/** In the gap of one line, or beside another that was added with it: of a proposal the first, of a person the second. */
	@ParameterizedTest
	@CsvSource({"machine,Zakrpa.", "person,Dodatak."})
	void anEnglishNextToAGapIsOfTheOneItWasWrittenWith(String origin, String beside) {
		PageDraft gap = saved(PageDraft.begun(VERSION), SR + "\n\nZakrpa.", EN);
		PageDraft both = saved(gap, SR + "\n\nZakrpa.\n\nDodatak.", EN + "\n\nAn addition.", false, origin);

		assertThat(linesOf(both).getLast().writtenFor()).isEqualTo(beside);
		assertThat(both.englishOf("s1", VERSION).texts()).doesNotContain(beside).hasSize(1);
	}

	/** Far from the gap there is nothing to tell apart. */
	@Test
	void aPersonFillsAGapWhileALineIsAddedElsewhere() {
		PageDraft gap = saved(PageDraft.begun(VERSION), SR + "\n\nZakrpa.", EN);
		PageDraft both = saved(gap, "Dodatak.\n\n" + SR + "\n\nZakrpa.", EN + "\n\nA patch.");

		assertThat(linesOf(both).getLast().writtenFor()).isEqualTo("Zakrpa.");
		assertThat(both.englishOf("s1", VERSION).texts()).containsExactly("Dodatak.");
	}

	/** Cut in one save and put back in the next, with nothing translated: in Serbian, and in both. */
	@Test
	void aParagraphPutBackHasTheEnglishItHad() {
		String shorter = SR.replace("Drugi pasus o ligi.\n\n", "");
		String his = EN.replace("Second paragraph on the league.", "What he wrote.");
		PageDraft draft = saved(PageDraft.begun(VERSION), SR, his);

		PageDraft cut = saved(draft, shorter, his);
		assertThat(proposed(cut).dropped()).containsExactly("What he wrote.");
		assertThat(proposed(cut).en().body()).doesNotContain("What he wrote.");
		assertThat(proposed(saved(cut, SR, his)).changed()).isEmpty();

		PageDraft gone = saved(draft, shorter, his.replace("What he wrote.\n\n", ""));
		PageDraft back = saved(gone, SR, of(gone).en().body());
		assertThat(back.englishOf("s1", VERSION).texts()).isEmpty();
		assertThat(proposed(back).en().body()).isEqualTo(his);
		assertThat(proposed(back).changed()).singleElement().extracting("from").isEqualTo("person");
	}

	/** The gap is gone with what was put into it, so nobody knows whose that is: it stands as he left it, and is not lost. */
	@Test
	void anEnglishWhoseGapWentInTheSameSaveStandsAlone() {
		PageDraft gap = saved(PageDraft.begun(VERSION), SR + "\n\nZakrpa.", EN);
		PageDraft after = saved(gap, SR, EN + "\n\nA patch.");

		assertThat(proposed(after).en().body()).isEqualTo(EN + "\n\nA patch.");
		assertThat(proposed(after).changed()).isEmpty();
	}

	/** The Serbian of the gap put right and its English written, both in one save: it is of the words that stand now. */
	@Test
	void anEnglishWrittenWithItsSerbianPutRightIsOfTheNewWords() {
		PageDraft gap = saved(PageDraft.begun(VERSION), SR + "\n\nZakrpa na kraju strane.", EN);
		PageDraft after = saved(gap, SR + "\n\nZakrpa na kraju ove strane.", EN + "\n\nA patch at the end.");

		assertThat(linesOf(after).getLast().writtenFor()).isEqualTo("Zakrpa na kraju ove strane.");
		assertThat(after.englishOf("s1", VERSION).texts()).isEmpty();
	}

	/** A line that is in English alone, written anew while a Serbian one waits for its English, is not that English. */
	@Test
	void aLineInEnglishAloneWrittenAnewFillsNoGap() {
		String alone = "\n\nThese terms are published in the Serbian language.";
		PageText version = page(section("Naslov", SR, "Heading", EN + alone, true, "person"));
		String serbian = SR + "\n\nNov.";
		PageDraft draft = PageDraft.begun(version);

		for (String english : List.of(EN + alone, EN + "\n\nOnly what stands in the first of the two binds.")) {
			draft = draft.saved(page(section("Naslov", serbian, "Heading", english, false, "person")), version);
		}

		assertThat(draft.englishOf("s1", version).texts()).containsExactly("Nov.");
	}

	/** What stood in the draft already is not the English of a gap because it stands at its place: here all he did is an empty line. */
	@Test
	void aLineWhoseSerbianWentIsNotTheEnglishOfTheNextOne() {
		String cut = SR.replace("\n\nTreći pasus o timu.", "");
		PageDraft gap = saved(saved(PageDraft.begun(VERSION), cut, EN), cut + "\n\nZakrpa.", EN);

		assertThat(saved(gap, cut + "\n\nZakrpa.", EN + "\n").englishOf("s1", VERSION).texts()).containsExactly("Zakrpa.");
	}

	/** An item that another was put before keeps its words and gets the number its Serbian has now. */
	@Test
	void anItemPutBehindAnotherGetsItsNumber() {
		PageText version = page(section("N", "1. Prvo.", "H", "1. First.", true, "person"));
		PageDraft draft = PageDraft.begun(version).saved(page(section("N", "1. Novo.\n2. Prvo.", "H", "1. First.", false, "person")), version);
		EnglishOfASection asked = draft.englishOf("s1", version);

		assertThat(asked.texts()).containsExactly("Novo.");
		assertThat(asked.with(List.of("New.")).orElseThrow().en().body()).isEqualTo("1. New.\n2. First.");
	}

	/** An item is not the English of a paragraph. */
	@Test
	void aLineOfAnotherKindFillsNoGap() {
		PageDraft gap = saved(PageDraft.begun(VERSION), SR + "\n\nZakrpa.", EN);

		assertThat(saved(gap, SR + "\n\nZakrpa.", EN + "\n\n- An item.").englishOf("s1", VERSION).texts()).containsExactly("Zakrpa.");
	}

	/** The last paragraph was carried to the top in Serbian alone: what is written between the other two is still between them. */
	@Test
	void anEnglishBetweenItsNeighboursIsOfTheGapBetweenThem() {
		String[] serbian = SR.split("\n\n");
		String[] english = EN.split("\n\n");
		String carried = String.join("\n\n", serbian[2], serbian[0], serbian[1]);
		String withGap = String.join("\n\n", serbian[2], serbian[0], "Zakrpa.", serbian[1]);
		PageDraft draft = saved(saved(PageDraft.begun(VERSION), carried, EN), withGap, EN);

		PageDraft after = saved(draft, withGap, String.join("\n\n", english[0], "A patch.", english[1], english[2]));

		assertThat(after.englishOf("s1", VERSION).texts()).isEmpty();
		assertThat(proposed(after).en().body()).isEqualTo(String.join("\n\n", english[2], english[0], "A patch.", english[1]));
	}

	/** The gap is at the top and what he wrote in English alone at the end: neither is taken for the other. */
	@Test
	void anEnglishFarFromTheGapIsNotPutIntoIt() {
		PageDraft gap = saved(PageDraft.begun(VERSION), "Zakrpa.\n\n" + SR, EN);
		PageDraft after = saved(gap, "Zakrpa.\n\n" + SR, EN + "\n\nIn English alone.");

		assertThat(after.englishOf("s1", VERSION).texts()).containsExactly("Zakrpa.");
		assertThat(proposed(after).en().body()).isEqualTo("EN: Zakrpa.\n\n" + EN + "\n\nIn English alone.");
	}

	/** Another paragraph in the place of one: with its English beside the old one, and with the old one put right for it. */
	@Test
	void aParagraphWhollyRewrittenHasTheEnglishThatCameWithIt() {
		String another = SR.replace("Drugi pasus o ligi.", "Nešto sasvim deseto, bez ijedne iste reči.");

		PageDraft added = saved(PageDraft.begun(VERSION), another, EN.replace("\n\nThird", "\n\nSomething else altogether, without one word the same.\n\nThird"));
		assertThat(added.englishOf("s1", VERSION).texts()).isEmpty();
		assertThat(proposed(added).dropped()).containsExactly("Second paragraph on the league.");
		assertThat(proposed(added).en().body()).contains("Something else altogether").doesNotContain("Second paragraph");

		PageDraft put = saved(PageDraft.begun(VERSION), another, EN.replace("on the league", "on the whole league"));
		assertThat(put.englishOf("s1", VERSION).texts()).isEmpty();
		assertThat(proposed(put).changed()).isEmpty();
	}

	/** What says in English alone that the Serbian is the original is so whatever its words become. */
	@Test
	void whatStandsInEnglishAloneStandsWhateverItSays() {
		String original = "\n\nThese terms are published in the Serbian language.";
		PageText version = page(section("Naslov", SR, "Heading", EN + original, true, "person"));
		String another = EN + "\n\nOnly what stands in the first of the two binds.";
		PageDraft draft = PageDraft.begun(version).saved(page(section("Naslov", SR, "Heading", another, false, "person")), version)
				.saved(page(section("Naslov", SR + "\n\nNov.", "Heading", another, false, "person")), version);
		EnglishOfASection asked = draft.englishOf("s1", version);

		assertThat(asked.texts()).containsExactly("Nov.");
		assertThat(asked.with(List.of("New.")).orElseThrow().en().body())
				.isEqualTo(EN + "\n\nNew.\n\nOnly what stands in the first of the two binds.");
	}

	/** Two that were the same, both cut, and one put back: one has its English again and the other's goes. */
	@Test
	void ofTwoLinesThatAreTheSameOneComesBack() {
		PageText version = page(section("N", "Isto.\n\nIsto.\n\nKraj.", "H", "Same.\n\nThe same.\n\nEnd.", true, "person"));
		PageDraft draft = PageDraft.begun(version);

		for (String serbian : List.of("Kraj.", "Isto.\n\nKraj.")) {
			draft = draft.saved(page(section("N", serbian, "H", "Same.\n\nThe same.\n\nEnd.", false, "person")), version);
		}

		EnglishOfASection asked = draft.englishOf("s1", version);
		assertThat(asked.texts()).isEmpty();
		assertThat(asked.with(List.of()).orElseThrow().en().body()).isEqualTo("Same.\n\nEnd.");
		assertThat(asked.with(List.of()).orElseThrow().dropped()).containsExactly("The same.");
	}

	/** And where both went from both texts, what comes back is the one that a person wrote. */
	@Test
	void ofTwoLinesThatAreTheSameTheOneAPersonWroteIsKept() {
		PageText version = page(section("N", "Isto.\n\nIsto.\n\nKraj.", "H", "Same.\n\nThe same.\n\nEnd.", true, "person"));
		PageDraft draft = PageDraft.begun(version);

		for (List<String> save : List.of(List.of("Isto.\n\nIsto.\n\nKraj.", "Same.\n\nWhat he wrote.\n\nEnd."), List.of("Kraj.", "End."),
				List.of("Isto.\n\nKraj.", "End."))) {
			draft = draft.saved(page(section("N", save.get(0), "H", save.get(1), false, "person")), version);
		}

		assertThat(draft.englishOf("s1", version).with(List.of()).orElseThrow().en().body()).isEqualTo("What he wrote.\n\nEnd.");
	}

	/** Of a version whose English nobody read again nobody knows what each line says, but beside what it stands is known. */
	@Test
	void theEnglishNobodyReadGoesWithItsSerbianToo() {
		PageText version = page(section("Naslov", SR, "Heading", EN, false, "person"));
		PageDraft draft = PageDraft.begun(version).saved(page(section("Naslov", SR.replace("Drugi pasus o ligi.\n\n", ""), "Heading", EN, false,
				"person")), version);
		EnglishOfASection asked = draft.englishOf("s1", version);
		Proposal proposal = asked.with(asked.texts().stream().map(text -> "EN: " + text).toList()).orElseThrow();

		assertThat(asked.texts()).containsExactly("Naslov", "Prvi pasus o trkama.", "Treći pasus o timu.");
		assertThat(proposal.dropped()).containsExactly("Second paragraph on the league.");
	}

	/** A number in front of the Serbian alone: the English is as it was, whatever number the Serbian gets. */
	@Test
	void anItemWhoseEnglishHasNoNumberKeepsItsWords() {
		PageText version = page(section("N", "1. Prvo.", "H", "First.", true, "person"));
		PageDraft draft = PageDraft.begun(version).saved(page(section("N", "2. Prvo.", "H", "First.", false, "person")), version);

		assertThat(draft.englishOf("s1", version).with(List.of()).orElseThrow().en().body()).isEqualTo("First.");
	}

	/** The heading is the same as a line: another, and the one that was. */
	@Test
	void theHeadingIsRememberedAsALineIs() {
		PageDraft another = PageDraft.begun(VERSION).saved(page(section("Drugi", SR, "Heading", EN, false, "person")), VERSION);
		assertThat(another.englishOf("s1", VERSION).texts()).containsExactly("Drugi");

		PageDraft his = another.saved(page(section("Drugi", SR, "The other", EN, false, "person")), VERSION);
		assertThat(his.englishOf("s1", VERSION).texts()).isEmpty();

		Proposal back = proposed(his.saved(page(section("Naslov", SR, "The other", EN, false, "person")), VERSION));
		assertThat(back.en().heading()).isEqualTo("Heading");
		assertThat(back.headingChanged()).isEqualTo(new EnglishOfASection.Changed(1, "version", "The other"));

		PageDraft none = his.saved(page(section("", SR, "The other", EN, false, "person")), VERSION);
		assertThat(proposed(none).en().heading()).isEmpty();
		assertThat(proposed(none).dropped()).containsExactly("The other");
	}

	/** A section taken out and put back is the version's again; one that never was in it begins with nothing known. */
	@Test
	void aSectionPutBackBeginsFromTheVersion() {
		PageDraft without = PageDraft.begun(VERSION).saved(page(), VERSION);
		assertThat(without.beside()).isEmpty();
		assertThat(saved(without, SR, EN).beside()).isEqualTo(PageDraft.begun(VERSION).beside());

		PageText nothing = page();
		PageDraft fresh = PageDraft.begun(nothing).saved(page(section("Naslov", SR, "", "", false, "person")), nothing);
		assertThat(fresh.englishOf("s1", nothing).texts()).hasSize(4);
	}

	private static final int THE_LONGEST = 20_000;

	/** So many lines as fit, each with its number where it is asked for. */
	private static String lines(String words, boolean numbered, int from) {
		StringBuilder text = new StringBuilder();

		for (int at = from; text.length() + words.length() + 7 < THE_LONGEST; at++) {
			text.append(words).append(numbered ? at : "").append('\n');
		}

		return text.toString();
	}

	private static String everyOther(String text) {
		String[] lines = text.split("\n", -1);
		IntStream.range(0, lines.length).filter(at -> at % 2 == 0).forEach(at -> lines[at] = lines[at].isEmpty() ? "" : at + "" + lines[at].charAt(0));

		return String.join("\n", lines);
	}

	/**
	 * A draft is saved while its writer waits. Every line of the longest section is asked about every other one here, in
	 * whatever way they differ, and none of it may take a second: neither the save nor what is then asked of it.
	 */
	@ParameterizedTest
	@CsvSource({"'',true", "'',false", "a ,true", "a,false", "'- a ',true", "'1. a ',true", "'|a|',true", "'a b c d e f g h i j ',true",
			"'a b c d e f g h i j k l m n o p q r s ',true",
			"'---',false", "' ',false", "'[[gallery]]',false"})
	void theLongestSectionIsSavedInUnderASecondWhateverItIsMadeOf(String words, boolean numbered) {
		String sr = lines(words, numbered, 1);
		String en = lines(words + (words.contains("a") ? "b" : ""), numbered, 1);
		PageText version = page(section("N", sr, "H", en, true, "person"));
		List<Words> saves = List.of(new Words(lines(words, numbered, 7), en), new Words(lines(words, numbered, 7), lines(words, numbered, 5000)),
				new Words(lines("x" + words, numbered, 1), en), new Words(lines("w" + words, numbered, 1), en), new Words(everyOther(sr), en),
				new Words(sr, everyOther(en)), new Words("Ništa.", "Nothing."), new Words(sr, "Nothing."), new Words(lines("x" + words, numbered, 1), lines("y" + words, numbered, 1)),
				new Words(sr, lines("y" + words, numbered, 1)), new Words("", ""), new Words(sr, en), new Words(sr, lines("z" + words, numbered, 1)));
		PageDraft[] draft = {PageDraft.begun(version)};

		for (Words save : saves) {
			for (String origin : List.of("person", "machine")) {
				PageDraft before = draft[0];
				PageText sent = page(section("N", save.heading(), "H", save.body(), "machine".equals(origin), origin));

				UnderASecond.is(() -> {
					draft[0] = before.saved(sent, version);
					EnglishOfASection asked = draft[0].englishOf("s1", version);
					asked.with(asked.texts());
				}, () -> words + " " + saves.indexOf(save) + " " + origin);
			}
		}
	}

	/** A draft may be saved any number of times: what it puts aside has a measure, and the newest is what stays. */
	@Test
	void whatIsPutAsideHasAMeasure() {
		String[] serbian = IntStream.range(0, 40).mapToObj(at -> "Pasus broj " + at + " " + "a".repeat(400)).toArray(String[]::new);
		PageText version = page(section("N", String.join("\n\n", serbian), "H", "", true, "person"));
		PageDraft draft = PageDraft.begun(version);

		for (int round = 0; round < 6; round++) {
			int of = round;
			String english = String.join("\n\n", IntStream.range(0, 40).mapToObj(at -> "His " + of + " paragraph " + at + " " + "b".repeat(1500)).toList());
			draft = draft.saved(page(section("N", String.join("\n\n", serbian), "H", english, false, "person")), version);
			draft = draft.saved(page(section("N", "Ništa.", "H", "Nothing.", false, "person")), version);
		}

		List<EnglishBeside.Pair> aside = draft.beside().get("s1").body().aside();
		assertThat(aside.stream().mapToInt(one -> one.serbian().length() + one.english().length()).sum())
				.isBetween(EnglishBeside.ASIDE_AT_MOST / 2, EnglishBeside.ASIDE_AT_MOST);
		assertThat(aside).allSatisfy(one -> assertThat(one.english()).startsWith("His 5"));
	}
}
