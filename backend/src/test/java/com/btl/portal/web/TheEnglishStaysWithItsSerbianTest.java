package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.page.EnglishOfASection;
import com.btl.portal.domain.page.EnglishOfASection.Changed;
import com.btl.portal.domain.page.EnglishOfASection.Proposal;
import com.btl.portal.domain.page.PageDraft;
import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;
import com.btl.portal.domain.page.Says;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHOEVER WRITES A PAGE LOSES NO ENGLISH TO THE MACHINE, WHATEVER HE DID TO IT AND IN WHATEVER ORDER (review of PR 982, V1
 * and V2), over the texts of the four pages as they are.
 *
 * <p>A writer goes at one section: he rewords a line in one language, adds one in Serbian or in both, takes one out, moves
 * one, puts the Serbian back as it was, saves after each, and now and then asks for a proposal and takes it. Beside him
 * the case keeps what the draft has to know by itself, and after every proposal it asks:
 *
 * <ol>
 * <li>a line whose Serbian is the one its English was written for keeps that English and is not sent, whoever wrote it;
 * <li>a line whose Serbian is the version's again has the version's English, or what a person wrote for just that;
 * <li>every other line is sent, unless it was translated before as it stands;
 * <li>whatever is not in the draft as it is in the proposal is named, and so is whatever is there no longer;
 * <li>a line that stands in English alone stands.
 * </ol>
 *
 * <p>One change to a save, because two may be told in two ways: of two new Serbian lines and one new English one nobody can
 * say which it is of. What is then laid beside the wrong line is named in the proposal like everything else
 * ({@link com.btl.portal.domain.page.EnglishBeside}).
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TheEnglishStaysWithItsSerbianTest {

	private static final int WRITERS = 1500;

	/** What begins a line and is the same in both languages, and the words behind it. */
	private static final Pattern A_LINE = Pattern.compile("(#{2,6} |[-*] |\\d+\\. |)(.*)");

	@Autowired
	private JdbcClient db;

	@Autowired
	private PageVersions versions;

	/** A line of the Serbian and the English beside it, as the writer means them. */
	private static final class Line {

		private final String mark;

		private String serbian;

		private String english;

		/** The Serbian that the English says, and whether a person wrote it. */
		private String says;

		private boolean aPersons;

		private String serbianThen;

		private String englishThen;

		private final Map<String, String> byAPerson = new HashMap<>();

		private final Map<String, String> byTheMachine = new HashMap<>();

		Line(String serbian, String english) {
			mark = marked(serbian == null ? english : serbian).group(1);
			this.serbian = serbian == null ? null : marked(serbian).group(2);
			this.english = english == null ? null : marked(english).group(2);
			says = this.english == null ? null : this.serbian;
		}

		private static Matcher marked(String line) {
			Matcher marked = A_LINE.matcher(line);
			assertThat(marked.matches()).isTrue();
			return marked;
		}

		boolean isWords() {
			return (serbian == null ? english : serbian).chars().anyMatch(Character::isLetter)
					&& !"[[gallery]]".equals(serbian);
		}

		String written(boolean inSerbian) {
			return mark + (inSerbian ? serbian : english);
		}
	}

	private final class Writer {

		private final Random random;

		private final List<String[]> sentences;

		private final PageText published;

		private final Section begun;

		private final List<Line> serbian = new ArrayList<>();

		private final List<Line> english = new ArrayList<>();

		private final List<String> did = new ArrayList<>();

		private PageDraft draft;

		private int words;

		Writer(long seed, List<Section> sections, List<String[]> sentences) {
			random = new Random(seed);
			this.sentences = sentences;
			begun = sections.get((int) (seed % sections.size()));
			published = new PageText(new PageText.Pair("", ""), List.of(begun));
			draft = PageDraft.begun(published);

			for (String[] pair : pairsOf(begun)) {
				Line line = new Line(pair[0], pair[1]);
				line.serbianThen = line.serbian;
				line.englishThen = line.english;

				if (line.serbian != null) {
					serbian.add(line);
				}

				english.add(line);
			}
		}

		private <T> T any(List<T> of) {
			return of.isEmpty() ? null : of.get(random.nextInt(of.size()));
		}

		/** Another word for one, or one more behind it, out of a sentence of the pages in the same language. */
		private String reworded(String text, int language) {
			String[] all = text.split(" ");
			List<Integer> plain = java.util.stream.IntStream.range(0, all.length).filter(at -> all[at].matches("\\p{L}{2,}")).boxed().toList();
			String other = any(Arrays.stream(any(sentences)[language].split(" ")).filter(word -> word.matches("\\p{L}{2,}")).toList());

			if (!plain.isEmpty() && other != null) {
				int at = any(plain);
				all[at] = (random.nextBoolean() ? all[at] + " " : "") + other + (++words);
			}

			return String.join(" ", all);
		}

		private void doesSomething() {
			Line line = any(serbian.stream().filter(Line::isWords).toList());
			int what = random.nextInt(8);

			if (what == 4 || what == 5) {
				String[] sentence = any(sentences.stream().filter(one -> serbian.stream().noneMatch(there -> there.written(true).equals(one[0]))
						&& !begun.sr().body().contains(one[0])).toList());
				Line added = new Line(sentence[0], what == 4 ? null : sentence[1]);
				serbian.add(random.nextInt(serbian.size() + 1), added);

				if (what == 5) {
					byAPerson(added);
					stands(added);
				}

				did.add((what == 4 ? "adds " : "adds in both ") + sentence[0]);
			}
			else if (line != null) {
				did.add(List.of("rewords ", "rewords ", "rewords the English of ", "rewords the English of ", "", "", "takes out ", "moves ").get(what)
						+ line.written(true));

				if (what < 2) {
					line.serbian = line.serbianThen != null && random.nextInt(3) == 0 ? line.serbianThen : reworded(line.serbian, 0);
				}
				else if (what < 4 && english.contains(line)) {
					String before = line.english;
					line.english = reworded(line.english, 1);

					if (!line.english.equals(before)) {
						byAPerson(line);
					}
				}
				else if (what == 6) {
					serbian.remove(line);

					if (random.nextBoolean()) {
						english.remove(line);
					}
				}
				else if (what == 7) {
					serbian.remove(line);
					serbian.add(random.nextInt(serbian.size() + 1), line);

					if (english.contains(line) && random.nextBoolean()) {
						english.remove(line);
						stands(line);
					}
				}
			}
		}

		private void byAPerson(Line line) {
			line.says = line.serbian;
			line.aPersons = true;

			if (!line.english.equals(line.byTheMachine.get(line.serbian))) {
				line.byAPerson.put(line.serbian, line.english);
			}
		}

		/** The English of a line where its Serbian is: behind the one before it that has any. */
		private void stands(Line line) {
			int at = 0;

			for (int one = serbian.indexOf(line) - 1; one >= 0 && at == 0; one--) {
				at = english.indexOf(serbian.get(one)) + 1;
			}

			english.add(at, line);
		}

		private void saves(String origin) {
			Section now = new Section(begun.key(), null, new Words(begun.sr().heading(), textOf(serbian, true)),
					new Words(begun.en().heading(), textOf(english, false)), false, origin);

			draft = draft.saved(Says.nothing(new PageText(published.title(), List.of(now))), published);
		}

		private void asksForAProposal(int time) {
			EnglishOfASection asked = draft.englishOf(begun.key(), published);
			List<String> sent = asked.texts();
			Proposal proposal = asked.with(sent.stream().map(text -> inNoLanguage(text, time)).toList()).orElseThrow();

			assertThat(proposal.headingChanged()).as(did.toString()).isNull();
			assertThat(wrongIn(sent, proposal)).as(() -> String.join("\n", did) + "\n\nSERBIAN\n" + draft.text().sections().getFirst().sr().body()
					+ "\n\nENGLISH\n" + draft.text().sections().getFirst().en().body() + "\n\nPROPOSED\n" + proposal.en().body()).isEmpty();

			if (random.nextBoolean()) {
				did.add("takes the proposal");
				takes(proposal, time);
			}
		}

		private String inNoLanguage(String text, int time) {
			return "T" + time + "x" + Arrays.stream(text.split(" ")).map(word -> word.matches("[\\p{L}.,;:]+")
					? "q" + Integer.toString(Math.abs(word.hashCode() % 9973), 10).chars()
							.mapToObj(digit -> String.valueOf((char) (digit - '0' + 'a'))).collect(Collectors.joining()) : word).collect(Collectors.joining(" "));
		}

		private List<String> wrongIn(List<String> sent, Proposal proposal) {
			List<String> wrong = new ArrayList<>();
			List<String> proposed = notBlankOf(proposal.en().body());

			for (Line line : serbian.stream().filter(Line::isWords).toList()) {
				List<String> kept = new ArrayList<>();

				if (english.contains(line) && line.serbian.equals(line.says)) {
					kept.add(line.english);
				}
				else if (line.byAPerson.containsKey(line.serbian)) {
					kept.add(line.byAPerson.get(line.serbian));
				}
				else if (line.serbian.equals(line.serbianThen)) {
					kept.add(line.englishThen);
				}

				boolean before = line.byTheMachine.containsKey(line.serbian) && proposed.contains(line.mark + line.byTheMachine.get(line.serbian));
				boolean goes = sent.stream().anyMatch(text -> line.serbian.contains(text)) && sent.containsAll(textsOf(line.serbian));

				if (!kept.isEmpty() && (goes || !proposed.contains(line.mark + kept.getFirst()))) {
					wrong.add("not kept: " + line.written(true) + " = " + kept.getFirst());
				}
				else if (kept.isEmpty() && !goes && !before) {
					wrong.add("not sent: " + line.written(true));
				}
			}

			english.stream().filter(line -> line.serbian == null && !proposed.contains(line.written(false)))
					.forEach(line -> wrong.add("no longer stands alone: " + line.english));
			wrong.addAll(notNamedIn(proposal));

			return wrong;
		}

		private List<String> notNamedIn(Proposal proposal) {
			List<String> is = new ArrayList<>(notBlankOf(proposal.en().body()));
			List<String> was = new ArrayList<>(notBlankOf(draft.text().sections().getFirst().en().body()));
			List<String> lines = Arrays.asList(proposal.en().body().split("\n", -1));

			for (Changed one : proposal.changed()) {
				is.remove(lines.get(one.line() - 1).strip());

				if (one.was() != null) {
					was.remove(one.was());
				}
			}

			proposal.dropped().forEach(was::remove);
			List<String> stand = List.copyOf(is);
			was.forEach(is::remove);
			stand.forEach(was::remove);
			is.addAll(was);

			return is.stream().map(line -> "not named: " + line).toList();
		}

		private void takes(Proposal proposal, int time) {
			List<Line> alone = english.stream().filter(line -> line.serbian == null).toList();
			List<String> proposed = new ArrayList<>(notBlankOf(proposal.en().body()));
			int at = 0;
			english.clear();

			for (String words : proposed) {
				Line one = alone.stream().filter(line -> line.written(false).equals(words)).findFirst().orElse(null);

				if (one == null) {
					one = serbian.get(at++);
					String now = words.substring(one.mark.length());

					if (now.contains("T" + time + "x")) {
						one.byTheMachine.put(one.serbian, now);
						one.aPersons = false;
					}

					one.english = now;
					one.says = one.serbian;
				}

				english.add(one);
			}

			assertThat(at).isEqualTo(serbian.size());

			if (random.nextInt(3) == 0) {
				doesSomething();
			}

			saves(proposal.byAMachine() ? PageText.BY_A_MACHINE : PageText.BY_A_PERSON);
		}
	}

	private static List<String> textsOf(String line) {
		return line.startsWith("|") ? Arrays.stream(line.split("\\|")).map(String::strip)
				.filter(cell -> cell.chars().anyMatch(Character::isLetter)).toList() : List.of(line);
	}

	private static String textOf(List<Line> lines, boolean inSerbian) {
		StringBuilder text = new StringBuilder();
		String before = null;

		for (Line line : lines) {
			String words = line.written(inSerbian);

			if (before != null) {
				text.append(before.startsWith("- ") && words.startsWith("- ") || before.startsWith("|") && words.startsWith("|") ? "\n" : "\n\n");
			}

			text.append(words);
			before = words;
		}

		return text.toString();
	}

	private static List<String> notBlankOf(String text) {
		return Arrays.stream(text.split("\n", -1)).map(String::strip).filter(line -> !line.isEmpty()).toList();
	}

	/** Side by side; the line that says in English alone that the Serbian is the original has none beside it. */
	private static List<String[]> pairsOf(Section section) {
		List<String> serbian = notBlankOf(section.sr().body());
		List<String> english = notBlankOf(section.en().body());
		List<String[]> pairs = new ArrayList<>();
		int at = 0;

		for (String line : english) {
			boolean alone = english.size() > serbian.size() && at == pairs.size() && line.contains("in the Serbian language");
			pairs.add(new String[] {alone ? null : serbian.get(at++), line});
		}

		assertThat(at).isEqualTo(serbian.size());

		return pairs;
	}

	@Test
	void whateverAWriterDoesToThePagesHisEnglishAndThatOfTheVersionAreKeptAndEveryOtherChangeIsNamed() {
		List<Section> sections = db.sql("select id from page_version where number = 1 order by id").query(Long.class).list().stream()
				.flatMap(id -> versions.textOf(id).undated().text().sections().stream()).toList();
		List<String[]> sentences = sections.stream().flatMap(section -> pairsOf(section).stream())
				.filter(pair -> pair[0] != null && pair[0].matches("(?s).*\\p{L}{2,} .*") && !pair[0].startsWith("[[")).toList();
		int proposals = 0;

		assertThat(sections).hasSizeGreaterThan(30);

		for (long seed = 0; seed < WRITERS; seed++) {
			Writer writer = new Writer(seed, sections, sentences);

			for (int time = writer.random.nextInt(12); time >= 0; time--) {
				writer.doesSomething();
				writer.saves(PageText.BY_A_PERSON);

				if (writer.random.nextBoolean()) {
					writer.asksForAProposal((int) (seed * 100 + time));
					proposals++;
				}
			}
		}

		assertThat(proposals).isGreaterThan(3 * WRITERS);
	}
}
