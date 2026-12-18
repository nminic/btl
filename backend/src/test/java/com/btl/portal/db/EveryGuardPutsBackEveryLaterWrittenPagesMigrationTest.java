package com.btl.portal.db;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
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
 * older migration left them must put back every body-edit migration newer than the newest one it names, or the text it
 * builds is a text that never stood.
 *
 * <p>Measured 13.12.2026 on PR 926 (V120): the migration was added to {@code putBack} only, and 31 guard classes that
 * name their versions one by one were left stopping at V118. All of them stayed green and one of them, measured, failed
 * 8 of 8 as soon as V120 was added. V118 (PR 849) had to add itself to the same 31 files by hand, and this is the second
 * time. What this reads is derived, never listed: the body-edit migrations are the files under
 * {@code db/migration} that carry an {@code $old$} text, and the guards are the test sources that call
 * {@code undoBodyEdits(db, "N")}.
 *
 * <p>The one thing that is listed is the two guards that read the FINAL state on purpose (see {@link #READ_THE_FINAL_STATE}),
 * and each of them is held to still being stale, so an entry that has stopped being needed fails instead of lingering.
 */
class EveryGuardPutsBackEveryLaterWrittenPagesMigrationTest {

	private static final Path MIGRATIONS = Path.of("src/main/resources/db/migration");
	private static final Path TESTS = Path.of("src/test/java");
	private static final Pattern A_CALL = Pattern.compile("undoBodyEdits\\(db, \"(\\d+)\"\\)");
	private static final Pattern A_VERSION = Pattern.compile("V(\\d+)__.*\\.sql");

	/**
	 * The guards of V114 (the policy names Microsoft) put back through V114 only, on purpose: they assert the rulebook
	 * as V118 moved it on, which is the state after the later migrations, so they must not undo them.
	 */
	private static final Set<String> READ_THE_FINAL_STATE = Set.of(
			"TheWrittenPagesNameMicrosoftAsATranslatorTest.java",
			"TheWrittenPagesNameMicrosoftAsATranslatorCarriedOverTest.java",
			"TheWrittenPagesAcceptACommentAsProofTest.java",
			"TheWrittenPagesAcceptACommentAsProofCarriedOverTest.java");

	@Test
	void everyGuardNamesTheNewestBodyEditMigrationThereIs() throws IOException {
		int newest = newestBodyEditMigration();
		Map<String, Integer> highest = highestNamedByGuard();

		assertThat(highest).as("no guard calls undoBodyEdits, so this floor measures nothing").hasSizeGreaterThan(20);

		Map<String, Integer> stopShort = new TreeMap<>();

		highest.forEach((file, version) -> {
			if (version < newest && !READ_THE_FINAL_STATE.contains(file)) {
				stopShort.put(file, version);
			}
		});

		assertThat(stopShort).as("guards that stop before V%d, the newest migration that edits the written pages", newest)
				.isEmpty();
	}

	@Test
	void theGuardsThatReadTheFinalStateAreStillTheOnesThatStopShort() throws IOException {
		int newest = newestBodyEditMigration();
		Map<String, Integer> highest = highestNamedByGuard();

		for (String file : READ_THE_FINAL_STATE) {
			assertThat(highest).as("%s is listed as reading the final state but no longer calls undoBodyEdits", file)
					.containsKey(file);
			assertThat(highest.get(file)).as("%s no longer stops short of V%d, so it does not need the exception", file, newest)
					.isLessThan(newest);
		}
	}

	@Test
	void putBackNamesEveryBodyEditMigrationFromV73() throws IOException {
		Set<Integer> expected = new TreeSet<>(bodyEditMigrations());
		expected.removeIf(version -> version < 73);
		Set<Integer> named = new TreeSet<>();
		Matcher call = A_CALL.matcher(Files.readString(TESTS.resolve("com/btl/portal/db/TheWrittenPagesBeforeV71.java"),
				StandardCharsets.UTF_8));

		while (call.find()) {
			named.add(Integer.parseInt(call.group(1)));
		}

		assertThat(named).as("the versions putBack undoes against the migrations that carry an $old$ text").isEqualTo(expected);
	}

	private static int newestBodyEditMigration() throws IOException {
		return bodyEditMigrations().stream().mapToInt(Integer::intValue).max().orElseThrow();
	}

	private static Set<Integer> bodyEditMigrations() throws IOException {
		Set<Integer> found = new TreeSet<>();

		try (Stream<Path> files = Files.list(MIGRATIONS)) {
			for (Path file : (Iterable<Path>) files::iterator) {
				Matcher version = A_VERSION.matcher(file.getFileName().toString());

				if (version.matches() && Files.readString(file, StandardCharsets.UTF_8).contains("$old$")) {
					found.add(Integer.parseInt(version.group(1)));
				}
			}
		}

		return found;
	}

	/** Every test source that calls undoBodyEdits with a literal version, with the highest it names; the helper itself is the definition, not a guard. */
	private static Map<String, Integer> highestNamedByGuard() throws IOException {
		Map<String, Integer> highest = new TreeMap<>();

		try (Stream<Path> files = Files.walk(TESTS)) {
			for (Path file : (Iterable<Path>) files.filter(each -> each.toString().endsWith(".java"))::iterator) {
				String name = file.getFileName().toString();

				if (name.equals("TheWrittenPagesBeforeV71.java") || name.equals(
						"EveryGuardPutsBackEveryLaterWrittenPagesMigrationTest.java")) {
					continue;
				}

				Matcher call = A_CALL.matcher(read(file));

				while (call.find()) {
					highest.merge(name, Integer.parseInt(call.group(1)), Math::max);
				}
			}
		}

		return highest;
	}

	private static String read(Path file) {
		try {
			return Files.readString(file, StandardCharsets.UTF_8);
		} catch (IOException failed) {
			throw new UncheckedIOException(failed);
		}
	}
}
