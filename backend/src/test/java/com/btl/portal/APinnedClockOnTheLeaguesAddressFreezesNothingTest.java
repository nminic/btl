package com.btl.portal;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.scheduling.concurrent.ThreadPoolTaskScheduler;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

/**
 * THE SERVER REFUSED FOR A PINNED CLOCK ON PRODUCTION'S ADDRESS HAS FROZEN NOTHING, measured on the
 * database and not read off the code.
 *
 * <p>Owner, 06.12.2026, ADL „Server odbija da se pokrene sa pomerenim satom kad je adresa portala
 * produkcijska ili QA": the danger named there is that a pinned clock „u sekundi pokretanja zamrznuo
 * sezonu". {@code ASeasonFreezes} runs with {@code initialDelay = 0}, the moment the scheduler starts, so
 * a refusal that came after the scheduler had started would be a refusal after the harm. This class boots
 * the whole server, twice, on a database of its own, with the clock pinned past the freezing of 2027:
 * <ol>
 *   <li>on the address {@code application.properties} ships, which is production's, it does not start,
 *       for the reason the refusal gives, and {@code season_frozen} is empty;</li>
 *   <li>then on an address off the league's domain, the same server on the same database starts, and
 *       2027 is frozen. That is what tells the first half apart from a set-up that could not have frozen
 *       anything at all.</li>
 * </ol>
 * The database is not the one the Spring tests share, so the season this class freezes is frozen nowhere
 * else.
 */
class APinnedClockOnTheLeaguesAddressFreezesNothingTest {

	/** Past 16:00 on 1 January 2028 in Belgrade, so the run at start freezes 2027. */
	private static final String PAST_THE_FREEZE = "2028-01-02T12:00:00+01:00";

	private static final PostgreSQLContainer DATABASE = new PostgreSQLContainer(DockerImageName.parse("postgres:18"));

	@BeforeAll
	static void start() {
		DATABASE.start();
	}

	@AfterAll
	static void stop() {
		DATABASE.stop();
	}

	/**
	 * The whole server, its settings handed in as arguments of the command line, which stand above
	 * {@code application.properties}: given as default properties they would stand below it, and its
	 * empty {@code btl.clock.pinned} would win (measured: the server then started on the machine's clock).
	 */
	private static ConfigurableApplicationContext theServer(String... settings) {
		List<String> all = new ArrayList<>(List.of(
				"--spring.datasource.url=" + DATABASE.getJdbcUrl(),
				"--spring.datasource.username=" + DATABASE.getUsername(),
				"--spring.datasource.password=" + DATABASE.getPassword(),
				"--server.port=0",
				"--btl.clock.pinned=" + PAST_THE_FREEZE));

		all.addAll(List.of(settings));

		return new SpringApplicationBuilder(BackendApplication.class).run(all.toArray(String[]::new));
	}

	private static long frozenSeasons() {
		DriverManagerDataSource data = new DriverManagerDataSource(DATABASE.getJdbcUrl(), DATABASE.getUsername(),
				DATABASE.getPassword());

		return new JdbcTemplate(data).queryForObject(
				"select count(*) from pg_tables where tablename = 'season_frozen'", Long.class) == 0
				? 0
				: new JdbcTemplate(data).queryForObject("select count(*) from season_frozen", Long.class);
	}

	@Test
	void refusedOnProductionsAddressItFreezesNothingAndElsewhereTheSameServerFreezes() throws Exception {
		Throwable refused = catchThrowable(() -> theServer());

		assertThat(refused).as("the server started with a pinned clock on production's address").isNotNull();
		/* The most specific cause and not AssertJ's root cause, which fails on a refusal thrown with no
		   cause of its own: measured, that failed for the shape of the exception while a season had in fact
		   been frozen, so the case below never asked. */
		assertThat(NestedExceptionUtils.getMostSpecificCause(refused))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("btl.clock.pinned")
				.hasMessageContaining("https://balkanskatrkackaliga.net");

		assertThat(frozenSeasons())
				.as("the server refused on production's address had frozen a season first, so the refusal came"
						+ " after the run at start")
				.isZero();

		try (ConfigurableApplicationContext elsewhere =
				theServer("--btl.portal.address=https://probni-portal.primer.rs")) {
			elsewhere.getBean(ThreadPoolTaskScheduler.class).submit(() -> {
			}).get(1, TimeUnit.MINUTES);

			assertThat(frozenSeasons())
					.as("the same server off the league's domain froze nothing either, so this set-up cannot"
							+ " tell a refusal that came in time from one that came too late")
					.isEqualTo(1);
		}
	}
}
