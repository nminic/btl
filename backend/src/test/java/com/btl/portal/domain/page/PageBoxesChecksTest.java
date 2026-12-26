package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageDraftChecks.Finding;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.UnaryOperator;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What stops boxes from being published, what their writer is told, and what they change of the version: always asked of a
 * box that is neither the first nor alone, so a finding that names another one is wrong here.
 */
class PageBoxesChecksTest {

	private static final String RULEBOOK = PageDraftChecks.THE_RULEBOOK;

	private static final LocalDate IN_THE_SEASON = LocalDate.of(2027, 5, 4);

	private static final LocalDate ITS_FIRST_DAY = LocalDate.of(2028, 1, 1);

	private static final Section S1 = box("s1", "Prva", "", "");

	private static final Section C1 = box("clan-1", "Jedan", "Tekst jedan.", "Text one.");

	private static final Section C7 = box("clan-7", "Sedam", "Po članu [[#clan-1]].", "Under Article [[#clan-1]].");

	private static final Section S2 = box("s2", "Druga", "", "");

	private static final Section C58 = box("clan-58", "Sponzorske nagrade", "Nagrade.", "Awards.");

	private static final PageBoxes BEFORE = rulebook(S1, C1, C7, S2, C58);

	private static Section box(String key, String heading, String sr, String en) {
		return new Section(key, null, new Words(heading, sr), new Words(heading + " in English", en), true, PageText.BY_A_PERSON);
	}

	private static Section drawn(Section box, String gallery) {
		return new Section(box.key(), gallery, new Words(box.sr().heading(), "[[gallery]]"), new Words(box.en().heading(), "[[gallery]]"), true, box.englishOrigin());
	}

	private static PageBoxes rulebook(Section... boxes) {
		return page(RULEBOOK, boxes);
	}

	private static PageBoxes page(String slug, Section... boxes) {
		Set<String> articles = new HashSet<>();
		Arrays.stream(boxes).map(Section::key).filter(key -> !key.startsWith("s")).forEach(articles::add);

		return new PageBoxes(slug, new PageText(new Pair("Naslov", "Title"), Arrays.asList(boxes)), articles);
	}

	/** Everything that is found but the drawings, which these short pages do without. */
	private static List<Finding> refusals(PageBoxes boxes) {
		return PageBoxesChecks.refusals(boxes).first().stream()
				.filter(one -> !(one.what().equals(PageDraftChecks.THE_DRAWING_IS_MISSING) && one.section() == null)).toList();
	}

	private static List<Finding> warnings(PageBoxes boxes) {
		return PageBoxesChecks.warnings(BEFORE, boxes, ITS_FIRST_DAY).first();
	}

	private static List<String> changes(PageBoxes boxes) {
		return PageBoxesChecks.changesFrom(BEFORE, boxes).stream().map(one -> one.section() + " " + one.what()).toList();
	}

	@Test
	void aSectionWithArticlesNeedsNoTextOfItsOwnAndEverythingElseDoes() {
		assertThat(refusals(BEFORE)).isEmpty();
		assertThat(refusals(rulebook(S1, C1, S2))).containsExactly(new Finding("theSectionIsEmpty", "s2", "sr", null),
				new Finding("theSectionIsEmpty", "s2", "en", null));
		assertThat(refusals(rulebook(S1, C1, box("a", "Bez teksta", "", "b"), box("b", "", "c", "d"))))
				.containsExactly(new Finding("theSectionIsEmpty", "a", "sr", null), new Finding("theSectionIsEmpty", "b", "sr", null));
		assertThat(refusals(rulebook(S1, C1, box("s2", "", "", ""), C58))).contains(new Finding("theSectionIsEmpty", "s2", "sr", null));
	}

	@Test
	void aReferenceToABoxThatWentIsRefusedInTheLanguageItStandsIn() {
		assertThat(refusals(rulebook(S1, C7, S2, C58))).containsExactly(new Finding("theReferenceLeadsNowhere", "clan-7", "sr", "clan-1"),
				new Finding("theReferenceLeadsNowhere", "clan-7", "en", "clan-1"));
		assertThat(refusals(rulebook(S1, C1, box("a", "Vidi [[#clan-1]]", "a", "b"))))
				.contains(new Finding("theReferenceLeadsNowhere", "a", "sr", "clan-1"));
	}

	/** A reader would get „17” of an article 1 and one 7. A letter, a mark or a space beside a number leaves it that number. */
	@Test
	void aReferenceWhoseNumberRunsIntoAnotherIsRefused() {
		Map.of("Vidi [[#clan-1]][[#clan-7]].", "clan-1", "Vidi [[#clan-7]]0.", "clan-7", "Vidi 1[[#clan-7]].", "clan-7",
				"[[#clan-1]] [[#clan-7]][[#clan-1]][[#clan-1]]", "clan-7 clan-1").forEach((body, keys) -> {
			assertThat(refusals(rulebook(S1, C1, C7, box("a", "Nov", body, "b")))).as(body).extracting(Finding::toString)
					.containsExactly(Arrays.stream(keys.split(" ")).map(key -> new Finding("theReferenceRunsIntoANumber", "a", "sr", key).toString()).toArray(String[]::new));
			assertThat(refusals(rulebook(S1, C1, C7, box("a", "Nov", "b", body)))).as(body).extracting(Finding::language).containsOnly("en");
		});

		assertThat(refusals(rulebook(S1, C1, C7, box("a", "Nov", "a[[#clan-1]]b, [[#clan-7]]/[[#clan-1]], [[#clan-1]].5 i [[#clan-7]]\n[[#clan-1]] 7", "b")))).isEmpty();
	}

	/** „### Član 5. …”, however it is written, and with a reference in the place of the number. */
	@Test
	void anArticleTypedIntoTheTextOfABoxIsRefused() {
		for (String typed : List.of("### Član 5. Pet", "## član 5", "Pre.\n\n#### ČLAN 5. Pet\n\nPosle.", "### Član [[#clan-1]]. Pet", "### Article 5. Five")) {
			assertThat(refusals(rulebook(S1, C1, box("a", "Nov", typed, "b"), C58))).as(typed)
					.extracting(Finding::what, Finding::section, Finding::language)
					.containsExactly(org.assertj.core.groups.Tuple.tuple("anArticleIsTypedInTheText", "a", "sr"));
		}

		assertThat(refusals(rulebook(S1, C1, box("a", "Nov", "### Članovi porodice\n\n### Podnaslov\n\nČlan 5. ne važi.", "b"), C58))).isEmpty();
	}

	/** What is asked of every text is asked of a box and named by it, over the text as it will be read. */
	@Test
	void whatIsAskedOfEveryTextIsAskedOfABox() {
		Section unread = new Section("clan-7", null, C7.sr(), C7.en(), false, "person");

		assertThat(refusals(rulebook(S1, C1, unread, box("a", "Nov", "Vidi [ovo](/nema-toga).", "<b>b</b>"))))
				.containsExactly(new Finding("theEnglishWasNotReviewed", "clan-7", "en", null),
						new Finding("thePortalHasNoSuchAddress", "a", "sr", "/nema-toga"), new Finding("theTextCarriesHtml", "a", "en", "<b>"));
	}

	@Test
	void aSectionHasOneDrawingAtTheMost() {
		assertThat(PageBoxesChecks.refusals(rulebook(S1, drawn(C1, "prices"), S2, drawn(C58, "ducats"))).first()).isEmpty();
		assertThat(PageBoxesChecks.refusals(rulebook(S1, drawn(C1, "prices"), drawn(C7, "ducats"))).first())
				.containsExactly(new Finding("theSectionHasTwoDrawings", "clan-7", null, "ducats"));
	}

	/** One that stood in this box in the version was published so, and is not said again. */
	@Test
	void aNumberThatWasTypedIsSaidWhereItIsNew() {
		PageBoxes before = rulebook(S1, C1, box("clan-7", "Sedam", "Po članu 12 Statuta.", "Under Article 12."));
		PageBoxes now = rulebook(S1, box("clan-1", "Član 3 i ostali", "Po  članu 12 Statuta.", "One."),
				box("clan-7", "Sedam", "Po članu 12 Statuta, i sekciji 3.", "Under Article 12."), box("s2", "4. Druga", "a", "b"));

		assertThat(PageBoxesChecks.warnings(before, now, ITS_FIRST_DAY).first()).filteredOn(one -> one.what().equals("theNumberIsTyped"))
				.containsExactly(new Finding("theNumberIsTyped", "clan-1", "sr", "Član 3 i ostali"),
						new Finding("theNumberIsTyped", "clan-1", "sr", "članu 12"),
						new Finding("theNumberIsTyped", "clan-1", "en", "Član 3 i ostali in English"), new Finding("theNumberIsTyped", "clan-7", "sr", "sekciji 3"),
						new Finding("theNumberIsTyped", "s2", "sr", "4. Druga"), new Finding("theNumberIsTyped", "s2", "en", "4. Druga in English"));
		assertThat(warnings(BEFORE)).isEmpty();
	}

	/** Elsewhere than in the rulebook an article is one of a law. */
	@Test
	void anArticleOfALawIsNoNumberOfTheTerms() {
		PageBoxes terms = page("uslovi-koriscenja", box("s1", "Prva", "a", "b"), box("s2", "Druga", "Član 5 Zakona i sekcija 1.", "Article 5."));

		assertThat(PageBoxesChecks.warnings(page("uslovi-koriscenja", box("s1", "Prva", "a", "b")), terms, IN_THE_SEASON).first())
				.containsExactly(new Finding("theNumberIsTyped", "s2", "sr", "sekcija 1"));

		PageBoxes word = page("rec-predsednika", box("s1", "1. Reč", "Sekcija 1.\n\nSportsko udruženje BTL", "a"));
		assertThat(PageBoxesChecks.warnings(word, page("rec-predsednika", box("s2", "1. Reč", "Sekcija 1.\n\nSportsko udruženje BTL", "a")), IN_THE_SEASON).first()).isEmpty();
	}

	@Test
	void aTypedSignatureAndATypedDayAreSaid() {
		assertThat(warnings(rulebook(S1, C1, C7, S2, C58, box("a", "Nov", "Tekst.\n\n**Sportsko udruženje BTL**\nPoslednja izmena: 1.1.2027.", "The BTL sports association runs it."))))
				.containsExactly(new Finding("theDateIsTypedInTheText", "a", "sr", "Poslednja izmena: 1.1.2027."),
						new Finding("theSignatureIsTyped", "a", "sr", "**Sportsko udruženje BTL**"));
	}

	@Test
	void theTwoLanguagesReferringToDifferentBoxesIsSaidOfTheBox() {
		assertThat(warnings(rulebook(S1, C1, C7, S2, C58, box("a", "Nov", "Vidi [[#s2]], [[#clan-1]] i [[#clan-7]].", "See [[#clan-7]], [[#s2]] and [[#clan-1]]."),
				box("b", "Nov", "Vidi [[#clan-1]].", "See [[#clan-7]]."))))
				.containsExactly(new Finding("theLanguagesReferToDifferentBoxes", "b", null, null));
	}

	/** Others before it change nothing in it, and another title does not make it another article. */
	@Test
	void anArticleThePortalComputesIsKnownByItsKey() {
		Section added = box("a", "Nov", "a", "b");

		assertThat(warnings(rulebook(S1, C1, added, C7, S2, C58))).isEmpty();
		assertThat(warnings(rulebook(S1, C1, box("clan-7", "Drugačije", C7.sr().body(), C7.en().body()), S2, C58)))
				.containsExactly(new Finding("thePortalComputesThisArticle", "clan-7", null, "Sedam"));
		assertThat(warnings(rulebook(S1, C1, S2, C58))).containsExactly(new Finding("thePortalComputesThisArticle", null, null, "Sedam"));
		assertThat(warnings(rulebook(S1, C1, box("clan-7", "Sedam", C7.sr().body(), "Better [[#clan-1]]."), S2, C58))).isEmpty();
	}

	/** The list by numbers and the list by titles are of the same articles of the rulebook the portal starts from. */
	@Test
	void theComputedArticlesAreTheOnesNamedByTheirTitles() {
		PageText rulebook = PageBoxes.of(RULEBOOK, TheWrittenPages.rulebook(), null, null).boxes().text();

		assertThat(PageBoxesChecks.COMPUTED).hasSize(PageDraftChecks.COMPUTED.size());
		assertThat(PageBoxesChecks.COMPUTED.stream().map(key -> rulebook.sectionOf(key).sr().heading()))
				.containsExactlyInAnyOrderElementsOf(PageDraftChecks.COMPUTED);
		assertThat(rulebook.sectionOf(PageBoxesChecks.MAY_CHANGE_DURING_THE_SEASON).sr().heading())
				.isEqualTo(PageDraftChecks.MAY_CHANGE_DURING_THE_SEASON);
	}

	/** „U toku sezone se ne menja, osim člana 58”: that one, wherever it stands and whatever it is called. */
	@Test
	void theOneArticleThatMayChangeDuringTheSeasonStaysThatOne() {
		Section awards = box("clan-58", "Sponzorske nagrade", "Druge nagrade.", "Other awards.");

		assertThat(PageBoxesChecks.changesDuringItsSeason(BEFORE, rulebook(S1, C1, C7, S2, awards), IN_THE_SEASON)).isFalse();
		assertThat(PageBoxesChecks.changesDuringItsSeason(BEFORE, rulebook(S1, C1, C7, S2, C58), IN_THE_SEASON)).isFalse();

		/* It is the 60th now, and it is the one the version calls otherwise. */
		PageBoxes before = rulebook(S1, C1, box("a", "Sponzorske nagrade", "Nije ovaj.", "Not this."), S2, box("clan-58", "Nagrade", "Nagrade.", "Awards."));
		assertThat(PageBoxesChecks.changesDuringItsSeason(before, rulebook(S1, C1, box("a", "Sponzorske nagrade", "Nije ovaj.", "Not this."), S2,
				box("clan-58", "Nagrade", "Druge.", "Awards.")), IN_THE_SEASON)).isFalse();
		assertThat(PageBoxesChecks.changesDuringItsSeason(before, rulebook(S1, C1, box("a", "Sponzorske nagrade", "Menja se.", "Not this."), S2,
				box("clan-58", "Nagrade", "Nagrade.", "Awards.")), IN_THE_SEASON)).isTrue();
		assertThat(PageBoxesChecks.changesDuringItsSeason(BEFORE, rulebook(S1, C1, C7, S2, box("clan-58", "Nov naslov", "Nagrade.", "Awards.")), IN_THE_SEASON)).isTrue();
		assertThat(PageBoxesChecks.changesDuringItsSeason(BEFORE, rulebook(S1, C7, C1, S2, C58), IN_THE_SEASON)).isTrue();
		assertThat(PageBoxesChecks.changesDuringItsSeason(BEFORE, rulebook(S1, C7, C1, S2, C58), ITS_FIRST_DAY)).isFalse();

		assertThat(PageBoxesChecks.warnings(BEFORE, rulebook(S1, C7, C1, S2, C58), IN_THE_SEASON).first())
				.containsExactly(new Finding("theRulebookChangesDuringItsSeason", null, null, "2027"));
		assertThat(PageBoxesChecks.suggestedFrom(BEFORE, rulebook(S1, C7, C1, S2, C58), IN_THE_SEASON, null)).isEqualTo(ITS_FIRST_DAY);
		assertThat(PageBoxesChecks.suggestedFrom(BEFORE, rulebook(S1, C1, C7, S2, awards), IN_THE_SEASON, null)).isEqualTo(IN_THE_SEASON);
	}

	/** Only what somebody did is said, and an article is said to have moved where it was moved. */
	@Test
	void whatChangedIsSaidOfTheBoxItWasDoneTo() {
		Section added = box("a", "Nov", "a", "b");

		assertThat(changes(BEFORE)).isEmpty();
		assertThat(changes(rulebook(S1, added, C1, C7, S2, C58))).containsExactly("a new");
		assertThat(changes(rulebook(S1, C7, S2, C58))).containsExactly("clan-1 deleted");
		assertThat(changes(rulebook(S1, C1, S2, C7, C58))).containsExactly("clan-7 moved");
		assertThat(changes(rulebook(S1, C1, C7, C58, S2))).containsExactly("clan-58 moved");
		/* A section takes its articles with it, and they have not moved within it. */
		assertThat(changes(rulebook(S2, C58, S1, C1, C7))).hasSize(1).allMatch(one -> one.matches("s[12] moved"));
	}

	/** One of ten that was put elsewhere is the one that moved, forwards and backwards, and not the nine it passed. */
	@Test
	void ofManyOnlyTheOneThatWasMovedMoved() {
		List<Section> boxes = new ArrayList<>(List.of(S1));

		for (int at = 1; at < 11; at++) {
			boxes.add(box("clan-" + at, "Naslov " + at, "a", "b"));
		}

		UnaryOperator<List<Section>> down = all -> {
			all.add(9, all.remove(2));
			return all;
		};
		UnaryOperator<List<Section>> up = all -> {
			all.add(2, all.remove(9));
			return all;
		};
		PageBoxes before = rulebook(boxes.toArray(Section[]::new));

		assertThat(PageBoxesChecks.changesFrom(before, rulebook(down.apply(new ArrayList<>(boxes)).toArray(Section[]::new)))).extracting(PageText.Change::section).containsExactly("clan-2");
		assertThat(PageBoxesChecks.changesFrom(before, rulebook(up.apply(new ArrayList<>(boxes)).toArray(Section[]::new)))).extracting(PageText.Change::section).containsExactly("clan-9");
	}

	/** Said only of a reference that stood there and leads to what stood there. */
	@Test
	void aReferenceIsRenumberedWhereItStoodInTheVersionAndItsNumberIsAnother() {
		PageBoxes.Published version = PageBoxes.of(RULEBOOK, BEFORE.composed().text(), BEFORE.composed().outlines(), null);
		Section added = box("a", "Nov", "Vidi [[#clan-7]].", "See [[#clan-7]].");
		Section more = box("clan-7", "Sedam", "Po članu [[#clan-1]], [[#clan-1]] i [[#clan-58]].", "Under Article [[#clan-1]].");

		assertThat(PageBoxesChecks.renumbered(version, rulebook(S1, added, C1, more, S2, C58))).isEqualTo(new PageBoxesChecks.Renumbered(
				List.of(new PageBoxesChecks.NewNumber("clan-1", 1, 2), new PageBoxesChecks.NewNumber("clan-7", 2, 3), new PageBoxesChecks.NewNumber("clan-58", 3, 4)),
				List.of(new PageBoxesChecks.NewReference("clan-7", "sr", "clan-1", 1, 2), new PageBoxesChecks.NewReference("clan-7", "en", "clan-1", 1, 2))));
		assertThat(PageBoxesChecks.renumbered(version, BEFORE)).isEqualTo(new PageBoxesChecks.Renumbered(List.of(), List.of()));
	}

	@Test
	void theKeyOfAnOldArticleIsKnownByItsShape() {
		assertThat(List.of("clan-69", "clan-1")).allMatch(PageBoxesChecks::isOfAnOldArticle);
		assertThat(List.of("clan-", "clan-1a", "a-clan-1", "0b8f2f8e-7f0c-4d7e-9a11-1f2f3a4b5c6d")).noneMatch(PageBoxesChecks::isOfAnOldArticle);
	}
}
