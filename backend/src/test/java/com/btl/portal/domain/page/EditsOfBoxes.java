package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Change;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHOEVER ADDS, MOVES AND TAKES OUT BOXES IN WHATEVER ORDER, A READER GETS NUMBERS FROM ONE ON, EVERY REFERENCE LEADS WHERE
 * IT LED, AND THE NEXT DRAFT BEGINS WITH THE SAME BOXES. Asked of a text a page really has, over random runs of edits.
 *
 * <p><b>What it is held to is not what the code under test says.</b> Every title in it is unique, and beside every reference
 * the case writes the title of what it leads to, so what number belongs there is read out of the headings of the text that
 * was put together, by a pattern of its own.
 */
public final class EditsOfBoxes {

	private static final Pattern AN_ARTICLE = Pattern.compile("(?m)^### (?:Član|Article) (\\d+)\\. (.*)$");

	private static final Pattern A_NOTED_REFERENCE = Pattern.compile("(\\d+) \\{([^}]*)}");

	/** A reference and a digit or another reference right beside it, said of a text in which every reference is one mark. */
	private static final Pattern RUNS_INTO_A_NUMBER = Pattern.compile("[0-9@]@|@[0-9@]");

	private static final ObjectMapper JSON = new ObjectMapper();

	private final Random random;

	private final PageBoxes.Published version;

	private final List<Section> boxes;

	private final Set<String> articles;

	private final Set<String> written = new HashSet<>();

	private final Map<String, String> titles = new HashMap<>();

	private int moves;

	private int made;

	private EditsOfBoxes(PageBoxes.Published version, Random random) {
		this.version = version;
		this.random = random;
		boxes = new ArrayList<>(version.boxes().text().sections());
		articles = new HashSet<>(version.boxes().articles());
		boxes.forEach(box -> titles.put(box.key(), box.sr().heading()));
	}

	/** Runs of up to a dozen edits each over the version, with every question asked at the end of each run. */
	public static void hold(PageBoxes.Published version, int runs, long seed) {
		for (int run = 0; run < runs; run++) {
			EditsOfBoxes edits = new EditsOfBoxes(version, new Random(seed + run));
			int many = 1 + edits.random.nextInt(12);

			for (int one = 0; one < many; one++) {
				edits.edit();
			}

			edits.ask("run " + run + " of seed " + seed);
		}
	}

	private boolean isAnArticle(int at) {
		return articles.contains(boxes.get(at).key());
	}

	private boolean hasArticles() {
		return PageDraftChecks.THE_RULEBOOK.equals(version.boxes().slug());
	}

	/** One edit, unless it puts two drawings into one section, which is refused before it is published. */
	private void edit() {
		List<Section> before = List.copyOf(boxes);
		one();

		Map<String, String> sections = new PageBoxes(version.boxes().slug(), new PageText(null, boxes), articles).sectionOfEach();
		List<String> drawn = boxes.stream().filter(box -> box.gallery() != null).map(box -> sections.get(box.key())).toList();

		if (drawn.size() != Set.copyOf(drawn).size()) {
			boxes.clear();
			boxes.addAll(before);
		}
	}

	private void one() {
		int at = random.nextInt(boxes.size());

		switch (random.nextInt(8)) {
			case 0 -> add(hasArticles() ? 1 + random.nextInt(boxes.size()) : random.nextInt(boxes.size() + 1), hasArticles());
			case 1 -> add(placeOfASection(), false);
			case 2 -> takeOut(at);
			case 3, 4 -> move(at);
			case 5 -> refer(at, random.nextInt(boxes.size()));
			case 6 -> say(at, "Zbijeno: " + besideEachOther(), "Close: " + besideEachOther());
			default -> say(at, "Po članu " + (1 + random.nextInt(90)) + " Statuta i sekciji " + random.nextInt(30) + ".",
					"Under Article " + (1 + random.nextInt(90)) + " of the Statute.");
		}
	}

	/** Anywhere: the articles behind it are then its own. */
	private int placeOfASection() {
		return random.nextInt(boxes.size() + 1);
	}

	private void add(int at, boolean article) {
		String key = "novi-" + ++made;
		String title = "Nov naslov " + made;
		boxes.add(at, new Section(key, null, new Words(title, "Nov tekst " + made + "."), new Words("New " + title, "New text."),
				false, PageText.BY_A_PERSON));
		titles.put(key, title);

		if (article) {
			articles.add(key);
		}
	}

	private void takeOut(int at) {
		if (boxes.size() > 2 && !(at == 0 && isAnArticle(1))) {
			String gone = "[[#" + boxes.remove(at).key() + "]]";
			boxes.replaceAll(box -> without(gone, box));
		}
	}

	/** Whoever takes a box out says something else where it was referred to, or nothing of it can be published. */
	private Section without(String gone, Section box) {
		if (!box.sr().body().contains(gone) && !box.en().body().contains(gone)) {
			return box;
		}

		written.add(box.key());

		return new Section(box.key(), box.gallery(), new Words(box.sr().heading(), box.sr().body().replace(gone, "obrisan")),
				new Words(box.en().heading(), box.en().body().replace(gone, "gone")), false, box.englishOrigin());
	}

	private void move(int from) {
		if (from == 0 && isAnArticle(1)) {
			return;
		}

		Section box = boxes.remove(from);
		int to = articles.contains(box.key()) ? 1 + random.nextInt(boxes.size()) : random.nextInt(boxes.size() + 1);
		boxes.add(to, box);
		moves += articles.contains(box.key()) ? 1 : 1000;
	}

	private void refer(int at, int to) {
		String key = boxes.get(to).key();
		String note = "[[#" + key + "]] {" + titles.get(key) + "}";

		if (random.nextBoolean()) {
			say(at, "Vidi " + note + ", kao i " + note + ".", "See " + note + ", and " + note + ".");
		}
		else {
			say(at, "| Šta | Gde |\n|---|---|\n| nešto | " + note + " |", "| What | Where |\n|---|---|\n| a thing | " + note + " |");
		}
	}

	/** References with little or nothing between them, a digit and a letter among it, whatever a hurried hand leaves there. */
	private String besideEachOther() {
		StringBuilder said = new StringBuilder();

		for (int many = 2 + random.nextInt(3); many > 0; many--) {
			said.append(List.of("", "", "0", "7", "12", "a", " ", ".").get(random.nextInt(8)))
					.append("[[#").append(boxes.get(random.nextInt(boxes.size())).key()).append("]]");
		}

		return said.append(List.of("", "3", "b", ".").get(random.nextInt(4))).toString();
	}

	private void say(int at, String serbian, String english) {
		Section box = boxes.get(at);
		boolean before = random.nextBoolean();
		boxes.set(at, new Section(box.key(), box.gallery(), more(box.sr(), serbian, before), more(box.en(), english, before),
				false, box.englishOrigin()));
		written.add(box.key());
	}

	private static Words more(Words words, String sentence, boolean before) {
		return new Words(words.heading(), words.body().isEmpty() ? sentence
				: before ? sentence + "\n\n" + words.body() : words.body() + "\n\n" + sentence);
	}

	private void ask(String which) {
		PageBoxes page = new PageBoxes(version.boxes().slug(), new PageText(version.boxes().text().title(), List.copyOf(boxes)), articles);
		PageBoxes.Composed composed = page.composed();
		List<PageOutline> kept = composed.outlines().stream()
				.map(outline -> JSON.readValue(JSON.writeValueAsString(outline), PageOutline.class)).toList();
		PageBoxes.Published again = PageBoxes.of(page.slug(), composed.text(), kept, null);

		for (String language : PageText.LANGUAGES) {
			assertThatAReaderIsLedRight(composed.text(), language, which);
		}

		assertThat(again.boxes().articles()).as(which).isEqualTo(keysOf(true));
		assertThat(wordsOf(again.boxes().text())).as(which).isEqualTo(wordsOf(page.text()));
		assertThat(again.numbers()).as(which).isEqualTo(page.numbers());
		assertThat(again.boxes().composed()).as(which).isEqualTo(composed);

		assertThatWhatRunsTogetherIsRefused(page, which);
		assertThatOnlyWhatWasDoneIsSaid(page, which);
		assertThatTheSameIsFoundInTheTextAlone(page, composed.text(), which);
	}

	private static void assertThatWhatRunsTogetherIsRefused(PageBoxes page, String which) {
		Set<String> run = page.text().sections().stream().filter(box -> PageText.LANGUAGES.stream().anyMatch(language ->
						RUNS_INTO_A_NUMBER.matcher(PageBoxes.A_REFERENCE.matcher(box.in(language).body().replace("@", " ")).replaceAll("@")).find()))
				.map(Section::key).collect(Collectors.toSet());

		assertThat(PageBoxesChecks.refusals(page).first().stream().filter(one -> one.what().equals("theReferenceRunsIntoANumber"))
				.map(PageDraftChecks.Finding::section).collect(Collectors.toSet())).as(which).isSubsetOf(run).matches(some -> run.isEmpty() || !some.isEmpty());
	}

	/** Numbers from one on in the headings, and beside every note the number of the heading it names. */
	private void assertThatAReaderIsLedRight(PageText text, String language, String which) {
		Map<String, String> numbers = new HashMap<>();
		int article = 0;
		int section = 0;
		boolean serbian = PageText.SERBIAN.equals(language);
		Map<String, String> serbianOf = new HashMap<>();
		boxes.forEach(box -> serbianOf.put(box.in(language).heading(), box.sr().heading()));

		for (Section one : text.sections()) {
			String heading = one.in(language).heading();
			section++;
			assertThat(heading).as(which).startsWith(section + ". ");
			numbers.put(serbianOf.get(heading.substring(heading.indexOf(' ') + 1)), String.valueOf(section));
			Matcher found = AN_ARTICLE.matcher(one.in(language).body());

			while (found.find()) {
				article++;
				assertThat(found.group(1)).as(which).isEqualTo(String.valueOf(article));
				numbers.put(serbianOf.get(found.group(2)), found.group(1));
			}
		}

		assertThat(article).as(which).isEqualTo(keysOf(true).size());

		String whole = text.sections().stream().map(one -> one.in(language).body()).collect(Collectors.joining("\n"));
		Matcher note = A_NOTED_REFERENCE.matcher(whole);

		while (note.find()) {
			assertThat(note.group(1)).as(which + ", " + note.group()).isEqualTo(numbers.get(note.group(2)));
		}

		String signature = serbian ? "---\n\nSportsko udruženje BTL" : "---\n\nBTL sports association";
		assertThat(whole).as(which).endsWith(signature);
		assertThat(whole.split(Pattern.quote(signature), -1)).as(which).hasSize(2);
	}

	private Set<String> keysOf(boolean ofArticles) {
		return boxes.stream().map(Section::key).filter(key -> articles.contains(key) == ofArticles).collect(Collectors.toSet());
	}

	private static List<List<Object>> wordsOf(PageText text) {
		return text.sections().stream().map(one -> List.<Object>of(one.key(), String.valueOf(one.gallery()), one.sr(), one.en())).toList();
	}

	/** What was typed into is changed and nothing else is; and no more of it moved than somebody moved. */
	private void assertThatOnlyWhatWasDoneIsSaid(PageBoxes page, String which) {
		Map<String, Set<String>> said = PageBoxesChecks.changesFrom(version.boxes(), page).stream()
				.collect(Collectors.groupingBy(Change::what, Collectors.mapping(Change::section, Collectors.toSet())));
		Set<String> then = version.boxes().text().sections().stream().map(Section::key).collect(Collectors.toSet());
		Set<String> now = boxes.stream().map(Section::key).collect(Collectors.toSet());

		assertThat(said.getOrDefault(PageText.CHANGED, Set.of())).as(which)
				.isEqualTo(written.stream().filter(then::contains).filter(now::contains).collect(Collectors.toSet()));
		assertThat(said.getOrDefault(PageText.NEW, Set.of())).as(which)
				.isEqualTo(now.stream().filter(key -> !then.contains(key)).collect(Collectors.toSet()));
		assertThat(said.getOrDefault(PageText.DELETED, Set.of())).as(which)
				.isEqualTo(then.stream().filter(key -> !now.contains(key)).collect(Collectors.toSet()));

		boolean sectionsAreTheSame = keysOf(false).equals(version.boxes().text().sections().stream().map(Section::key)
				.filter(key -> !version.boxes().isAnArticle(key)).collect(Collectors.toSet()));

		if (sectionsAreTheSame) {
			assertThat(said.getOrDefault(PageText.MOVED, Set.of()).size()).as(which).isLessThanOrEqualTo(moves);
		}
	}

	/**
	 * The same text typed whole, with nothing remembered of it: every article that was in the version is found again, by its
	 * title, and nothing of the text is another when it is put together once more.
	 */
	private void assertThatTheSameIsFoundInTheTextAlone(PageBoxes page, PageText typed, String which) {
		PageBoxes found = PageBoxes.of(page.slug(), typed, null, version).boxes();
		List<String> mine = page.text().sections().stream().map(Section::key).toList();
		List<String> its = found.text().sections().stream().map(Section::key).toList();

		assertThat(its).as(which).hasSameSizeAs(mine).doesNotHaveDuplicates();

		for (int at = 0; at < mine.size(); at++) {
			if (!mine.get(at).startsWith("novi-") || !articles.contains(mine.get(at))) {
				assertThat(its.get(at)).as(which).isEqualTo(mine.get(at));
			}
		}

		assertThat(found.composed().text()).as(which).isEqualTo(typed);
	}
}
