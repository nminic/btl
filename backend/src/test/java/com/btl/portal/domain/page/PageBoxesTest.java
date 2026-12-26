package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageDraftChecks.Finding;
import com.btl.portal.domain.page.PageOutline.Reference;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A PAGE TAKEN APART INTO BOXES AND PUT TOGETHER AGAIN, over the four pages as they are and over texts made for one question
 * each. The runs of random edits are {@link EditsOfBoxes}; over what the migrations wrote they are run once more in
 * {@code PageBoxesApiTest}.
 */
class PageBoxesTest {

	private static final String RULEBOOK = PageDraftChecks.THE_RULEBOOK;

	private static final String TERMS = "uslovi-koriscenja";

	private static final String THE_WORD = "rec-predsednika";

	private static final PageBoxes.Published THE_RULEBOOK = PageBoxes.of(RULEBOOK, TheWrittenPages.rulebook(), null, null);

	private static Section box(String key, String heading, String sr, String en) {
		return new Section(key, null, new Words(heading, sr), new Words(heading + " in English", en), true, PageText.BY_A_PERSON);
	}

	private static PageBoxes page(String slug, Set<String> articles, Section... boxes) {
		return new PageBoxes(slug, new PageText(new Pair("Naslov", "Title"), Arrays.asList(boxes)), articles);
	}

	private static PageText text(Section... sections) {
		return new PageText(new Pair("Naslov", "Title"), Arrays.asList(sections));
	}

	private static List<String> keysOf(PageBoxes page) {
		return page.text().sections().stream().map(Section::key).toList();
	}

	/** The rulebook with its boxes in another order, or with others among them. */
	private static PageBoxes rulebook(UnaryOperator<List<Section>> edit, String... newArticles) {
		Set<String> articles = new HashSet<>(THE_RULEBOOK.boxes().articles());
		articles.addAll(List.of(newArticles));

		return new PageBoxes(RULEBOOK, new PageText(THE_RULEBOOK.boxes().text().title(),
				edit.apply(new ArrayList<>(THE_RULEBOOK.boxes().text().sections()))), articles);
	}

	private static PageBoxes withOneAfterTheEleventh() {
		return rulebook(boxes -> {
			boxes.add(placeOf(boxes, "clan-11") + 1, box("novi", "Povraćaj članarine", "Nov tekst.", "New text."));
			return boxes;
		}, "novi");
	}

	private static int placeOf(List<Section> boxes, String key) {
		return IntStream.range(0, boxes.size()).filter(at -> boxes.get(at).key().equals(key)).findFirst().orElseThrow();
	}

	/** Letter by letter, but for the line of the last change, which goes when a draft begins. */
	@Test
	void everyPageTakenApartAndPutTogetherIsTheSamePage() {
		assertThat(TheWrittenPages.all()).hasSize(4).allSatisfy((slug, page) ->
				assertThat(PageBoxes.of(slug, page, null, null).boxes().composed().text()).isEqualTo(page.undated().text()));
	}

	@Test
	void anArticleOfTheRulebookIsABoxAndElsewhereASectionIs() {
		assertThat(THE_RULEBOOK.boxes().articles()).hasSize(68)
				.isEqualTo(IntStream.rangeClosed(1, 68).mapToObj(number -> "clan-" + number).collect(java.util.stream.Collectors.toSet()));
		assertThat(keysOf(THE_RULEBOOK.boxes())).hasSize(19 + 68).startsWith("s1", "clan-1");

		Section first = THE_RULEBOOK.boxes().text().sectionOf("s1");
		assertThat(first.sr().heading()).isEqualTo("Uvodne odredbe");
		assertThat(first.sr().body()).isNotEmpty().doesNotContain("Član 1");
		assertThat(THE_RULEBOOK.boxes().text().sectionOf("s2").sr().body()).isEmpty();
		assertThat(THE_RULEBOOK.boxes().text().sectionOf("clan-58").sr().heading()).isEqualTo("Sponzorske nagrade");
		/* The ducats have no article, and the prices stand inside of one. */
		assertThat(THE_RULEBOOK.boxes().text().sectionOf("s18").gallery()).isEqualTo("ducats");
		assertThat(THE_RULEBOOK.boxes().text().sectionOf("clan-11").gallery()).isEqualTo("prices");
		assertThat(THE_RULEBOOK.boxes().text().sectionOf("s4").gallery()).isNull();

		PageBoxes terms = PageBoxes.of(TERMS, TheWrittenPages.all().get(TERMS), null, null).boxes();
		assertThat(terms.articles()).isEmpty();
		assertThat(terms.text().sections()).hasSize(11);
		assertThat(terms.text().sections().getLast().sr().body()).doesNotContain("Sportsko udruženje BTL").doesNotContain("Poslednja izmena").doesNotEndWith("\n");
	}

	@Test
	void theWordOfThePresidentHasNoNumberAndNoSignatureOfThePortal() {
		PageText word = TheWrittenPages.all().get(THE_WORD);
		PageBoxes.Published apart = PageBoxes.of(THE_WORD, word, null, null);

		assertThat(apart.boxes().numbers()).isEmpty();
		assertThat(apart.boxes().composed().text()).isEqualTo(word);
		assertThat(word.sections().getFirst().sr().body()).doesNotContain("Sportsko udruženje BTL");
		assertThat(page(THE_WORD, Set.of(), box("s1", "7. Reč", "Vidi [[#s1]].", "See.")).composed().text().sections().getFirst().sr())
				.isEqualTo(new Words("7. Reč", "Vidi ?."));
	}

	/** What the owner asked for, in the numbers the plan was accepted with. */
	@Test
	void anArticleAddedAfterTheEleventhMovesThoseBehindItAndEveryReferenceFollows() {
		PageBoxes edited = withOneAfterTheEleventh();
		PageBoxesChecks.Renumbered renumbered = PageBoxesChecks.renumbered(THE_RULEBOOK, edited);

		assertThat(renumbered.boxes()).hasSize(57).startsWith(new PageBoxesChecks.NewNumber("clan-12", 12, 13))
				.endsWith(new PageBoxesChecks.NewNumber("clan-68", 68, 69));
		assertThat(renumbered.references().stream().filter(one -> one.language().equals("sr")).map(one -> one.was() + ">" + one.is()))
				.containsExactlyInAnyOrder("13>14", "54>55", "55>56", "21>22", "34>35", "64>65", "58>59");
		assertThat(renumbered.references().stream().filter(one -> one.language().equals("en"))).hasSize(7);
		assertThat(PageBoxesChecks.changesFrom(THE_RULEBOOK.boxes(), edited)).extracting(PageText.Change::section, PageText.Change::what)
				.containsExactly(org.assertj.core.groups.Tuple.tuple("novi", PageText.NEW));

		PageText composed = edited.composed().text();
		String end = composed.sections().getLast().sr().body();
		assertThat(end).contains("osim člana 59").endsWith("\n\n---\n\nSportsko udruženje BTL");
		assertThat(composed.sections().getLast().en().body()).endsWith("\n\n---\n\nBTL sports association");
		assertThat(composed.sections().get(3).sr().body()).contains("### Član 11. Cena i rokovi", "### Član 12. Povraćaj članarine\n\nNov tekst.");
		assertThat(composed.sections().get(3).en().body()).contains("### Article 12. Povraćaj članarine in English\n\nNew text.");
	}

	/** The signature is behind the last section, whichever that is. */
	@Test
	void theSignatureStaysAtTheEndWhenTheLastSectionMovesAndWhenItGoes() {
		PageBoxes terms = PageBoxes.of(TERMS, TheWrittenPages.all().get(TERMS), null, null).boxes();
		List<Section> moved = new ArrayList<>(terms.text().sections());
		moved.addFirst(moved.removeLast());
		List<Section> gone = new ArrayList<>(terms.text().sections());
		gone.removeLast();

		for (List<Section> sections : List.of(moved, gone)) {
			PageText composed = new PageBoxes(TERMS, new PageText(terms.text().title(), sections), Set.of()).composed().text();

			assertThat(composed.sections()).filteredOn(one -> one.sr().body().contains("Sportsko udruženje BTL\n") || one.sr().body().endsWith("Sportsko udruženje BTL"))
					.containsExactly(composed.sections().getLast());
			assertThat(composed.sections().getLast().sr().body()).endsWith("\n\n---\n\nSportsko udruženje BTL");
		}

		assertThat(page(TERMS, Set.of(), box("s1", "Prazno", "", "")).composed().text().sections().getFirst().sr().body())
				.isEqualTo("---\n\nSportsko udruženje BTL");
		assertThat(PageBoxes.of(TERMS, page(TERMS, Set.of(), box("s1", "Prazno", "", "")).composed().text(), null, null).boxes().text()
				.sections().getFirst().sr().body()).isEmpty();
		assertThat(page(TERMS, Set.of()).composed().text().sections()).isEmpty();
	}

	@Test
	void whereverSomebodyPutsABoxTheNumbersTheReferencesAndTheSignatureAreRight() {
		TheWrittenPages.all().forEach((slug, page) -> {
			if (PageBoxes.isNumbered(slug)) {
				EditsOfBoxes.hold(PageBoxes.of(slug, page, null, null), slug.equals(RULEBOOK) ? 600 : 300, 25122026);
			}
		});
	}

	/**
	 * Whatever stands right beside a reference, its key takes the place of its own digits and of no other. Twelve sections, so
	 * the ninth has a digit more once one is put before it, and the tenth a digit more than the first.
	 */
	@ParameterizedTest
	@ValueSource(strings = { "[[#s5]][[#s6]]", "[[#s5]]0", "0[[#s5]]", "[[#s10]][[#s1]][[#s11]]", "[[#s9]]9 [[#s9]]", "a[[#s9]]b", "[[#s1]][[#s1]]",
			"[[#s5]][[#s6]]\n\n[[#s12]]1" })
	void aReferenceIsReadBackAsItsOwnDigitsWhateverStandsBesideIt(String body) {
		List<Section> boxes = new ArrayList<>(IntStream.rangeClosed(1, 12)
				.mapToObj(at -> box("s" + at, "Odeljak " + at, at == 3 ? body : "Tekst.", at == 3 ? "x" + body : "Text.")).toList());

		for (int more = 0; more < 2; more++) {
			PageBoxes page = page(TERMS, Set.of(), boxes.toArray(Section[]::new));
			PageBoxes.Composed composed = page.composed();

			assertThat(PageBoxes.of(TERMS, composed.text(), composed.outlines(), null).boxes()).isEqualTo(page);
			boxes.addFirst(box("nov", "Nov", "Nov tekst.", "New text."));
		}
	}

	/** What was typed whole may be numbered as somebody left it: from three on, and otherwise in the other language. */
	@Test
	void aReferenceIsFoundByTheNumberItsOwnLanguageSays() {
		PageText text = text(new Section("a", null, new Words("3. Prva", "Vidi sekcija 7 i sekcija 3."), new Words("4. One", "See Section 12 and Section 4."), true, PageText.BY_A_PERSON),
				new Section("b", null, new Words("7. Druga", "Tekst."), new Words("12. Two", "Text."), true, PageText.BY_A_PERSON));
		Section first = PageBoxes.of(TERMS, text, null, null).boxes().text().sectionOf("a");

		assertThat(first.sr().body()).isEqualTo("Vidi sekcija [[#b]] i sekcija [[#a]].");
		assertThat(first.en().body()).isEqualTo("See Section [[#b]] and Section [[#a]].");
	}

	/** A number typed with a zero before it is that number: what refers to the article refers to it all the same. */
	@Test
	void anArticleWhoseNumberWasTypedWithAZeroIsStillReferredTo() {
		PageText published = text(new Section("s1", null,
				new Words("1. Prva", "### Član 05. Pet\n\nTekst.\n\n### Član 6. Šest\n\nVidi član 5."),
				new Words("1. First", "### Article 05. Five\n\nText.\n\n### Article 6. Six\n\nSee Article 5."), true,
				PageText.BY_A_PERSON));
		Section sixth = PageBoxes.of(RULEBOOK, published, null, null).boxes().text().sectionOf("clan-6");

		assertThat(sixth.sr().body()).isEqualTo("Vidi član [[#clan-5]].");
		assertThat(sixth.en().body()).isEqualTo("See Article [[#clan-5]].");
	}

	/** Nobody can change what is remembered of a version, so what of it is not so is a number that stays typed. */
	@Test
	void aPlaceThatIsNotOfItsNumberIsLeftAsItIsTyped() {
		PageText text = text(box("s1", "1. Prva", "Vidi 2 i 2, pa 7.", "See 2."), box("s2", "2. Druga", "Tekst.", "Text."));
		PageOutline nothing = new PageOutline(List.of(), List.of(), List.of());

		for (List<Reference> wrong : List.of(List.of(new Reference(5, "s1")), List.of(new Reference(14, "s2")), List.of(new Reference(5, "nema")),
				List.of(new Reference(4, "s2")), List.of(new Reference(-1, "s2")), List.of(new Reference(400, "s2")))) {
			assertThat(PageBoxes.of(TERMS, text, List.of(new PageOutline(List.of(), wrong, wrong), nothing), null).boxes().text().sectionOf("s1").sr().body())
					.as("%s", wrong).isEqualTo("Vidi 2 i 2, pa 7.");
		}

		List<Reference> twice = List.of(new Reference(9, "s2"), new Reference(9, "s2"), new Reference(5, "s2"));
		assertThat(PageBoxes.of(TERMS, text, List.of(new PageOutline(List.of(), twice, List.of()), nothing), null).boxes().text().sectionOf("s1").sr().body())
				.isEqualTo("Vidi 2 i [[#s2]], pa 7.");
	}

	/** One section too few, and an article whose heading is not there in one of the languages: then the text is read alone. */
	@Test
	void whatIsRememberedOfAnotherTextIsNotAsked() {
		PageText text = text(new Section("s1", null, new Words("1. Prva", "### Član 1. Jedan\n\nA."), new Words("1. One", "Text."), true, PageText.BY_A_PERSON),
				box("s2", "2. Druga", "Vidi član 1.", "Text."));
		PageOutline nothing = new PageOutline(List.of(), List.of(), List.of());
		PageBoxes alone = PageBoxes.of(RULEBOOK, text, null, null).boxes();

		assertThat(alone.text().sectionOf("s2").sr().body()).isEqualTo("Vidi član [[#clan-1]].");
		assertThat(PageBoxes.of(RULEBOOK, text, List.of(nothing), null).boxes()).isEqualTo(alone);
		assertThat(PageBoxes.of(RULEBOOK, text, List.of(new PageOutline(List.of(new PageOutline.Article("drugi", null)), List.of(), List.of()), nothing), null)
				.boxes()).isEqualTo(alone);
		assertThat(keysOf(PageBoxes.of(RULEBOOK, text, List.of(new PageOutline(List.of(new PageOutline.Article("drugi", "sr")), List.of(), List.of()), nothing), null)
				.boxes())).containsExactly("s1", "drugi", "s2");
	}

	/** A number that was typed is a number, and the next draft does not take it for one of ours. */
	@Test
	void aTypedNumberStaysTypedBecauseTheOutlineDoesNotNameIt() {
		PageBoxes page = page(RULEBOOK, Set.of("clan-1", "clan-2"), box("s1", "Prva", "", ""),
				box("clan-1", "Jedan", "Po članu 2 Statuta i po članu [[#clan-2]], 2027.", "By Article 2 of the Statute."), box("clan-2", "Dva", "Tekst.", "Text."));
		PageBoxes.Composed composed = page.composed();

		assertThat(composed.text().sections().getFirst().sr().body())
				.startsWith("### Član 1. Jedan\n\nPo članu 2 Statuta i po članu 2, 2027.\n\n### Član 2. Dva\n\nTekst.");
		assertThat(composed.outlines()).containsExactly(new PageOutline(List.of(new PageOutline.Article("clan-1", null),
				new PageOutline.Article("clan-2", null)), List.of(new Reference(49, "clan-2")), List.of()));
		assertThat(PageBoxes.of(RULEBOOK, composed.text(), composed.outlines(), null).boxes()).isEqualTo(page);
		/* Where nothing is remembered, the words before the number are all there is to go by. */
		assertThat(PageBoxes.of(RULEBOOK, composed.text(), null, null).boxes().text().sectionOf("clan-1").sr().body())
				.isEqualTo("Po članu [[#clan-2]] Statuta i po članu [[#clan-2]], 2027.");
	}

	@Test
	void aReferenceIsFoundByItsWordInEveryCaseAndNothingElseIs() {
		String sr = "članom 1, Članu\n2, sekcije 1, odeljku 1, članu 9, člana 1a, člana 1.5, člana 58123, Učlan 1, sekcija 7. Po članu 2.";
		String en = "Article 1, articles 2, section 1, Sections 1, article 9, subsection 1.";
		PageText published = text(new Section("s1", null, new Words("1. Prva", "### Član 1. Prvi\n\n" + sr + "\n\n### Član 2. Drugi\n\nTekst."),
				new Words("1. First", "### Article 1. The first\n\n" + en + "\n\n### Article 2. The second\n\nText."), true, "person"));
		Section box = PageBoxes.of(RULEBOOK, published, null, null).boxes().text().sectionOf("clan-1");

		assertThat(box.sr().body()).isEqualTo("članom [[#clan-1]], Članu\n[[#clan-2]], sekcije [[#s1]], odeljku [[#s1]], članu 9, člana 1a, člana 1.5,"
				+ " člana 58123, Učlan 1, sekcija 7. Po članu [[#clan-2]].");
		assertThat(box.en().body()).isEqualTo("Article [[#clan-1]], articles [[#clan-2]], section [[#s1]], Sections [[#s1]], article 9, subsection 1.");
	}

	/** The box takes its drawing with it, and the section it left has none. */
	@Test
	void anArticleMovedToAnotherSectionTakesItsDrawing() {
		PageBoxes edited = rulebook(boxes -> {
			Section priced = boxes.remove(placeOf(boxes, "clan-11"));
			boxes.add(placeOf(boxes, "s3"), priced);
			return boxes;
		});
		List<Section> sections = edited.composed().text().sections();

		assertThat(sections.get(1).gallery()).isEqualTo("prices");
		assertThat(sections.get(3).gallery()).isNull();
		assertThat(PageBoxesChecks.refusals(edited).first()).isEmpty();
		assertThat(PageBoxesChecks.changesFrom(THE_RULEBOOK.boxes(), edited)).extracting(PageText.Change::section, PageText.Change::what)
				.containsExactly(org.assertj.core.groups.Tuple.tuple("clan-11", PageText.MOVED));
	}

	/** Marked in the English alone it is in that box, and marked nowhere in the one of the section. */
	@Test
	void aDrawingIsWhereItsPlaceIsMarked() {
		String serbian = "### Član 1. Prvi\n\nTekst.\n\n### Član 2. Drugi\n\nTekst.";
		String english = "### Article 1. One\n\nText.\n\n### Article 2. Two\n\n[[gallery]]";

		assertThat(PageBoxes.of(RULEBOOK, text(new Section("s1", "prices", new Words("1. A", serbian), new Words("1. A", english), true, "person")),
				null, null).boxes().text().sections()).extracting(Section::gallery).containsExactly(null, null, "prices");
		assertThat(PageBoxes.of(RULEBOOK, text(new Section("s1", "prices", new Words("1. A", serbian), new Words("1. A", serbian), true, "person")),
				null, null).boxes().text().sections()).extracting(Section::gallery).containsExactly("prices", null, null);
	}

	/** A section is one text again, so it was read where all of it was, and is a machine's where any of it is. */
	@Test
	void aSectionWasReadWhereEveryBoxInItWasAndIsAMachinesWhereAnyIs() {
		Section head = box("s1", "Prva", "", "");
		Section one = box("clan-1", "Jedan", "a", "b");
		Section unread = new Section("clan-2", null, one.sr(), one.en(), false, PageText.BY_A_MACHINE);

		assertThat(page(RULEBOOK, Set.of("clan-1", "clan-2"), head, one, unread, box("s2", "Druga", "a", "b")).composed().text().sections())
				.extracting(Section::englishReviewed, Section::englishOrigin)
				.containsExactly(org.assertj.core.groups.Tuple.tuple(false, "machine"), org.assertj.core.groups.Tuple.tuple(true, "person"));
	}

	private static Section typed(String sr, String en) {
		return new Section("s1", null, new Words("1. Prva", sr), new Words("1. First", en), true, "person");
	}

	private static PageBoxes.Published apart(String sr, String en, PageBoxes.Published before) {
		return PageBoxes.of(RULEBOOK, text(typed(sr, en)), null, before);
	}

	/** An article typed in one language alone keeps its words, in a box whose other half is empty. */
	@Test
	void anArticleOfOneLanguageIsABoxOfItsOwnAndGoesBackAsItWas() {
		String sr = "### Član 1. Jedan\n\nA.\n\n### Član 2. Samo srpski\n\nB.\n\n### Član 4. Četiri\n\nD.";
		String en = "Before.\n\n### Article 1. One\n\nA.\n\n### Article 3. Only English\n\nC.\n\n### Article 4. Four\n\nD.\n\n### Article 1. Again\n\nE.";
		PageBoxes.Published apart = apart(sr, en, null);

		assertThat(keysOf(apart.boxes()).subList(0, 5)).containsExactly("s1", "clan-1", "clan-3", "clan-2", "clan-4");
		assertThat(keysOf(apart.boxes()).get(5)).startsWith("c-").hasSize(34);
		assertThat(apart.boxes().text().sectionOf("clan-3").sr()).isEqualTo(new Words("", ""));
		assertThat(apart.boxes().text().sectionOf("clan-2").en()).isEqualTo(new Words("", ""));
		assertThat(apart.numbers()).containsEntry("clan-3", 3).containsEntry("clan-4", 4);

		PageBoxes.Composed composed = apart.boxes().composed();
		assertThat(composed.text().sections().getFirst().en().body()).startsWith("Before.\n\n### Article 1. One\n\nA.\n\n### Article 2. Only English\n\nC.\n\n### Article 4. Four");
		assertThat(composed.outlines().getFirst().articles()).extracting(PageOutline.Article::only).containsExactly(null, "en", "sr", null, "en");
		assertThat(PageBoxes.of(RULEBOOK, composed.text(), composed.outlines(), null).boxes()).isEqualTo(apart.boxes());
	}

	/** An article nobody has written yet stands in both languages, and one with a text and no title is not an empty one. */
	@Test
	void anUnfinishedArticleIsPutInAsItIs() {
		PageBoxes.Composed composed = page(RULEBOOK, Set.of("clan-1", "clan-2"), box("s1", "Prva", "", ""),
				new Section("clan-1", null, new Words("", ""), new Words(" ", ""), false, "person"),
				new Section("clan-2", null, new Words("Dva", "B."), new Words("", "B."), false, "person")).composed();

		assertThat(composed.outlines().getFirst().articles()).extracting(PageOutline.Article::only).containsExactly(null, null);
		assertThat(composed.text().sections().getFirst().sr().body()).startsWith("### Član 1.\n\n### Član 2. Dva\n\nB.");
		assertThat(composed.text().sections().getFirst().en().body()).startsWith("### Article 1.\n\n### Article 2.\n\nB.");
	}

	/** Which one it is: its number and its title, its title, its number in the same section, and otherwise a new one. */
	@Test
	void anArticleTypedWholeIsTheOneItWasInTheVersionBefore() {
		PageBoxes.Published before = apart("### Član 1. Jedan\n\nA.\n\n### Član 2. Dva\n\nB.\n\n### Član 3. Tri\n\nC.", "", null);
		PageBoxes.Published after = apart("### Član 1. Nov\n\nN.\n\n### Član 2. Jedan\n\nA.\n\n### Član 3. Tri\n\nC.\n\n### Član 4. Tri\n\nC.", "", before);

		/* The new first one took the number of the one that is second now, and the second one that went is nobody's. */
		assertThat(keysOf(after.boxes())).hasSize(5).startsWith("s1").contains("clan-1", "clan-3").doesNotContain("clan-2");
		assertThat(keysOf(after.boxes()).get(2)).isEqualTo("clan-1");
		assertThat(keysOf(after.boxes()).get(3)).isEqualTo("clan-3");
		assertThat(keysOf(after.boxes()).get(1)).startsWith("c-");

		PageBoxes.Published renamed = apart("### Član 1. Jedan\n\nA.\n\n### Član 2. Drugačije\n\nB.", "", before);
		assertThat(keysOf(renamed.boxes())).containsExactly("s1", "clan-1", "clan-2");

		/* The same draft is answered with the same keys until it is saved, and the English is asked where there is no Serbian. */
		assertThat(apart("### Član 1. Nov\n\nN.\n\n### Član 2. Jedan\n\nA.\n\n### Član 3. Tri\n\nC.\n\n### Član 4. Tri\n\nC.", "", before)).isEqualTo(after);
		PageBoxes.Published english = apart("", "### Article 1. One\n\nA.\n\n### Article 2. Two\n\nB.", null);
		assertThat(keysOf(apart("", "### Article 1. Zero\n\nZ.\n\n### Article 2. Two\n\nB.\n\n### Article 3. One\n\nA.", english).boxes()).subList(2, 4))
				.containsExactly("clan-2", "clan-1");
	}

	/** In another section the number says nothing: there it is another article. */
	@Test
	void aNumberInAnotherSectionIsAnotherArticle() {
		PageText then = text(new Section("s1", null, new Words("1. A", "### Član 1. Jedan"), new Words("", ""), true, "person"),
				new Section("s2", null, new Words("2. B", ""), new Words("", ""), true, "person"));
		PageText now = text(new Section("s1", null, new Words("1. A", ""), new Words("", ""), true, "person"),
				new Section("s2", null, new Words("2. B", "### Član 1. Drugi"), new Words("", ""), true, "person"));

		assertThat(keysOf(PageBoxes.of(RULEBOOK, now, null, PageBoxes.of(RULEBOOK, then, null, null)).boxes()).getLast()).startsWith("c-");
	}

	/** The key of a section that a writer once called so is not given to an article, and a made one is made until it is free. */
	@Test
	void noTwoBoxesHaveOneKey() {
		Section odd = new Section("clan-1", null, new Words("1. A", "### Član 1. Jedan\n\nA.\n\n### Član 1. Jedan\n\nB."), new Words("1. A", ""), true, "person");
		List<String> keys = keysOf(PageBoxes.of(RULEBOOK, text(odd), null, null).boxes());
		assertThat(keys).hasSize(3).doesNotHaveDuplicates().startsWith("clan-1");

		Section taken = new Section(keys.get(1), null, odd.sr(), odd.en(), true, "person");
		Section second = new Section("clan-1", null, new Words("2. B", ""), new Words("2. B", ""), true, "person");
		assertThat(keysOf(PageBoxes.of(RULEBOOK, text(taken, second), null, null).boxes())).hasSize(4).doesNotHaveDuplicates();
	}

	/** The numbers of a version are those its reader saw, however they were typed. */
	@Test
	void theNumbersOfAVersionAreTheOnesThatWereTyped() {
		PageBoxes.Published gap = PageBoxes.of(RULEBOOK, text(new Section("s1", null, new Words("3. Prva", "### Član 7. Sedam\n\nVidi član 7."),
				new Words("4. First", "### Article 7. Seven"), true, "person"), new Section("s2", null, new Words("Bez broja", "A"), new Words("None", "A"), true, "person")), null, null);

		assertThat(gap.numbers()).isEqualTo(Map.of("s1", 3, "clan-7", 7, "s2", 2));
		assertThat(PageBoxesChecks.renumbered(gap, gap.boxes())).isEqualTo(new PageBoxesChecks.Renumbered(
				List.of(new PageBoxesChecks.NewNumber("s1", 3, 1), new PageBoxesChecks.NewNumber("clan-7", 7, 1)),
				List.of(new PageBoxesChecks.NewReference("clan-7", "sr", "clan-7", 7, 1))));
	}

	/** A line of the last change and blank lines at the ends of a box are not of its text. */
	@ParameterizedTest
	@ValueSource(strings = { "\n\nTekst.\n\n", " \t\nTekst.  ", "Tekst." })
	void aBoxIsPutInWithoutTheBlankLinesAroundIt(String body) {
		assertThat(page(TERMS, Set.of(), box("s1", "Prva", body, "Text."), box("s2", " Druga ", "a", "b")).composed().text().sections())
				.extracting(one -> one.sr().heading() + "|" + one.sr().body())
				.containsExactly("1. Prva|Tekst.", "2. Druga|a\n\n---\n\nSportsko udruženje BTL");
	}

	@Test
	void aReferenceToNothingIsAQuestionMarkAndIsNotRemembered() {
		PageBoxes page = page(TERMS, Set.of(), box("s1", "Prva", "Sekcija [[#nema]] i [[#s1]].", "a"));

		assertThat(page.composed().text().sections().getFirst().sr().body()).startsWith("Sekcija ? i 1.");
		assertThat(page.composed().outlines().getFirst().sr()).containsExactly(new Reference(12, "s1"));
		assertThat(PageBoxesChecks.refusals(page).first()).containsExactly(new Finding(PageBoxesChecks.THE_REFERENCE_LEADS_NOWHERE, "s1", "sr", "nema"));
	}
}
