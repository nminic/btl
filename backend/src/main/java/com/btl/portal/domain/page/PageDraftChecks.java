package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import com.btl.portal.domain.season.SeasonClock;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * WHAT A DRAFT OF A WRITTEN PAGE IS ASKED BEFORE IT IS PUBLISHED.
 *
 * <p>Two lists. A <b>refusal</b> is something no reader could make sense of, or something a text may not carry: a drawing
 * that is missing, an empty section, a link that leads nowhere, HTML. A <b>warning</b> is a fact the writer should have in
 * front of him, and whether it is one he meant is his to say: a gap in the numbers of the articles, an article whose rule
 * the portal computes and will go on computing the old way. Nobody else reads the text before it is published (owner,
 * 23.12.2026), so these are the whole of the check.
 *
 * <p><b>What a link may be is one decision with two homes</b>: {@code addressOf} in
 * {@code frontend/src/components/markdownText.ts} decides what the page DRAWS as a link, and leaves the rest standing as
 * the words it is; here {@link WrittenLinks} reads the text the way the page does, so a text never carries a link the page
 * would not draw. One list of texts is read by both, and {@code PortalAddressesTest} holds the source of that function to
 * the one this was written from, so widening it and narrowing it both stop there. The descriptions of the events are not asked anything of the kind on the server.
 */
public final class PageDraftChecks {

	/**
	 * One thing found in a text.
	 *
	 * @param what     which, one of the names below
	 * @param section  the key of the section it stands in, or null where it is about the page
	 * @param language the language it stands in, or null where it is about both
	 * @param detail   what exactly: the address, the drawing, the numbers; null where there is nothing to add
	 */
	public record Finding(String what, String section, String language, String detail) {
	}

	/** How many findings of one kind are named. A kind is never left out for another one, however many there are of that.
	 *  Every section whose English was not reviewed is named: there is one of it for a section and no more, and the writer
	 *  goes through them one by one. */
	public static final int OF_ONE_KIND_AT_MOST = 25;

	/** How much of the text a finding quotes: enough to find the place by. */
	static final int A_DETAIL_AT_MOST = 200;

	/**
	 * What was found, and no more of it than a person reads. A text of the largest size can hold tens of thousands of
	 * things to say, each quoting a piece of it, so the list is stopped and the rest are counted.
	 *
	 * @param first the first {@link #OF_ONE_KIND_AT_MOST} of each kind, in the order they stand in
	 * @param inAll how many there are, those that are not named among them
	 */
	public record Findings(List<Finding> first, int inAll) {
	}

	/** Gathers {@link Findings}, and never holds what it will not name. */
	static final class Gathered {

		private final List<Finding> first = new ArrayList<>();

		private final Map<String, Integer> ofAKind = new HashMap<>();

		private int inAll;

		void add(String what, String section, String language, String detail) {
			inAll++;

			if (ofAKind.merge(what, 1, Integer::sum) <= OF_ONE_KIND_AT_MOST || THE_ENGLISH_WAS_NOT_REVIEWED.equals(what)) {
				first.add(new Finding(what, section, language, quoted(detail)));
			}
		}

		Findings all() {
			return new Findings(first, inAll);
		}

		/** Half of a character written in two is no character, and could not be answered with. */
		private static String quoted(String detail) {
			if (detail == null || detail.length() <= A_DETAIL_AT_MOST) {
				return detail;
			}

			return detail.substring(0, A_DETAIL_AT_MOST - (Character.isHighSurrogate(detail.charAt(A_DETAIL_AT_MOST - 1)) ? 1 : 0))
					+ "\u2026";
		}
	}

	/* Refusals. */
	public static final String THE_TITLE_IS_EMPTY = "theTitleIsEmpty";
	public static final String THE_PAGE_HAS_NO_SECTIONS = "thePageHasNoSections";
	public static final String THE_SECTION_IS_EMPTY = "theSectionIsEmpty";
	public static final String THE_DRAWING_IS_MISSING = "theDrawingIsMissing";
	public static final String THE_DRAWING_IS_THERE_TWICE = "theDrawingIsThereTwice";
	public static final String THE_DRAWING_IS_NOT_OF_THIS_PAGE = "theDrawingIsNotOfThisPage";
	public static final String THE_LINK_IS_NOT_ALLOWED = "theLinkIsNotAllowed";
	public static final String THE_PORTAL_HAS_NO_SUCH_ADDRESS = "thePortalHasNoSuchAddress";
	public static final String THE_TEXT_CARRIES_HTML = "theTextCarriesHtml";
	public static final String THE_DIRECTION_OF_THE_TEXT_IS_TURNED = "theDirectionOfTheTextIsTurned";

	/** Nobody has said of the two texts of this section, as they stand, that he read the one against the other. Whose the
	 *  English is, is not asked. Owner, 23.12.2026: „Mora neko da pročita i pritisne »Pregledano«”. */
	public static final String THE_ENGLISH_WAS_NOT_REVIEWED = "theEnglishWasNotReviewed";

	/* Warnings. */
	public static final String THE_DATE_IS_TYPED_IN_THE_TEXT = "theDateIsTypedInTheText";

	/** The Serbian title of the page is another and the English one is not. Of a title nobody can say that he read it, for
	 *  it belongs to no section, so this does not stop him: there would be nothing to press. */
	public static final String THE_ENGLISH_TITLE_WAS_NOT_CHANGED = "theEnglishTitleWasNotChanged";
	public static final String THE_ARTICLES_ARE_NOT_NUMBERED_IN_ORDER = "theArticlesAreNotNumberedInOrder";
	public static final String THE_ARTICLE_REFERRED_TO_DOES_NOT_EXIST = "theArticleReferredToDoesNotExist";
	public static final String THE_PORTAL_COMPUTES_THIS_ARTICLE = "thePortalComputesThisArticle";
	public static final String THE_RULEBOOK_CHANGES_DURING_ITS_SEASON = "theRulebookChangesDuringItsSeason";

	public static final String THE_RULEBOOK = "pravilnik";

	/** Where in a section its drawing stands: a line that holds nothing else (ADL A7, 21.08.2026). */
	static final String MARKER = "[[gallery]]";

	/** The drawings each page has to carry, each exactly once. A page that is not here carries none. */
	public static final Map<String, List<String>> DRAWINGS = Map.of(THE_RULEBOOK, List.of("prices", "ducats"));

	private static final Pattern HTML = Pattern.compile("<[A-Za-z/!?][^<>]*>");

	/** What Unicode calls a control of the direction: none of them is seen, and each makes what stands behind it be drawn
	 *  in another order than it is written. */
	private static final Pattern A_TURN = Pattern.compile("[\\u061C\\u200E\\u200F\\u202A-\\u202E\\u2066-\\u2069]");

	private static final Pattern A_TYPED_DATE = Pattern.compile("(?mi)^.*(?:poslednja izmena|last amended)\\s*:.*$");

	private static final Pattern AN_ARTICLE = Pattern.compile("(?m)^### (?:Član|Article) (\\d{1,4})\\. (.+)$");

	private static final Pattern A_REFERENCE = Pattern.compile(
			"(?iu)\\b(?:član(?:a|u|om|ovi|ova|ove|ovima)?|articles?)\\s+(\\d{1,4})", Pattern.UNICODE_CHARACTER_CLASS);

	/**
	 * The articles whose rule the portal computes, named by what they are about because the numbers move every season.
	 * Changing their words changes nothing the portal does, which is what the writer is told. Which articles these are
	 * was read out of the rulebook by the author of this class and not decided by the owner; each has to be an article of
	 * the text the portal starts from ({@code PageDraftChecksTest}).
	 */
	public static final List<String> COMPUTED = List.of("Trajanje sezone", "Zatvaranje sezone", "Posle zamrzavanja",
			"Pravo rangiranja", "Cena i rokovi", "Šta se ne boduje", "Bodovanje", "Prikaz i zaokruživanje", "Vreme",
			"Uspon i spust", "Granice bodovanja", "Pet kategorija", "Bez tolerancije", "Podela po polu", "Uzrasne kategorije",
			"Prelazak u stariju kategoriju", "Početnička kategorija", "Rok", "Kako se računa generalni plasman",
			"Izjednačenje", "Deljenog mesta nema", "Poredak timova", "Promene tima i trkačkog para", "Šta se osvaja");

	/** The one article the rulebook lets change during its season: „U toku sezone se ne menja, osim člana 58”. */
	public static final String MAY_CHANGE_DURING_THE_SEASON = "Sponzorske nagrade";

	private PageDraftChecks() {
	}

	/** Everything that stops this text from being published as this page. */
	public static Findings refusals(String slug, PageText text) {
		Gathered found = new Gathered();
		addRefusals(found, slug, text, Set.of());

		return found.all();
	}

	/** @param headings the keys of those that may hold a heading and no text of their own */
	static void addRefusals(Gathered found, String slug, PageText text, Set<String> headings) {
		for (String language : PageText.LANGUAGES) {
			String title = PageText.SERBIAN.equals(language) ? text.title().sr() : text.title().en();

			if (title.isBlank()) {
				found.add(THE_TITLE_IS_EMPTY, null, language, null);
			}

			addHtml(found, null, language, List.of(title));
			addTurns(found, null, language, title);
		}

		if (text.sections().isEmpty()) {
			found.add(THE_PAGE_HAS_NO_SECTIONS, null, null, null);
		}

		for (Section section : text.sections()) {
			for (String language : PageText.LANGUAGES) {
				Words words = section.in(language);

				if (words.heading().isBlank() || (words.body().isBlank() && !headings.contains(section.key()))) {
					found.add(THE_SECTION_IS_EMPTY, section.key(), language, null);
				}

				addHtml(found, section.key(), language, List.of(words.heading()));
				addHtml(found, section.key(), language, WrittenLinks.piecesOf(words.body()));
				addTurns(found, section.key(), language, words.heading() + words.body());
				addLinks(found, section.key(), language, words.body());
			}

			if (!section.englishReviewed()) {
				found.add(THE_ENGLISH_WAS_NOT_REVIEWED, section.key(), PageText.ENGLISH, null);
			}
		}

		addDrawings(found, slug, text);
	}

	/** The first of it, in words that are read together: a tag may be broken over two lines of a paragraph, and two signs
	 *  of comparison in two paragraphs are not a tag. */
	private static void addHtml(Gathered found, String key, String language, List<String> pieces) {
		pieces.stream().map(HTML::matcher).filter(Matcher::find).findFirst()
				.ifPresent(html -> found.add(THE_TEXT_CARRIES_HTML, key, language, html.group()));
	}

	private static void addLinks(Gathered found, String key, String language, String body) {
		WrittenLinks.in(body, link -> {
			String address = link.address();

			if (!link.drawn()) {
				found.add(THE_LINK_IS_NOT_ALLOWED, key, language, address);
			}
			else if (address.startsWith("/") && !PortalAddresses.has(address)) {
				found.add(THE_PORTAL_HAS_NO_SUCH_ADDRESS, key, language, address);
			}
		});
	}

	/** Named by its number in Unicode, because a reader of the message could not see it either. */
	private static void addTurns(Gathered found, String key, String language, String words) {
		Matcher turn = A_TURN.matcher(words);

		if (turn.find()) {
			found.add(THE_DIRECTION_OF_THE_TEXT_IS_TURNED, key, language,
					"U+%04X".formatted((int) turn.group().charAt(0)));
		}
	}

	/** Whether this holds a character that turns the direction of the words, which no text of the portal has a use for. */
	public static boolean turns(String words) {
		return words != null && A_TURN.matcher(words).find();
	}

	/** A drawing is counted where it is DRAWN: once for a section that names it and carries its mark once. */
	private static void addDrawings(Gathered found, String slug, PageText text) {
		List<String> wanted = DRAWINGS.getOrDefault(slug, List.of());
		Map<String, Integer> named = new LinkedHashMap<>();
		wanted.forEach(drawing -> named.put(drawing, 0));

		for (Section section : text.sections()) {
			if (section.gallery() != null) {
				if (!wanted.contains(section.gallery())) {
					found.add(THE_DRAWING_IS_NOT_OF_THIS_PAGE, section.key(), null, section.gallery());
				}
				else if (named.merge(section.gallery(), 1, Integer::sum) > 1) {
					found.add(THE_DRAWING_IS_THERE_TWICE, section.key(), null, section.gallery());
				}
			}

			for (String language : PageText.LANGUAGES) {
				long marks = section.in(language).body().lines().filter(line -> line.strip().equals(MARKER)).count();

				if (section.gallery() == null && marks > 0) {
					found.add(THE_DRAWING_IS_NOT_OF_THIS_PAGE, section.key(), language, MARKER);
				}
				else if (section.gallery() != null && marks == 0) {
					found.add(THE_DRAWING_IS_MISSING, section.key(), language, section.gallery());
				}
				else if (marks > 1) {
					found.add(THE_DRAWING_IS_THERE_TWICE, section.key(), language, section.gallery());
				}
			}
		}

		named.forEach((drawing, times) -> {
			if (times == 0) {
				found.add(THE_DRAWING_IS_MISSING, null, null, drawing);
			}
		});
	}

	/**
	 * What the writer should know before he publishes, none of which stops him.
	 *
	 * @param before    the version this text would follow
	 * @param validFrom the day it would come into force
	 */
	public static Findings warnings(String slug, PageText before, PageText text, LocalDate validFrom) {
		Gathered found = new Gathered();
		addTitleAndDates(found, before, text);

		if (THE_RULEBOOK.equals(slug)) {
			addArticles(found, before, text, validFrom);
		}

		return found.all();
	}

	static void addTitleAndDates(Gathered found, PageText before, PageText text) {
		if (!text.title().sr().equals(before.title().sr()) && text.title().en().equals(before.title().en())) {
			found.add(THE_ENGLISH_TITLE_WAS_NOT_CHANGED, null, PageText.ENGLISH, null);
		}

		for (Section section : text.sections()) {
			for (String language : PageText.LANGUAGES) {
				Matcher typed = A_TYPED_DATE.matcher(section.in(language).body());

				if (typed.find()) {
					found.add(THE_DATE_IS_TYPED_IN_THE_TEXT, section.key(), language, typed.group().strip());
				}
			}
		}
	}

	private record Article(String section, int number, String title, String words) {
	}

	/** How many articles this page has. */
	public static int articlesIn(PageText text) {
		return articles(text, PageText.SERBIAN).size();
	}

	private static List<Article> articles(PageText text, String language) {
		List<Article> articles = new ArrayList<>();

		for (Section section : text.sections()) {
			String body = section.in(language).body();
			Matcher heading = AN_ARTICLE.matcher(body);
			boolean more = heading.find();

			while (more) {
				int number = Integer.parseInt(heading.group(1));
				String title = heading.group(2).strip();
				int from = heading.end();

				more = heading.find();
				articles.add(new Article(section.key(), number, title,
						body.substring(from, more ? heading.start() : body.length()).strip()));
			}
		}

		return articles;
	}

	private static void addArticles(Gathered found, PageText before, PageText text, LocalDate validFrom) {
		for (String language : PageText.LANGUAGES) {
			List<Article> articles = articles(text, language);
			Set<Integer> numbers = new HashSet<>();
			int previous = 0;

			for (Article article : articles) {
				if (article.number() != previous + 1) {
					found.add(THE_ARTICLES_ARE_NOT_NUMBERED_IN_ORDER, article.section(), language,
							previous + " → " + article.number());
				}

				previous = article.number();
				numbers.add(article.number());
			}

			for (Section section : text.sections()) {
				Matcher reference = A_REFERENCE.matcher(section.in(language).body());

				while (reference.find()) {
					if (!numbers.contains(Integer.valueOf(reference.group(1)))) {
						found.add(THE_ARTICLE_REFERRED_TO_DOES_NOT_EXIST, section.key(), language,
								reference.group().replaceAll("\\s+", " "));
					}
				}
			}
		}

		Map<String, Article> then = byTitle(before);
		Map<String, Article> now = byTitle(text);
		Set<String> changed = changedOf(then, now);

		COMPUTED.stream().filter(then::containsKey).filter(changed::contains)
				.forEach(title -> found.add(THE_PORTAL_COMPUTES_THIS_ARTICLE,
						now.containsKey(title) ? now.get(title).section() : null, null, title));

		if (changesDuringItsSeason(THE_RULEBOOK, before, text, validFrom)) {
			found.add(THE_RULEBOOK_CHANGES_DURING_ITS_SEASON, null, null, String.valueOf(validFrom.getYear()));
		}
	}

	/**
	 * Whether this text, in force from this day, is the rulebook changed while its season lasts: what
	 * {@link #THE_RULEBOOK_CHANGES_DURING_ITS_SEASON} is said of, and what is not published without a word on why.
	 *
	 * <p>The whole of the Serbian is compared, wherever a sentence stands: „U toku sezone se ne menja, osim člana 58”. The
	 * Serbian binds, so a better English is not a change of the rulebook.
	 */
	public static boolean changesDuringItsSeason(String slug, PageText before, PageText text, LocalDate validFrom) {
		return isDuringASeason(slug, validFrom) && !whatBindsIn(before).equals(whatBindsIn(text));
	}

	/** Whether a change of this page from this day would be one of the rulebook while its season lasts. */
	static boolean isDuringASeason(String slug, LocalDate validFrom) {
		return THE_RULEBOOK.equals(slug) && validFrom.getYear() >= SeasonClock.FIRST_SEASON && validFrom.getDayOfYear() != 1;
	}

	/**
	 * The day a version of this text is offered to come into force: today, and for the rulebook changed while its season
	 * lasts the first day of the next one.
	 *
	 * @param latest the day the last version comes into force, or null; none is published to come before it
	 */
	public static LocalDate suggestedFrom(String slug, PageText before, PageText text, LocalDate today, LocalDate latest) {
		return suggestedFrom(changesDuringItsSeason(slug, before, text, today), today, latest);
	}

	static LocalDate suggestedFrom(boolean changesDuringItsSeason, LocalDate today, LocalDate latest) {
		LocalDate from = changesDuringItsSeason ? LocalDate.of(today.getYear() + 1, 1, 1) : today;

		return latest != null && latest.isAfter(from) ? latest : from;
	}

	/** One text of the rulebook as it binds, without the line of its last change. */
	private record Binding(String heading, String body, String drawing) {
	}

	private static List<Binding> whatBindsIn(PageText text) {
		List<Binding> all = new ArrayList<>(List.of(new Binding(text.title().sr(), "", null)));

		text.undated().text().sections().forEach(section -> all.add(new Binding(section.sr().heading(),
				withoutWhatMayChange(section.sr().body()), section.gallery())));

		return all;
	}

	/** The article on the awards of the sponsors keeps its heading here and loses its words, up to the next heading of any
	 *  kind: an article „58a” put behind it is another one. */
	private static String withoutWhatMayChange(String body) {
		StringBuilder kept = new StringBuilder();
		boolean mayChange = false;

		for (String line : body.split("\n", -1)) {
			if (A_HEADING.matcher(line).lookingAt()) {
				Matcher article = AN_ARTICLE.matcher(line);
				mayChange = article.matches() && MAY_CHANGE_DURING_THE_SEASON.equals(article.group(2).strip());
				kept.append(line).append('\n');
			}
			else if (!mayChange) {
				kept.append(line).append('\n');
			}
		}

		return kept.toString();
	}

	private static final Pattern A_HEADING = Pattern.compile("#{1,6}\\s");

	/** The titles of the articles whose words changed, that went, and that are new. */
	private static Set<String> changedOf(Map<String, Article> then, Map<String, Article> now) {
		Set<String> changed = new HashSet<>();

		for (Map.Entry<String, Article> article : then.entrySet()) {
			Article after = now.get(article.getKey());

			if (after == null || !Objects.equals(after.words(), article.getValue().words())) {
				changed.add(article.getKey());
			}
		}

		now.keySet().stream().filter(title -> !then.containsKey(title)).forEach(changed::add);

		return changed;
	}

	/** Without the line of the last change: that it was taken out is not a change of the article it stood under. */
	private static Map<String, Article> byTitle(PageText text) {
		Map<String, Article> byTitle = new LinkedHashMap<>();
		articles(text.undated().text(), PageText.SERBIAN).forEach(article -> byTitle.put(article.title(), article));
		return byTitle;
	}
}
