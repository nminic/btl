package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageDraftChecks.Findings;
import com.btl.portal.domain.page.PageDraftChecks.Gathered;
import com.btl.portal.domain.page.PageText.Change;
import com.btl.portal.domain.page.PageText.Section;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * WHAT A DRAFT IN BOXES IS ASKED BEFORE IT IS PUBLISHED, AND WHAT IT CHANGES, each of them said of a box by its key.
 *
 * <p>Everything {@link PageDraftChecks} asks of a text is asked here as well and by the same code, of the text a reader
 * would get ({@link PageBoxes#asRead}). Three things are otherwise than for a text that is typed whole. That the articles
 * are not numbered in order cannot happen and is not asked. An article is known by its key and not by its title or its
 * number, so the one the rulebook lets change during its season stays that one when others are put before it or it is
 * called otherwise. And a number is never a change of a box: which numbers moved is said by itself ({@link #renumbered}).
 */
public final class PageBoxesChecks {

	/* Refusals. */

	/** A reference to a box that is not on the page, or one that stands in a heading, where no number is written. */
	public static final String THE_REFERENCE_LEADS_NOWHERE = "theReferenceLeadsNowhere";

	/** Two references with nothing between them, or a digit beside one: „56” is the number of neither 5 nor 6. */
	public static final String THE_REFERENCE_RUNS_INTO_A_NUMBER = "theReferenceRunsIntoANumber";

	/** „### Član 5. …” in the text of a box: a reader would take it for an article, and it would be none. */
	public static final String AN_ARTICLE_IS_TYPED_IN_THE_TEXT = "anArticleIsTypedInTheText";

	/** A section is published with one drawing at the most. */
	public static final String THE_SECTION_HAS_TWO_DRAWINGS = "theSectionHasTwoDrawings";

	/* Warnings. */

	/** „člana 12” with a number that was typed: it stays 12 whatever becomes of the articles. Not said of one that stood in
	 *  this box in the version, where somebody published it so. */
	public static final String THE_NUMBER_IS_TYPED = "theNumberIsTyped";

	/** The portal signs the page by itself, so it would be signed twice. */
	public static final String THE_SIGNATURE_IS_TYPED = "theSignatureIsTyped";

	/** The two languages of one box do not refer to the same articles and sections. */
	public static final String THE_LANGUAGES_REFER_TO_DIFFERENT_BOXES = "theLanguagesReferToDifferentBoxes";

	/** The one article the rulebook lets change during its season: „U toku sezone se ne menja, osim člana 58”. */
	static final String MAY_CHANGE_DURING_THE_SEASON = PageOutline.keyOfTheOld(58);

	/** The articles of {@link PageDraftChecks#COMPUTED}, by the numbers they had before an article had a key. */
	static final Set<String> COMPUTED = IntStream.of(6, 7, 8, 10, 11, 15, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 34, 39, 42,
			43, 47, 49, 54).mapToObj(PageOutline::keyOfTheOld).collect(Collectors.toUnmodifiableSet());

	private static final Pattern A_TYPED_ARTICLE = Pattern.compile("(?imU)^[ \\t]*#{1,6}[ \\t]*(?:Član|Article)\\s+[0-9?]+.*$");

	private static final Pattern A_TYPED_SIGNATURE = Pattern.compile("(?imu)^[ \\t*_]*(?:"
			+ String.join("|", PageBoxes.THE_SIGNATURE.values()) + ")[ \\t*_.]*$");

	private static final Map<String, Pattern> A_NUMBER_OF_ITS_OWN = Map.of("section", PageOutline.A_NUMBERED_HEADING,
			"article", Pattern.compile("(?iU)^(?:Član|Article)\\s+[0-9]+"));

	/** Whether a key says that it is of an article that stood before articles had keys. A new one is refused such a key. */
	public static boolean isOfAnOldArticle(String key) {
		return PageOutline.A_KEY_OF_AN_OLD_ARTICLE.matcher(key).matches();
	}

	private PageBoxesChecks() {
	}

	/** Everything that stops these boxes from being published as this page. */
	public static Findings refusals(PageBoxes boxes) {
		Gathered found = new Gathered();
		PageText read = boxes.asRead();
		Map<String, String> sections = boxes.sectionOfEach();
		Map<String, Long> articlesIn = sections.entrySet().stream().filter(one -> boxes.isAnArticle(one.getKey()))
				.collect(Collectors.groupingBy(Map.Entry::getValue, Collectors.counting()));
		Map<String, Integer> numbers = boxes.numbers();

		PageDraftChecks.addRefusals(found, boxes.slug(), read, articlesIn.keySet());

		Map<String, Section> asRead = read.sections().stream().collect(Collectors.toMap(Section::key, one -> one));

		for (Section box : boxes.text().sections()) {
			for (String language : PageText.LANGUAGES) {
				PageBoxes.referencesIn(box.in(language).body()).stream().filter(key -> !numbers.containsKey(key))
						.forEach(key -> found.add(THE_REFERENCE_LEADS_NOWHERE, box.key(), language, key));
				PageBoxes.referencesIn(box.in(language).heading())
						.forEach(key -> found.add(THE_REFERENCE_LEADS_NOWHERE, box.key(), language, key));
				PageBoxes.referencesInANumber(box.in(language).body())
						.forEach(key -> found.add(THE_REFERENCE_RUNS_INTO_A_NUMBER, box.key(), language, key));
				A_TYPED_ARTICLE.matcher(asRead.get(box.key()).in(language).body()).results()
						.forEach(typed -> found.add(AN_ARTICLE_IS_TYPED_IN_THE_TEXT, box.key(), language, typed.group().strip()));
			}
		}

		Set<String> drawn = new HashSet<>();
		boxes.text().sections().stream().filter(box -> box.gallery() != null && !drawn.add(sections.get(box.key())))
				.forEach(box -> found.add(THE_SECTION_HAS_TWO_DRAWINGS, box.key(), null, box.gallery()));

		return found.all();
	}

	/**
	 * What the writer should know before he publishes, none of which stops him.
	 *
	 * @param before    the version these boxes would follow
	 * @param validFrom the day they would come into force
	 */
	public static Findings warnings(PageBoxes before, PageBoxes boxes, LocalDate validFrom) {
		Gathered found = new Gathered();
		PageDraftChecks.addTitleAndDates(found, before.text(), boxes.asRead());

		for (Section box : boxes.text().sections()) {
			Section was = before.text().sectionOf(box.key());

			for (String language : PageText.LANGUAGES) {
				addWhatThePortalWrites(found, boxes, box, was, language);
			}

			if (!isSaidOfTheSame(box)) {
				found.add(THE_LANGUAGES_REFER_TO_DIFFERENT_BOXES, box.key(), null, null);
			}
		}

		if (PageDraftChecks.THE_RULEBOOK.equals(boxes.slug())) {
			before.text().sections().stream().filter(was -> COMPUTED.contains(was.key())).forEach(was -> {
				Section now = boxes.text().sectionOf(was.key());

				if (now == null || !now.sr().equals(was.sr())) {
					found.add(PageDraftChecks.THE_PORTAL_COMPUTES_THIS_ARTICLE, now == null ? null : now.key(), null, was.sr().heading());
				}
			});
		}

		if (changesDuringItsSeason(before, boxes, validFrom)) {
			found.add(PageDraftChecks.THE_RULEBOOK_CHANGES_DURING_ITS_SEASON, null, null, String.valueOf(validFrom.getYear()));
		}

		return found.all();
	}

	/** A number and a signature the portal would write, typed by a person. */
	private static void addWhatThePortalWrites(Gathered found, PageBoxes boxes, Section box, Section was, String language) {
		if (!PageBoxes.isNumbered(boxes.slug())) {
			return;
		}

		String body = box.in(language).body();
		List<String> then = was == null ? List.of() : PageOutline.typedIn(boxes.slug(), was.in(language).body());
		Matcher number = A_NUMBER_OF_ITS_OWN.get(boxes.isAnArticle(box.key()) ? "article" : "section").matcher(box.in(language).heading());
		Matcher signature = A_TYPED_SIGNATURE.matcher(body);

		if (number.find()) {
			found.add(THE_NUMBER_IS_TYPED, box.key(), language, box.in(language).heading());
		}

		PageOutline.typedIn(boxes.slug(), body).stream().filter(typed -> !then.contains(typed))
				.forEach(typed -> found.add(THE_NUMBER_IS_TYPED, box.key(), language, typed));

		if (signature.find()) {
			found.add(THE_SIGNATURE_IS_TYPED, box.key(), language, signature.group().strip());
		}
	}

	private static boolean isSaidOfTheSame(Section box) {
		return PageBoxes.referencesIn(box.sr().body()).stream().sorted().toList()
				.equals(PageBoxes.referencesIn(box.en().body()).stream().sorted().toList());
	}

	/** The same question as {@link PageDraftChecks#changesDuringItsSeason}: whether what binds would be another. */
	public static boolean changesDuringItsSeason(PageBoxes before, PageBoxes boxes, LocalDate validFrom) {
		return PageDraftChecks.isDuringASeason(boxes.slug(), validFrom) && !whatBindsIn(before).equals(whatBindsIn(boxes));
	}

	/** @param latest the day the last version comes into force, or null */
	public static LocalDate suggestedFrom(PageBoxes before, PageBoxes boxes, LocalDate today, LocalDate latest) {
		return PageDraftChecks.suggestedFrom(changesDuringItsSeason(before, boxes, today), today, latest);
	}

	/** The Serbian of one box, which binds. */
	private record Binding(String key, String heading, String body, String drawing) {
	}

	private static List<Binding> whatBindsIn(PageBoxes boxes) {
		List<Binding> all = new ArrayList<>(List.of(new Binding(null, boxes.text().title().sr(), "", null)));

		boxes.text().sections().forEach(box -> all.add(new Binding(box.key(), box.sr().heading(),
				MAY_CHANGE_DURING_THE_SEASON.equals(box.key()) ? "" : box.sr().body(), box.gallery())));

		return all;
	}

	/**
	 * What these boxes change of the version: what is new, changed, moved and deleted, box by box. A box has moved where
	 * somebody moved it, and not where others were put before it: it is in another section, or it is not among the most of
	 * its neighbours that still stand in the order they did.
	 */
	public static List<Change> changesFrom(PageBoxes before, PageBoxes boxes) {
		return boxes.text().differencesFrom(before.text(), movedFrom(before, boxes)::contains);
	}

	private static Set<String> movedFrom(PageBoxes before, PageBoxes boxes) {
		Map<String, String> then = before.sectionOfEach();
		Map<String, String> now = boxes.sectionOfEach();
		Map<String, List<String>> stayed = new LinkedHashMap<>();
		Set<String> moved = new HashSet<>();

		now.forEach((key, section) -> {
			if (!then.containsKey(key)) {
				return;
			}

			boolean article = boxes.isAnArticle(key);

			if (article && !section.equals(then.get(key))) {
				moved.add(key);
			}
			else {
				stayed.computeIfAbsent(article ? section : "", any -> new ArrayList<>()).add(key);
			}
		});

		List<String> order = List.copyOf(then.keySet());
		Map<String, Integer> places = IntStream.range(0, order.size()).boxed().collect(Collectors.toMap(order::get, at -> at));
		stayed.values().forEach(keys -> moved.addAll(outOfOrder(keys, places)));

		return moved;
	}

	/** Those outside of the longest run of them that stands in the order it stood in. */
	private static Set<String> outOfOrder(List<String> keys, Map<String, Integer> places) {
		int[] longest = new int[keys.size()];
		int[] after = new int[keys.size()];
		int best = -1;

		for (int at = keys.size() - 1; at >= 0; at--) {
			longest[at] = 1;
			after[at] = -1;

			for (int next = at + 1; next < keys.size(); next++) {
				if (places.get(keys.get(next)) > places.get(keys.get(at)) && longest[next] + 1 > longest[at]) {
					longest[at] = longest[next] + 1;
					after[at] = next;
				}
			}

			best = best < 0 || longest[at] >= longest[best] ? at : best;
		}

		Set<String> out = new HashSet<>(keys);

		for (int at = best; at >= 0; at = after[at]) {
			out.remove(keys.get(at));
		}

		return out;
	}

	/** A box whose number is another than a reader of the version saw. */
	public record NewNumber(String key, int was, int is) {
	}

	/** A reference that stood in this box in the version and says another number now. */
	public record NewReference(String section, String language, String to, int was, int is) {
	}

	/** What the portal numbers otherwise by itself: no change of any box, and so said beside the changes. */
	public record Renumbered(List<NewNumber> boxes, List<NewReference> references) {
	}

	public static Renumbered renumbered(PageBoxes.Published before, PageBoxes boxes) {
		Map<String, NewNumber> moved = new LinkedHashMap<>();
		List<NewReference> references = new ArrayList<>();

		boxes.numbers().forEach((key, is) -> {
			Integer was = before.numbers().get(key);

			if (was != null && !Objects.equals(was, is)) {
				moved.put(key, new NewNumber(key, was, is));
			}
		});

		for (Section box : boxes.text().sections()) {
			Section was = before.boxes().text().sectionOf(box.key());

			for (String language : was == null ? List.<String>of() : PageText.LANGUAGES) {
				Set<String> then = Set.copyOf(PageBoxes.referencesIn(was.in(language).body()));

				PageBoxes.referencesIn(box.in(language).body()).stream().distinct().filter(then::contains).map(moved::get)
						.filter(Objects::nonNull)
						.forEach(to -> references.add(new NewReference(box.key(), language, to.key(), to.was(), to.is())));
			}
		}

		return new Renumbered(List.copyOf(moved.values()), references);
	}
}
