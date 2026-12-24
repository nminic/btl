package com.btl.portal.domain.page;

import com.btl.portal.domain.page.EnglishOfASection.Changed;
import com.btl.portal.domain.page.EnglishOfASection.Proposal;
import com.btl.portal.domain.page.PageDraftChecks.Finding;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A SECTION IS REVIEWED WHERE SOMEBODY READ EXACTLY ITS TWO TEXTS AGAINST ONE ANOTHER, AND NOWHERE ELSE
 * ({@link PageDraft#saved}).
 */
class EnglishReadTest {

	/** The same examples the screen is asked about ({@code englishRead.test.ts}), so that the two do not come to differ. */
	private static final Path WHAT_THE_SCREEN_COUNTS_ON = Path.of("..", "frontend", "src", "test", "englishRead.json");

	private static Section section(String key, Words sr, Words en, boolean reviewed, String origin) {
		return new Section(key, null, sr, en, reviewed, origin);
	}

	private static Section section(String key, String sr, String en) {
		return section(key, new Words("Naslov", sr), new Words("Heading", en), true, PageText.BY_A_PERSON);
	}

	private static PageText page(Section... sections) {
		return new PageText(new Pair("Uslovi", "Terms"), List.of(sections));
	}

	private static PageDraft.Sent sent(boolean said, Section... sections) {
		return new PageDraft.Sent(page(sections), said ? Set.of("s1") : Set.of());
	}

	private static boolean isReviewed(PageDraft draft) {
		return draft.text().sectionOf("s1").englishReviewed();
	}

	private static Words words(JsonNode of) {
		assertThat(of.size()).isEqualTo(2);

		return new Words(of.get(0).asString(), of.get(1).asString());
	}

	private static void isOf(JsonNode node, String... fields) {
		assertThat(node.propertyNames()).as("%s", node).containsExactlyInAnyOrder(fields);
	}

	@Test
	void everyExampleOfTheScreenIsAnsweredAsItCountsOn() throws IOException {
		JsonNode examples = new ObjectMapper().readTree(Files.readString(WHAT_THE_SCREEN_COUNTS_ON, StandardCharsets.UTF_8));
		Set<List<Object>> met = new HashSet<>();

		for (JsonNode example : examples) {
			isOf(example, "says", "version", "saves");
			JsonNode begins = example.path("version");
			PageText version = page();

			if (!begins.isNull()) {
				isOf(begins, "sr", "en", "reviewed");
				version = page(section("s1", words(begins.path("sr")), words(begins.path("en")), begins.path("reviewed").booleanValue(), "person"));
			}

			PageDraft draft = PageDraft.begun(version);
			int at = 0;

			for (JsonNode save : example.path("saves")) {
				isOf(save, "sr", "en", "by", "read", "then");
				isOf(save.path("then"), "reviewed", "by");
				String read = save.path("read").asString();
				assertThat(read).isIn("said", "no");

				draft = draft.saved(sent("said".equals(read), section("s1", words(save.path("sr")), words(save.path("en")), false,
						save.path("by").asString())), version);

				assertThat(List.of(isReviewed(draft), draft.text().sectionOf("s1").englishOrigin())).as("%s, save %d", example.path("says"), ++at)
						.isEqualTo(List.of(save.path("then").path("reviewed").booleanValue(), save.path("then").path("by").asString()));
				met.add(List.of(read, isReviewed(draft)));
			}

			assertThat(at).as("%s", example.path("says")).isPositive();
		}

		assertThat(met).containsExactlyInAnyOrder(List.of("said", true), List.of("no", true), List.of("no", false));
	}

	/** Each of the four texts changed alone, all together and none, over a mark and over none. The words are not the version's. */
	@ParameterizedTest
	@ValueSource(strings = {"", "sr heading", "sr body", "en heading", "en body", "sr heading sr body en heading en body"})
	void aChangeOfAnyOfTheFourTextsTakesTheMarkAwayAndOnlyHisWordPutsItBack(String changed) {
		PageText version = page(section("s1", "Prvi.", "The first."));
		Section stood = section("s1", new Words("Drugi naslov", "Drugi."), new Words("Another heading", "The second."), true, "person");
		Section now = section("s1", new Words(changed.contains("sr heading") ? "Treći naslov" : "Drugi naslov", changed.contains("sr body") ? "Treći." : "Drugi."),
				new Words(changed.contains("en heading") ? "A third heading" : "Another heading", changed.contains("en body") ? "The third." : "The second."), true, "person");

		for (boolean before : List.of(true, false)) {
			PageDraft draft = PageDraft.begun(version).saved(sent(before, stood), version);
			assertThat(isReviewed(draft)).isEqualTo(before);

			assertThat(isReviewed(draft.saved(sent(false, now), version))).as("it was: %s", before).isEqualTo(before && changed.isEmpty());
			assertThat(isReviewed(draft.saved(sent(true, now), version))).as("it was: %s, and he says so", before).isTrue();
		}
	}

	/** Of one section it is said, and of the other not. */
	@Test
	void hisWordIsOfTheSectionHeSaysItOf() {
		PageText version = page(section("s1", "Prvi.", "The first."), section("s2", "Drugi.", "The second."));
		PageDraft draft = PageDraft.begun(version).saved(sent(true, section("s1", "Prvi, nov.", "The first."), section("s2", "Drugi, nov.", "The second.")), version);

		assertThat(draft.text().sections()).extracting(Section::englishReviewed).containsExactly(true, false);
	}

	/** Published unread it is unread, and what is published is that of this section, wherever else the same words stand. */
	@Test
	void whatIsPublishedIsReviewedAsItWasPublished() {
		Section unread = section("s1", new Words("Naslov", "Prvi."), new Words("Heading", "The first."), false, "person");
		PageText version = page(unread, section("s2", "Drugi.", "The second."));
		PageDraft draft = PageDraft.begun(version);

		assertThat(isReviewed(draft.saved(sent(false, unread), version))).isFalse();
		assertThat(isReviewed(draft.saved(sent(false, section("s1", "Drugi.", "The second.")), version))).as("it was read in another section").isFalse();

		PageDraft without = draft.saved(new PageDraft.Sent(page(), Set.of()), version);
		PageDraft back = without.saved(new PageDraft.Sent(page(section("s2", "Drugi.", "The second."), section("nova", "Drugi.", "The second.")), Set.of()), version);
		assertThat(back.text().sections()).extracting(Section::englishReviewed).as("put back, and put into a new one").containsExactly(true, false);
	}

	private static final String P = "Članarina se plaća pre prve trke.";

	private static final String P_EN = "The fee is paid before the first race.";

	private static final String SENIORS = "Članarina za seniore je 4.800 dinara za godinu dana.";

	private static final String SENIORS_NOW = "Seniori plaćaju 5.500 dinara godišnje.";

	private static final String VETERANS = "Članarina za veterane je 3.600 dinara za godinu dana.";

	private static final String VETERANS_EN = "The fee for veterans is 3,600 dinars a year.";

	private static String of(String... paragraphs) {
		return String.join("\n\n", paragraphs);
	}

	private static PageDraft unsaid(PageDraft draft, PageText version, Section... sections) {
		return draft.saved(new PageDraft.Sent(page(sections), Set.of()), version);
	}

	/** Every section that was not read is named and stops the text, and no other is. */
	private static void isRefused(PageDraft draft, String... unread) {
		assertThat(PageDraftChecks.refusals("uslovi-koriscenja", draft.text()).first())
				.containsExactlyElementsOf(Stream.of(unread).map(key -> new Finding("theEnglishWasNotReviewed", key, "en", null)).toList());
	}

	/** Review of PR 982, round 2, V1: what the machine wrote is cut out of one section and put into another, by hand. */
	@Test
	void aMachinesLineCarriedIntoAnotherSectionIsReadByNobody() {
		PageText version = page(section("s1", P, P_EN), section("s2", VETERANS, VETERANS_EN));
		PageDraft taken = unsaid(unsaid(PageDraft.begun(version), version, section("s1", of(P, SENIORS_NOW), P_EN), section("s2", VETERANS, VETERANS_EN)), version,
				section("s1", new Words("Naslov", of(P, SENIORS_NOW)), new Words("Heading", of(P_EN, "EN: 80,000")), false, "machine"), section("s2", VETERANS, VETERANS_EN));
		isRefused(taken, "s1");

		PageDraft serbian = unsaid(taken, version, section("s1", P, of(P_EN, "EN: 80,000")), section("s2", of(VETERANS, SENIORS_NOW), VETERANS_EN));
		isRefused(serbian, "s1", "s2");
		isRefused(unsaid(serbian, version, section("s1", P, P_EN), section("s2", of(VETERANS, SENIORS_NOW), of(VETERANS_EN, "EN: 80,000"))), "s2");
		isRefused(unsaid(taken, version, section("s1", P, P_EN), section("s2", of(VETERANS, SENIORS_NOW), of(VETERANS_EN, "EN: 80,000"))), "s2");
	}

	/** The same with an English that was never put right: the Serbian says 5,500 and it still says 4,800. */
	@Test
	void anEnglishThatIsBehindIsNotReadByBeingCarriedIntoAnotherSection() {
		String behind = "The fee for seniors is 4,800 dinars a year.";
		String now = SENIORS.replace("4.800", "5.500");
		PageText version = page(section("s1", of(P, SENIORS), of(P_EN, behind)), section("s2", VETERANS, VETERANS_EN));
		PageDraft changed = unsaid(PageDraft.begun(version), version, section("s1", of(P, now), of(P_EN, behind)), section("s2", VETERANS, VETERANS_EN));
		isRefused(changed, "s1");

		PageDraft serbian = unsaid(changed, version, section("s1", P, of(P_EN, behind)), section("s2", of(VETERANS, now), VETERANS_EN));
		isRefused(unsaid(serbian, version, section("s1", P, P_EN), section("s2", of(VETERANS, now), of(VETERANS_EN, behind))), "s1", "s2");
	}

	private static Proposal proposed(PageDraft draft, PageText version) {
		EnglishOfASection asked = draft.englishOf("s1", version);

		return asked.with(asked.texts().stream().map(text -> "EN: " + text).toList()).orElseThrow();
	}

	/** Round 2, S1: one line rewritten and one added in one save, so the English he then writes may be laid beside either. */
	@Test
	void anEnglishLaidBesideAnotherLineIsNamedInTheProposalAndNotPublishedUnread() {
		PageText version = page(section("s1", of(P, SENIORS), of(P_EN, "The fee for seniors is 4,800 dinars a year.")));
		String serbian = of(P, SENIORS_NOW, VETERANS);
		String his = "The fee for seniors is 5,500 dinars a year.";
		PageDraft draft = unsaid(unsaid(PageDraft.begun(version), version, section("s1", serbian, of(P_EN, "The fee for seniors is 4,800 dinars a year."))), version,
				section("s1", serbian, of(P_EN, his)));
		isRefused(draft, "s1");

		Proposal proposal = proposed(draft, version);
		assertThat(notNamedIn(draft.text().sectionOf("s1"), proposal)).isEmpty();
		assertThat(proposal.changed()).as("two new lines and one new English").isNotEmpty();
		PageDraft taken = unsaid(draft, version, section("s1", new Words("Naslov", serbian), proposal.en(), false, "machine"));
		isRefused(taken, "s1");
		isRefused(unsaid(taken, version, section("s1", serbian, proposal.en().body() + " x")), "s1");
	}

	/** Round 2, S2: one paragraph of the Serbian is two of the English, and only the first of them is put right. */
	@Test
	void theSecondEnglishOfOneSerbianIsNotReadBecauseTheFirstWas() {
		PageText version = page(section("s1", of(P, SENIORS), of(P_EN, "The fee for seniors is 4,800 dinars.", "It is due every year.")));
		String serbian = of(P, "Članarina za seniore je 5.500 dinara za dve godine.");
		PageDraft draft = unsaid(unsaid(PageDraft.begun(version), version, section("s1", serbian, version.sections().getFirst().en().body())), version,
				section("s1", serbian, of(P_EN, "The fee for seniors is 5,500 dinars.", "It is due every year.")));

		isRefused(draft, "s1");
		assertThat(notNamedIn(draft.text().sectionOf("s1"), proposed(draft, version))).isEmpty();
	}

	/** What is in the one and not in the other, and is said by nothing in the answer. */
	private static List<String> notNamedIn(Section section, Proposal proposal) {
		List<String> is = new ArrayList<>(linesOf(proposal.en().body()));
		List<String> was = new ArrayList<>(linesOf(section.en().body()));
		String[] lines = proposal.en().body().split("\n", -1);

		for (Changed one : proposal.changed()) {
			is.remove(lines[one.line() - 1].strip());
			was.remove(one.was());
		}

		proposal.dropped().forEach(was::remove);
		List<String> stand = List.copyOf(is);
		was.forEach(is::remove);
		stand.forEach(was::remove);
		is.addAll(was);

		return is;
	}

	private static List<String> linesOf(String body) {
		return Arrays.stream(body.split("\n")).map(String::strip).filter(line -> !line.isEmpty()).toList();
	}

	/** Two sections of a page, their lines by language, and whoever goes from one to the other with them (round 2). */
	private static final class Writer {

		private final Random random;

		private final Map<String, List<String>> texts = new HashMap<>();

		private final Set<List<Object>> read = new HashSet<>();

		private int words;

		private Writer(long seed) {
			random = new Random(seed);

			for (String text : List.of("s1 sr", "s1 en", "s2 sr", "s2 en")) {
				texts.put(text, new ArrayList<>(IntStream.range(0, 4).mapToObj(at -> line(text, at)).toList()));
			}
		}

		private String line(String text, int about) {
			return (text.endsWith("sr") ? "Pravilo o stvari broj " : "The rule about matter ") + text.charAt(1) + about + (words == 0 ? "" : " " + words) + ".";
		}

		/** Writes a line anew, adds one, takes one out, moves one, or carries one into the other section. */
		private void doesSomething() {
			String of = "s" + (1 + random.nextInt(2)) + (random.nextBoolean() ? " sr" : " en");
			List<String> lines = texts.get(of);
			int at = random.nextInt(lines.size() + 1);
			String line = at == lines.size() ? null : lines.remove(at);
			words++;

			switch (line == null ? 0 : 1 + random.nextInt(4)) {
				case 0 -> lines.add(line(of, random.nextInt(9)));
				case 1 -> lines.add(at, line.replace(".", " " + words + "."));
				case 2 -> lines.add(random.nextInt(lines.size() + 1), line);
				case 3 -> {
					List<String> others = texts.get((of.startsWith("s1") ? "s2" : "s1") + of.substring(2));
					others.add(random.nextInt(others.size() + 1), line);
				}
				default -> {
				}
			}
		}

		private Section section(String key, String origin) {
			return EnglishReadTest.section(key, new Words("Naslov", of(texts.get(key + " sr").toArray(String[]::new))),
					new Words("Heading", of(texts.get(key + " en").toArray(String[]::new))), true, origin);
		}

		private void takes(PageDraft draft, PageText version, String key) {
			EnglishOfASection asked = draft.englishOf(key, version);
			Proposal proposal = asked.with(asked.texts().stream().map(text -> "EN: " + text).toList()).orElseThrow();
			assertThat(notNamedIn(draft.text().sectionOf(key), proposal)).as("%s", draft.text().sectionOf(key)).isEmpty();
			texts.put(key + " en", new ArrayList<>(linesOf(proposal.en().body())));
		}
	}

	/** Whatever is carried where, only a pair of texts that somebody read is marked, and every change of a proposal is named. */
	@Test
	void noMarkIsOverWordsThatNobodyReadWhateverIsCarriedBetweenTheSections() {
		int marked = 0;
		int not = 0;

		for (long seed = 0; seed < 1500; seed++) {
			Writer writer = new Writer(seed);
			PageText version = page(writer.section("s1", "person"), writer.section("s2", "person"));
			version.sections().forEach(one -> writer.read.add(List.of(one.key(), one.sr(), one.en())));
			PageDraft draft = PageDraft.begun(version);

			for (int save = 0; save < 8; save++) {
				boolean takes = writer.random.nextInt(3) == 0;

				if (takes) {
					writer.takes(draft, version, "s" + (1 + writer.random.nextInt(2)));
				}

				for (int more = writer.random.nextInt(3); more > 0; more--) {
					writer.doesSomething();
				}

				Section one = writer.section("s1", takes ? "machine" : "person");
				Section other = writer.section("s2", takes ? "machine" : "person");
				boolean said = writer.random.nextInt(3) == 0;

				if (said) {
					writer.read.add(List.of("s1", one.sr(), one.en()));
				}

				draft = draft.saved(sent(said, one, other), version);
				assertThat(!said || isReviewed(draft)).isTrue();

				for (Section is : draft.text().sections()) {
					assertThat(!is.englishReviewed() || writer.read.contains(List.of(is.key(), is.sr(), is.en()))).as("seed %d: %s", seed, is).isTrue();
					marked += is.englishReviewed() ? 1 : 0;
					not += is.englishReviewed() ? 0 : 1;
				}
			}
		}

		assertThat(marked).isGreaterThan(1000);
		assertThat(not).isGreaterThan(1000);
	}

	/** Whose it is, is what is shown: his own words are his, and a machine's heading is as much a machine's as a line is. */
	@ParameterizedTest
	@CsvSource({"true, Another heading, The first., machine", "true, Another heading of his, The first., person", "false, Heading, EN: Prvi., machine",
			"false, Heading, EN: Prvi put., person"})
	void anEnglishIsAMachinesUntilHeWritesItOrReadsIt(boolean theHeading, String heading, String body, String by) {
		PageText version = page(section("s1", "Prvi.", "The first."));
		Words serbian = theHeading ? new Words("Drugi naslov", "Prvi.") : new Words("Naslov", "Prvi, nov.");
		PageDraft taken = PageDraft.begun(version).saved(sent(false, section("s1", serbian,
				theHeading ? new Words("Another heading", "The first.") : new Words("Heading", "EN: Prvi."), false, "machine")), version);
		assertThat(taken.text().sectionOf("s1").englishOrigin()).isEqualTo("machine");

		Section now = section("s1", serbian, new Words(heading, body), false, "person");
		assertThat(taken.saved(sent(false, now), version).text().sectionOf("s1").englishOrigin()).isEqualTo(by);
		assertThat(taken.saved(sent(true, now), version).text().sectionOf("s1").englishOrigin()).as("read").isEqualTo("person");
	}
}
