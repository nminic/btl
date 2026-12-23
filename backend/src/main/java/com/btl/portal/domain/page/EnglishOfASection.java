package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * WHAT OF A SECTION A TRANSLATOR IS ASKED ABOUT, AND THE ENGLISH THAT COMES OF ITS ANSWER.
 *
 * <p>Owner, 23.12.2026, who accepted the plan of the written pages („Prihvatam sve”), and the plan: „predlog mašinskog
 * prevoda samo izmenjenih pasusa. Ostali engleski pasusi nisu dirani.” A paragraph of a written page is one line of its
 * text, and so is an item, a heading and a row of a table, so it is asked line by line: a line whose Serbian stands in
 * the version the draft begins from keeps the English that stands beside it there, and only the others are sent.
 *
 * <p><b>The marks are not sent.</b> What makes a line a heading, an item, a row or the place of a drawing stays here, and
 * the words between are what goes out, a cell of a table on its own. So nothing the service does can break a table or
 * move a drawing. What stands inside the words (bold, a link, a value between backticks) does go, and an answer that
 * lost any of it is refused whole: half of a legal text with a broken link in it is not a proposal.
 *
 * <p><b>One line stands in the English alone</b>, at the end of the terms and of the privacy policy: that the Serbian is
 * the original. No Serbian line answers for it, so it is told by its words, left out while the lines are laid side by
 * side, and put back in front of the rule it stands over.
 */
public final class EnglishOfASection {

	/** The most texts one request to the service may carry (Microsoft Learn, „Service limits”, 1,000 elements). */
	public static final int TEXTS_AT_MOST = 1000;

	/**
	 * @param headingProposed whether the heading was translated now
	 * @param proposed        which lines of the English text were, counted from one; the others are the English that stood
	 */
	public record Proposal(Words en, boolean headingProposed, List<Integer> proposed) {
	}

	/** The mark that begins a line, with the blanks around it; what is behind it is words. */
	private static final Pattern A_MARK = Pattern.compile("(?U)\\s*(?:(#{2,6}|[-*]|\\d{1,9}\\.)\\s+(?=\\S))?");

	/** A translation longer than this many times its original, and a little over for one word, is not one. */
	private static final int TIMES_LONGER = 4;

	private static final int AND_OVER = 200;

	private static final Pattern A_RULE = Pattern.compile("-{3,}");

	/** Looked for in one line at a time: over a whole text, a pattern with room on both sides of the words grew with the
	 *  third power of its length (security review of PR 982, S1). */
	private static final Pattern THE_SERBIAN_IS_THE_ORIGINAL = Pattern.compile("\\bin the Serbian language\\b");

	/** @param around what stands before, between and after the texts, one more of it than there are texts */
	private record Line(List<String> around, List<String> texts) {
	}

	private final Line heading;

	private final List<Line> lines;

	private EnglishOfASection(Line heading, List<Line> lines) {
		this.heading = heading;
		this.lines = lines;
	}

	/**
	 * @param section the section of the draft
	 * @param stood   the same section of the version the draft begins from, or null where there was none. Its English is
	 *                kept only where it is known to say what its Serbian says, and has the same lines
	 */
	public static EnglishOfASection of(Section section, Section stood) {
		boolean known = stood != null && stood.englishReviewed();
		List<String> now = linesOf(section.sr());
		List<String> english = linesOf(section.en());
		List<String> then = known ? linesOf(stood.sr()) : List.of();
		List<String> englishThen = known ? linesOf(stood.en()) : List.of();
		Optional<String> alone = Optional.ofNullable(stood).flatMap(EnglishOfASection::standsAloneIn);

		if (alone.isPresent()) {
			alone = theOriginalIn(english).or(() -> theOriginalIn(linesOf(stood.en())));
			english = withoutIt(english);
			englishThen = withoutIt(englishThen);
		}

		boolean sideBySide = kindsOf(then).equals(kindsOf(englishThen));
		boolean asManyAsThen = now.size() == then.size() && english.size() == then.size();
		Map<String, Deque<String>> standing = new HashMap<>();

		for (int at = 0; sideBySide && at < then.size(); at++) {
			standing.computeIfAbsent(then.get(at), any -> new ArrayDeque<>()).add(englishThen.get(at));
		}

		List<Line> lines = new ArrayList<>();

		for (int at = 0; at < now.size(); at++) {
			Deque<String> was = standing.get(now.get(at));

			if (was == null || was.isEmpty()) {
				lines.add(lineOf(now.get(at)));
				continue;
			}

			String kept = was.remove();

			/* The writer may have rewritten the English of a line whose Serbian he left alone, and that is his. */
			boolean his = asManyAsThen && now.get(at).equals(then.get(at))
					&& kindOf(english.get(at)).equals(kindOf(now.get(at)));

			lines.add(standing(his ? english.get(at) : kept));
		}

		if (alone.isPresent()) {
			int rule = now.stream().map(String::strip).toList().indexOf("---");

			lines.addAll(rule < 0 ? lines.size() : rule, rule < 0 ? List.of(standing(""), standing(alone.get()))
					: List.of(standing(alone.get()), standing("")));
		}

		String title = section.sr().heading();
		boolean sameHeading = known && title.equals(stood.sr().heading()) && !stood.en().heading().isBlank();

		return new EnglishOfASection(!sameHeading ? wordsOf("", title)
				: standing(section.en().heading().isBlank() ? stood.en().heading() : section.en().heading()), lines);
	}

	/** Everything that is to be sent, in the order it is read, the heading first. */
	public List<String> texts() {
		List<String> texts = new ArrayList<>(heading.texts());
		lines.forEach(line -> texts.addAll(line.texts()));

		return texts;
	}

	/**
	 * The section in English, with these in the places of {@link #texts}, or nothing where one of them is empty, is many
	 * times longer than what it translates, lost or gained a mark, or would be read as another kind of line than the one it stands in.
	 *
	 * @param english one for each of {@link #texts}, in the same order
	 */
	public Optional<Proposal> with(List<String> english) {
		Deque<String> left = new ArrayDeque<>(english);
		List<String> written = new ArrayList<>();
		List<Integer> proposed = new ArrayList<>();
		Optional<String> title = filled(heading, left);

		for (Line line : lines) {
			Optional<String> one = filled(line, left);

			if (one.isEmpty()) {
				return Optional.empty();
			}

			written.add(one.get());

			if (!line.texts().isEmpty()) {
				proposed.add(written.size());
			}
		}

		return title.map(words -> new Proposal(new Words(words, String.join("\n", written)), !heading.texts().isEmpty(),
				proposed));
	}

	private static Optional<String> filled(Line line, Deque<String> english) {
		StringBuilder was = new StringBuilder(line.around().getFirst());
		StringBuilder is = new StringBuilder(line.around().getFirst());
		boolean whole = true;

		for (int at = 0; at < line.texts().size(); at++) {
			String serbian = line.texts().get(at);
			String translated = english.remove().strip();

			whole = whole && !translated.isEmpty() && translated.length() <= TIMES_LONGER * serbian.length() + AND_OVER
					&& translated.lines().count() == 1 && marksIn(serbian).equals(marksIn(translated));
			was.append(serbian).append(line.around().get(at + 1));
			is.append(translated).append(line.around().get(at + 1));
		}

		return whole && kindOf(was.toString()).equals(kindOf(is.toString())) ? Optional.of(is.toString()) : Optional.empty();
	}

	/** What stands inside the words and has to come back: the addresses are those the page would draw a link to. */
	private record Marks(int bold, int slanted, List<String> values, List<String> links) {
	}

	private static Marks marksIn(String text) {
		List<String> values = new ArrayList<>();
		List<String> links = new ArrayList<>();
		int bold = 0;
		int slanted = 0;
		int at = 0;

		WrittenLinks.in(text, link -> links.add(link.address() + link.drawn()));

		while (at < text.length()) {
			char one = text.charAt(at);
			int end = one == '`' ? text.indexOf('`', at + 1) : -1;

			if (end > 0) {
				values.add(text.substring(at, end));
				at = end;
			}
			else if (one == '\\') {
				at++;
			}
			else if (text.startsWith("**", at)) {
				bold++;
				at++;
			}
			else if (one == '_') {
				slanted++;
			}

			at++;
		}

		values.sort(null);
		links.sort(null);

		return new Marks(bold, slanted, values, links);
	}

	private static List<String> linesOf(Words words) {
		return List.of(words.body().split("\n", -1));
	}

	/** The English line that says the Serbian is the original, where the two are side by side without it. */
	private static Optional<String> standsAloneIn(Section stood) {
		List<String> english = linesOf(stood.en());

		return kindsOf(linesOf(stood.sr())).equals(kindsOf(withoutIt(english))) ? theOriginalIn(english) : Optional.empty();
	}

	private static Optional<String> theOriginalIn(List<String> english) {
		int at = whereTheOriginalIs(english);

		return at < 0 ? Optional.empty() : Optional.of(english.get(at));
	}

	/** Without the line and without the empty one that sets it apart: the one behind it, or for the last line the one before. */
	private static List<String> withoutIt(List<String> english) {
		int at = whereTheOriginalIs(english);

		if (at < 0) {
			return english;
		}

		List<String> without = new ArrayList<>(english);
		int from = at == english.size() - 1 ? at - 1 : at;
		without.subList(from, from + 2).clear();

		return without;
	}

	/** The first line that says it and has an empty one between itself and other words; none is -1. */
	private static int whereTheOriginalIs(List<String> english) {
		int last = english.size() - 1;

		for (int at = 0; at <= last; at++) {
			int apart = at == last ? at - 1 : at + 1;

			if (apart > 0 && apart < last && english.get(apart).isEmpty()
					&& THE_SERBIAN_IS_THE_ORIGINAL.matcher(english.get(at)).find()) {
				return at;
			}
		}

		return -1;
	}

	private static List<String> kindsOf(List<String> lines) {
		return lines.stream().map(EnglishOfASection::kindOf).toList();
	}

	/** What a line is, without its words: its mark, a row of so many cells, a line that says only what it is, or words. */
	private static String kindOf(String line) {
		String whole = line.strip();

		if (whole.isEmpty() || isAMarkAlone(whole)) {
			return whole;
		}

		if (WrittenLinks.isARow(whole)) {
			return "|" + whole.chars().filter(one -> one == '|').count();
		}

		String mark = markOf(whole).group(1);

		return mark == null ? "words" : mark;
	}

	/** Every line has one: at the least, the nothing that stands before its first word. */
	private static Matcher markOf(String line) {
		Matcher mark = A_MARK.matcher(line);
		mark.lookingAt();

		return mark;
	}

	private static boolean isAMarkAlone(String whole) {
		return whole.equals(PageDraftChecks.MARKER) || A_RULE.matcher(whole).matches();
	}

	private static Line standing(String line) {
		return new Line(List.of(line), List.of());
	}

	private static Line lineOf(String line) {
		String whole = line.strip();

		if (isAMarkAlone(whole)) {
			return standing(line);
		}

		if (WrittenLinks.isARow(whole)) {
			return rowOf(line);
		}

		int words = markOf(line).end();

		return wordsOf(line.substring(0, words), line.substring(words));
	}

	/** What says nothing in any language, a number or a dash, is not sent. */
	private static Line wordsOf(String mark, String words) {
		return words.chars().noneMatch(Character::isLetter) ? standing(mark + words)
				: new Line(List.of(mark, ""), List.of(words.strip()));
	}

	private static Line rowOf(String line) {
		List<String> around = new ArrayList<>();
		List<String> texts = new ArrayList<>();
		StringBuilder since = new StringBuilder();

		for (String cell : line.split("(?<=\\|)|(?=\\|)")) {
			if (cell.chars().noneMatch(Character::isLetter)) {
				since.append(cell);
				continue;
			}

			String words = cell.strip();
			int from = cell.indexOf(words);

			around.add(since.append(cell, 0, from).toString());
			texts.add(words);
			since = new StringBuilder(cell.substring(from + words.length()));
		}

		around.add(since.toString());

		return new Line(around, texts);
	}
}
