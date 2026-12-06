package com.btl.portal.deploy;

import org.junit.jupiter.api.Test;
import org.yaml.snakeyaml.Yaml;

import org.springframework.beans.factory.annotation.Value;

import java.io.Reader;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Matcher;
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
	private static final Pattern THE_SETTING = Pattern.compile("(?i)" + String.join("[._-]?",
			theNameTheBeanReads().split("[._-]")));

	/**
	 * THE NAME THE SERVER READS, taken from the bean that reads it and from nowhere else (review of PR 880,
	 * SREDNJI 2): the placeholder of the {@code @Value} on the first parameter of
	 * {@code WhatTimeItIs.clock}. The pattern above is built from it, so a name changed in the bean moves
	 * what this class refuses with it, and a stack that spells the new name is refused where it was not.
	 */
	static String theNameTheBeanReads() {
		try {
			Method clock = Class.forName("com.btl.portal.WhatTimeItIs").getDeclaredMethod("clock", String.class,
					String.class);
			Value value = clock.getParameters()[0].getAnnotation(Value.class);
			Matcher placeholder = Pattern.compile("^\\$\\{([^:}]+)").matcher(value.value());

			if (!placeholder.find()) {
				throw new IllegalStateException("the first parameter of WhatTimeItIs.clock reads " + value.value()
						+ ", which is not a ${name}");
			}

			return placeholder.group(1);
		}
		catch (ReflectiveOperationException wrong) {
			throw new IllegalStateException("WhatTimeItIs.clock(String, String) is not there to be asked", wrong);
		}
	}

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

		assertThat(shipped.getProperty(theNameTheBeanReads()))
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

	// ---- the doors the lines cannot see, asked of the parsed stack and of Spring ------------------------

	/**
	 * Every setting whose name chooses WHAT configuration the server reads, under whatever spelling Spring
	 * binds it: {@code spring.config.*} (import, location, additional-location, name), {@code spring.profiles.*}
	 * (active, include, group) and {@code spring.application.json}. The question is the PREFIX, read off the
	 * environment, the system properties and the arguments the container hands the process, with the
	 * separators and the case taken off as Spring's relaxed binding does (measured: Spring lists an
	 * {@code SPRING_CONFIG_IMPORT} of the environment as {@code springconfigimport}), so an
	 * {@code SPRING_CONFIG_IMPORT}, a {@code -Dspring.config.additional-location} and a
	 * {@code --spring.profiles.active} are all found without a list of their leaf names (review of PR 880,
	 * SREDNJI 1 and bezbednosni NIZAK 1).
	 */
	static List<String> theSourcesOfConfigurationTheStackChooses(Map<String, Object> backend) {
		Map<String, Object> environment = new LinkedHashMap<>();
		Map<String, Object> properties = new LinkedHashMap<>();
		Map<String, Object> arguments = new LinkedHashMap<>();

		Object declared = backend.get("environment");

		if (declared instanceof Map<?, ?> map) {
			map.forEach((key, value) -> environment.put(String.valueOf(key), value == null ? "" : String.valueOf(value)));
		}
		else if (declared instanceof List<?> list) {
			for (Object one : list) {
				String line = String.valueOf(one);
				int equals = line.indexOf('=');

				environment.put(equals < 0 ? line : line.substring(0, equals), equals < 0 ? "" : line.substring(equals + 1));
			}
		}

		List<String> tokens = new ArrayList<>();

		for (String variable : List.of("JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS")) {
			tokens.addAll(tokensOf(environment.get(variable)));
		}

		tokens.addAll(tokensOf(backend.get("command")));
		tokens.addAll(tokensOf(backend.get("entrypoint")));

		for (String token : tokens) {
			if (token.startsWith("-D")) {
				int equals = token.indexOf('=');

				properties.put(equals < 0 ? token.substring(2) : token.substring(2, equals),
						equals < 0 ? "" : token.substring(equals + 1));
			}
			else if (token.startsWith("--")) {
				int equals = token.indexOf('=');

				arguments.put(equals < 0 ? token.substring(2) : token.substring(2, equals),
						equals < 0 ? "" : token.substring(equals + 1));
			}
		}

		List<String> found = new ArrayList<>();

		for (Map<String, Object> source : List.of(arguments, properties, environment)) {
			for (String key : source.keySet()) {
				String relaxed = key.toLowerCase(java.util.Locale.ROOT).replaceAll("[._-]", "");

				if (relaxed.startsWith("springconfig") || relaxed.startsWith("springprofiles")
						|| relaxed.equals("springapplicationjson")) {
					found.add(key);
				}
			}
		}

		return found;
	}

	/** The words of an options string or of a command, quotes taken off, whatever form Compose gave it. */
	private static List<String> tokensOf(Object given) {
		List<String> tokens = new ArrayList<>();

		if (given instanceof List<?> list) {
			list.forEach(one -> tokens.add(String.valueOf(one)));
		}
		else if (given != null) {
			Matcher word = Pattern.compile("\"([^\"]*)\"|'([^']*)'|\\S+").matcher(String.valueOf(given));

			while (word.find()) {
				tokens.add(word.group().replaceAll("^[\"']|[\"']$", ""));
			}
		}

		return tokens;
	}

	/** The working directory of the runtime image, from the last {@code WORKDIR} of {@code backend/Dockerfile}. */
	private static String theWorkingDirectoryOfTheImage() throws Exception {
		String found = null;

		for (String line : Files.readAllLines(Path.of("Dockerfile"), StandardCharsets.UTF_8)) {
			if (line.startsWith("WORKDIR ")) {
				found = line.substring("WORKDIR ".length()).strip();
			}
		}

		assertThat(found).as("backend/Dockerfile has no WORKDIR, so where Spring looks for config/ is not known").isNotNull();

		return found;
	}

	/** What a backend of a stack does that could bring a setting in from outside what this repository says. */
	@SuppressWarnings("unchecked")
	static List<String> theDoorsTheBackendOpens(Map<String, Object> backend, String workingDirectory) {
		List<String> doors = new ArrayList<>(theSourcesOfConfigurationTheStackChooses(backend));

		for (String key : List.of("extends", "include", "configs", "working_dir")) {
			if (backend.containsKey(key)) {
				doors.add(key);
			}
		}

		for (Object volume : backend.get("volumes") instanceof List<?> list ? list : List.of()) {
			String target = volume instanceof Map<?, ?> long_ ? String.valueOf(long_.get("target"))
					: volume instanceof String text && text.split(":").length > 1 ? text.split(":")[1] : "";

			if (target.equals(workingDirectory) || target.startsWith(workingDirectory + "/")
					|| target.equals("/config") || target.startsWith("/config/")) {
				doors.add("a volume mounted at " + target + ", where the server looks for settings");
			}
		}

		return doors;
	}

	@Test
	@SuppressWarnings("unchecked")
	void noDeployedBackendChoosesWhatConfigurationTheServerReadsOrMountsAFileWhereItLooks() throws Exception {
		String workingDirectory = theWorkingDirectoryOfTheImage();

		for (Path stack : everyStackThisRepoDeploys()) {
			try (Reader reading = Files.newBufferedReader(stack, StandardCharsets.UTF_8)) {
				Map<String, Object> read = new Yaml().<Map<String, Object>>load(reading);

				assertThat(read).as("%s has a top level include, which brings in a file this case does not read", stack)
						.doesNotContainKey("include");
				assertThat(theDoorsTheBackendOpens(theBackendOf(stack), workingDirectory))
						.as("%s lets its backend choose or add a source of settings, and any of them could carry"
								+ " btl.clock.pinned in a place the lines of the stack do not show (review of PR 880)", stack)
						.isEmpty();
			}
		}
	}

	@Test
	void theQuestionFindsEveryWayAStackCouldHandTheServerAnotherFileOfSettings() {
		String where = "/app";

		for (Map<String, Object> backend : List.<Map<String, Object>>of(
				Map.of("environment", Map.of("SPRING_CONFIG_IMPORT", "file:/x.properties")),
				Map.of("environment", Map.of("SPRING_CONFIG_ADDITIONAL_LOCATION", "file:/x/")),
				Map.of("environment", Map.of("SPRING_CONFIG_LOCATION", "file:/x/")),
				Map.of("environment", List.of("SPRING_PROFILES_ACTIVE=e2e")),
				Map.of("environment", Map.of("spring.profiles.include", "e2e")),
				Map.of("environment", Map.of("SPRING_APPLICATION_JSON", "{}")),
				Map.of("environment", Map.of("JAVA_TOOL_OPTIONS", "-Xss512k \"-Dspring.config.import=optional:file:/x\"")),
				Map.of("environment", Map.of("JDK_JAVA_OPTIONS", "-Dspring.application.json={}")),
				Map.of("command", List.of("java", "-Dspring.config.name=other", "-jar", "app.jar")),
				Map.of("entrypoint", "java -jar app.jar --spring.profiles.active=e2e"),
				Map.of("extends", Map.of("file", "../e2e/compose.e2e.yml", "service", "backend")),
				Map.of("include", List.of("../e2e/compose.e2e.yml")),
				Map.of("configs", List.of("settings")),
				Map.of("working_dir", "/elsewhere"),
				Map.of("volumes", List.of("./settings.properties:/app/config/application.properties:ro")),
				Map.of("volumes", List.of("/etc/settings:/config:ro")),
				Map.of("volumes", List.of(Map.of("type", "bind", "source", "/x", "target", "/app/config"))))) {
			assertThat(theDoorsTheBackendOpens(backend, where)).as("%s", backend).isNotEmpty();
		}

		assertThat(theDoorsTheBackendOpens(Map.of(
				"environment", Map.of("SPRING_DATASOURCE_URL", "jdbc:postgresql://x/y", "SPRING_MAIL_HOST", "m"),
				"volumes", List.of("photos:/var/lib/btl/photos")), where))
				.as("what the stacks really do must not be refused").isEmpty();
	}

	// ---- no file of settings the image ships names the setting -----------------------------------------

	/** Every key of a {@code .properties} or YAML file, nested keys joined with dots, and its value as text. */
	@SuppressWarnings("unchecked")
	private static Map<String, String> keysOf(Path file) throws Exception {
		Map<String, String> keys = new LinkedHashMap<>();
		String name = file.getFileName().toString();

		try (Reader reading = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
			if (name.endsWith(".properties")) {
				Properties loaded = new Properties();

				loaded.load(reading);
				loaded.forEach((key, value) -> keys.put(String.valueOf(key), String.valueOf(value)));
			}
			else {
				for (Object document : new Yaml().loadAll(reading)) {
					flatten("", document, keys);
				}
			}
		}

		return keys;
	}

	private static void flatten(String at, Object value, Map<String, String> into) {
		if (value instanceof Map<?, ?> map) {
			map.forEach((key, inner) -> flatten(at.isEmpty() ? String.valueOf(key) : at + "." + key, inner, into));
		}
		else if (value instanceof List<?> list) {
			for (int index = 0; index < list.size(); index++) {
				flatten(at + "[" + index + "]", list.get(index), into);
			}
		}
		else if (value != null) {
			into.put(at, String.valueOf(value));
		}
	}

	/**
	 * The setting is declared by ONE file of what the image ships, {@code application.properties}, and empty
	 * (review of PR 880, SREDNJI 1: a profile file, {@code config/application.properties}, anything the jar
	 * carries). The files are found by walking {@code src/main/resources}, and every key of every
	 * {@code .properties} and YAML file there is asked, so no name of a file is listed here.
	 */
	@Test
	void noFileOfSettingsTheImageShipsPinsTheDayExceptTheEmptyDeclaration() throws Exception {
		Path resources = Path.of("src", "main", "resources");
		List<String> pinning = new ArrayList<>();
		int read = 0;

		try (Stream<Path> inside = Files.walk(resources)) {
			for (Path file : inside.filter(Files::isRegularFile)
					.filter(one -> one.toString().endsWith(".properties") || one.toString().endsWith(".yml")
							|| one.toString().endsWith(".yaml"))
					.sorted().toList()) {
				read++;

				for (Map.Entry<String, String> key : keysOf(file).entrySet()) {
					boolean theDeclaration = file.equals(resources.resolve("application.properties"))
							&& key.getKey().equals(theNameTheBeanReads()) && key.getValue().isEmpty();

					if (THE_SETTING.matcher(key.getKey()).find() && !theDeclaration) {
						pinning.add(resources.relativize(file) + ": " + key.getKey());
					}
				}
			}
		}

		assertThat(read).as("the walk reached fewer than the files the server ships settings in").isGreaterThanOrEqualTo(2);
		assertThat(pinning).as("a file the image ships sets the day: every installation would start on it").isEmpty();
	}

	@Test
	void theBeanAndTheStacksAreAskedForTheSameName() {
		assertThat(theNameTheBeanReads()).as("the name WhatTimeItIs.clock reads").isEqualTo("btl.clock.pinned");
		assertThat(namesTheSetting("      " + theNameTheBeanReads().toUpperCase().replace('.', '_') + ": x")).isTrue();
	}
}
