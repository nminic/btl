package com.btl.portal.domain.page;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * THE WORDS OF ONE WRITTEN PAGE IN THE TWO LANGUAGES IT IS EDITED IN, as a version holds them and as a draft does.
 *
 * <p>One shape for both, so a draft that begins from a version, a version brought back and the comparison of the two are
 * questions about equal things. A text that has not been written yet is an empty one, never null.
 *
 * @param title    the title, in both languages
 * @param sections the sections in the order they are read
 */
public record PageText(Pair title, List<Section> sections) {

	/** The Serbian, which binds (PDL P18: „merodavna … srpska”), and the English beside it. */
	public record Pair(String sr, String en) {

		String in(String language) {
			return SERBIAN.equals(language) ? sr : en;
		}
	}

	public record Words(String heading, String body) {
	}

	/**
	 * @param key             which section this is, through every version: „the section moved” and „the words of this one
	 *                        changed” cannot be said by a position or by a heading
	 * @param gallery         the drawing the section carries, {@code ducats} or {@code prices}, or null
	 * @param englishReviewed whether the English is known to say what the Serbian says: false from the moment the
	 *                        Serbian changes under an English that did not, until the English changes too or somebody
	 *                        says that it still holds ({@link #reviewed})
	 * @param englishOrigin   {@link #BY_A_PERSON} or {@link #BY_A_MACHINE}
	 */
	public record Section(String key, String gallery, Words sr, Words en, boolean englishReviewed, String englishOrigin) {

		public Words in(String language) {
			return SERBIAN.equals(language) ? sr : en;
		}

		Section by(String whom) {
			return new Section(key, gallery, sr, en, englishReviewed, whom);
		}

		private Section with(String language, Words words) {
			return SERBIAN.equals(language)
					? new Section(key, gallery, words, en, englishReviewed, englishOrigin)
					: new Section(key, gallery, sr, words, englishReviewed, englishOrigin);
		}
	}

	/**
	 * One difference of a draft from the version it is compared with.
	 *
	 * @param section   the key of the section, or null for the title of the page
	 * @param heading   its Serbian heading, or the Serbian title of the page
	 * @param what      {@link #TITLE}, {@link #NEW}, {@link #CHANGED}, {@link #MOVED}, {@link #DRAWING} or {@link #DELETED}
	 * @param languages the languages whose words changed; none for a section that moved and for a drawing
	 */
	public record Change(String section, String heading, String what, List<String> languages) {
	}

	/** A line „Poslednja izmena: …” that was taken off the end of a page, as it stood. */
	public record DateLine(String language, String line) {
	}

	/** A page without the line of its last change, and the lines that were taken off. */
	public record Undated(PageText text, List<DateLine> takenOut) {
	}

	public static final String SERBIAN = "sr";

	public static final String ENGLISH = "en";

	public static final List<String> LANGUAGES = List.of(SERBIAN, ENGLISH);

	public static final String BY_A_PERSON = "person";

	public static final String BY_A_MACHINE = "machine";

	public static final String NEW = "new";

	public static final String CHANGED = "changed";

	public static final String MOVED = "moved";

	public static final String DELETED = "deleted";

	/** The title of the page, which is the one difference that is not of a section. */
	public static final String TITLE = "title";

	/** The section carries another drawing than it did, or carries one now, or none any more. */
	public static final String DRAWING = "drawing";

	/**
	 * The last line of a page that says when it was last changed, in the exact shape the migrations wrote it in. Only
	 * that shape and only as the last line: the portal takes out what it wrote itself, and any other line that speaks of
	 * a last change is somebody's sentence, which is left standing and warned about
	 * ({@link PageDraftChecks#THE_DATE_IS_TYPED_IN_THE_TEXT}).
	 */
	private static final Map<String, Pattern> THE_LINE_OF_THE_LAST_CHANGE = Map.of(
			SERBIAN, Pattern.compile("(?:^|\\n)(Poslednja izmena: \\d{1,2}\\.\\d{1,2}\\.\\d{4}\\.)\\z"),
			ENGLISH, Pattern.compile("(?:^|\\n)(Last amended: \\d{1,2}\\.\\d{1,2}\\.\\d{4}\\.)\\z"));

	/**
	 * The page as a draft of it begins: without the line of its last change. The day a version was published is a fact
	 * the portal keeps from V129 on, so a day typed into the text would be a second home of it, wrong from the next
	 * publication.
	 */
	public Undated undated() {
		List<DateLine> takenOut = new ArrayList<>();
		List<Section> all = new ArrayList<>(sections);

		for (String language : LANGUAGES) {
			DateLine line = lineOfTheLastChange(language);

			if (line != null) {
				Section last = all.getLast();
				Words words = last.in(language);
				int kept = words.body().length() - line.line().length();

				all.set(all.size() - 1, last.with(language, new Words(words.heading(),
						words.body().substring(0, kept).stripTrailing())));
				takenOut.add(line);
			}
		}

		return new Undated(new PageText(title, all), takenOut);
	}

	private DateLine lineOfTheLastChange(String language) {
		if (sections.isEmpty()) {
			return null;
		}

		Matcher line = THE_LINE_OF_THE_LAST_CHANGE.get(language).matcher(sections.getLast().in(language).body());

		return line.find() ? new DateLine(language, line.group(1)) : null;
	}

	/** The lines of the last change that this page ends with and the other one, in the same language, does not. */
	public List<DateLine> datesMissingFrom(PageText other) {
		return LANGUAGES.stream()
				.filter(language -> other.lineOfTheLastChange(language) == null)
				.map(this::lineOfTheLastChange)
				.filter(line -> line != null)
				.toList();
	}

	/** The section with this key, or null where there is none. */
	public Section sectionOf(String key) {
		return sections.stream().filter(one -> one.key().equals(key)).findFirst().orElse(null);
	}

	private Map<String, Section> byKey() {
		Map<String, Section> byKey = new LinkedHashMap<>();
		sections.forEach(section -> byKey.put(section.key(), section));
		return byKey;
	}

	/**
	 * What this text changes of the other one: the title, then section by section in the order this one is read; what was
	 * deleted comes after. A section that only stands elsewhere is said to have moved, and one whose words changed too is
	 * said to have changed, because that is what has to be read. Another drawing is said beside either, because the words
	 * say nothing of it.
	 *
	 * <p>The line of the last change is in neither, as it is not when the two are asked whether they say the same
	 * ({@link #undated}): every draft begins without it, and that is not something its writer did.
	 */
	public List<Change> changesFrom(PageText other) {
		return undated().text().differencesFrom(other.undated().text());
	}

	private List<Change> differencesFrom(PageText before) {
		Map<String, Section> then = before.byKey();
		Map<String, Section> now = byKey();
		List<String> orderThen = then.keySet().stream().filter(now::containsKey).toList();
		List<String> orderNow = now.keySet().stream().filter(then::containsKey).toList();
		List<Change> changes = new ArrayList<>();
		List<String> titles = LANGUAGES.stream().filter(language -> !title.in(language).equals(before.title().in(language))).toList();

		if (!titles.isEmpty()) {
			changes.add(new Change(null, title.sr(), TITLE, titles));
		}

		for (Section section : sections) {
			Section was = then.get(section.key());

			if (was == null) {
				changes.add(new Change(section.key(), section.sr().heading(), NEW, LANGUAGES));
				continue;
			}

			List<String> languages = LANGUAGES.stream()
					.filter(language -> !section.in(language).equals(was.in(language)))
					.toList();

			if (!languages.isEmpty()) {
				changes.add(new Change(section.key(), section.sr().heading(), CHANGED, languages));
			}
			else if (orderNow.indexOf(section.key()) != orderThen.indexOf(section.key())) {
				changes.add(new Change(section.key(), section.sr().heading(), MOVED, List.of()));
			}

			if (!Objects.equals(section.gallery(), was.gallery())) {
				changes.add(new Change(section.key(), section.sr().heading(), DRAWING, List.of()));
			}
		}

		for (Section section : before.sections()) {
			if (!now.containsKey(section.key())) {
				changes.add(new Change(section.key(), section.sr().heading(), DELETED, LANGUAGES));
			}
		}

		return changes;
	}

	/**
	 * Whether publishing this instead of the other one would change anything: a title, a section, or what is known about
	 * an English text (a version is also how „the English still holds” reaches a reader).
	 */
	public boolean saysTheSameAs(PageText other) {
		return title.equals(other.title()) && withoutOrigins().equals(other.withoutOrigins());
	}

	private List<Section> withoutOrigins() {
		return sections.stream()
				.map(one -> one.by(BY_A_PERSON))
				.toList();
	}

	/**
	 * Whether the writer says with this save that he has read the English of the section. A mark that was already standing
	 * speaks of the words that stood then, and so does one that comes with another Serbian over the same English: the
	 * screen may have sent it before it heard that the mark had fallen (review of PR 985, V1).
	 *
	 * @param was the section as it was last saved, or null where it is new
	 */
	static boolean isSaidToBeReadNow(Section was, Section now) {
		return now.englishReviewed() && (was == null ? BY_A_MACHINE.equals(now.englishOrigin())
				: !was.englishReviewed() && (was.sr().equals(now.sr()) || !was.en().equals(now.en())));
	}

	/**
	 * This text, with {@link Section#englishReviewed} worked out rather than believed. What was sent is a wish; whether
	 * it stands depends on what the text was one save ago, and on what is known of each line of the English.
	 *
	 * <ul>
	 * <li>the section says exactly what the published one says: what is known about that one, or the word of the writer;
	 * <li>only the Serbian changed: it is not reviewed, whatever was sent;
	 * <li>the English changed and a machine wrote any of it: nobody has read it yet, unless the writer says so NOW
	 * ({@link #isSaidToBeReadNow}). The owner accepted a proposal that is „pregledan pre objave”, so taking one is not reading it;
	 * <li>it changed and a person wrote it: it is, where it was before and the Serbian stands, and otherwise where every
	 * line of it was written for its Serbian. One line put right says nothing of another that is behind;
	 * <li>neither changed: what the writer says.
	 * </ul>
	 *
	 * @param saved     the text as it was last saved, or the version the draft begins from
	 * @param published the version the draft is based on
	 * @param beside    what is known of the English of each section after this save
	 */
	PageText reviewed(PageText saved, PageText published, Map<String, EnglishBeside> beside) {
		return new PageText(title, sections.stream()
				.map(one -> new Section(one.key(), one.gallery(), one.sr(), one.en(),
						isReviewed(saved.sectionOf(one.key()), one, published.sectionOf(one.key()), beside.get(one.key())), one.englishOrigin()))
				.toList());
	}

	private static boolean isReviewed(Section was, Section now, Section published, EnglishBeside beside) {
		boolean isNew = was == null;
		boolean sameSerbian = !isNew && was.sr().equals(now.sr());
		boolean sameEnglish = !isNew && was.en().equals(now.en());
		boolean said = isSaidToBeReadNow(was, now);

		if (published != null && published.sr().equals(now.sr()) && published.en().equals(now.en())) {
			return published.englishReviewed() || said || (now.englishReviewed() && (isNew || (sameSerbian && sameEnglish)));
		}

		if (sameEnglish) {
			return sameSerbian && now.englishReviewed();
		}

		if (said || BY_A_MACHINE.equals(now.englishOrigin())) {
			return said;
		}

		return (sameSerbian && was.englishReviewed()) || beside.saysWhatTheSerbianSays(now.sr());
	}
}
