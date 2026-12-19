package com.btl.portal.db;

import com.sun.source.tree.CompilationUnitTree;
import com.sun.source.tree.ExpressionTree;
import com.sun.source.tree.IdentifierTree;
import com.sun.source.tree.LiteralTree;
import com.sun.source.tree.MemberSelectTree;
import com.sun.source.tree.MethodInvocationTree;
import com.sun.source.tree.MethodTree;
import com.sun.source.tree.Tree;
import com.sun.source.util.JavacTask;
import com.sun.source.util.TreeScanner;
import org.junit.jupiter.api.Test;

import javax.tools.JavaCompiler;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE FLOOR UNDER {@link TheWrittenPagesBeforeV71#undoBodyEdits}: a guard that puts the written pages back to how an
 * older migration left them must put back EVERY migration that writes the pages and is newer than the oldest one it
 * names, latest first, at EVERY place it does it, or the text it builds is a text that never stood.
 *
 * <p>Measured 13.12.2026 on PR 926 (V120): the migration was added to {@code putBack} only, and 31 guard classes that
 * name their versions one by one were left stopping at V118. V118 (PR 849) had to add itself to the same 31 files by
 * hand, and that was the second time. PR 927 put the floor under it, and its review (PENDING, PR 927) measured that the
 * floor read less than it claimed:
 * <ul>
 *   <li>it looked at the HIGHEST version a FILE names, not at each place a guard puts the pages back: a file with five
 *       places (twelve files have more than one) kept passing with one place missing V120 (M1), and one that named 120
 *       and skipped 118 passed too (M2). Twenty-five of the fifty-six places were outside the floor, so the sentence
 *       "V121 cannot be missed the same way" did not stand: V121 added at four of five places passed;</li>
 *   <li>the newest migration "that changes the pages" was whichever carries an {@code $old$} text, so a migration that
 *       writes the pages in another shape (V61 has one) was not newest at all (M4);</li>
 *   <li>the guards were recognised by a regular expression over the text of the call, so {@code this.db} for {@code db}
 *       left a file out of the set without a word (M6), and the floor over the number of guards asked for more than
 *       twenty, which is today thirty-three.</li>
 * </ul>
 *
 * <p><b>Read from the compiler, not from the text of the call.</b> The question "which calls put the pages back, and in
 * which order" is asked of the parser of Java, the one tool that gives every spelling of a call the same answer: {@code undoBodyEdits(db, "N")}, {@code TheWrittenPagesBeforeV71.undoBodyEdits(this.db, "N")} and any form
 * a later author invents are one call to the parser. Every test source is parsed ({@code JavacTask.parse}, no symbols
 * are resolved and nothing is compiled) and the calls named {@code undoBodyEdits} are taken in the order they stand,
 * grouped by the METHOD that holds them: a method is a place. What the parser cannot say, that a guard exists, is held by
 * a floor of its own (see {@link #noSourceMentionsTheHelperWithoutCallingIt}).
 *
 * <p>What is derived, never listed: the migrations that write the pages ({@code update}, {@code insert into} or
 * {@code delete from} a table named {@code static_page...}) and the ones that carry an {@code $old$} text, which is what
 * {@code undoBodyEdits} reads. After V71 they must be the same set, so a migration that writes the pages and carries no
 * {@code $old$} text, which the helper cannot undo, stops the floor on the day it is written and says why.
 *
 * <p>The one thing that is listed is the guards that read the state AFTER a later migration on purpose (see
 * {@link #READ_THE_FINAL_STATE}), with the version they stop at, and each of them is held to still being stale, so an
 * entry that has stopped being needed fails instead of lingering.
 */
class EveryGuardPutsBackEveryLaterWrittenPagesMigrationTest {

	private static final Path MIGRATIONS = Path.of("src/main/resources/db/migration");
	private static final Path TESTS = Path.of("src/test/java");
	private static final String THE_HELPER = "TheWrittenPagesBeforeV71.java";
	private static final String THIS_FLOOR = "EveryGuardPutsBackEveryLaterWrittenPagesMigrationTest.java";
	private static final Pattern A_VERSION = Pattern.compile("V(\\d+)__.*\\.sql");
	private static final Pattern WRITES_THE_PAGES = Pattern.compile(
			"\\b(update|insert\\s+into|delete\\s+from)\\s+static_page", Pattern.CASE_INSENSITIVE);

	/** The first migration after V71 whose edits the helper undoes: V71 itself is the state every guard starts from. */
	private static final int THE_FIRST_UNDONE = 73;

	/**
	 * The guards that stop at the migration they are about, on purpose, as {@code file -> the newest version they undo}:
	 * the two of V114 (the policy names Microsoft) assert the rulebook as V118 moved it on, and the two of V118 (the
	 * rulebook accepts a comment as proof) leave V120 applied, which is the state after the later migrations, so none
	 * of them may undo what is newer than its own migration.
	 */
	private static final Map<String, Integer> READ_THE_FINAL_STATE = Map.of(
			"TheWrittenPagesNameMicrosoftAsATranslatorTest.java", 114,
			"TheWrittenPagesNameMicrosoftAsATranslatorCarriedOverTest.java", 114,
			"TheWrittenPagesAcceptACommentAsProofTest.java", 118,
			"TheWrittenPagesAcceptACommentAsProofCarriedOverTest.java", 118);

	/**
	 * THE PLACES THAT SKIP A MIGRATION AND CANNOT BE FIXED BY ADDING THE CALL, as {@code file method -> why}, measured on
	 * 19.12.2026 (PR 929): adding the missing call turned a case of the same source red, because the case asserts a text or a
	 * sign-off day that stands only while the skipped migration is left applied. Each is a gap this floor names and does not
	 * fix, and each is held to still being one: an entry whose place has stopped skipping fails, so the list can only shrink.
	 * The fix is in the case and not in the call (what it asserts must be the day of the state it puts back), and belongs to
	 * a PR of its own.
	 */
	private static final Map<String, String> SKIPS_ON_PURPOSE_UNTIL_ITS_CASE_IS_REWRITTEN = Map.of(
			"TheWrittenPagesSayThatADucatStaysWhileItsResultsStandTest.java theTextAsV96LeftIt",
			"V102 is skipped; theRulebookIsSignedOffOnTheTwelfthOfNovemberAndTheOtherTwoKeepTheirDays reads the day V102 gave the policy",
			"TheWrittenPagesSayThatTheProfileIsEditedOnThePageMojiPodaciTest.java theTextAsV89LeftIt",
			"V94 and V93 are skipped; thePolicyIsSignedOffOnTheSeventhOfNovemberAndTheOtherTwoKeepTheirDays reads the day V93 gave the rulebook",
			"TheWrittenPagesSayThatTheProfileIsEditedOnThePageMojiPodaciCarriedOverTest.java theTextAsItStoodBeforeV89",
			"V94 and V93 are skipped; v89OverTheTextItFoundGivesTheTextThePortalServesAndChangesNothingElse compares with the text V93 left",
			"TheWrittenPagesSayThatTheProfileIsEditedOnThePageMojiPodaciCarriedOverTest.java v89RunAgainOverTheFinishedTextStopsAndListsEveryEdit",
			"V94 and V93 are skipped; the same source's case above reads the text V93 left");

	/** One place a source puts the pages back: the method that holds the calls, and the versions it names, as they stand. */
	private record Place(String file, String method, List<String> versions) {

		@Override
		public String toString() {
			return file + " " + method + " " + versions;
		}
	}

	@Test
	void everyPlaceAGuardPutsThePagesBackSkipsNoMigrationAndStartsWhereItMust() throws IOException {
		int newest = newestMigrationThatWritesThePages();
		List<Integer> writers = migrationsThatWriteThePages().stream()
				.filter(version -> version >= THE_FIRST_UNDONE).sorted(Comparator.reverseOrder()).toList();
		List<Place> places = everyPlaceTheSourcesPutThePagesBack();

		assertThat(places).as("no source calls undoBodyEdits, so this floor measures nothing").hasSizeGreaterThan(40);

		Map<String, String> wrong = new TreeMap<>();

		for (Place place : places) {
			int top = READ_THE_FINAL_STATE.getOrDefault(place.file(), newest);
			List<Integer> named = place.versions().stream().map(Integer::valueOf).toList();
			String fault = aGapOrAWrongStart(named, writers, top, places.stream()
					.filter(other -> other.file().equals(place.file()) && other != place).toList());

			String key = place.file() + " " + place.method();
			boolean skips = SKIPS_ON_PURPOSE_UNTIL_ITS_CASE_IS_REWRITTEN.containsKey(key);

			if (skips && (fault == null || !fault.contains("is followed by"))) {
				wrong.put(key, "is listed as skipping a migration on purpose and no longer does, so the entry is to be taken out");
			} else if (!skips && fault != null) {
				wrong.put(key, "puts back " + named + ": " + fault);
			}
		}

		assertThat(SKIPS_ON_PURPOSE_UNTIL_ITS_CASE_IS_REWRITTEN.keySet())
				.as("an entry names a place that no longer exists")
				.allMatch(key -> places.stream().anyMatch(place -> (place.file() + " " + place.method()).equals(key)));

		assertThat(wrong)
				.as("places that put the pages back past a migration that wrote them without undoing it, or that start below the"
						+ " newest one with nobody having undone what is above (the migrations that write the pages, latest first,"
						+ " are %s)", writers)
				.isEmpty();
	}

	/**
	 * WHAT A PLACE MAY NOT DO. Skip a migration that writes the pages between two it undoes: each name is the writer
	 * right under the one before it, in the one method (M2 of PR 927: V120 kept and V118 dropped). And start below the
	 * newest one with nothing above it: a place that opens at V118 while V120 is the newest left V120 where it stood (M1:
	 * one of five places of a source lost its call for 120, and the source's highest version did not change).
	 *
	 * <p><b>The one shape of a source that starts below the newest on purpose</b>, and it is named, not tolerated: a guard
	 * that undoes in two steps, the first down to the migration that touches the text it measures, and the second, in the
	 * method the case calls, the migration under test (V78's guard undoes V120 to V96 and then, elsewhere, V78). Its second
	 * place starts below the newest, and is allowed because ANOTHER place of the same source stops above it, which is a
	 * predecessor. What lies between the predecessor and the second place is the guard's own choice of how far to undo
	 * and is not asked here: the question this floor holds is whether a NEWER migration is left standing, and a place
	 * that starts below the newest with no predecessor in its source is one where it is.
	 */
	private static String aGapOrAWrongStart(List<Integer> named, List<Integer> writers, int top, List<Place> others) {
		if (named.isEmpty() || !writers.containsAll(named)) {
			return "it names a version that is not a migration that writes the pages";
		}

		for (int at = 1; at < named.size(); at++) {
			int below = writers.indexOf(named.get(at - 1)) + 1;

			if (below >= writers.size() || !writers.get(below).equals(named.get(at))) {
				return "V" + named.get(at - 1) + " is followed by V" + named.get(at) + ", and V" + writers.get(below)
						+ " is the migration that writes the pages right under it";
			}
		}

		int first = named.get(0);

		if (first == top) {
			return null;
		}

		boolean hasAPredecessor = others.stream().anyMatch(other -> Integer.parseInt(other.versions().get(other.versions().size() - 1)) > first);

		return hasAPredecessor ? null : "it starts at V" + first + ", and no other place of its source stops above it, so V"
				+ writers.stream().filter(version -> version > first).reduce((a, b) -> a < b ? a : b).orElse(top)
				+ " and what is newer are left standing; the newest it should start from is V" + top;
	}

	@Test
	void putBackNamesEveryMigrationThatWritesThePagesFromV73() throws IOException {
		List<Place> putBack = everyPlaceTheSourcesPutThePagesBack().stream()
				.filter(place -> place.file().equals(THE_HELPER) && place.method().equals("putBack")).toList();
		List<String> expected = migrationsThatWriteThePages().stream()
				.filter(version -> version >= THE_FIRST_UNDONE).sorted(Comparator.reverseOrder()).map(String::valueOf).toList();

		assertThat(putBack).as("the helper has one putBack").hasSize(1);
		assertThat(putBack.get(0).versions()).as("the versions putBack undoes against the migrations that write the pages").isEqualTo(expected);
	}

	@Test
	void theGuardsThatReadTheFinalStateAreStillTheOnesThatStopShort() throws IOException {
		int newest = newestMigrationThatWritesThePages();
		List<Place> places = everyPlaceTheSourcesPutThePagesBack();

		READ_THE_FINAL_STATE.forEach((file, top) -> {
			List<Place> ofIt = places.stream().filter(place -> place.file().equals(file)).toList();

			assertThat(ofIt).as("%s is listed as reading the final state but no longer calls undoBodyEdits", file).isNotEmpty();
			assertThat(top).as("%s no longer stops short of V%d, so it does not need the exception", file, newest).isLessThan(newest);
			assertThat(ofIt).as("%s names V%d as the newest it undoes", file, top).allSatisfy(place -> assertThat(place.versions().get(0)).isEqualTo(String.valueOf(top)));
		});
	}

	@Test
	void everyMigrationAfterV71ThatWritesThePagesCarriesAnOldTextTheHelperCanRead() throws IOException {
		Set<Integer> writes = new TreeSet<>(migrationsThatWriteThePages());
		Set<Integer> reads = new TreeSet<>(migrationsThatCarryAnOldText());

		writes.removeIf(version -> version < THE_FIRST_UNDONE);
		reads.removeIf(version -> version < THE_FIRST_UNDONE);

		assertThat(writes).as("a migration after V71 that writes the pages and carries no $old$ text cannot be undone by"
				+ " undoBodyEdits, so no guard could put the pages back past it; or a file with an $old$ text that writes nothing"
				+ " of the pages").isEqualTo(reads);
	}

	/**
	 * What the parser cannot say is that a guard exists at all: a source that has lost every call keeps no place and is not
	 * in the set it is held against. So the text is asked once, as a floor under the parser and not as the question: no
	 * source of the tests names the helper's method without the parser finding a call in it.
	 */
	@Test
	void noSourceMentionsTheHelperWithoutCallingIt() throws IOException {
		Set<String> mentioning = new TreeSet<>();

		for (Path file : theTestSources()) {
			if (read(file).contains("undoBodyEdits")) {
				mentioning.add(file.getFileName().toString());
			}
		}

		mentioning.remove(THIS_FLOOR);

		assertThat(everySourceThatCallsTheHelper())
				.as("a source that names undoBodyEdits and calls it nowhere is a guard that lost its calls, and the floor would not see it")
				.containsExactlyInAnyOrderElementsOf(mentioning);
	}

	private static int newestMigrationThatWritesThePages() throws IOException {
		return migrationsThatWriteThePages().stream().mapToInt(Integer::intValue).max().orElseThrow();
	}

	/** The versions of the migrations that carry an {@code $old$} text, which is what the helper reads an edit out of. */
	private static Set<Integer> migrationsThatCarryAnOldText() throws IOException {
		return migrationsWhere(sql -> sql.contains("$old$"));
	}

	/** The versions of the migrations that write the pages, whatever shape the text of the edit is in. */
	private static Set<Integer> migrationsThatWriteThePages() throws IOException {
		Set<Integer> found = new TreeSet<>(migrationsWhere(sql -> WRITES_THE_PAGES.matcher(sql).find()));

		found.addAll(migrationsThatCarryAnOldText());

		return found;
	}

	private static Set<Integer> migrationsWhere(java.util.function.Predicate<String> sqlThat) throws IOException {
		Set<Integer> found = new TreeSet<>();

		try (Stream<Path> files = Files.list(MIGRATIONS)) {
			for (Path file : (Iterable<Path>) files::iterator) {
				Matcher version = A_VERSION.matcher(file.getFileName().toString());

				if (version.matches() && sqlThat.test(read(file))) {
					found.add(Integer.parseInt(version.group(1)));
				}
			}
		}

		return found;
	}

	private static List<Path> theTestSources() throws IOException {
		try (Stream<Path> files = Files.walk(TESTS)) {
			return files.filter(each -> each.toString().endsWith(".java")).sorted().toList();
		}
	}

	private static Set<String> everySourceThatCallsTheHelper() throws IOException {
		Set<String> names = new TreeSet<>();

		everyPlaceTheSourcesPutThePagesBack().forEach(place -> names.add(place.file()));

		return names;
	}

	/**
	 * Every method of every test source that calls {@code undoBodyEdits}, with the versions it names in the order they
	 * stand, asked of the parser. The call is found by its NAME whatever stands before it and whatever its first argument
	 * is; its second argument must be a text of digits, or the floor stops and says which call it could not read.
	 */
	private static List<Place> everyPlaceTheSourcesPutThePagesBack() throws IOException {
		JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();

		assertThat(compiler).as("the tests run on a JDK, which has the parser of Java; a JRE has none").isNotNull();

		List<Place> places = new ArrayList<>();

		try (StandardJavaFileManager files = compiler.getStandardFileManager(null, null, StandardCharsets.UTF_8)) {
			for (Path source : theTestSources()) {
				String name = source.getFileName().toString();

				if (name.equals(THIS_FLOOR) || !read(source).contains("undoBodyEdits")) {
					continue;
				}

				JavacTask task = (JavacTask) compiler.getTask(null, files, null, List.of("-proc:none"), null,
						files.getJavaFileObjects(source));

				for (CompilationUnitTree unit : task.parse()) {
					Map<String, List<String>> byMethod = new TreeMap<>();

					new TreeScanner<Void, String>() {
						@Override
						public Void visitMethod(MethodTree method, String outer) {
							return super.visitMethod(method, method.getName().toString());
						}

						@Override
						public Void visitMethodInvocation(MethodInvocationTree call, String method) {
							if (nameOf(call.getMethodSelect()).equals("undoBodyEdits")) {
								byMethod.computeIfAbsent(method == null ? "(outside a method)" : method, key -> new ArrayList<>())
										.add(versionIn(call, name));
							}

							return super.visitMethodInvocation(call, method);
						}
					}.scan(unit, null);

					byMethod.forEach((method, versions) -> places.add(new Place(name, method, versions)));
				}
			}
		}

		return places;
	}

	private static String nameOf(ExpressionTree select) {
		if (select instanceof IdentifierTree identifier) {
			return identifier.getName().toString();
		}

		return select instanceof MemberSelectTree member ? member.getIdentifier().toString() : "";
	}

	private static String versionIn(MethodInvocationTree call, String file) {
		Tree version = call.getArguments().size() == 2 ? call.getArguments().get(1) : null;

		if (!(version instanceof LiteralTree literal) || !(literal.getValue() instanceof String text) || !text.matches("\\d+")) {
			throw new AssertionError(file + " calls undoBodyEdits with something this floor cannot read as a version: " + call);
		}

		return text;
	}

	private static String read(Path file) {
		try {
			return Files.readString(file, StandardCharsets.UTF_8);
		} catch (IOException failed) {
			throw new UncheckedIOException(failed);
		}
	}
}
