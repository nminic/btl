package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;
import com.fasterxml.jackson.annotation.JsonInclude;

import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

/**
 * WHAT A PUBLISHED SECTION DOES NOT SAY OF ITSELF: which article each of its numbers is (V133). Keys and places, never a
 * word of the text.
 *
 * <p>A version that was published from boxes carries it as it was put together ({@link PageBoxes#composed}). For a text
 * that was typed whole, a version from before V133 or a draft of the old form, it is read off the text once
 * ({@link #of}), and from there on both go the one way ({@link PageBoxes#of}).
 *
 * @param articles the articles in the order they stand
 * @param sr       where the Serbian body refers to an article or a section, in the order it is read
 * @param en       and the English one
 */
public record PageOutline(List<Article> articles, List<Reference> sr, List<Reference> en) {

	/** @param only the one language this article stands in, or null where it stands in both, as every published one does */
	@JsonInclude(JsonInclude.Include.NON_NULL)
	public record Article(String key, String only) {

		boolean standsIn(String language) {
			return only == null || only.equals(language);
		}
	}

	/**
	 * @param at the place of the number in the body, which never changes once it is published
	 * @param to the key of the article or the section whose number it is
	 */
	public record Reference(int at, String to) {
	}

	List<Reference> in(String language) {
		return PageText.SERBIAN.equals(language) ? sr : en;
	}

	/** The heading of an article as the portal writes it: its word, its number and its title. */
	static final Map<String, Pattern> AN_ARTICLE = Map.of(
			PageText.SERBIAN, Pattern.compile("(?md)^### Član ([0-9]{1,4})\\. (.+)$"),
			PageText.ENGLISH, Pattern.compile("(?md)^### Article ([0-9]{1,4})\\. (.+)$"));

	/** The number that begins the heading of a section. */
	static final Pattern A_NUMBERED_HEADING = Pattern.compile("^([0-9]{1,2})\\. (?=\\S)");

	private static final String A_WHOLE_NUMBER = "\\s+([0-9]{1,4})(?![\\p{L}\\p{N}]|\\.[0-9])";

	private static final Pattern TO_AN_ARTICLE = Pattern.compile(
			"(?iU)\\b(?:član(?:a|u|om|ovi|ova|ove|ovima)?|articles?)" + A_WHOLE_NUMBER);

	private static final Pattern TO_A_SECTION = Pattern.compile(
			"(?iU)\\b(?:sekcij(?:a|e|i|u|o|om|ama)|odelj(?:ak|ka|ku|kom|ci|ke|aka|cima)|sections?)" + A_WHOLE_NUMBER);

	/** The shape of the keys of the articles that stood before any had one. Nothing new is ever given it. */
	static final Pattern A_KEY_OF_AN_OLD_ARTICLE = Pattern.compile("clan-[0-9]+");

	static String keyOfTheOld(int number) {
		return "clan-" + number;
	}

	/** One article as it was typed, in one language or in both. */
	private static final class Typed {

		private final String section;

		private final Map<String, Integer> numbers = new HashMap<>();

		private final Map<String, String> titles = new HashMap<>();

		private String key;

		private Typed(String section) {
			this.section = section;
		}

		private Typed in(String language, int number, String title) {
			numbers.put(language, number);
			titles.put(language, title);
			return this;
		}

		private int number() {
			return numbers.getOrDefault(PageText.SERBIAN, numbers.get(PageText.ENGLISH));
		}

		private String title() {
			return titles.getOrDefault(PageText.SERBIAN, titles.get(PageText.ENGLISH));
		}

		private Article asPublished() {
			return new Article(key, numbers.size() == 2 ? null : numbers.keySet().iterator().next());
		}
	}

	/**
	 * The outlines of a text that was typed whole, one for each of its sections.
	 *
	 * <p>An article is the one it was in the version before: the one with its number and its title, then the one with its
	 * title, for others were put before it, and then the one that had its number in the same section, for it was given
	 * another title. What is left is new, and its key is made of what it says of itself, so that the same draft is answered
	 * with the same keys until it is saved. Where there was no version before, the number is the name.
	 *
	 * @param slug   the page; only the rulebook has articles
	 * @param before the version it follows, or null
	 */
	public static List<PageOutline> of(String slug, PageText text, PageBoxes.Published before) {
		List<List<Typed>> articles = new ArrayList<>();
		text.sections().forEach(section -> articles.add(PageBoxes.mayHaveArticles(slug) ? articlesOf(section) : List.of()));
		name(articles.stream().flatMap(List::stream).toList(), text, before);

		List<Map<String, List<Reference>>> references = new ArrayList<>();
		text.sections().forEach(section -> references.add(new HashMap<>()));

		for (String language : PageText.LANGUAGES) {
			Map<Integer, String> byNumber = new HashMap<>();
			articles.stream().flatMap(List::stream).filter(one -> one.numbers.containsKey(language))
					.forEach(one -> byNumber.putIfAbsent(one.numbers.get(language), one.key));
			Map<Integer, String> sections = sectionsByNumber(slug, text, language);

			for (int at = 0; at < text.sections().size(); at++) {
				references.get(at).put(language, referencesIn(text.sections().get(at).in(language).body(), byNumber, sections, language));
			}
		}

		List<PageOutline> outlines = new ArrayList<>();

		for (int at = 0; at < articles.size(); at++) {
			outlines.add(new PageOutline(articles.get(at).stream().map(Typed::asPublished).toList(),
					references.get(at).get(PageText.SERBIAN), references.get(at).get(PageText.ENGLISH)));
		}

		return outlines;
	}

	/** Whether this text has everything these name: a section for each, and a heading for every article. */
	static boolean areOf(PageText text, List<PageOutline> outlines) {
		return outlines.size() == text.sections().size() && PageText.LANGUAGES.stream().allMatch(language ->
				IntStream.range(0, outlines.size()).allMatch(at -> AN_ARTICLE.get(language)
						.matcher(text.sections().get(at).in(language).body()).results().count() >= outlines.get(at).standingIn(language).size()));
	}

	private List<Article> standingIn(String language) {
		return articles.stream().filter(one -> one.standsIn(language)).toList();
	}

	/** The number of every section and article as it stands in its heading in this language, for whoever it is a reference to. */
	static Map<String, String> printedIn(String slug, PageText text, List<PageOutline> outlines, String language) {
		Map<String, String> printed = new HashMap<>();
		sectionsByNumber(slug, text, language).forEach((number, key) -> printed.put(key, number.toString()));

		for (int at = 0; at < outlines.size(); at++) {
			Matcher heading = AN_ARTICLE.get(language).matcher(text.sections().get(at).in(language).body());

			for (Article article : outlines.get(at).standingIn(language)) {
				heading.find();
				printed.put(article.key(), Integer.valueOf(heading.group(1)).toString());
			}
		}

		return printed;
	}

	/** The articles of both languages in one order. The two of one number are one article where that keeps both orders. */
	private static List<Typed> articlesOf(Section section) {
		List<Typed> all = new ArrayList<>();
		Matcher serbian = AN_ARTICLE.get(PageText.SERBIAN).matcher(section.sr().body());

		while (serbian.find()) {
			all.add(new Typed(section.key()).in(PageText.SERBIAN, Integer.parseInt(serbian.group(1)), serbian.group(2).strip()));
		}

		Matcher english = AN_ARTICLE.get(PageText.ENGLISH).matcher(section.en().body());
		int next = 0;

		while (english.find()) {
			int number = Integer.parseInt(english.group(1));
			String title = english.group(2).strip();
			int same = next;

			while (same < all.size() && !Integer.valueOf(number).equals(all.get(same).numbers.get(PageText.SERBIAN))) {
				same++;
			}

			if (same < all.size()) {
				all.get(same).in(PageText.ENGLISH, number, title);
				next = same + 1;
			}
			else {
				all.add(next++, new Typed(section.key()).in(PageText.ENGLISH, number, title));
			}
		}

		return all;
	}

	private static void name(List<Typed> articles, PageText text, PageBoxes.Published before) {
		Set<String> taken = new HashSet<>();
		text.sections().forEach(section -> taken.add(section.key()));

		if (before == null) {
			articles.forEach(one -> give(one, keyOfTheOld(one.number()), taken));
		}
		else {
			List<PageBoxes.Published.Article> then = before.articles();
			giveTheSame(articles, then, taken, one -> one.number() + " " + one.title(), was -> was.number() + " " + was.title());
			giveTheSame(articles, then, taken, Typed::title, PageBoxes.Published.Article::title);
			giveTheSame(articles, then, taken, one -> one.number() + " " + one.section, was -> was.number() + " " + was.section());
		}

		int at = 0;

		for (Typed one : articles) {
			for (int from = ++at; one.key == null; from += articles.size()) {
				give(one, "c-" + UUID.nameUUIDFromBytes((from + " " + one.title()).getBytes(StandardCharsets.UTF_8))
						.toString().replace("-", ""), taken);
			}
		}
	}

	/** Each that has no key yet gets the one of the first article before it that says the same of itself and is not taken. */
	private static void giveTheSame(List<Typed> articles, List<PageBoxes.Published.Article> then, Set<String> taken,
			Function<Typed, String> says, Function<PageBoxes.Published.Article, String> said) {
		Map<String, Deque<String>> free = new HashMap<>();
		then.stream().filter(was -> !taken.contains(was.key()))
				.forEach(was -> free.computeIfAbsent(said.apply(was), any -> new ArrayDeque<>()).add(was.key()));

		for (Typed one : articles) {
			Deque<String> keys = free.get(says.apply(one));

			if (one.key == null && keys != null && !keys.isEmpty()) {
				give(one, keys.remove(), taken);
			}
		}
	}

	private static void give(Typed one, String key, Set<String> taken) {
		if (taken.add(key)) {
			one.key = key;
		}
	}

	private static Map<Integer, String> sectionsByNumber(String slug, PageText text, String language) {
		Map<Integer, String> byNumber = new HashMap<>();

		if (PageBoxes.isNumbered(slug)) {
			for (Section section : text.sections()) {
				Matcher numbered = A_NUMBERED_HEADING.matcher(section.in(language).heading());

				if (numbered.find()) {
					byNumber.putIfAbsent(Integer.parseInt(numbered.group(1)), section.key());
				}
			}
		}

		return byNumber;
	}

	/** What refers to a number nothing on the page has is left as it was typed. */
	private static List<Reference> referencesIn(String body, Map<Integer, String> articles, Map<Integer, String> sections, String language) {
		Map<Integer, String> at = new TreeMap<>();
		Matcher heading = AN_ARTICLE.get(language).matcher(body);
		Set<Integer> ofAHeading = new HashSet<>();

		while (heading.find()) {
			ofAHeading.add(heading.start(1));
		}

		Map.of(TO_AN_ARTICLE, articles, TO_A_SECTION, sections).forEach((pattern, byNumber) -> {
			Matcher reference = pattern.matcher(body);

			while (reference.find()) {
				String to = byNumber.get(Integer.valueOf(reference.group(1)));

				if (to != null && !ofAHeading.contains(reference.start(1))) {
					at.put(reference.start(1), to);
				}
			}
		});

		return at.entrySet().stream().map(one -> new Reference(one.getKey(), one.getValue())).toList();
	}

	/** Everything in this text of a box that says „član 12” or „sekcija 5” with a number of its own, as it is written. */
	static List<String> typedIn(String slug, String body) {
		List<String> typed = new ArrayList<>();

		for (Pattern pattern : PageBoxes.mayHaveArticles(slug) ? List.of(TO_AN_ARTICLE, TO_A_SECTION) : List.of(TO_A_SECTION)) {
			pattern.matcher(body).results().forEach(one -> typed.add(one.group().replaceAll("\\s+", " ")));
		}

		return typed;
	}
}
