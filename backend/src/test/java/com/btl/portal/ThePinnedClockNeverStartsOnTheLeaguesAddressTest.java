package com.btl.portal;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.MutablePropertySources;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.env.SystemEnvironmentPropertySource;
import org.yaml.snakeyaml.Yaml;

import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * A PINNED CLOCK ON AN ADDRESS OF THE LEAGUE STOPS THE SERVER FROM STARTING, AND ANYWHERE ELSE IT STARTS.
 *
 * <p>Owner, 06.12.2026, chosen among the options offered, ADL „Server odbija da se pokrene sa pomerenim
 * satom kad je adresa portala produkcijska ili QA". The context here is {@link WhatTimeItIs} and nothing
 * else, with the settings read the way the server reads them: the shipped {@code application.properties}
 * underneath, and above it either a property or the process environment ({@code docker run -e}), so what
 * is measured is the address Spring resolves and not a copy of it.
 *
 * <p><b>The cases are set so that each source of the address gives a different answer.</b> The address
 * the server is told and the one {@code application.properties} ships differ (an outside address against
 * production's), so a check that read the file or a constant instead of the setting starts where it must
 * not, or refuses where it must not. And the pinned clock has both its states: set, and empty or blank,
 * where production's address must start as it always has.
 *
 * <p><b>The floor is the stacks themselves.</b> The address the backend of every
 * {@code deploy/compose.*.yml} really gets, its own or the one shipped, is handed to the check, so a stack
 * given an address the check would let through fails here and not on a host.
 */
class ThePinnedClockNeverStartsOnTheLeaguesAddressTest {

	private static final String PINNED = "2051-06-15T10:00:00+02:00";

	private static final String PRODUCTION = "https://balkanskatrkackaliga.net";

	private static final String QA = "https://qa.balkanskatrkackaliga.net";

	private static final String ELSEWHERE = "https://probni-portal.primer.rs";

	/** The server's settings as it reads them, with nothing but the clock to make. */
	private static ApplicationContextRunner aServer() {
		return new ApplicationContextRunner()
				.withInitializer(new ConfigDataApplicationContextInitializer())
				.withUserConfiguration(WhatTimeItIs.class);
	}

	/**
	 * The same server with these variables in its process environment, where the real one stands: under
	 * the system properties and above every file (review of PR 881, NIZAK 1: it stood above both).
	 */
	private static ApplicationContextRunner aServerWithTheEnvironment(Map<String, Object> variables) {
		return aServer().withInitializer(context -> context.getEnvironment().getPropertySources().addAfter(
				StandardEnvironment.SYSTEM_PROPERTIES_PROPERTY_SOURCE_NAME,
				new SystemEnvironmentPropertySource("the environment of the container", variables)));
	}

	// ---- a: the environment, the door docker run -e opens -----------------------------------------------

	@Test
	void pinnedThroughTheEnvironmentOnQaTheServerDoesNotStart() {
		aServerWithTheEnvironment(Map.of("BTL_CLOCK_PINNED", PINNED, "BTL_PORTAL_ADDRESS", QA))
				.run(context -> {
					assertThat(context).as("a clock pinned by docker run -e on QA's address let QA start")
							.hasFailed();
					assertThat(context.getStartupFailure()).rootCause()
							.isInstanceOf(IllegalStateException.class)
							.hasMessageContaining("btl.clock.pinned")
							.hasMessageContaining("btl.portal.address")
							.hasMessageContaining(QA)
							.as("the refusal repeats the pinned moment, which it has no reason to")
							.hasMessageNotContaining("2051");
				});
	}

	@Test
	void aSystemPropertyIsAboveTheEnvironmentAsInAJvmAndTheAddressIsTheOneItGives() {
		aServerWithTheEnvironment(Map.of("BTL_PORTAL_ADDRESS", QA))
				.withPropertyValues("btl.clock.pinned=" + PINNED, "btl.portal.address=" + ELSEWHERE)
				.run(context -> assertThat(context)
						.as("the environment's address beat a system property, which is not the order of a JVM")
						.hasNotFailed());
	}

	// ---- b: an address of its own, off the league's domain ----------------------------------------------

	@Test
	void pinnedOnAnAddressOffTheLeaguesDomainTheServerStartsOnThePinnedDay() {
		aServer()
				.withPropertyValues("btl.clock.pinned=" + PINNED, "btl.portal.address=" + ELSEWHERE)
				.run(context -> {
					assertThat(context).as("a pinned clock off the league's domain was refused, so the address"
							+ " the server was told is not the one the check read").hasNotFailed();
					assertThat(Duration.between(Instant.parse("2051-06-15T08:00:00Z"),
							context.getBean(Clock.class).instant()))
							.as("the clock that started is not the pinned one")
							.isBetween(Duration.ZERO, Duration.ofMinutes(5));
				});
	}

	// ---- c: nothing tells the server its address, so it is production's ---------------------------------

	@Test
	void pinnedWhereNothingNamesTheAddressTheServerDoesNotStart() {
		aServer()
				.withPropertyValues("btl.clock.pinned=" + PINNED)
				.run(context -> {
					assertThat(context).as("a pinned clock on the address application.properties ships, which"
							+ " is production's, let the server start").hasFailed();
					assertThat(context.getStartupFailure()).rootCause()
							.isInstanceOf(IllegalStateException.class)
							.hasMessageContaining(PRODUCTION);
				});
	}

	// ---- d: the clock not pinned, on production: it starts as it always has ----------------------------

	@Test
	void notPinnedProductionStartsOnTheMachinesClock() {
		aServer().run(context -> {
			assertThat(context).as("production did not start with btl.clock.pinned as shipped, empty")
					.hasNotFailed();
			assertThat(context.getBean(Clock.class)).isEqualTo(Clock.systemDefaultZone());
		});

		aServerWithTheEnvironment(Map.of("BTL_PORTAL_ADDRESS", QA)).run(context -> {
			assertThat(context).as("QA did not start with no clock pinned").hasNotFailed();
			assertThat(context.getBean(Clock.class)).isEqualTo(Clock.systemDefaultZone());
		});
	}

	// ---- e: every spelling of the league's host, and the hosts that only look like it -------------------

	@Test
	void everySpellingOfTheLeaguesHostIsRefused() {
		for (String ours : List.of(PRODUCTION, QA,
				"https://BalkanskaTrkackaLiga.net",
				"https://balkanskatrkackaliga.net:443",
				"https://QA.BALKANSKATRKACKALIGA.NET:8443",
				"https://www.balkanskatrkackaliga.net",
				"https://balkanskatrkackaliga.net.",
				"https://staging.qa.balkanskatrkackaliga.net",
				"https://balkanskatrkackaliga.net?x",
				"https://balkanskatrkackaliga.net#x")) {
			assertThatThrownBy(() -> WhatTimeItIs.startingAt(PINNED, ours, Clock.systemUTC()))
					.as("%s is the league's host and a pinned clock started on it", ours)
					.isInstanceOf(IllegalStateException.class);
		}
	}

	@Test
	void aHostThatOnlyLooksLikeTheLeaguesStarts() {
		for (String theirs : List.of(ELSEWHERE,
				"https://notbalkanskatrkackaliga.net",
				"https://balkanskatrkackaliga.net.primer.rs",
				"https://balkanskatrkackaliga.network",
				"https://balkanskatrkackaliga.rs",
				"https://localhost")) {
			assertThat(WhatTimeItIs.isTheLeagues(theirs))
					.as("%s is not under the league's domain, and the decision names production and QA only",
							theirs)
					.isFalse();
		}
	}

	// ---- the floor: the address every deployed stack really gets ----------------------------------------

	@Test
	void theAddressOfEveryDeployedStackIsRefused() throws Exception {
		Map<Path, String> addresses = theAddressEveryStackGives();

		assertThat(new HashSet<>(addresses.values()))
				.as("deploy gives its backends fewer than the two addresses of production and QA, so this case"
						+ " measures less than it says: %s", addresses)
				.hasSizeGreaterThanOrEqualTo(2);

		addresses.forEach((stack, address) -> assertThatThrownBy(
				() -> WhatTimeItIs.startingAt(PINNED, address, Clock.systemUTC()))
				.as("%s gives its backend %s, and a clock pinned by hand there would start: the check in"
						+ " WhatTimeItIs does not know that address (ADL 06.12.2026)", stack, address)
				.isInstanceOf(IllegalStateException.class));
	}

	/**
	 * What {@code btl.portal.address} the backend of each {@code deploy/compose.*.yml} resolves: its own
	 * {@code BTL_PORTAL_ADDRESS}, or the address {@code application.properties} ships.
	 */
	@SuppressWarnings("unchecked")
	private static Map<Path, String> theAddressEveryStackGives() throws Exception {
		Map<Path, String> addresses = new LinkedHashMap<>();
		String shipped = theAddressTheBackendShips();

		for (Path stack : everyStackThisRepoDeploys()) {
			try (Reader reading = Files.newBufferedReader(stack, StandardCharsets.UTF_8)) {
				Map<String, Object> services = (Map<String, Object>) new Yaml().<Map<String, Object>>load(reading)
						.get("services");
				Map<String, Object> backend = (Map<String, Object>) services.get("backend");

				assertThat(backend).as("%s deploys no service called backend", stack).isNotNull();

				String own = theAddressSpringResolves(backend, shipped);

				assertThat(own)
						.as("%s gives the address from a variable, so the address it resolves is not"
								+ " known here; write it out, as compose.qa.yml does", stack)
						.doesNotContain("$");

				addresses.put(stack, own);
			}
		}

		return addresses;
	}

	/**
	 * The {@code btl.portal.address} the server resolves for a backend, and it is Spring that resolves it
	 * (review of PR 881, SREDNJI 2): the environment in either form Compose takes, the system properties
	 * and the arguments of {@code JAVA_TOOL_OPTIONS}, {@code command} and {@code entrypoint}, in the order
	 * Spring reads them (arguments, system properties, environment), and under them the address the
	 * shipped file gives. So {@code -Dbtl.portal.address} and a key spelled {@code btl.portal.address}
	 * under {@code environment}, which Spring ranks above {@code BTL_PORTAL_ADDRESS}, are the address the
	 * check is handed, and a stack that gives one an address it lets through fails.
	 */
	static String theAddressSpringResolves(Map<String, Object> backend, String shipped) {
		Map<String, Object> environment = new LinkedHashMap<>();
		Map<String, Object> properties = new LinkedHashMap<>();
		Map<String, Object> arguments = new LinkedHashMap<>();
		Object declared = backend.get("environment");

		if (declared instanceof Map<?, ?> map) {
			map.forEach((key, value) -> environment.put(String.valueOf(key),
					value == null ? whenCarriedFromTheHost(String.valueOf(key)) : String.valueOf(value)));
		}
		else if (declared instanceof List<?> list) {
			for (Object one : list) {
				String line = String.valueOf(one);
				int equals = line.indexOf('=');

				environment.put(equals < 0 ? line : line.substring(0, equals),
						equals < 0 ? whenCarriedFromTheHost(line) : line.substring(equals + 1));
			}
		}

		List<String> tokens = new ArrayList<>();

		for (String variable : List.of("JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS")) {
			tokens.addAll(wordsOf(environment.get(variable)));
		}

		tokens.addAll(wordsOf(backend.get("command")));
		tokens.addAll(wordsOf(backend.get("entrypoint")));

		for (String token : tokens) {
			boolean property = token.startsWith("-D");

			if (property || token.startsWith("--")) {
				int equals = token.indexOf('=');
				String key = equals < 0 ? token.substring(property ? 2 : 2) : token.substring(2, equals);

				(property ? properties : arguments).put(key, equals < 0 ? "" : token.substring(equals + 1));
			}
		}

		MutablePropertySources sources = new MutablePropertySources();

		sources.addLast(new MapPropertySource("arguments", arguments));
		sources.addLast(new MapPropertySource("system properties", properties));
		sources.addLast(new SystemEnvironmentPropertySource("environment", environment));
		sources.addLast(new MapPropertySource("shipped", Map.of("btl.portal.address", shipped)));

		return new org.springframework.core.env.PropertySourcesPropertyResolver(sources)
				.getProperty("btl.portal.address");
	}

	/**
	 * What a key Compose is given with no value stands for. Compose takes such a key from the environment of the
	 * host the stack is started on, which is not known here (review of PR 883, NIZAK 2): read as the empty text it
	 * was an address nobody could read, which the check of an unreadable host refuses, so the stack passed for the
	 * wrong reason while the address it really gets stayed unknown. For the two spellings of the address it is a
	 * marker that carries the dollar sign the caller already refuses; for every other key it stays empty.
	 */
	private static String whenCarriedFromTheHost(String key) {
		return key.equals("BTL_PORTAL_ADDRESS") || key.equals("btl.portal.address")
				? "$(carried from the environment of the host: " + key + ")"
				: "";
	}

	private static List<String> wordsOf(Object given) {
		List<String> words = new ArrayList<>();

		if (given instanceof List<?> list) {
			list.forEach(one -> words.add(String.valueOf(one)));
		}
		else if (given != null) {
			java.util.regex.Matcher word = java.util.regex.Pattern.compile("\"([^\"]*)\"|'([^']*)'|\\S+")
					.matcher(String.valueOf(given));

			while (word.find()) {
				words.add(word.group().replaceAll("^[\"']|[\"']$", ""));
			}
		}

		return words;
	}

	/** A backend given its address in every way Spring would take it, and the way that wins is the one resolved. */
	@Test
	void theAddressIsTheOneSpringWouldResolveFromAnySourceAStackCanGive() {
		String shipped = PRODUCTION;

		assertThat(theAddressSpringResolves(Map.of(), shipped)).isEqualTo(PRODUCTION);
		assertThat(theAddressSpringResolves(Map.of("environment", Map.of("BTL_PORTAL_ADDRESS", QA)), shipped)).isEqualTo(QA);
		assertThat(theAddressSpringResolves(Map.of("environment", List.of("BTL_PORTAL_ADDRESS=" + QA)), shipped)).isEqualTo(QA);
		assertThat(theAddressSpringResolves(Map.of("environment", Map.of("BTL_PORTAL_ADDRESS", QA,
				"JAVA_TOOL_OPTIONS", "-Xss512k -Dbtl.portal.address=" + ELSEWHERE)), shipped)).as("-D above the environment")
				.isEqualTo(ELSEWHERE);
		assertThat(theAddressSpringResolves(Map.of("environment", Map.of("BTL_PORTAL_ADDRESS", QA,
				"btl.portal.address", ELSEWHERE)), shipped)).as("a key spelled as the property").isEqualTo(ELSEWHERE);
		/* A KEY WITH NO VALUE is carried from the host's environment, which is not known: the answer is marked so the caller refuses
		   it for that reason, in the map form and in the list form, and a bare key of anything else changes nothing. */
		assertThat(theAddressSpringResolves(Map.of("environment", Collections.singletonMap("BTL_PORTAL_ADDRESS", null)), shipped))
				.as("a bare key in the map form").contains("$");
		assertThat(theAddressSpringResolves(Map.of("environment", List.of("BTL_PORTAL_ADDRESS")), shipped))
				.as("a bare key in the list form").contains("$");
		assertThat(theAddressSpringResolves(Map.of("environment", Collections.singletonMap("btl.portal.address", null)), shipped))
				.as("a bare key spelled as the property").contains("$");
		assertThat(theAddressSpringResolves(Map.of("environment", Collections.singletonMap("SPRING_PROFILES_ACTIVE", null)), shipped))
				.as("a bare key that is not the address").isEqualTo(PRODUCTION);
		assertThat(theAddressSpringResolves(Map.of("command", List.of("java", "-jar", "app.jar",
				"--btl.portal.address=" + ELSEWHERE), "environment", Map.of("JAVA_TOOL_OPTIONS",
				"-Dbtl.portal.address=" + QA)), shipped)).as("an argument above a system property").isEqualTo(ELSEWHERE);
	}

	private static String theAddressTheBackendShips() throws Exception {
		Properties shipped = new Properties();

		try (Reader file = Files.newBufferedReader(
				Path.of("src", "main", "resources", "application.properties"), StandardCharsets.UTF_8)) {
			shipped.load(file);
		}

		return shipped.getProperty("btl.portal.address");
	}

	private static List<Path> everyStackThisRepoDeploys() throws Exception {
		List<Path> stacks = new ArrayList<>();

		try (Stream<Path> inside = Files.list(Path.of("..", "deploy"))) {
			inside.filter(one -> one.getFileName().toString().startsWith("compose."))
					.filter(one -> one.getFileName().toString().endsWith(".yml")
							|| one.getFileName().toString().endsWith(".yaml"))
					.sorted()
					.forEach(stacks::add);
		}

		return stacks;
	}
}
