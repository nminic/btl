package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageOutline.Reference;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A WRITTEN PAGE AS IT IS EDITED: BOXES IN AN ORDER, WITH NO NUMBER AND NO SIGNATURE IN THEM.
 *
 * <p>Owner, 25.12.2026: „Zašto ovi dokumenti nisu razbijeni tako da članovi imaju svoje boksove za tekst? Članovi treba da
 * se podrazumevaju po naslovima i numerišu redom zavisno od toga gde je šta dodato, a da potpis BTL kakav jeste bude
 * automatski dodavan na svakoj od tri strane.” In the rulebook every article is a box, and what a section says before its
 * first one is in the box of the section. In the terms and the privacy policy a box is a section, as it was (owner, the
 * same day).
 *
 * <p><b>Two functions, and nothing else knows how a page is put together.</b> {@link #of} takes a published text apart and
 * {@link #composed} puts it together, so that for every text the portal has published the second undoes the first letter by
 * letter ({@code PageBoxesTest}). What a reader is given is the text that was put together and published, whole, and is
 * never worked out for him.
 *
 * <p><b>A box is a {@link Section}</b>, with the title of the article in the place of the heading, because everything that is
 * asked of a draft (whose the English is, whether it was read, what a translator is sent) is asked of one key and its
 * words, and is the same question for both.
 *
 * <p><b>A reference is a key in the text</b>, {@code [[#clan-58]]}, and its number is written in when the page is put
 * together. So a box says the same words wherever it stands, and whoever puts an article before it changed nothing in it.
 *
 * @param slug     the page, which says whether it has numbers, a signature and articles
 * @param text     the title, and the boxes in the order they are read
 * @param articles the keys of the boxes that are articles; each belongs to the last box before it that is not one
 */
public record PageBoxes(String slug, PageText text, Set<String> articles) {

	/** What the portal writes at the end of each of these, as it stands in them today; „The president's word” has a
	 *  signature of its own and no numbers. They are the pages whose versions anybody may read, which a test holds. */
	public static final Set<String> SIGNED = Set.of(PageDraftChecks.THE_RULEBOOK, "uslovi-koriscenja", "politika-privatnosti");

	static final Map<String, String> THE_SIGNATURE = Map.of(PageText.SERBIAN, "Sportsko udruženje BTL",
			PageText.ENGLISH, "BTL sports association");

	private static final String A_RULE = "---\n\n";

	private static final Map<String, String> THE_WORD_OF_AN_ARTICLE = Map.of(PageText.SERBIAN, "### Član ",
			PageText.ENGLISH, "### Article ");

	/** A reference as it stands in the text of a box. */
	static final Pattern A_REFERENCE = Pattern.compile("\\[\\[#([a-z0-9-]{1,40})]]");

	/** A reference with a digit or another one right beside it: a reader would get the two numbers as one, „56” of 5 and 6. */
	private static final Pattern A_REFERENCE_IN_A_NUMBER = Pattern.compile("(?:(?<=[0-9])|(?=" + A_REFERENCE + "(?:[0-9]|" + A_REFERENCE
			+ ")))\\[\\[#(?<key>[a-z0-9-]{1,40})]]");

	/** What is written in the place of a number that is not there; a page that has one is not published. */
	private static final String NOTHING = "?";

	/** A page that was put together: what a reader is given, and what is remembered of each of its sections. */
	public record Composed(PageText text, List<PageOutline> outlines) {
	}

	/**
	 * A version taken apart.
	 *
	 * @param numbers the number each box has in it, as it was published, which is what a reader of it saw
	 */
	public record Published(PageBoxes boxes, Map<String, Integer> numbers) {

		/** An article of it, for finding the same one in a text that was typed whole. */
		record Article(String key, String section, int number, String title) {
		}

		List<Article> articles() {
			List<Article> all = new ArrayList<>();
			String section = null;

			for (Section box : boxes.text().sections()) {
				if (boxes.isAnArticle(box.key())) {
					all.add(new Article(box.key(), section, numbers.get(box.key()),
							box.sr().heading().isEmpty() ? box.en().heading() : box.sr().heading()));
				}
				else {
					section = box.key();
				}
			}

			return all;
		}
	}

	/** Whether the sections of this page are numbered, and its articles. */
	public static boolean isNumbered(String slug) {
		return SIGNED.contains(slug);
	}

	/** Whether a section of this page may hold articles, which only one of the pages is written in. */
	public static boolean mayHaveArticles(String slug) {
		return PageDraftChecks.THE_RULEBOOK.equals(slug);
	}

	public boolean isAnArticle(String key) {
		return articles.contains(key);
	}

	/** The number of each box, from the order they stand in: one order, and so one number in both languages. */
	public Map<String, Integer> numbers() {
		Map<String, Integer> numbers = new LinkedHashMap<>();
		int sections = 0;
		int ofArticles = 0;

		if (isNumbered(slug)) {
			for (Section box : text.sections()) {
				numbers.put(box.key(), isAnArticle(box.key()) ? ++ofArticles : ++sections);
			}
		}

		return numbers;
	}

	/** The key of the section each box is in, its own for a section. */
	Map<String, String> sectionOfEach() {
		Map<String, String> sections = new LinkedHashMap<>();
		String section = null;

		for (Section box : text.sections()) {
			section = isAnArticle(box.key()) ? section : box.key();
			sections.put(box.key(), section);
		}

		return sections;
	}

	/** The body of a section in one language as it is being put together. */
	private final class Written {

		private final StringBuilder body = new StringBuilder();

		private final List<Reference> references = new ArrayList<>();

		void add(String piece, Map<String, Integer> numbers) {
			String words = withoutBlankEnds(piece);

			if (words.isEmpty()) {
				return;
			}

			if (!body.isEmpty()) {
				body.append("\n\n");
			}

			int from = body.length();

			body.append(resolved(words, numbers, (at, key) -> references.add(new Reference(from + at, key))));
		}
	}

	/** The same text with the number of each box in the place of its key. */
	private static String resolved(String words, Map<String, Integer> numbers, BiConsumer<Integer, String> found) {
		StringBuilder text = new StringBuilder();
		Matcher reference = A_REFERENCE.matcher(words);
		int from = 0;

		while (reference.find()) {
			Integer number = numbers.get(reference.group(1));
			text.append(words, from, reference.start());

			if (number != null) {
				found.accept(text.length(), reference.group(1));
			}

			text.append(number == null ? NOTHING : number.toString());
			from = reference.end();
		}

		return text.append(words.substring(from)).toString();
	}

	/** Without the blank lines before the first line and all that is blank behind the last, in one going over: the same said
	 *  as a pattern takes the square of the length of a run of blanks, and the stack where the run is of lines. */
	private static String withoutBlankEnds(String words) {
		int from = 0;

		for (int at = 0; at < words.length() && " \t\n".indexOf(words.charAt(at)) >= 0; at++) {
			from = words.charAt(at) == '\n' ? at + 1 : from;
		}

		return words.substring(from).stripTrailing();
	}

	/**
	 * The page as a reader is given it: every section with its number and its articles, every reference with the number of
	 * what it refers to, and the signature behind the last section, whichever that is.
	 *
	 * <p>A section carries the drawing of the box in it that has one, was read where every box in it was, and is a machine's
	 * where any of them is.
	 */
	public Composed composed() {
		Map<String, Integer> numbers = numbers();
		List<Section> sections = new ArrayList<>();
		List<PageOutline> outlines = new ArrayList<>();
		List<List<Section>> groups = new ArrayList<>();

		for (Section box : text.sections()) {
			if (!isAnArticle(box.key())) {
				groups.add(new ArrayList<>());
			}

			groups.getLast().add(box);
		}

		for (List<Section> group : groups) {
			Section head = group.getFirst();
			List<PageOutline.Article> articlesOfIt = new ArrayList<>();
			Map<String, Written> written = Map.of(PageText.SERBIAN, new Written(), PageText.ENGLISH, new Written());

			PageText.LANGUAGES.forEach(language -> written.get(language).add(head.in(language).body(), numbers));

			for (Section box : group.subList(1, group.size())) {
				articlesOfIt.add(new PageOutline.Article(box.key(),
						isEmpty(box.en()) && !isEmpty(box.sr()) ? PageText.SERBIAN : isEmpty(box.sr()) && !isEmpty(box.en()) ? PageText.ENGLISH : null));

				for (String language : PageText.LANGUAGES) {
					if (articlesOfIt.getLast().standsIn(language)) {
						written.get(language).add(THE_WORD_OF_AN_ARTICLE.get(language) + numbers.get(box.key()) + ". "
								+ box.in(language).heading().strip(), Map.of());
						written.get(language).add(box.in(language).body(), numbers);
					}
				}
			}

			if (isNumbered(slug) && group == groups.getLast()) {
				PageText.LANGUAGES.forEach(language -> written.get(language).add(A_RULE + THE_SIGNATURE.get(language), numbers));
			}

			sections.add(new Section(head.key(), group.stream().map(Section::gallery).filter(one -> one != null).findFirst().orElse(null),
					inOneLanguage(head, PageText.SERBIAN, numbers, written), inOneLanguage(head, PageText.ENGLISH, numbers, written),
					group.stream().allMatch(Section::englishReviewed),
					group.stream().map(Section::englishOrigin).filter(PageText.BY_A_MACHINE::equals).findFirst().orElse(PageText.BY_A_PERSON)));
			outlines.add(new PageOutline(articlesOfIt, written.get(PageText.SERBIAN).references, written.get(PageText.ENGLISH).references));
		}

		return new Composed(new PageText(text.title(), sections), outlines);
	}

	private static boolean isEmpty(Words words) {
		return words.heading().isBlank() && words.body().isBlank();
	}

	private Words inOneLanguage(Section head, String language, Map<String, Integer> numbers, Map<String, Written> written) {
		String heading = head.in(language).heading();

		return new Words(isNumbered(slug) ? numbers.get(head.key()) + ". " + heading.strip() : heading,
				written.get(language).body.toString());
	}

	/** The boxes with every reference as the number a reader will see, still one by one: what the text of a box is asked
	 *  before it is published, it is asked as it will be read. */
	PageText asRead() {
		Map<String, Integer> numbers = numbers();

		return new PageText(text.title(), text.sections().stream().map(box -> new Section(box.key(), box.gallery(),
				new Words(box.sr().heading(), resolved(box.sr().body(), numbers, (at, key) -> { })),
				new Words(box.en().heading(), resolved(box.en().body(), numbers, (at, key) -> { })),
				box.englishReviewed(), box.englishOrigin())).toList());
	}

	/** Every key the text of this box refers to in this language, as often as it does. */
	static List<String> referencesIn(String body) {
		return A_REFERENCE.matcher(body).results().map(one -> one.group(1)).toList();
	}

	/** The key of every reference of this body whose number would run into another. */
	static List<String> referencesInANumber(String body) {
		return A_REFERENCE_IN_A_NUMBER.matcher(body).results().map(one -> one.group("key")).toList();
	}

	/**
	 * Takes a published text apart: the line of its last change goes ({@link PageText#undated}), and so do its signature, the
	 * numbers of its sections and the headings of its articles, and where the outline says so a number is a reference.
	 *
	 * <p>It is asked of versions nobody can change any more, so nothing remembered is taken on its word: where it names more
	 * than the text has the text is read alone, and a number it does not give right stays as it is typed.
	 *
	 * @param outlines what is remembered of each section, or null where nothing is, and then it is read off the text
	 * @param before   the version whose articles these are where it is read off the text, or null for none
	 */
	public static Published of(String slug, PageText published, List<PageOutline> outlines, Published before) {
		PageText whole = published.undated().text();
		List<PageOutline> known = outlines == null || !PageOutline.areOf(whole, outlines) ? PageOutline.of(slug, whole, before) : outlines;
		Map<String, Map<String, String>> printed = Map.of(PageText.SERBIAN, PageOutline.printedIn(slug, whole, known, PageText.SERBIAN),
				PageText.ENGLISH, PageOutline.printedIn(slug, whole, known, PageText.ENGLISH));
		List<Section> boxes = new ArrayList<>();
		Set<String> articles = new HashSet<>();
		Map<String, Integer> numbers = new HashMap<>();
		int sections = 0;

		for (Section section : whole.sections()) {
			PageOutline outline = known.get(sections++);
			boolean last = sections == whole.sections().size() && isNumbered(slug);
			Map<String, List<Piece>> pieces = Map.of(PageText.SERBIAN, piecesOf(section, PageText.SERBIAN, outline, last, printed),
					PageText.ENGLISH, piecesOf(section, PageText.ENGLISH, outline, last, printed));
			List<Section> ofThis = new ArrayList<>();

			ofThis.add(boxOf(section, section.key(), withoutItsNumber(slug, section, PageText.SERBIAN, sections, numbers),
					pieces.get(PageText.SERBIAN).getFirst(), withoutItsNumber(slug, section, PageText.ENGLISH, sections, numbers),
					pieces.get(PageText.ENGLISH).getFirst()));

			Map<String, Integer> next = new HashMap<>();

			for (PageOutline.Article article : outline.articles()) {
				Map<String, Piece> here = new HashMap<>();

				for (String language : PageText.LANGUAGES) {
					here.put(language, article.standsIn(language) ? pieces.get(language).get(next.merge(language, 1, Integer::sum)) : NO_PIECE);
				}

				Piece serbian = here.get(PageText.SERBIAN);
				Piece english = here.get(PageText.ENGLISH);

				articles.add(article.key());
				numbers.put(article.key(), serbian == NO_PIECE ? english.number() : serbian.number());
				ofThis.add(boxOf(section, article.key(), serbian.title(), serbian, english.title(), english));
			}

			boxes.addAll(withTheDrawing(ofThis, section.gallery()));
		}

		return new Published(new PageBoxes(slug, new PageText(whole.title(), boxes), articles), numbers);
	}

	/** What stands in one language between two headings of articles. */
	private record Piece(int number, String title, String body) {
	}

	private static final Piece NO_PIECE = new Piece(0, "", "");

	private static Section boxOf(Section section, String key, String heading, Piece serbian, String title, Piece english) {
		return new Section(key, null, new Words(heading, serbian.body()), new Words(title, english.body()),
				section.englishReviewed(), section.englishOrigin());
	}

	private static String withoutItsNumber(String slug, Section section, String language, int place, Map<String, Integer> numbers) {
		String heading = section.in(language).heading();
		Matcher numbered = PageOutline.A_NUMBERED_HEADING.matcher(heading);

		boolean isIt = isNumbered(slug) && numbered.find();
		numbers.putIfAbsent(section.key(), isIt ? Integer.valueOf(numbered.group(1)) : place);

		return isIt ? heading.substring(numbered.end()) : heading;
	}

	/** First what stands before the first article, and then the articles, those the outline knows of this language. */
	private static List<Piece> piecesOf(Section section, String language, PageOutline outline, boolean last,
			Map<String, Map<String, String>> printed) {
		String body = section.in(language).body();
		int end = last ? withoutTheSignature(body, language) : body.length();
		List<Piece> pieces = new ArrayList<>();
		Matcher heading = PageOutline.AN_ARTICLE.get(language).matcher(body);
		long left = outline.articles().stream().filter(one -> one.standsIn(language)).count();
		int number = 0;
		int from = 0;
		String title = "";

		for (; left > 0; left--) {
			heading.find();
			pieces.add(new Piece(number, title, withKeys(body, from, heading.start(), outline.in(language), printed.get(language))));
			number = Integer.parseInt(heading.group(1));
			title = heading.group(2).strip();
			from = heading.end();
		}

		pieces.add(new Piece(number, title, withKeys(body, from, end, outline.in(language), printed.get(language))));

		return pieces;
	}

	private static int withoutTheSignature(String body, String language) {
		String signature = A_RULE + THE_SIGNATURE.get(language);

		return body.equals(signature) || body.endsWith("\n\n" + signature) ? body.length() - signature.length() : body.length();
	}

	/** The key in the place of the number, and of no digit more: the length of it is that of the number its box had here. */
	private static String withKeys(String body, int from, int to, List<Reference> references, Map<String, String> printed) {
		StringBuilder text = new StringBuilder();
		int at = from;

		for (Reference reference : references) {
			String number = printed.get(reference.to());

			if (number != null && reference.at() >= at && reference.at() < to && body.startsWith(number, reference.at())) {
				text.append(body, at, reference.at()).append("[[#").append(reference.to()).append("]]");
				at = reference.at() + number.length();
			}
		}

		return withoutBlankEnds(text.append(body, at, to).toString());
	}

	/** The drawing is in the box its place is marked in, and in the box of the section where it is marked in none. */
	private static List<Section> withTheDrawing(List<Section> boxes, String drawing) {
		if (drawing == null) {
			return boxes;
		}

		Section marked = boxes.stream().filter(box -> isMarkedIn(box.sr())).findFirst()
				.or(() -> boxes.stream().filter(box -> isMarkedIn(box.en())).findFirst()).orElse(boxes.getFirst());

		return boxes.stream().map(box -> box != marked ? box
				: new Section(box.key(), drawing, box.sr(), box.en(), box.englishReviewed(), box.englishOrigin())).toList();
	}

	private static boolean isMarkedIn(Words words) {
		return words.body().lines().anyMatch(line -> line.strip().equals(PageDraftChecks.MARKER));
	}
}
