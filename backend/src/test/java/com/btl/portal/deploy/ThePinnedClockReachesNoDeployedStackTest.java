package com.btl.portal.deploy;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE SETTING THAT PINS THE SERVER'S DAY IS NAMED BY NO STACK THIS REPOSITORY DEPLOYS, PRODUCTION AND
 * QA ALIKE.
 *
 * <p>Owner, 05.12.2026, ADL „Faza 0: sva čitanja pravog sata na serveru prelaze na zajednički sat":
 * „uz podešavanje dana koje produkcija nikad ne postavlja i čuvar nad oba compose fajla".
 * {@code btl.clock.pinned} makes {@code WhatTimeItIs} start the server's one clock at a chosen moment.
 * On production it would make the portal decide sessions, links, seasons and freezing by a day that
 * is not today; and QA is held to the same, because what QA writes travels: the season a pass froze
 * on a pinned day is carried to production by {@code pour-from-qa.sh} and read there for good.
 *
 * <p><b>The stacks are found, not named</b>, as {@code TheDevelopmentControlsAreNeverBuiltForProductionTest}
 * finds them and for its reason: every {@code compose.*.yml} in {@code deploy/}, which is what this
 * repository deploys. And this class makes sure the two it exists for were among them: one whose
 * backend falls back to the address {@code application.properties} ships, which is production's, and
 * one told an address of its own.
 *
 * <p><b>{@code e2e/} is deliberately not a stack this repository deploys, and this class does not read
 * it.</b> The stack a browser suite runs against is the one place the setting is meant to be set, so
 * it lives outside {@code deploy/}, and the guards that find stacks there do not take it for an
 * installation.
 *
 * <p><b>What it asks, and why it fails the safe way.</b> Every line of every stack, comments left out,
 * is asked whether it names the setting in any spelling Spring would bind or a person would write:
 * {@code btl.clock.pinned}, {@code BTL_CLOCK_PINNED}, with dots, underscores, dashes or nothing between
 * the words and in either case. So a key under {@code environment} in either form Compose takes, a
 * {@code -Dbtl.clock.pinned} in {@code JAVA_TOOL_OPTIONS}, a {@code command} or an {@code entrypoint}
 * all fail, and a harmless line that happens to carry the words fails too, which is the direction a
 * line can be refused wrongly but never passed wrongly. The same is asked of {@code backend/Dockerfile},
 * which every stack builds, so a value written there would reach production whatever a stack says.
 * And two doors the lines cannot see into are shut outright on the backend of a deployed stack:
 * {@code env_file}, whose file this case cannot read, and {@code SPRING_APPLICATION_JSON}, which can
 * spell the setting as nested keys. Measured 05.12.2026: no stack uses either.
 *
 * <p><b>What it does not see, written down rather than left to be found:</b> {@code deploy/.env} on
 * the server, which is not in the repository and which a stack reads only through a {@code ${...}}
 * that would itself have to name the setting here; a container started by hand with
 * {@code docker run -e}; and the setting assembled so that it never stands whole on a line.
 *
 * <p><b>Those doors are shut by the server itself, not by this class.</b> Owner, 06.12.2026, chosen
 * among the options offered, ADL „Server odbija da se pokrene sa pomerenim satom kad je adresa portala
 * produkcijska ili QA": {@code WhatTimeItIs} refuses to make its clock, and the server does not start,
 * when the setting is set and the portal's address is under the league's domain, however it was set.
 * Until that day this sentence said the check had been offered and not chosen (05.12.2026); it had been
 * offered on a list of axes and put off there, and was never put to the owner, so that was not true.
 * What stays open is a pinned clock by hand on an address outside the league's domain, which the
 * decision does not name.
 */
class ThePinnedClockReachesNoDeployedStackTest {

	private static final String ADDRESS = "BTL_PORTAL_ADDRESS";

	/**
	 * The setting in every spelling Spring binds or a person writes, wherever it stands on the line:
	 * inside a longer word too, because {@code -Dbtl.clock.pinned} is one, and refusing a longer name
	 * that merely contains it is the safe direction.
	 */
	private static final Pattern THE_SETTING = Pattern.compile("(?i)btl[._-]?clock[._-]?pinned");

	/** Whether a line, its comment left out, names the setting. */
	static boolean namesTheSetting(String line) {
		return THE_SETTING.matcher(withoutTheComment(line)).find();
	}

	/** A YAML or Dockerfile comment starts at a {@code #} that begins the line or follows a space. */
	private static String withoutTheComment(String line) {
		int at = line.startsWith("#") ? 0 : line.indexOf(" #");

		return at < 0 ? line : line.substring(0, at);
	}

	private static List<Path> everyStackThisRepoDeploys() throws Exception {
		try (Stream<Path> inside = Files.list(Path.of("..", "deploy"))) {
			return inside
					.filter(one -> one.getFileName().toString().startsWith("compose."))
					.filter(one -> one.getFileName().toString().endsWith(".yml")
							|| one.getFileName().toString().endsWith(".yaml"))
					.sorted()
					.toList();
		}
	}

	@SuppressWarnings("unchecked")
	private static Map<String, Object> theBackendOf(Path stack) throws Exception {
		try (Reader reading = Files.newBufferedReader(stack, StandardCharsets.UTF_8)) {
			Map<String, Object> services = (Map<String, Object>) new Yaml().<Map<String, Object>>load(reading)
					.get("services");
			Object backend = services.get("backend");

			assertThat(backend)
					.as("%s deploys no service called backend, which frontend/nginx.conf proxies /api to by"
							+ " that name; this case has to learn where the backend is", stack)
					.isInstanceOf(Map.class);

			return (Map<String, Object>) backend;
		}
	}

	private static String environmentOf(Map<String, Object> backend) {
		Object environment = backend.get("environment");

		return environment == null ? "" : String.valueOf(environment);
	}

	private static List<String> linesNamingTheSetting(Path file) throws Exception {
		List<String> found = new ArrayList<>();
		List<String> lines = Files.readAllLines(file, StandardCharsets.UTF_8);

		for (int at = 0; at < lines.size(); at++) {
			if (namesTheSetting(lines.get(at))) {
				found.add(file.getFileName() + ":" + (at + 1) + ": " + lines.get(at).strip());
			}
		}

		return found;
	}

	@Test
	void noDeployedStackAndNotTheImageEveryStackBuildsNamesTheSetting() throws Exception {
		List<Path> stacks = everyStackThisRepoDeploys();
		boolean productionWasRead = false;
		boolean anInstallationOfItsOwnWasRead = false;

		assertThat(stacks).as("deploy holds fewer than the two stacks the repository deploys, so this case"
				+ " would measure less than it says").hasSizeGreaterThanOrEqualTo(2);

		for (Path stack : stacks) {
			assertThat(linesNamingTheSetting(stack))
					.as("%s names btl.clock.pinned, so that installation would decide every session, link and"
							+ " season by a day that is not today (owner, 05.12.2026: production never sets it,"
							+ " and the guard is over both stacks)", stack)
					.isEmpty();

			Map<String, Object> backend = theBackendOf(stack);

			assertThat(backend)
					.as("%s gives its backend an env_file, which this case cannot read, so whether it pins the"
							+ " day is not known here; write the setting out under environment", stack)
					.doesNotContainKey("env_file");
			assertThat(environmentOf(backend))
					.as("%s gives its backend SPRING_APPLICATION_JSON, which can name the setting as nested"
							+ " keys no line here shows", stack)
					.doesNotContain("SPRING_APPLICATION_JSON");

			if (environmentOf(backend).contains(ADDRESS)) {
				anInstallationOfItsOwnWasRead = true;
			}
			else {
				productionWasRead = true;
			}
		}

		assertThat(productionWasRead)
				.as("no stack lets its backend fall back to the address application.properties ships, which"
						+ " is production's, so the installation this case exists for was not read")
				.isTrue();
		assertThat(anInstallationOfItsOwnWasRead)
				.as("no stack tells its backend an address of its own, so QA was not read")
				.isTrue();

		assertThat(linesNamingTheSetting(Path.of("Dockerfile")))
				.as("backend/Dockerfile names btl.clock.pinned, and every stack builds it, production"
						+ " among them, whatever that stack's environment says")
				.isEmpty();
	}

	@Test
	void theServerShipsWithTheMachinesClock() throws Exception {
		Properties shipped = new Properties();

		try (Reader reading = Files.newBufferedReader(Path.of("src", "main", "resources",
				"application.properties"), StandardCharsets.UTF_8)) {
			shipped.load(reading);
		}

		assertThat(shipped.getProperty("btl.clock.pinned"))
				.as("application.properties pins the day, and every installation that sets nothing would"
						+ " start on it; it is declared empty, which is the machine's clock")
				.isEmpty();
	}

	/**
	 * The question is shown every spelling it exists for, and the lines it must leave alone, so that
	 * a narrowed pattern fails here rather than passing the stacks above over nothing.
	 */
	@Test
	void theQuestionKnowsTheSettingInEverySpelling() {
		assertThat(List.of(
				"      BTL_CLOCK_PINNED: 2027-11-22T10:00:00+01:00",
				"      - BTL_CLOCK_PINNED=2027-11-22T10:00:00+01:00",
				"      btl.clock.pinned: x",
				"      btl_clock_pinned: x",
				"      BTL-CLOCK-PINNED: x",
				"      BTLCLOCKPINNED: x",
				"      JAVA_TOOL_OPTIONS: \"-Xss512k -Dbtl.clock.pinned=2027-11-22T10:00:00Z\"",
				"    command: [\"java\", \"-Dbtl.clock.pinned=x\", \"-jar\", \"app.jar\"]",
				"ENV BTL_CLOCK_PINNED=2027-11-22T10:00:00Z",
				"      BTL_CLOCK_PINNED: ${E2E_DAY:-}"))
				.allMatch(ThePinnedClockReachesNoDeployedStackTest::namesTheSetting);

		assertThat(List.of(
				"      # BTL_CLOCK_PINNED is never set here",
				"# btl.clock.pinned",
				"      BTL_PORTAL_ADDRESS: https://qa.balkanskatrkackaliga.net # not BTL_CLOCK_PINNED",
				"      BTL_CLOCK: x"))
				.noneMatch(ThePinnedClockReachesNoDeployedStackTest::namesTheSetting);
	}
}
