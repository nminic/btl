package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.function.BiFunction;
import java.util.function.IntBinaryOperator;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;

/**
 * WHICH SERBIAN LINE EACH ENGLISH LINE OF A SECTION STANDS BESIDE, WHICH ONE IT WAS WRITTEN FOR, AND WHO WROTE IT.
 *
 * <p>A draft keeps this beside its words, because it cannot be read off them afterwards: once a paragraph was added, the
 * third English line is the third no longer, and whether it was corrected by hand or is left over from another Serbian
 * is written nowhere. Guessed from the places, it gave a line corrected by hand back to the version (review of PR 982, V1)
 * and left an English under a Serbian it was never written for (V2). So every save carries the knowledge from the texts
 * as they were to the texts as they are, one line at a time, and {@link EnglishOfASection} only looks it up.
 *
 * <p>Two lines are the same line while their words are; a line that was reworded is told by what it kept of its words and
 * by the lines around it. What cannot be told is never decided to the loss of anybody's words: an English line that is
 * nobody's stays as one that stands alone, and a Serbian line that has none is sent.
 *
 * @param heading of the heading, as if it were a text of one line
 * @param body    of the text
 */
public record EnglishBeside(Lines heading, Lines body) {

	/** The version the draft begins from had it, or the one that was brought back. */
	public static final String BY_THE_VERSION = "version";

	/**
	 * @param lines one for every line of the English that is not blank, in their order
	 * @param aside what was written for a Serbian line and does not stand beside it now: it is found again when that line
	 *              comes back
	 */
	public record Lines(List<Line> lines, List<Pair> aside) {
	}

	/**
	 * @param english    which line of the English, blank ones counted, from 0
	 * @param serbian    which line of the Serbian it stands beside, or null where it stands beside none
	 * @param writtenFor the Serbian it says in English, as it stood then; null where nobody knows, or where it stands
	 *                   beside none and never did
	 * @param by         {@link #BY_THE_VERSION}, {@link PageText#BY_A_PERSON} or {@link PageText#BY_A_MACHINE}
	 */
	public record Line(int english, Integer serbian, String writtenFor, String by) {
	}

	public record Pair(String serbian, String english, String by) {
	}

	/**
	 * HOW MUCH MAY BE COMPARED FOR ONE REQUEST: one of these goes through all its sections. A comparison is paid before it
	 * is begun, by its pairs of lines and by the words that are looked up for each; one that cannot be paid is not made, and
	 * its lines are found by their words alone or stand beside nothing. Nobody's words are lost by that: the English stays
	 * and the Serbian is sent. The longest page there is, saved with a change in every section, takes less than a twentieth of it.
	 */
	static final class Work {

		private static final long AT_MOST = 5_000_000;

		private long left = AT_MOST;

		private boolean pays(List<Said> some, List<Said> others) {
			long pairs = (long) some.size() * others.size();
			long cost = pairs + others.size() * some.stream().mapToLong(one -> one.counted().size()).sum();
			boolean enough = cost <= left;
			left -= enough ? cost : 0;

			return enough;
		}
	}

	/** The lines of one text that are compared with another's, the blank ones not counted. Of a longer text nothing is laid beside
	 *  anything, so that what one save takes is bounded. The longest section of the four pages has @@REAL@@. */
	static final int LINES_AT_MOST = 500;

	/** Characters of what is put aside in one text: several times the longest section of the four pages. */
	static final int ASIDE_AT_MOST = 40_000;

	private static final int NEVER = Integer.MIN_VALUE;

	private static final int NOWHERE = -2;

	/** As a section of a version begins: side by side. What nobody read again is not known to say what its Serbian says. */
	static EnglishBeside begun(Section section, Work work) {
		return new EnglishBeside(begun(headingOf(section.sr().heading()), headingOf(section.en().heading()), section.englishReviewed(), work),
				begun(linesOf(section.sr().body()), linesOf(section.en().body()), section.englishReviewed(), work));
	}

	/**
	 * What is known after a save.
	 *
	 * @param was     the section as this knows it, which is how it stood one save ago
	 * @param now     the section as it was sent, its {@link Section#englishOrigin} saying who wrote what is new in the English
	 * @param version the section in the version the draft begins from
	 * @param said    whether the writer says that he read the English against the Serbian that is sent
	 */
	EnglishBeside followed(Section was, Section now, Section version, boolean said, Work work) {
		if (!said && was.sr().equals(now.sr()) && was.en().equals(now.en())) {
			return this;
		}

		String by = now.englishOrigin();
		EnglishBeside published = begun(version, work);
		EnglishOfASection proposed = EnglishOfASection.of(was, this, version, published);

		return new EnglishBeside(
				new Following(headingOf(was.sr().heading()), headingOf(was.en().heading()), headingOf(now.sr().heading()),
						headingOf(now.en().heading()), pairsOf(published.heading, headingOf(version.en().heading())), by, said, work)
						.from(heading, proposed::headingTaken),
				new Following(linesOf(was.sr().body()), linesOf(was.en().body()), linesOf(now.sr().body()),
						linesOf(now.en().body()), pairsOf(published.body, linesOf(version.en().body())), by, said, work)
						.from(body, proposed::bodyTaken));
	}

	/** Whether any English that stands is a machine's and nobody has said that he read it. */
	boolean hasAMachines() {
		return Stream.of(heading, body).flatMap(text -> text.lines().stream()).anyMatch(line -> PageText.BY_A_MACHINE.equals(line.by()));
	}

	static List<String> linesOf(String body) {
		return List.of(body.split("\n", -1));
	}

	/** With the mark of a heading, so that what a heading begins with is never read as a mark of its own. */
	static List<String> headingOf(String heading) {
		return List.of(heading.isBlank() ? "" : HEADING + heading.strip());
	}

	static final String HEADING = "## ";

	/** What a line is found by: the number of an item is where it stands and not what it says. */
	static String keyOf(String line) {
		String whole = line.strip();

		return EnglishOfASection.isNumbered(whole) ? "1" + whole.substring(whole.indexOf('.')) : whole;
	}

	/** The English of every Serbian line of this text that is known to have one, by {@link #keyOf}, in their order. */
	static Map<String, Deque<Pair>> pairsOf(Lines known, List<String> english) {
		Map<String, Deque<Pair>> pairs = new HashMap<>();

		for (Line line : known.lines()) {
			if (line.writtenFor() != null) {
				pairs.computeIfAbsent(keyOf(line.writtenFor()), any -> new ArrayDeque<>())
						.add(new Pair(line.writtenFor(), english.get(line.english()).strip(), line.by()));
			}
		}

		return pairs;
	}

	private static Lines begun(List<String> serbian, List<String> english, boolean known, Work work) {
		int[] free = new int[serbian.size()];
		int[] fresh = new int[english.size()];
		Arrays.fill(free, -1);
		Arrays.fill(fresh, -1);
		laidBeside(serbian, english, free, fresh, (one, other) -> A_NEW_LINE, work);

		List<Line> lines = new ArrayList<>();

		for (int at = 0; at < english.size(); at++) {
			if (!english.get(at).isBlank()) {
				lines.add(new Line(at, fresh[at] < 0 ? null : fresh[at],
						fresh[at] < 0 || !known ? null : serbian.get(fresh[at]).strip(), BY_THE_VERSION));
			}
		}

		return new Lines(lines, List.of());
	}

	/** One text of the section between two saves. */
	private record Following(List<String> serbianWas, List<String> englishWas, List<String> serbian, List<String> english,
			Map<String, Deque<Pair>> published, String by, boolean holds, Work work) {

		/**
		 * Where the English is what would have been proposed for the Serbian as it stood, with something in every gap of it,
		 * its lines are those of the proposal; what else happened in the same save happened to the Serbian afterwards.
		 *
		 * @param proposed what these lines are then, or nothing where they are not that
		 */
		Lines from(Lines before, BiFunction<List<String>, String, Optional<List<Line>>> proposed) {
			Optional<List<Line>> taken = englishWas.equals(english) ? Optional.empty() : proposed.apply(english, by);

			if (taken.isEmpty() || (PageText.BY_A_PERSON.equals(by) && mayBeOfAnother(taken.get()))) {
				return from(before);
			}

			Lines half = new Lines(taken.get(),
					new Following(serbianWas, englishWas, serbianWas, english, published, by, false, work).aside(before, taken.get()));

			return serbianWas.equals(serbian) && !holds ? half
					: new Following(serbianWas, english, serbian, english, published, by, holds, work).from(half);
		}

		/** Whether a person put this into a gap or beside a line he added next to it, or put there, in the same save: what is new
		 *  in both languages was written together. Of a proposal the gaps are known, and what is beside them says nothing. */
		private boolean mayBeOfAnother(List<Line> taken) {
			int[] where = whereEachIs(serbianWas, serbian, work);
			Set<Integer> stood = Arrays.stream(where).boxed().collect(Collectors.toSet());
			TreeSet<Integer> written = IntStream.range(0, serbian.size()).filter(at -> !serbian.get(at).isBlank()).boxed()
					.collect(Collectors.toCollection(TreeSet::new));
			Set<String> stoodInEnglish = new HashSet<>(englishWas);

			return taken.stream().filter(line -> !stoodInEnglish.contains(english.get(line.english()))).map(Line::serbian).filter(Objects::nonNull)
					.anyMatch(line -> isNewBeside(written, stood, serbianWas.get(line), where[line]));
		}

		private boolean isNewBeside(TreeSet<Integer> written, Set<Integer> stood, String was, int is) {
			return is < 0 || !keyOf(serbian.get(is)).equals(keyOf(was))
					|| Stream.of(written.lower(is), written.higher(is)).anyMatch(next -> next != null && !stood.contains(next));
		}

		private Lines from(Lines before) {
			int[] serbianNow = whereEachIs(serbianWas, serbian, work);
			int[] englishNow = whereEachIs(englishWas, english, work);
			Map<String, Set<String>> known = whatWasWritten(before.aside());
			int[] englishOf = new int[serbian.size()];
			int[] serbianOf = new int[english.size()];
			Line[] line = new Line[english.size()];
			boolean[] followed = new boolean[serbian.size()];
			Arrays.fill(englishOf, -1);
			Arrays.fill(serbianOf, -1);
			Arrays.stream(serbianNow).filter(at -> at >= 0).forEach(at -> followed[at] = true);
			Map<String, Deque<Integer>> back = new HashMap<>();
			IntStream.range(0, serbian.size()).filter(at -> !followed[at])
					.forEach(at -> back.computeIfAbsent(keyOf(serbian.get(at)), any -> new ArrayDeque<>()).add(at));

			for (Line one : before.lines()) {
				int at = englishNow[one.english()];

				if (at < 0) {
					continue;
				}

				line[at] = one;
				int stays = one.serbian() == null ? -1 : serbianNow[one.serbian()];
				int beside = stays >= 0 ? stays : cameBack(one, back, followed);

				if (beside >= 0) {
					serbianOf[at] = beside;
					englishOf[beside] = at;
				}
			}

			List<String> serbianKeys = serbian.stream().map(EnglishBeside::keyOf).toList();
			List<String> englishKeys = english.stream().map(EnglishBeside::keyOf).toList();
			int[] inPlaceOf = inPlacesOf(englishNow, before, serbianNow);
			laidBeside(serbian, english, englishOf, serbianOf, (one, other) -> {
				boolean asBefore = known.getOrDefault(serbianKeys.get(one), Set.of()).contains(englishKeys.get(other));

				return line[other] == null && asBefore ? A_LINE_THAT_IS_KNOWN : worthOf(inPlaceOf[other], one, followed[one], other, line[other]);
			}, work);

			/* A Serbian line that was wholly rewritten: its English stays in its place, so that a proposal can say what it replaces. */
			int[] rewritten = placesOf(serbianWas, serbian, serbianNow);

			for (Line one : before.lines()) {
				int at = englishNow[one.english()];
				int beside = one.serbian() == null ? -1 : rewritten[one.serbian()];

				if (at >= 0 && beside >= 0 && serbianOf[at] < 0 && englishOf[beside] < 0) {
					serbianOf[at] = beside;
					englishOf[beside] = at;
				}
			}

			List<Line> lines = new ArrayList<>();

			for (int at = 0; at < english.size(); at++) {
				if (!english.get(at).isBlank()) {
					lines.add(lineAt(at, serbianOf[at], line[at]));
				}
			}

			return new Lines(lines, aside(before, lines));
		}

		/** For an English line that is like none before: the Serbian line of the one that stood in its place, or
		 *  {@link #NOWHERE} where that one never had any. */
		private int[] inPlacesOf(int[] englishNow, Lines before, int[] serbianNow) {
			int[] serbianLine = new int[english.size()];
			int[] places = placesOf(englishWas, english, englishNow);
			Arrays.fill(serbianLine, -1);

			for (Line line : before.lines()) {
				int place = places[line.english()];

				if (place >= 0) {
					serbianLine[place] = line.serbian() != null ? serbianNow[line.serbian()] : line.writtenFor() == null ? NOWHERE : -1;
				}
			}

			return serbianLine;
		}

		/** An English line that never had a Serbian one gets none, and one that lost its own gets another only where the
		 *  writer has touched it since, and as the last.
		 *  What was added to both texts at once was added together. */
		private int worthOf(int inPlaceOf, int beside, boolean stood, int at, Line was) {
			if (was != null) {
				return isAlone(was) || (isAsItWas(was, at) && !holds) ? NEVER : A_LINE_WHOSE_SERBIAN_WENT;
			}

			return inPlaceOf == beside ? A_LINE_REWRITTEN : inPlaceOf == NOWHERE ? NEVER : stood ? A_NEW_LINE : TWO_NEW_LINES;
		}

		/** An English line whose Serbian was gone, and stands again: cut in one save and put back in the next. */
		private static int cameBack(Line line, Map<String, Deque<Integer>> back, boolean[] followed) {
			Deque<Integer> there = line.writtenFor() == null ? null : back.get(keyOf(line.writtenFor()));

			if (there == null || there.isEmpty()) {
				return -1;
			}

			followed[there.peek()] = true;

			return there.remove();
		}

		/** An English line that never had a Serbian one. */
		private static boolean isAlone(Line line) {
			return line.serbian() == null && line.writtenFor() == null;
		}

		/** The number of an item may be another: it is where the line stands. */
		private boolean isAsItWas(Line was, int at) {
			return keyOf(englishWas.get(was.english())).equals(keyOf(english.get(at)));
		}

		private Line lineAt(int at, int beside, Line was) {
			boolean asItWas = was != null && isAsItWas(was, at);

			if (beside < 0) {
				String gone = was == null || was.serbian() == null || was.writtenFor() != null ? null : serbianWas.get(was.serbian()).strip();

				return new Line(at, null, was != null && was.writtenFor() != null ? was.writtenFor() : gone, asItWas ? was.by() : by);
			}

			String says = serbian.get(beside).strip();

			if (holds && !(asItWas && says.equals(was.writtenFor()) && !PageText.BY_A_MACHINE.equals(was.by()))) {
				return new Line(at, beside, says, PageText.BY_A_PERSON);
			}

			return asItWas ? new Line(at, beside, was.writtenFor(), was.by()) : new Line(at, beside, says, by);
		}

		/** What each Serbian line once had, in the version or in the draft, by {@link #keyOf} both: put back, it is its own. */
		private Map<String, Set<String>> whatWasWritten(List<Pair> aside) {
			return Stream.concat(published.values().stream().flatMap(Deque::stream), aside.stream()).collect(
					Collectors.groupingBy(one -> keyOf(one.serbian()), Collectors.mapping(one -> keyOf(one.english()), Collectors.toSet())));
		}

		/** The last ones, no more than so many characters: a draft may be saved any number of times. */
		private static List<Pair> withinMeasure(List<Pair> pairs) {
			int from = pairs.size();
			int characters = 0;

			while (from > 0 && characters + pairs.get(from - 1).english().length() + pairs.get(from - 1).serbian().length() <= ASIDE_AT_MOST) {
				from--;
				characters += pairs.get(from).english().length() + pairs.get(from).serbian().length();
			}

			return pairs.subList(from, pairs.size());
		}

		/** What was written for a Serbian line that has nothing beside it that says it now, a person's before any other's. */
		private List<Pair> aside(Lines before, List<Line> lines) {
			Set<String> beside = new HashSet<>();
			LinkedHashMap<String, Pair> aside = new LinkedHashMap<>();
			List<Pair> all = new ArrayList<>(before.aside());

			for (Line line : lines) {
				if (line.serbian() != null && line.writtenFor() != null
						&& keyOf(line.writtenFor()).equals(keyOf(serbian.get(line.serbian())))) {
					beside.add(keyOf(line.writtenFor()));
				}
			}

			for (Line line : before.lines()) {
				if (line.writtenFor() != null) {
					all.add(new Pair(line.writtenFor(), englishWas.get(line.english()).strip(), line.by()));
				}
			}

			for (Pair pair : all) {
				String key = keyOf(pair.serbian());

				if (!beside.contains(key) && (PageText.BY_A_PERSON.equals(pair.by()) || !aside.containsKey(key))) {
					aside.putLast(key, pair);
				}
			}

			return withinMeasure(List.copyOf(aside.values()));
		}
	}

	/** Where each line of a text stands in the text it became, or -1 where it went. */
	private static int[] whereEachIs(List<String> was, List<String> now, Work work) {
		int[] where = new int[was.size()];
		Arrays.fill(where, -1);
		boolean[] taken = new boolean[now.size()];
		List<Said> before = Said.of(was);
		List<Said> after = Said.of(now);

		if (work.pays(before, after)) {
			Set<String> stood = before.stream().map(Said::key).collect(Collectors.toSet());
			Set<String> stand = after.stream().map(Said::key).collect(Collectors.toSet());

			walked(IntStream.range(0, before.size()).boxed().toList(), IntStream.range(0, after.size()).boxed().toList(), 0, (one, other) -> {
				Said line = before.get(one);
				Said later = after.get(other);

				/* A line that stands word for word somewhere is not taken for another that is only like it. */
				boolean another = stand.contains(line.key()) || stood.contains(later.key());

				return line.key().equals(later.key()) ? THE_SAME_WORDS : another ? NEVER : line.asTheSameLine(later);
			}, (one, other) -> {
				where[before.get(one).at()] = after.get(other).at();
				taken[after.get(other).at()] = true;
			});
		}

		moved(before, after, where, taken, work);

		return where;
	}

	/** Where each line that is gone was rewritten: as many new ones of the same kind stand between the same two lines. */
	private static int[] placesOf(List<String> was, List<String> now, int[] where) {
		int[] places = new int[was.size()];
		Arrays.fill(places, -1);
		List<Said> before = Said.of(was);
		List<Said> after = Said.of(now);
		Set<Integer> stand = Arrays.stream(where).boxed().collect(Collectors.toSet());
		TreeMap<Integer, Said> fresh = new TreeMap<>();
		after.stream().filter(one -> !stand.contains(one.at())).forEach(one -> fresh.put(one.at(), one));
		int from = 0;

		for (int at = 0; at <= before.size(); at++) {
			int first = at;

			while (at < before.size() && where[before.get(at).at()] < 0) {
				at++;
			}

			int next = at < before.size() ? where[before.get(at).at()] : now.size();
			List<Said> between = from >= next ? List.of()
					: fresh.subMap(from, next).values().stream().limit(at - first + 1L).toList();

			for (int one = first; between.size() == at - first && one < at; one++) {
				if (before.get(one).kind().equals(between.get(one - first).kind())) {
					places[before.get(one).at()] = between.get(one - first).at();
				}
			}

			from = next + 1;
		}

		return places;
	}

	/** What the walk left on both sides: the same words elsewhere first, and then most of them. */
	private static void moved(List<Said> before, List<Said> after, int[] where, boolean[] taken, Work work) {
		Map<String, Deque<Integer>> same = new HashMap<>();
		List<Said> left = new ArrayList<>();

		after.stream().filter(one -> !taken[one.at()])
				.forEach(one -> same.computeIfAbsent(one.key(), any -> new ArrayDeque<>()).add(one.at()));

		for (Said one : before) {
			if (where[one.at()] < 0) {
				Deque<Integer> there = same.get(one.key());

				if (there == null || there.isEmpty()) {
					left.add(one);
				}
				else {
					where[one.at()] = there.remove();
					taken[where[one.at()]] = true;
				}
			}
		}

		List<Said> open = after.stream().filter(one -> !taken[one.at()]).toList();

		if (!work.pays(left, open)) {
			return;
		}

		for (Said one : left) {
			int best = MOST_OF_THE_WORDS - 1;

			for (Said other : open) {
				int alike = taken[other.at()] ? 0 : one.alike(other);

				if (alike > best) {
					best = alike;
					where[one.at()] = other.at();
				}
			}

			if (where[one.at()] >= 0) {
				taken[where[one.at()]] = true;
			}
		}
	}

	private static final int THE_SAME_WORDS = 400;

	private static final int MOST_OF_THE_WORDS = 60;

	/**
	 * Lays the English nobody has seen before beside the Serbian that has none, in their order and between the lines that
	 * are already side by side.
	 *
	 * @param englishOf the English line of each Serbian one, or -1; written into
	 * @param serbianOf the other way round; written into
	 * @param worth     of a Serbian line and an English one, before what they say is looked at; {@link #NEVER} for two that
	 *                  are not laid together
	 */
	private static void laidBeside(List<String> serbian, List<String> english, int[] englishOf, int[] serbianOf, IntBinaryOperator worth, Work work) {
		List<Said> left = Said.of(serbian);
		List<Said> right = Said.of(english);

		if (left.size() == 1 && right.size() == 1 && worth.applyAsInt(left.getFirst().at(), right.getFirst().at()) != NEVER) {
			englishOf[left.getFirst().at()] = right.getFirst().at();
			serbianOf[right.getFirst().at()] = left.getFirst().at();
			return;
		}

		List<Integer> free = IntStream.range(0, left.size()).filter(one -> englishOf[left.get(one).at()] < 0).boxed().toList();
		List<Integer> fresh = IntStream.range(0, right.size()).filter(one -> serbianOf[right.get(one).at()] < 0).boxed().toList();

		if (!work.pays(free.stream().map(left::get).toList(), fresh.stream().map(right::get).toList())) {
			return;
		}

		int[] latest = new int[left.size() + 1];
		int[] earliest = new int[left.size() + 1];
		latest[0] = -1;
		earliest[left.size()] = Integer.MAX_VALUE;

		for (int one = 0; one < left.size(); one++) {
			latest[one + 1] = Math.max(latest[one], englishOf[left.get(one).at()]);
		}

		for (int one = left.size() - 1; one >= 0; one--) {
			int beside = englishOf[left.get(one).at()];
			earliest[one] = beside < 0 ? earliest[one + 1] : Math.min(earliest[one + 1], beside);
		}

		walked(free, fresh, A_LINE_LEFT_OUT, (one, other) -> {
			Said line = left.get(one);
			Said beside = right.get(other);
			int most = line.kind().equals(beside.kind()) ? worth.applyAsInt(line.at(), beside.at()) : NEVER;
			int neighbours = (isBeside(left, right, one - 1, other - 1, englishOf) ? 1 : 0)
					+ (isBeside(left, right, one + 1, other + 1, englishOf) ? 1 : 0);
			boolean inOrder = latest[one] < beside.at() && beside.at() < earliest[one + 1];

			return most == NEVER || (most < TWO_NEW_LINES && !inOrder && neighbours == 0) ? NEVER
					: most + neighbours * A_NEIGHBOUR + line.asItsTranslation(beside);
		}, (one, other) -> {
			englishOf[left.get(one).at()] = right.get(other).at();
			serbianOf[right.get(other).at()] = left.get(one).at();
		});
	}

	/** The beginnings are beside one another too. The ends are not: what stands in English alone stands there. */
	private static boolean isBeside(List<Said> left, List<Said> right, int one, int other, int[] englishOf) {
		if (one < 0 || other < 0 || one == left.size() || other == right.size()) {
			return one < 0 && other < 0;
		}

		return englishOf[left.get(one).at()] == right.get(other).at();
	}

	private static final int A_LINE_THAT_IS_KNOWN = 600;

	private static final int TWO_NEW_LINES = 300;

	/** Wholly rewritten, but in the very place of a line whose Serbian stands. */
	private static final int A_LINE_REWRITTEN = 300;

	private static final int A_NEW_LINE = 100;

	private static final int A_NEIGHBOUR = 40;

	private static final int A_LINE_WHOSE_SERBIAN_WENT = 40;

	/** What stands in one language alone stands at the end of the four pages, so a line is left out before the end only
	 *  where the lines behind it say so. */
	private static final int A_LINE_LEFT_OUT = 30;

	private interface Two {
		void are(int one, int other);
	}

	/** The way through both texts, in order, that is worth the most; of two that are worth the same, the one that takes
	 *  the earlier lines. */
	private static void walked(List<Integer> some, List<Integer> others, int leftOut, IntBinaryOperator worth, Two together) {
		int[][] worths = new int[some.size()][others.size()];
		int[][] best = new int[some.size() + 1][others.size() + 1];

		for (int one = some.size() - 1; one >= 0; one--) {
			for (int other = others.size() - 1; other >= 0; other--) {
				worths[one][other] = worth.applyAsInt(some.get(one), others.get(other));
				best[one][other] = Math.max(best[one + 1][other], best[one][other + 1]) - leftOut;

				if (worths[one][other] != NEVER) {
					best[one][other] = Math.max(best[one][other], worths[one][other] + best[one + 1][other + 1]);
				}
			}
		}

		int one = 0;
		int other = 0;

		while (one < some.size() && other < others.size()) {
			if (worths[one][other] != NEVER && best[one][other] == worths[one][other] + best[one + 1][other + 1]) {
				together.are(some.get(one++), others.get(other++));
			}
			else if (best[one][other] == best[one + 1][other] - leftOut) {
				one++;
			}
			else {
				other++;
			}
		}
	}

	/** A line that is not blank, with what it is compared by. */
	private record Said(int at, String key, String kind, List<String> words, Map<String, Integer> counted) {

		static List<Said> of(List<String> lines) {
			List<Said> said = new ArrayList<>();

			if (lines.stream().filter(line -> !line.isBlank()).count() > LINES_AT_MOST) {
				return said;
			}

			for (int at = 0; at < lines.size(); at++) {
				if (!lines.get(at).isBlank()) {
					String key = keyOf(lines.get(at));
					List<String> words = Arrays.stream(key.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+"))
							.filter(word -> !word.isEmpty()).toList();
					Map<String, Integer> counted = new HashMap<>();
					words.forEach(word -> counted.merge(word, 1, Integer::sum));
					said.add(new Said(at, key, EnglishOfASection.kindOf(key), words, counted));
				}
			}

			return said;
		}

		/** How many of a hundred words the two have in common. */
		int alike(Said other) {
			if (words.isEmpty() || other.words.isEmpty()) {
				return 0;
			}

			int common = counted.entrySet().stream().mapToInt(one -> Math.min(one.getValue(), other.counted.getOrDefault(one.getKey(), 0))).sum();

			return 200 * common / (words.size() + other.words.size());
		}

		int asTheSameLine(Said later) {
			int alike = alike(later);

			return alike >= MOST_OF_THE_WORDS ? alike : NEVER;
		}

		/** The numbers, the names and the addresses are the same in both languages, and the lengths are about the same. */
		int asItsTranslation(Said english) {
			return alike(english) + 50 * Math.min(key.length(), english.key.length()) / Math.max(key.length(), english.key.length());
		}
	}
}
