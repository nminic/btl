package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.page.EnglishOfASection;
import com.btl.portal.domain.page.EnglishOfASection.Changed;
import com.btl.portal.domain.page.EnglishOfASection.Proposal;
import com.btl.portal.domain.page.EnglishRead;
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
import java.util.EnumMap;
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
 *
 * <p>AND NO SECTION IS SAID TO BE REVIEWED WHILE ANY OF ITS ENGLISH IS BEHIND. The second case lets the writer do several
 * things before he saves, take English lines out and write them again, say that he has read the whole of it, and say so
 * again with another Serbian as a screen does that has not heard yet. With every save he says what a screen knows: that
 * he read it, that whatever he typed in the English since the last save was typed after the Serbian, or neither. An English line says the Serbian that stood
 * when it was TYPED, so one put right a moment before its Serbian changed is behind, saved or not (review of PR 985,
 * round 2, V2). What nobody can tell is allowed to cost a mark, never to raise one.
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

		private boolean aMachines;

		/** Whether it is known and accepted that a language is without this line. */
		private boolean isSettled;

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

		/** Whether he does what only the second case asks about. */
		private final boolean isFree;

		private boolean hasReadIt;

		/** Whether the last thing he typed in was the English. */
		private boolean typedInEnglish;

		/** Whether he typed in the English since the last save, and whether in the Serbian after that. */
		private boolean hasTypedInEnglish;

		private boolean serbianCameAfter;

		private boolean orderIsSettled = true;

		/** Every Serbian line and the English that was once known to say it. */
		private final Set<List<String>> written = new HashSet<>();

		/** Whether what he took can no longer be told line by line, and he is let go. */
		private boolean isLost;

		Writer(long seed, boolean isFree, List<Section> sections, List<String[]> sentences) {
			random = new Random(seed);
			this.isFree = isFree;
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
			int what = random.nextInt(isFree ? 11 : 8);

			if (what == 4 || what == 5) {
				String[] sentence = any(sentences.stream().filter(one -> serbian.stream().noneMatch(there -> there.written(true).equals(one[0]))
						&& !begun.sr().body().contains(one[0])).toList());
				Line added = new Line(sentence[0], what == 4 ? null : sentence[1]);
				added.says = null;
				serbian.add(random.nextInt(serbian.size() + 1), added);

				if (what == 5) {
					stands(added);
					types(added);
				}

				typesIn(false);

				if (what == 5) {
					typesIn(true);
				}

				hasReadIt = false;
				did.add((what == 4 ? "adds " : "adds in both ") + sentence[0]);
			}
			else if (line != null) {
				hasReadIt = what == 10;

				if (what != 10) {
					typesIn(what == 2 || what == 3 || what == 8 || what == 9);
				}

				did.add(List.of("rewords ", "rewords ", "rewords the English of ", "rewords the English of ", "", "", "takes out ", "moves ",
						"takes out the English of ", "writes the English of ", "has read it, with ").get(what)
						+ line.written(true));

				if (what < 2) {
					line.serbian = line.serbianThen != null && random.nextInt(3) == 0 ? line.serbianThen : reworded(line.serbian, 0);
					line.isSettled = false;
				}
				else if (what < 4 && english.contains(line)) {
					line.english = reworded(line.english, 1);
					types(line);
				}
				else if (what == 6) {
					serbian.remove(line);

					if (random.nextBoolean() || (isFree && line.says == null)) {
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
				else if (what == 8) {
					english.remove(line);
				}
				else if (what == 9 && !english.contains(line)) {
					line.english = Line.marked(any(sentences)[1]).group(2);
					stands(line);
					types(line);
				}
			}
		}

		private void typesIn(boolean theEnglish) {
			serbianCameAfter |= !theEnglish && hasTypedInEnglish;
			hasTypedInEnglish |= theEnglish;
			typedInEnglish = theEnglish;
		}

		private void types(Line line) {
			if (line.serbian != null) {
				byAPerson(line);
			}
		}

		private void byAPerson(Line line) {
			line.says = line.serbian;
			line.aPersons = true;
			line.aMachines = false;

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
			Section was = draft.text().sections().getFirst();
			Words inSerbian = new Words(begun.sr().heading(), textOf(serbian, true));
			Words inEnglish = new Words(begun.en().heading(), textOf(english, false));
			boolean another = !was.sr().equals(inSerbian);
			hasReadIt &= english.stream().filter(line -> line.serbian != null).toList().equals(serbian);
			boolean anotherEnglish = !was.en().equals(inEnglish);
			boolean hasNotHeard = isFree && another && !anotherEnglish && random.nextBoolean();
			EnglishRead read = hasReadIt || hasNotHeard ? EnglishRead.SAID
					: typedInEnglish && !serbianCameAfter ? EnglishRead.WRITTEN : EnglishRead.NO;
			did.add("saves, " + read);

			draft = draft.saved(Says.of(read, new PageText(published.title(),
					List.of(new Section(begun.key(), null, inSerbian, inEnglish, false, origin)))), published);

			if (isFree) {
				boolean isPublished = begun.sr().equals(inSerbian) && begun.en().equals(inEnglish);
				boolean said = hasReadIt && (!another || anotherEnglish);
				seesTheMark(said, isPublished || (was.englishReviewed() && !another && (read != EnglishRead.NO || !anotherEnglish)), isPublished);
				once.merge(read, 1, Integer::sum);
			}

			hasReadIt = false;
			hasTypedInEnglish = false;
			serbianCameAfter = false;
		}

		/** What the writer took away himself under a mark that stood, with the Serbian as it was, he knows of. */
		private void seesTheMark(boolean said, boolean isKnown, boolean isPublished) {
			Section is = draft.text().sections().getFirst();
			List<String> behind = new ArrayList<>();
			boolean unread = false;
			List<Line> both = serbian.stream().filter(english::contains).toList();
			boolean inOrder = english.stream().filter(serbian::contains).toList().equals(both);

			if (said) {
				both.forEach(this::byAPerson);
			}

			if (isKnown) {
				serbian.stream().filter(line -> !english.contains(line)).forEach(line -> line.isSettled = true);
			}

			orderIsSettled = inOrder || said || isKnown;

			for (Line line : serbian.stream().filter(Line::isWords).toList()) {
				if (!english.contains(line)) {
					behind.addAll(line.isSettled ? List.of() : List.of("no English: " + line.serbian));
					continue;
				}

				comesBack(line);
				unread |= line.aMachines;
				behind.addAll(line.serbian.equals(line.says) ? List.of() : List.of("of another Serbian: " + line.english));
				behind.addAll(line.aMachines ? List.of("a machine's: " + line.english) : List.of());
			}

			english.stream().filter(line -> line.serbian != null && !serbian.contains(line)).forEach(line -> behind.add("left: " + line.english));
			behind.addAll(orderIsSettled ? List.of() : List.of("in another order"));
			String all = String.join("\n", did) + "\n\nSERBIAN\n" + is.sr().body() + "\n\nENGLISH\n" + is.en().body();

			if (is.englishReviewed() && !isPublished) {
				assertThat(behind).as(all).isEmpty();
				reviewed++;
			}

			assertThat(is.englishOrigin()).as(all).isEqualTo(unread ? PageText.BY_A_MACHINE : is.englishOrigin());
		}

		/** What was once written for just this Serbian is its English again, whoever put it back. */
		private void comesBack(Line line) {
			if (line.serbian.equals(line.serbianThen) && line.english.equals(line.englishThen) || written.contains(List.of(line.serbian, line.english))) {
				line.says = line.serbian;
				line.aMachines = false;
			}
			else if (line.english.equals(line.byTheMachine.get(line.serbian)) && !line.serbian.equals(line.says)) {
				line.says = line.serbian;
				line.aMachines = true;
			}

			if (line.serbian.equals(line.says) && !line.aMachines) {
				written.add(List.of(line.serbian, line.english));
			}
		}

		private void asksForAProposal(int time) {
			EnglishOfASection asked = draft.englishOf(begun.key(), published);
			List<String> sent = asked.texts();
			Proposal proposal = asked.with(sent.stream().map(text -> inNoLanguage(text, time)).toList()).orElseThrow();

			assertThat(proposal.headingChanged()).as(did.toString()).isNull();
			assertThat(isFree ? notNamedIn(proposal) : wrongIn(sent, proposal)).as(() -> String.join("\n", did) + "\n\nSERBIAN\n" + draft.text().sections().getFirst().sr().body()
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
			Section was = draft.text().sections().getFirst();
			Set<String> read = was.englishReviewed() ? new HashSet<>(notBlankOf(was.en().body())) : Set.of();
			Set<String> aMachines = english.stream().filter(line -> line.aMachines).map(line -> line.written(false)).collect(Collectors.toSet());
			int at = 0;
			english.clear();
			isLost = isFree && proposed.size() - alone.size() != serbian.size();

			if (isLost) {
				return;
			}

			for (String words : proposed) {
				Line one = alone.stream().filter(line -> line.written(false).equals(words)).findFirst().orElse(null);

				if (one == null) {
					isLost = at == serbian.size() || !words.startsWith(serbian.get(at).mark);

					if (isLost && isFree) {
						return;
					}

					one = serbian.get(at++);
					String now = words.substring(one.mark.length());

					if (now.contains("T" + time + "x")) {
						one.byTheMachine.put(one.serbian, now);
						one.aPersons = false;
						one.aMachines = true;
					}
					else if (isFree && !now.equals(one.english) && !read.contains(words)) {
						one.aMachines = aMachines.contains(words);
						one.says = null;
					}
					else if (!now.equals(one.english) || !one.serbian.equals(one.says)) {
						one.aMachines = now.equals(one.byTheMachine.get(one.serbian)) && !written.contains(List.of(one.serbian, now));
					}

					if (!isFree || now.contains("T" + time + "x") || read.contains(words)) {
						one.says = one.serbian;
					}

					one.english = now;
				}

				english.add(one);
			}

			typedInEnglish = false;
			hasReadIt = false;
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

	private int reviewed;

	private final Map<EnglishRead, Integer> once = new EnumMap<>(EnglishRead.class);

	@Test
	void noSectionIsReviewedWhileALineOfItsEnglishIsBehindHoweverManyThingsWereDoneBeforeItWasSaved() {
		List<Section> sections = sections();
		List<String[]> sentences = sentencesOf(sections);

		for (long seed = 0; seed < 2 * WRITERS; seed++) {
			Writer writer = new Writer(seed, true, sections, sentences);

			for (int time = writer.random.nextInt(12); time >= 0 && !writer.isLost; time--) {
				for (int more = seed % 2 == 0 ? 0 : writer.random.nextInt(4); more >= 0; more--) {
					writer.doesSomething();
				}

				writer.saves(PageText.BY_A_PERSON);

				if (writer.random.nextBoolean()) {
					writer.asksForAProposal((int) (seed * 100 + time));
				}
			}
		}

		assertThat(reviewed).as("the mark is raised as well").isGreaterThan(WRITERS);
		assertThat(once.values()).as("and each of the three is sent").hasSize(3).allMatch(times -> times > WRITERS / 2);
	}

	private List<Section> sections() {
		return db.sql("select id from page_version where number = 1 order by id").query(Long.class).list().stream()
				.flatMap(id -> versions.textOf(id).undated().text().sections().stream()).toList();
	}

	private static List<String[]> sentencesOf(List<Section> sections) {
		return sections.stream().flatMap(section -> pairsOf(section).stream())
				.filter(pair -> pair[0] != null && pair[0].matches("(?s).*\\p{L}{2,} .*") && !pair[0].startsWith("[[")).toList();
	}

	@Test
	void whateverAWriterDoesToThePagesHisEnglishAndThatOfTheVersionAreKeptAndEveryOtherChangeIsNamed() {
		List<Section> sections = sections();
		List<String[]> sentences = sentencesOf(sections);
		int proposals = 0;

		assertThat(sections).hasSizeGreaterThan(30);

		for (long seed = 0; seed < WRITERS; seed++) {
			Writer writer = new Writer(seed, false, sections, sentences);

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
