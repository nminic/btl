package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageDraftChecks.Finding;
import com.btl.portal.domain.page.PageDraftChecks.Findings;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

/**
 * What stops a page from being published and what its writer is only told.
 *
 * <p>Every rule is asked in the SECOND section of a page and in one language at a time, with the other language and the
 * other sections as they should be, so a finding that names the wrong place is as wrong as a missing one.
 */
class PageDraftChecksTest {

	private static final LocalDate IN_THE_SEASON = LocalDate.of(2027, 5, 4);

	private static final String TERMS = "uslovi-koriscenja";

	private static Section section(String key, String gallery, String sr, String en) {
		return new Section(key, gallery, new Words("Naslov " + key, sr), new Words("Heading " + key, en), true, "person");
	}

	private static PageText page(Section... sections) {
		return new PageText(new Pair("Naslov", "Title"), Arrays.asList(sections));
	}

	private static PageText terms(String sr, String en) {
		return page(section("s1", null, "Tekst", "Text"), section("s2", null, sr, en));
	}

	/** What is found where there is so little of it that nothing is left unnamed, which is asked every time. */
	private static List<Finding> all(Findings found) {
		assertThat(found.first()).hasSize(found.inAll());
		return found.first();
	}

	private static List<Finding> refusals(String slug, PageText text) {
		return all(PageDraftChecks.refusals(slug, page(), text));
	}

	private static List<Finding> warnings(String slug, PageText before, PageText text, LocalDate validFrom) {
		return all(PageDraftChecks.warnings(slug, before, text, validFrom));
	}

	/** Each kind up to its own number, so that a thousand links do not hide the one drawing that is missing. */
	@Test
	void whatIsFoundIsNamedUpToANumberOfEachKindAndTheRestIsCounted() {
		Findings found = PageDraftChecks.refusals("pravilnik", page(), terms("[a](x) ".repeat(26) + "[b](/nema) ".repeat(25), "<b>"));

		assertThat(found.inAll()).isEqualTo(26 + 25 + 1 + 2);
		assertThat(found.first()).filteredOn(one -> one.what().equals("theLinkIsNotAllowed")).hasSize(25);
		assertThat(found.first()).filteredOn(one -> one.what().equals("thePortalHasNoSuchAddress")).hasSize(25);
		assertThat(found.first()).filteredOn(one -> !one.what().contains("Link") && !one.what().contains("Address")).containsExactly(
				new Finding("theTextCarriesHtml", "s2", "en", "<b>"), new Finding("theDrawingIsMissing", null, null, "prices"),
				new Finding("theDrawingIsMissing", null, null, "ducats"));

		PageText text = terms("Po članu 7. ".repeat(40), "b");
		Findings warned = PageDraftChecks.warnings("pravilnik", text, text, IN_THE_SEASON);

		assertThat(warned.inAll()).isEqualTo(40);
		assertThat(warned.first()).hasSize(25).containsOnly(new Finding("theArticleReferredToDoesNotExist", "s2", "sr", "članu 7"));
	}

	@Test
	void aFindingQuotesTheBeginningOfALongTextAndNeverHalfACharacter() {
		assertThat(refusals(TERMS, terms("[a](" + "x".repeat(200) + ") [b](" + "y".repeat(201) + ") [c](" + "z".repeat(199)
				+ "\ud83c\udfc3)", "b"))).extracting(Finding::detail)
				.containsExactly("x".repeat(200), "y".repeat(200) + "\u2026", "z".repeat(199) + "\u2026");
	}

	@Test
	void aPageThatIsAsItShouldBeIsStoppedByNothing() {
		assertThat(refusals(TERMS, terms("Tekst", "Text"))).isEmpty();
	}

	@Test
	void aTitleASectionAndAPageMayNotBeEmptyInEitherLanguage() {
		assertThat(refusals(TERMS, new PageText(new Pair("Naslov", " "), terms("a", "b").sections())))
				.containsExactly(new Finding("theTitleIsEmpty", null, "en", null));
		assertThat(refusals(TERMS, new PageText(new Pair("", "Title"), terms("a", "b").sections())))
				.containsExactly(new Finding("theTitleIsEmpty", null, "sr", null));
		assertThat(refusals(TERMS, page())).containsExactly(new Finding("thePageHasNoSections", null, null, null));
		assertThat(refusals(TERMS, terms(" \n ", "Text")))
				.containsExactly(new Finding("theSectionIsEmpty", "s2", "sr", null));
		assertThat(refusals(TERMS, terms("Tekst", "")))
				.containsExactly(new Finding("theSectionIsEmpty", "s2", "en", null));
		assertThat(refusals(TERMS, page(section("s1", null, "a", "b"),
				new Section("s2", null, new Words("Naslov", "a"), new Words(" ", "b"), true, "person"))))
				.containsExactly(new Finding("theSectionIsEmpty", "s2", "en", null));
	}

	@ParameterizedTest
	@ValueSource(strings = {"/pravilnik", "/pravilnik?a=1", "/pravilnik#clan-58", "/", "/tim/neki-tim", "/takmicar/000001",
			"/BTL%20Statut.pdf", "mailto:info@balkanskatrkackaliga.net", "https://www.geonames.org/", "http://a.rs/x"})
	void aLinkThePageDrawsAndThePortalHasIsLetThrough(String address) {
		assertThat(refusals(TERMS, terms("Vidi [ovo](" + address + ").", "Text"))).isEmpty();
	}

	@ParameterizedTest
	@ValueSource(strings = {"javascript:alert", "JavaScript:alert", "data:text/html,x", "vbscript:x", "//zlo.rs", "/\\zlo.rs",
			"pravilnik", "www.primer.rs", "ftp://a.rs", "", "mailto:", "https://", "/pravilnik ", "https://a.rs x", "HTTPS://a.rs"})
	void aLinkThePageWouldNotDrawIsRefusedInTheLanguageItStandsIn(String address) {
		assertThat(refusals(TERMS, terms("Tekst", "See [this](" + address + ").")))
				.containsExactly(new Finding("theLinkIsNotAllowed", "s2", "en", address));
	}

	@ParameterizedTest
	@ValueSource(strings = {"/pravilnici", "/pravilnik/", "/sr/pravilnik", "/administracija", "/tim", "/BTL Statut.pdf",
			"/statut.pdf", "/api/pages"})
	void anAddressThePortalDoesNotHaveIsRefused(String address) {
		String reason = address.contains(" ") ? "theLinkIsNotAllowed" : "thePortalHasNoSuchAddress";

		assertThat(refusals(TERMS, terms("Vidi [ovo](" + address + ").", "Text")))
				.containsExactly(new Finding(reason, "s2", "sr", address));
	}

	@Test
	void everyLinkOfALineIsAskedAndOneWithNoWordsIsNone() {
		assertThat(refusals(TERMS, terms("[a](/pravilnik) i [b\\]c](x) i [](/pravilnik)", "[x] (y) [z]")))
				.containsExactly(new Finding("theLinkIsNotAllowed", "s2", "sr", "x"),
						new Finding("theLinkIsNotAllowed", "s2", "sr", "/pravilnik"));
	}

	/** A paragraph is all of its lines, and the page draws a link that is broken over two of them. */
	@Test
	void aLinkAndATagBrokenOverTwoLinesAreReadAsThePageReadsThem() {
		assertThat(refusals(TERMS, terms("Vidi [ovaj\ntekst](/nepostoji).", "Text")))
				.containsExactly(new Finding("thePortalHasNoSuchAddress", "s2", "sr", "/nepostoji"));
		assertThat(refusals(TERMS, terms("Tekst", "See [this\ntext](//zlo.example).")))
				.containsExactly(new Finding("theLinkIsNotAllowed", "s2", "en", "//zlo.example"));
		assertThat(refusals(TERMS, terms("Vidi [ovaj\n\ntekst](/nepostoji) i `[a](/nepostoji)` i \\[a](/nepostoji).", "Text")))
				.isEmpty();
		assertThat(refusals(TERMS, terms("Tekst <script\n>x", "Text")))
				.containsExactly(new Finding("theTextCarriesHtml", "s2", "sr", "<script\n>"));
		assertThat(refusals(TERMS, terms("Tekst x <y\n\ni y> x", "Text"))).isEmpty();
	}

	/** Vlasnik, 03.10.2026 (PDL P15): „Adresa sa „@” ili sa slovima van latinice u hostu ne postaje veza nego ostaje
	 *  običan tekst.” The page draws it as the brackets it is, so it is not published. */
	@ParameterizedTest
	@ValueSource(strings = {"https://balkan.example@zlo.example/", "http://balkan.example:80@zlo.example", "https://prim\u0435r.rs/",
			"https://primer.rs\u202e@zlo.example/p", "https://primer.rs/\u200bp", "https://prim%65r.rs/", "https://primer.rs\\@zlo.example",
			"https://primer.rs:99999/", "https://127.0.0.1/", "https://localhost/", "https://xn--a.rs/", "https:///primer.rs/",
			"mailto:a@b@primer.rs", "mailto:liga@primer", "mailto:www.liga@primer.rs", "mailto:liga@primer.rs?subject=x"})
	void anAddressThatOpensAnotherHostThanItSaysIsRefused(String address) {
		assertThat(refusals(TERMS, terms("Vidi [ovo](" + address + ").", "Text")))
				.contains(new Finding("theLinkIsNotAllowed", "s2", "sr", address));
	}

	@ParameterizedTest
	@ValueSource(strings = {"https://primer.rs/@ime", "https://primer.rs/Ni\u0161", "https://primer.rs:8443/x?y#z", "https://primer.rs:65535",
			"mailto:Ime.Prezime+liga@mail.primer.rs"})
	void anOddityBehindTheHostIsNoneOfItsBusiness(String address) {
		assertThat(refusals(TERMS, terms("Vidi [ovo](" + address + ").", "Text"))).isEmpty();
	}

	/** U+202E and the others of its kind are not seen, and make what stands behind them be read in another order. */
	@Test
	void aCharacterThatTurnsTheWordsAroundIsRefusedWhereverItStandsAndNamedByItsNumber() {
		for (char turn : "\u061c\u200e\u200f\u202a\u202b\u202c\u202d\u202e\u2066\u2067\u2068\u2069".toCharArray()) {
			String number = String.format("U+%04X", (int) turn);

			assertThat(refusals(TERMS, terms("Tekst", "Text" + turn + "txet")))
					.containsExactly(new Finding("theDirectionOfTheTextIsTurned", "s2", "en", number));
			assertThat(PageDraftChecks.turns("beleška" + turn)).isTrue();
		}

		assertThat(refusals(TERMS, new PageText(new Pair("Naslov", "Ti\u202etle"), terms("a", "b").sections())))
				.containsExactly(new Finding("theDirectionOfTheTextIsTurned", null, "en", "U+202E"));
		assertThat(refusals(TERMS, page(section("s1", null, "a", "b"),
				new Section("s2", null, new Words("N\u2067", "a"), new Words("H", "b"), true, "person"))))
				.containsExactly(new Finding("theDirectionOfTheTextIsTurned", "s2", "sr", "U+2067"));
		assertThat(refusals(TERMS, terms("Čas\u00a0prvi\u200b", "Text"))).isEmpty();
		assertThat(PageDraftChecks.turns(null) || PageDraftChecks.turns("šta god")).isFalse();
	}

	@Test
	void aLongTextAfterAnOpenBracketIsWalkedAndNotRecursedInto() {
		assertThat(refusals(TERMS, terms("[" + "a\\".repeat(9_999), "Text"))).isEmpty();
	}

	@Test
	void htmlIsRefusedWhereverItStandsAndASignOfComparisonIsNotHtml() {
		assertThat(refusals(TERMS, terms("Tekst <script src=x>", "Text")))
				.containsExactly(new Finding("theTextCarriesHtml", "s2", "sr", "<script src=x>"));
		assertThat(refusals(TERMS, terms("Tekst", "Text </b> <!-- x -->")))
				.containsExactly(new Finding("theTextCarriesHtml", "s2", "en", "</b>"));
		assertThat(refusals(TERMS, terms("5 < 6 i 7 > 6, <3", "a <= b"))).isEmpty();
		assertThat(refusals(TERMS, new PageText(new Pair("<b>N</b>", "Title"), terms("a", "b").sections())))
				.containsExactly(new Finding("theTextCarriesHtml", null, "sr", "<b>"));
		assertThat(refusals(TERMS, page(section("s1", null, "a", "b"),
				new Section("s2", null, new Words("N", "a"), new Words("<i>H</i>", "b"), true, "person"))))
				.containsExactly(new Finding("theTextCarriesHtml", "s2", "en", "<i>"));
	}

	private static final Section PRICES = section("cena", "prices", "Cene\n[[gallery]]\nkraj", "Prices\n [[gallery]] \nend");
	private static final Section DUCATS = section("dukati", "ducats", "[[gallery]]", "[[gallery]]");

	@Test
	void theRulebookCarriesItsTwoDrawingsEachOnce() {
		assertThat(refusals("pravilnik", page(PRICES, DUCATS))).isEmpty();
		assertThat(refusals("pravilnik", page(PRICES)))
				.containsExactly(new Finding("theDrawingIsMissing", null, null, "ducats"));
		assertThat(refusals("pravilnik", page(PRICES, DUCATS, section("jos", "ducats", "[[gallery]]", "[[gallery]]"))))
				.containsExactly(new Finding("theDrawingIsThereTwice", "jos", null, "ducats"));
	}

	@Test
	void theMarkOfADrawingStandsOnceInEachLanguageOnALineOfItsOwn() {
		assertThat(refusals("pravilnik", page(PRICES, section("dukati", "ducats", "[[gallery]]", "Ovde [[gallery]]"))))
				.containsExactly(new Finding("theDrawingIsMissing", "dukati", "en", "ducats"));
		assertThat(refusals("pravilnik", page(PRICES, section("dukati", "ducats", "[[gallery]]\n[[gallery]]", "[[gallery]]"))))
				.containsExactly(new Finding("theDrawingIsThereTwice", "dukati", "sr", "ducats"));
	}

	@Test
	void aDrawingOfAnotherPageAndAMarkWithNoDrawingAreRefused() {
		assertThat(refusals(TERMS, page(section("s1", null, "a", "b"), DUCATS)))
				.containsExactly(new Finding("theDrawingIsNotOfThisPage", "dukati", null, "ducats"));
		assertThat(refusals(TERMS, terms("a", "b\n[[gallery]]")))
				.containsExactly(new Finding("theDrawingIsNotOfThisPage", "s2", "en", "[[gallery]]"));
	}

	private static List<Finding> warnings(PageText before, PageText text) {
		return warnings("pravilnik", before, text, IN_THE_SEASON);
	}

	@Test
	void aDateTypedInTheTextAndAnEnglishNobodyReadAgainAreSaid() {
		PageText before = terms("a", "b");

		assertThat(warnings(TERMS, before, before, IN_THE_SEASON)).isEmpty();
		assertThat(warnings(TERMS, before, terms("a\nPoslednja izmena : juče\nb", "b"), IN_THE_SEASON))
				.containsExactly(new Finding("theDateIsTypedInTheText", "s2", "sr", "Poslednja izmena : juče"));
		assertThat(warnings(TERMS, before, terms("a", "b, last amended: today"), IN_THE_SEASON))
				.containsExactly(new Finding("theDateIsTypedInTheText", "s2", "en", "b, last amended: today"));

		PageText unread = page(section("s1", null, "a", "b"),
				new Section("s2", null, new Words("N", "a"), new Words("H", "b"), false, "person"));

		assertThat(warnings(TERMS, before, unread, IN_THE_SEASON))
				.containsExactly(new Finding("theEnglishWasNotReviewed", "s2", "en", null));
		assertThat(warnings(TERMS, before, new PageText(new Pair("Nov", "Title"), before.sections()), IN_THE_SEASON))
				.containsExactly(new Finding("theEnglishWasNotReviewed", null, "en", null));
		assertThat(warnings(TERMS, before, new PageText(new Pair("Nov", "New"), before.sections()), IN_THE_SEASON))
				.isEmpty();
	}

	private static String articles(String word, String... titlesAndWords) {
		StringBuilder text = new StringBuilder("Uvod\n\n");

		for (int one = 0; one < titlesAndWords.length; one += 2) {
			text.append("### ").append(word).append(' ').append(titlesAndWords[one]).append("\n\n").append(titlesAndWords[one + 1])
					.append("\n\n");
		}

		return text.toString();
	}

	private static final String[] SR = {"1. Ko donosi pravilnik", "Liga.", "2. Izjednačenje", "Po broju.",
			"3. Sponzorske nagrade", "Po članu 2."};

	private static final String[] EN = {"1. Who adopts it", "The league.", "2. Ties", "By number.", "3. Sponsor awards",
			"Under Article 2."};

	private static PageText rulebook(String[] sr, String[] en) {
		return page(section("s1", null, articles("Član", Arrays.copyOf(sr, 2)), articles("Article", Arrays.copyOf(en, 2))),
				section("s2", null, articles("Član", Arrays.copyOfRange(sr, 2, sr.length)),
						articles("Article", Arrays.copyOfRange(en, 2, en.length))));
	}

	private static String[] with(String[] of, int at, String text) {
		String[] changed = of.clone();
		changed[at] = text;
		return changed;
	}

	@Test
	void articlesInOrderAndReferencesThatAreThereAreNotSpokenOf() {
		assertThat(warnings(rulebook(SR, EN), rulebook(SR, EN))).isEmpty();
		assertThat(PageDraftChecks.articlesIn(rulebook(SR, EN))).isEqualTo(3);
		assertThat(PageDraftChecks.articlesIn(terms("a", "b"))).isZero();
	}

	@Test
	void aNumberThatIsSkippedOrRepeatedIsSaidWhereItHappens() {
		assertThat(warnings(rulebook(SR, EN), rulebook(SR, with(EN, 4, "5. Sponsor awards"))))
				.containsExactly(new Finding("theArticlesAreNotNumberedInOrder", "s2", "en", "2 → 5"));
		assertThat(warnings(rulebook(SR, EN), rulebook(with(SR, 4, "2. Sponzorske nagrade"), EN)))
				.containsExactly(new Finding("theArticlesAreNotNumberedInOrder", "s2", "sr", "2 → 2"), DURING);
	}

	@ParameterizedTest
	@CsvSource({"Po članu 9.,članu 9", "Iz Člana  12 sledi,Člana 12", "član 4,član 4", "članom 7,članom 7"})
	void aReferenceToAnArticleThatIsNotThereIsSaid(String words, String detail) {
		assertThat(warnings(rulebook(with(SR, 5, words), EN), rulebook(with(SR, 5, words), EN)))
				.containsExactly(new Finding("theArticleReferredToDoesNotExist", "s2", "sr", detail));
	}

	@Test
	void theSameInEnglishAndAMemberIsNotAnArticle() {
		assertThat(warnings(rulebook(SR, with(EN, 5, "Articles 8 and article 1")), rulebook(SR, with(EN, 5, "Articles 8 and article 1"))))
				.containsExactly(new Finding("theArticleReferredToDoesNotExist", "s2", "en", "Articles 8"));
		assertThat(warnings(rulebook(with(SR, 5, "Članarina 40, učlanjenih 50, članovima 2"), EN),
				rulebook(with(SR, 5, "Članarina 40, učlanjenih 50, članovima 2"), EN))).isEmpty();
	}

	@Test
	void anotherPageIsNotAskedAboutArticles() {
		assertThat(warnings(TERMS, rulebook(SR, EN), terms("### Član 7. Izjednačenje\n\nPo članu 9.", "b"),
				IN_THE_SEASON)).isEmpty();
	}

	private static final Finding DURING = new Finding("theRulebookChangesDuringItsSeason", null, null, "2027");

	@Test
	void anArticleThePortalComputesIsNamedWhenItsWordsChangeAndWhenItGoes() {
		assertThat(warnings(rulebook(SR, EN), rulebook(with(SR, 3, "Po imenu."), EN)))
				.containsExactly(new Finding("thePortalComputesThisArticle", "s2", null, "Izjednačenje"), DURING);
		assertThat(warnings(rulebook(SR, EN), rulebook(with(SR, 2, "2. Isti rezultat"), EN)))
				.containsExactly(new Finding("thePortalComputesThisArticle", null, null, "Izjednačenje"), DURING);
	}

	@Test
	void onlyTheArticleOnSponsorAwardsMayChangeDuringTheSeasonWithoutAWord() {
		assertThat(warnings(rulebook(SR, EN), rulebook(with(SR, 5, "Druge."), EN))).isEmpty();
		assertThat(warnings(rulebook(SR, EN), rulebook(with(SR, 1, "Savez."), EN))).containsExactly(DURING);

		List<String> more = new ArrayList<>(List.of(SR));
		more.addAll(List.of("4. Nov", "Tekst."));

		assertThat(warnings(rulebook(SR, EN), rulebook(more.toArray(String[]::new), EN))).containsExactly(DURING);
	}

	private static PageText serbianOf(PageText text, int section, String heading, String body) {
		List<Section> sections = new ArrayList<>(text.sections());
		Section was = sections.get(section);
		sections.set(section, new Section(was.key(), was.gallery(), new Words(heading, body), was.en(), true, "person"));

		return new PageText(text.title(), sections);
	}

	/** Wherever in the Serbian it stands (review of PR 982, S2): all of these passed without a word when only the articles
	 *  were compared. Each is changed alone, beside a sponsors' article that changed too and is not what is spoken of. */
	@Test
	void everyOtherChangeOfTheSerbianIsAChangeOfTheRulebook() {
		PageText before = rulebook(SR, EN);
		PageText sponsors = rulebook(with(SR, 5, "Druge."), EN);
		String first = sponsors.sections().get(0).sr().body();
		String second = sponsors.sections().get(1).sr().body();
		Section added = section("s3", null, "Pravilo bez broja.", "A rule without a number.");

		assertThat(List.of(
				new PageText(new Pair("Pravila", "Title"), sponsors.sections()),
				serbianOf(sponsors, 0, "Drugi naslov", first),
				serbianOf(sponsors, 0, "Naslov s1", first.replace("Uvod", "Uvod, i šta nije dozvoljeno")),
				serbianOf(sponsors, 1, "Naslov s2", second.replace("Uvod", "Uvod, i šta nije dozvoljeno")),
				serbianOf(sponsors, 1, "Naslov s2", second + "### Član 3a. Nov\n\nNovo pravilo."),
				serbianOf(sponsors, 1, "Naslov s2", second + "## Nov odeljak\n\nNovo pravilo."),
				serbianOf(sponsors, 1, "Naslov s2", second.replace("### Član 3. Sponzorske nagrade", "Sponzorske nagrade")),
				page(sponsors.sections().get(1), sponsors.sections().get(0)),
				page(sponsors.sections().get(0), sponsors.sections().get(1), added),
				page(sponsors.sections().get(1)),
				page(sponsors.sections().get(0), new Section("s2", "prices", sponsors.sections().get(1).sr(),
						sponsors.sections().get(1).en(), true, "person"))))
				.allSatisfy(changed -> {
					assertThat(warnings(before, changed)).contains(DURING);
					assertThat(PageDraftChecks.changesDuringItsSeason("pravilnik", before, changed, IN_THE_SEASON)).isTrue();
				});
		assertThat(warnings(before, sponsors)).isEmpty();
	}

	/** What may change ends where the next article begins, and what stands under that one is not the sponsors'. */
	@Test
	void theArticleBehindTheSponsorsOneIsNotTheirs() {
		PageText rules = rulebook(SR, EN);
		String second = rules.sections().get(1).sr().body();

		assertThat(PageDraftChecks.changesDuringItsSeason("pravilnik", serbianOf(rules, 1, "Naslov s2", second + "\n\n### Član 4. Nov\n\nStaro."),
				serbianOf(rules, 1, "Naslov s2", second + "\n\n### Član 4. Nov\n\nNovo."), IN_THE_SEASON)).isTrue();
	}

	/** The Serbian binds, so a better English of any of it is no change of the rulebook; and the line of the last change,
	 *  which every draft begins without, is none either. */
	@Test
	void theEnglishAloneAndTheLineOfTheLastChangeAreNotAChangeOfTheRulebook() {
		PageText before = rulebook(SR, EN);
		PageText english = rulebook(SR, with(EN, 1, "The union."));
		PageText dated = serbianOf(before, 1, "Naslov s2", before.sections().get(1).sr().body() + "\nPoslednja izmena: 21.11.2026.");

		assertThat(warnings(before, new PageText(new Pair("Naslov", "Rules"), english.sections()))).isEmpty();
		assertThat(PageDraftChecks.changesDuringItsSeason("pravilnik", dated,
				new PageText(before.title(), dated.undated().text().sections()), IN_THE_SEASON)).isFalse();
	}

	/** Today, and the first day of the next season for the rulebook changed in this one; never before what is scheduled. */
	@ParameterizedTest
	@CsvSource({"pravilnik,1,2027-05-04,,2028-01-01", "pravilnik,5,2027-05-04,,2027-05-04", "uslovi-koriscenja,1,2027-05-04,,2027-05-04",
			"pravilnik,1,2026-12-23,,2026-12-23", "pravilnik,1,2027-01-01,,2027-01-01", "pravilnik,1,2027-05-04,2028-02-01,2028-02-01",
			"pravilnik,1,2027-05-04,2027-06-01,2028-01-01", "pravilnik,5,2027-05-04,2027-06-01,2027-06-01",
			"pravilnik,5,2027-05-04,2027-04-01,2027-05-04"})
	void theDayThatIsOfferedKeepsTheRulebookForTheNextSeason(String slug, int line, LocalDate today, LocalDate latest, LocalDate offered) {
		assertThat(PageDraftChecks.suggestedFrom(slug, rulebook(SR, EN), rulebook(with(SR, line, "Savez."), EN), today, latest))
				.isEqualTo(offered);
	}

	private static Section english(String key, String sr, String en, boolean reviewed, String origin) {
		return new Section(key, null, new Words("Naslov " + key, sr), new Words("Heading " + key, en), reviewed, origin);
	}

	/**
	 * The machine's English that nobody read stops the text, and is not warned of besides. What a person wrote, or left
	 * standing under another Serbian, and what was read once in the version before, is only warned of.
	 */
	@Test
	void theMachinesEnglishThatNobodyReadIsRefusedAndAnyOtherIsWarnedOf() {
		PageText before = page(english("s1", "a", "one", true, "machine"), english("s2", "b", "two", false, "machine"),
				english("s3", "c", "three", true, "machine"));
		PageText text = page(english("s1", "a", "machine one", false, "machine"), english("s2", "x", "two", false, "machine"),
				english("s3", "x", "three", false, "machine"), english("s4", "d", "four", false, "machine"),
				english("s5", "e", "five", true, "machine"), english("s6", "f", "six", false, "person"));

		assertThat(all(PageDraftChecks.refusals(TERMS, before, text))).extracting(Finding::what, Finding::section, Finding::language)
				.containsExactly(tuple("theMachinesEnglishWasNotRead", "s1", "en"), tuple("theMachinesEnglishWasNotRead", "s2", "en"),
						tuple("theMachinesEnglishWasNotRead", "s4", "en"));
		assertThat(warnings(TERMS, before, text, IN_THE_SEASON)).extracting(Finding::what, Finding::section)
				.containsExactly(tuple("theEnglishWasNotReviewed", "s3"), tuple("theEnglishWasNotReviewed", "s6"));
	}

	/** The last section of a version ends with the line of its last change, and the draft's does not. */
	@Test
	void theEnglishThatWasReadIsTheSameWithoutTheLineOfItsLastChange() {
		PageText before = page(english("s1", "a", "one\nLast amended: 21.11.2026.", true, "machine"));
		PageText text = page(english("s1", "x", "one", false, "machine"));

		assertThat(PageDraftChecks.refusals(TERMS, before, text).first()).isEmpty();
		assertThat(warnings(TERMS, before, text, IN_THE_SEASON)).extracting(Finding::what).containsExactly("theEnglishWasNotReviewed");
	}

	@ParameterizedTest
	@CsvSource({"2026-12-31,false", "2027-01-01,false", "2027-01-02,true", "2027-12-31,true", "2028-01-01,false"})
	void theSeasonIsTheOneOfTheDayTheTextComesIntoForce(LocalDate validFrom, boolean said) {
		assertThat(warnings("pravilnik", rulebook(SR, EN), rulebook(with(SR, 1, "Savez."), EN), validFrom).size())
				.isEqualTo(said ? 1 : 0);
	}

	/** What asks for a reason is exactly what is warned of: another page, another article and another day are not. */
	@ParameterizedTest
	@CsvSource({"pravilnik,1,2027-06-01,true", "pravilnik,1,2028-01-01,false", "pravilnik,1,2028-03-01,true",
			"pravilnik,5,2027-06-01,false", "uslovi-koriscenja,1,2027-06-01,false"})
	void whatAsksForAReasonIsWhatIsWarnedOf(String slug, int line, LocalDate validFrom, boolean asked) {
		PageText before = rulebook(SR, EN);
		PageText after = rulebook(with(SR, line, "Savez."), EN);

		assertThat(PageDraftChecks.changesDuringItsSeason(slug, before, after, validFrom)).isEqualTo(asked);
		assertThat(warnings(slug, before, after, validFrom).stream().map(Finding::what)
				.anyMatch(PageDraftChecks.THE_RULEBOOK_CHANGES_DURING_ITS_SEASON::equals)).isEqualTo(asked);
		assertThat(PageDraftChecks.changesDuringItsSeason(slug, before, before, validFrom)).isFalse();
	}
}
