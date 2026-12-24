package com.btl.portal.domain.page;

import com.btl.portal.domain.page.EnglishBeside.Laid;
import com.btl.portal.domain.page.EnglishBeside.Line;
import com.btl.portal.domain.page.EnglishBeside.Lines;
import com.btl.portal.domain.page.EnglishBeside.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

/**
 * WHAT OF A SECTION A TRANSLATOR IS ASKED ABOUT, AND THE ENGLISH THAT COMES OF ITS ANSWER.
 *
 * <p>Owner, 23.12.2026, who accepted the plan of the written pages („Prihvatam sve”), and the plan: „predlog mašinskog
 * prevoda samo izmenjenih pasusa. Ostali engleski pasusi nisu dirani.” A paragraph of a written page is one line of its
 * text, and so is an item, a heading and a row of a table, so it is asked line by line. Whose Serbian an English line was
 * written for is not asked of the texts but of what the draft remembers ({@link EnglishBeside}):
 *
 * <ul>
 * <li>the English that stands beside a Serbian line and was written for it stays;
 * <li>otherwise what a person once wrote for exactly this line, and then what the version has for it;
 * <li>only a line that has none of these is sent.
 * </ul>
 *
 * <p>Whatever comes out otherwise than it stands in the draft is named, translated now or not ({@link Changed}), and so is
 * an English line that goes with its Serbian. An English line that never had a Serbian one stays where it stands: so do
 * the terms and the privacy policy say at their end, in English alone, that the Serbian is the original.
 *
 * <p><b>The marks are not sent.</b> What makes a line a heading, an item, a row or the place of a drawing stays here, and
 * the words between are what goes out, a cell of a table on its own. So nothing the service does can break a table or
 * move a drawing. What stands inside the words (bold, a link, a value between backticks) does go, and an answer that
 * lost any of it is refused whole: half of a legal text with a broken link in it is not a proposal.
 */
public final class EnglishOfASection {

	/** The most texts one request to the service may carry (Microsoft Learn, „Service limits”, 1,000 elements). */
	public static final int TEXTS_AT_MOST = 1000;

	/** Translated now. The other sources of a line are those of {@link EnglishBeside.Line#by}, and {@link #THE_SERBIAN}. */
	public static final String TRANSLATED = "translated";

	/** The same in both languages: a rule, the place of a drawing, a row of numbers. */
	public static final String THE_SERBIAN = "serbian";

	/**
	 * @param line which line of the proposed English, from one; one for the heading
	 * @param from where it comes from
	 * @param was  what stands in its place in the draft, or null where nothing does
	 */
	public record Changed(int line, String from, String was) {
	}

	/**
	 * @param byAMachine     whether any of it is a machine's and was not read, translated now or taken before
	 * @param headingChanged how the heading differs from the draft, or null
	 * @param changed        every line that is not in the draft as it is here
	 * @param dropped        the lines of the draft that are not here because their Serbian is gone
	 */
	public record Proposal(Words en, boolean byAMachine, Changed headingChanged, List<Changed> changed, List<String> dropped) {
	}

	/** The mark that begins a line, with the blanks around it; what is behind it is words. */
	private static final Pattern A_MARK = Pattern.compile("(?U)\\s*(?:(#{2,6}|[-*]|\\d{1,9}\\.)\\s+(?=\\S))?");

	/** A translation longer than this many times its original, and a little over for one word, is not one. */
	private static final int TIMES_LONGER = 4;

	private static final int AND_OVER = 200;

	private static final Pattern A_RULE = Pattern.compile("-{3,}");

	/** @param around what stands before, between and after the texts, one more of it than there are texts */
	private record Written(List<String> around, List<String> texts) {
	}

	/**
	 * @param from    null for a blank line, which nobody wrote
	 * @param serbian which line of the Serbian it says, or null where it stands in English alone
	 * @param laid    how what it keeps came to stand beside this line
	 */
	private record Out(Written written, String from, String was, Integer serbian, Laid laid) {
	}

	/** @param stands the English of the draft, where nothing of it would be otherwise */
	private record Text(List<Out> out, List<String> dropped, List<String> stands, List<String> serbian) {
	}

	private final Text heading;

	private final Text body;

	private EnglishOfASection(Text heading, Text body) {
		this.heading = heading;
		this.body = body;
	}

	/**
	 * @param section the section of the draft
	 * @param known   what the draft remembers of it
	 * @param version the same section of the version the draft begins from, an empty one where there was none
	 */
	public static EnglishOfASection of(Section section, EnglishBeside known, Section version) {
		EnglishBeside published = EnglishBeside.begun(version);

		return new EnglishOfASection(
				textOf(EnglishBeside.headingOf(section.sr().heading()), EnglishBeside.headingOf(section.en().heading()),
						known.heading(), published.heading(), EnglishBeside.headingOf(version.sr().heading()),
						EnglishBeside.headingOf(version.en().heading())),
				textOf(EnglishBeside.linesOf(section.sr().body()), EnglishBeside.linesOf(section.en().body()), known.body(),
						published.body(), EnglishBeside.linesOf(version.sr().body()), EnglishBeside.linesOf(version.en().body())));
	}

	private static Text textOf(List<String> serbian, List<String> english, Lines known, Lines published,
			List<String> serbianThen, List<String> englishThen) {
		Map<Integer, Line> beside = new HashMap<>();
		List<String> dropped = new ArrayList<>();

		for (Line line : known.lines()) {
			if (line.serbian() != null) {
				beside.put(line.serbian(), line);
			}
			else if (line.writtenFor() != null) {
				dropped.add(english.get(line.english()).strip());
			}
		}

		Map<String, Deque<Pair>> then = EnglishBeside.pairsOf(published, englishThen);

		/* Where a line stands twice, what the one beside it has is the last that the other gets. */
		beside.forEach((at, line) -> {
			Deque<Pair> pairs = then.getOrDefault(EnglishBeside.keyOf(serbian.get(at)), new ArrayDeque<>());
			pairs.stream().filter(one -> one.english().equals(english.get(line.english()).strip())).findFirst().ifPresent(one -> {
				pairs.removeFirstOccurrence(one);
				pairs.add(one);
			});
		});

		Map<String, Pair> aside = new HashMap<>();
		known.aside().forEach(one -> aside.putIfAbsent(EnglishBeside.keyOf(one.serbian()), one));
		List<Out> out = new ArrayList<>();

		for (int at = 0; at < serbian.size(); at++) {
			Line line = beside.get(at);
			Out one = outOf(serbian.get(at), line, line == null ? null : english.get(line.english()), aside, then);
			out.add(new Out(one.written(), one.from(), one.was(), at, one.laid()));
		}

		boolean empty = english.stream().allMatch(String::isBlank);
		out = withThoseThatStandAlone(out, serbian, empty ? published : known, empty ? serbianThen : null, empty ? englishThen : english, empty);

		return new Text(out, dropped, english, serbian);
	}

	private static Out outOf(String serbian, Line line, String stands, Map<String, Pair> aside, Map<String, Deque<Pair>> then) {
		String whole = serbian.strip();
		String was = stands == null ? null : stands.strip();

		if (whole.isEmpty()) {
			return new Out(standing(serbian), null, null, null, Laid.SURELY);
		}

		if (isAMarkAlone(whole)) {
			return new Out(standing(serbian), THE_SERBIAN, was, null, Laid.SURELY);
		}

		String key = EnglishBeside.keyOf(whole);

		if (line != null && line.writtenFor() != null && EnglishBeside.keyOf(line.writtenFor()).equals(key)) {
			return kept(serbian, stands, line.by(), was, line.laid());
		}

		Optional<Pair> before = Optional.ofNullable(aside.get(key));
		Deque<Pair> published = then.getOrDefault(key, new ArrayDeque<>());
		Pair found = before.filter(one -> PageText.BY_A_PERSON.equals(one.by())).orElse(published.peek());
		Pair kept = found == null ? before.orElse(null) : found;

		if (kept != null) {
			if (published.remove(kept)) {
				published.add(kept);
			}

			return kept(serbian, kept.english(), kept.by(), was, kept.laid());
		}

		Written sent = lineOf(serbian);

		return new Out(sent, sent.texts().isEmpty() ? THE_SERBIAN : TRANSLATED, was, null, Laid.SURELY);
	}

	private static Out kept(String serbian, String english, String by, String was, Laid laid) {
		String line = numberedAs(serbian.strip(), english);

		return new Out(standing(line), line.strip().equals(serbian.strip()) ? THE_SERBIAN : by, was, null, laid);
	}

	/** An item that others were put before has another number now and the same words. */
	private static String numberedAs(String serbian, String english) {
		String whole = english.strip();

		return isNumbered(serbian) && isNumbered(whole)
				? english.replace(whole, serbian.substring(0, serbian.indexOf('.')) + whole.substring(whole.indexOf('.'))) : english;
	}

	/** Each before the line it stood before, with an empty one between, and what stood before nothing at the end. */
	private static List<Out> withThoseThatStandAlone(List<Out> out, List<String> serbian, Lines known, List<String> serbianThen,
			List<String> english, boolean empty) {
		List<Line> lines = known.lines();
		Map<Integer, List<Out>> before = new HashMap<>();
		Map<String, Integer> places = new HashMap<>();
		IntStream.range(0, serbian.size()).forEach(at -> places.put(EnglishBeside.keyOf(serbian.get(at)), at));
		int next = out.size();

		for (int at = lines.size() - 1; at >= 0; at--) {
			Line line = lines.get(at);

			if (line.serbian() != null) {
				next = empty ? places.getOrDefault(EnglishBeside.keyOf(serbianThen.get(line.serbian())), next) : line.serbian();
			}
			else if (line.writtenFor() == null) {
				String words = english.get(line.english());
				before.computeIfAbsent(next, any -> new ArrayList<>()).addFirst(new Out(standing(words), line.by(), empty ? null : words.strip(), null, line.laid()));
			}
		}

		List<Out> all = new ArrayList<>();

		for (int at = 0; at < out.size(); at++) {
			for (Out alone : before.getOrDefault(at, List.of())) {
				all.add(alone);
				all.add(BLANK);
			}

			all.add(out.get(at));
		}

		boolean nothingElse = all.stream().allMatch(one -> one.from() == null);

		for (Out alone : before.getOrDefault(out.size(), List.of())) {
			if (nothingElse) {
				all.clear();
				nothingElse = false;
			}
			else {
				all.add(BLANK);
			}

			all.add(alone);
		}

		return all;
	}

	private static final Out BLANK = new Out(standing(""), null, null, null, Laid.SURELY);

	/** Everything that is to be sent, in the order it is read, the heading first. */
	public List<String> texts() {
		List<String> texts = new ArrayList<>();
		heading.out().forEach(one -> texts.addAll(one.written().texts()));
		body.out().forEach(one -> texts.addAll(one.written().texts()));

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
		Optional<List<String>> title = filled(heading, left);
		Optional<List<String>> text = filled(body, left);

		if (title.isEmpty() || text.isEmpty()) {
			return Optional.empty();
		}

		String words = String.join("", title.get());
		List<Changed> inTheHeading = changedIn(heading, title.get());
		List<String> dropped = new ArrayList<>(heading.dropped().stream().map(one -> one.substring(EnglishBeside.HEADING.length())).toList());
		dropped.addAll(body.dropped());

		return Optional.of(new Proposal(new Words(withoutTheMark(words), String.join("\n", text.get())),
				hasAMachines(heading) || hasAMachines(body),
				inTheHeading.stream().findFirst().map(one -> new Changed(1, one.from(), withoutTheMark(one.was()))).orElse(null),
				changedIn(body, text.get()), dropped));
	}

	/**
	 * What is known of an English heading that is this one with its gaps filled: a proposal that was taken, or what a
	 * writer put in the same places himself. Nothing has to be told by its words then, for every line stands where this
	 * put it. A gap where a person left what stood there is not filled, and what stood elsewhere
	 * fills none: he wrote something else in that save.
	 *
	 * @param english the lines that were saved, over the Serbian that this was asked of
	 * @param by      who filled the gaps
	 */
	Optional<List<Line>> headingTaken(List<String> english, String by) {
		return taken(heading, english, by);
	}

	/** The same of the text. */
	Optional<List<Line>> bodyTaken(List<String> english, String by) {
		return taken(body, english, by);
	}

	private static Optional<List<Line>> taken(Text text, List<String> english, String by) {
		List<Out> out = text.out().stream().filter(one -> one.from() != null).toList();
		List<Integer> at = IntStream.range(0, english.size()).filter(one -> !english.get(one).isBlank()).boxed().toList();

		if (at.size() != out.size()) {
			return Optional.empty();
		}

		Set<String> stood = Set.copyOf(wordsOf(text.stands()));
		List<Line> lines = new ArrayList<>();

		for (int one = 0; one < out.size(); one++) {
			Out line = out.get(one);
			String is = english.get(at.get(one)).strip();
			String says = line.serbian() == null ? null : text.serbian().get(line.serbian()).strip();
			boolean gap = TRANSLATED.equals(line.from());
			boolean anothers = is.equals(line.was()) ? PageText.BY_A_PERSON.equals(by) : stood.contains(is);

			if (gap ? anothers || !kindOf(is).equals(kindOf(says)) : !is.equals(line.written().around().getFirst().strip())) {
				return Optional.empty();
			}

			lines.add(new Line(at.get(one), line.serbian(), says, line.laid(),
					gap ? by : THE_SERBIAN.equals(line.from()) ? PageText.BY_A_PERSON : line.from()));
		}

		return Optional.of(lines);
	}

	private static String withoutTheMark(String heading) {
		return heading == null || heading.isEmpty() ? heading : heading.substring(EnglishBeside.HEADING.length());
	}

	/** Nothing where one of them cannot be used. Where every line says what the draft says, the draft as it is spaced. */
	private static Optional<List<String>> filled(Text text, Deque<String> english) {
		List<String> all = new ArrayList<>();

		for (Out one : text.out()) {
			Optional<String> line = filled(one.written(), english);

			if (line.isEmpty()) {
				return Optional.empty();
			}

			all.add(line.get());
		}

		return Optional.of(wordsOf(all).equals(wordsOf(text.stands())) ? text.stands() : all);
	}

	private static List<String> wordsOf(List<String> lines) {
		return lines.stream().map(String::strip).filter(one -> !one.isEmpty()).toList();
	}

	private static List<Changed> changedIn(Text text, List<String> lines) {
		if (lines == text.stands()) {
			return List.of();
		}

		List<Changed> changed = new ArrayList<>();

		for (int at = 0; at < lines.size(); at++) {
			Out one = text.out().get(at);

			if (one.from() != null && !lines.get(at).strip().equals(one.was())) {
				changed.add(new Changed(at + 1, one.from(), one.was()));
			}
		}

		return changed;
	}

	private static boolean hasAMachines(Text text) {
		return text.out().stream().anyMatch(one -> TRANSLATED.equals(one.from()) || PageText.BY_A_MACHINE.equals(one.from()));
	}

	private static Optional<String> filled(Written line, Deque<String> english) {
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

	/** What a line is, without its words: its mark, a row of so many cells, a line that says only what it is, or words. */
	static String kindOf(String line) {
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

	static boolean isNumbered(String whole) {
		String mark = markOf(whole).group(1);

		return mark != null && Character.isDigit(mark.charAt(0));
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

	private static Written standing(String line) {
		return new Written(List.of(line), List.of());
	}

	private static Written lineOf(String line) {
		if (WrittenLinks.isARow(line.strip())) {
			return rowOf(line);
		}

		int words = markOf(line).end();

		return wordsOf(line.substring(0, words), line.substring(words));
	}

	/** What says nothing in any language, a number or a dash, is not sent. */
	private static Written wordsOf(String mark, String words) {
		return words.chars().noneMatch(Character::isLetter) ? standing(mark + words)
				: new Written(List.of(mark, ""), List.of(words.strip()));
	}

	private static Written rowOf(String line) {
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

		return new Written(around, texts);
	}
}
