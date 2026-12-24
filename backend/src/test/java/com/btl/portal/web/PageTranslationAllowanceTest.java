package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT THE PROPOSALS OF ENGLISH MAY TAKE OF THE MONTH, all of the portal's together: at its last character, at the moment
 * a row stops being counted, and in two requests of one instant.
 *
 * <p>Two people ask here, because the limit is over both, and what the first one took is never what the second asks for.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class PageTranslationAllowanceTest {

	private static final Instant NOW = Instant.parse("2027-03-20T12:00:00Z");

	@Autowired
	private JdbcClient db;

	@Autowired
	private TransactionTemplate inOneTransaction;

	private PageTranslationAllowance allowance;

	private long first;

	private long second;

	@BeforeEach
	void twoWhoAsk() {
		allowance = new PageTranslationAllowance(db, Clock.fixed(NOW, ZoneOffset.UTC));
		first = account("prvi-predlog@primer.rs");
		second = account("drugi-predlog@primer.rs");
	}

	@AfterEach
	void nothingOfItStays() {
		db.sql("delete from page_translation_request").update();
		db.sql("delete from account where id in (?, ?)").params(first, second).update();
	}

	private long account(String email) {
		return db.sql("insert into account (first_name, last_name, email, role_id) values ('Ime', 'Prezime', ?,"
				+ " (select id from role where code = 'moderator')) returning id").param(email).query(Long.class).single();
	}

	private void askedAt(Instant when) {
		db.sql("update page_translation_request set asked_at = ?").param(Timestamp.from(when)).update();
	}

	private List<String> kept() {
		return db.sql("select case account_id when ? then 'first' else 'second' end || ' ' || characters || ' '"
						+ " || to_char(asked_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') from page_translation_request order by id")
				.param(first).query(String.class).list();
	}

	@Test
	void theLastCharacterIsLetInAndTheOneAfterItIsNot() {
		assertThat(allowance.taken(first, 150_000)).isPresent();
		assertThat(allowance.taken(second, 50_001)).isEmpty();
		assertThat(allowance.taken(second, 50_000)).isPresent();
		assertThat(allowance.taken(first, 1)).isEmpty();
		assertThat(kept()).containsExactly("first 150000 2027-03-20 12:00", "second 50000 2027-03-20 12:00");
	}

	@Test
	void whatIsGivenBackIsThereAgainAndTheRestStaysTaken() {
		allowance.taken(first, 90_000);
		long back = allowance.taken(second, 100_000).orElseThrow();

		allowance.givenBack(back);

		assertThat(kept()).containsExactly("first 90000 2027-03-20 12:00");
		assertThat(allowance.taken(second, 110_001)).isEmpty();
		assertThat(allowance.taken(second, 110_000)).isPresent();
	}

	/** Thirty days to the instant; the count is right before the pass has run, and the pass leaves what still counts. */
	@Test
	void aRequestIsCountedForThirtyDaysAndThenForgotten() throws Exception {
		allowance.taken(first, 200_000);

		askedAt(NOW.minus(Duration.ofDays(30)).plusSeconds(1));
		assertThat(allowance.taken(second, 1)).isEmpty();
		allowance.forgetWhatIsNoLongerCounted();
		assertThat(kept()).hasSize(1);

		askedAt(NOW.minus(Duration.ofDays(30)));
		assertThat(allowance.taken(second, 7)).isPresent();
		assertThat(kept()).hasSize(2);
		allowance.forgetWhatIsNoLongerCounted();
		assertThat(kept()).containsExactly("second 7 2027-03-20 12:00");

		Scheduled pass = PageTranslationAllowance.class.getDeclaredMethod("forgetWhatIsNoLongerCounted").getAnnotation(Scheduled.class);
		assertThat(Duration.of(pass.fixedDelay(), pass.timeUnit().toChronoUnit())).isEqualTo(Duration.ofHours(1));
	}

	/**
	 * TWO IN ONE INSTANT, FORCED: the table lets nobody write and everybody read until both have come. Whoever read the sum
	 * before he wrote would have read it without the other by then, and both would go in.
	 */
	@Test
	void twoRequestsOfOneInstantDoNotPassTheLimitTogether() throws Exception {
		try (ExecutorService both = Executors.newFixedThreadPool(2)) {
			List<Future<Optional<Long>>> asked = inOneTransaction.execute(holding -> {
				db.sql("lock table page_translation_request in share row exclusive mode").update();
				assertThat(BlockedBehindThisHold.count(db)).isZero();

				List<Future<Optional<Long>>> submitted = List.of(both.submit(() -> allowance.taken(first, 120_000)),
						both.submit(() -> allowance.taken(second, 90_000)));

				try {
					BlockedBehindThisHold.untilBothArrive(db, submitted);
				} catch (InterruptedException stopped) {
					throw new IllegalStateException(stopped);
				}

				return submitted;
			});

			long in = 0;

			for (Future<Optional<Long>> one : asked) {
				in += one.get(10, TimeUnit.SECONDS).isPresent() ? 1 : 0;
			}

			assertThat(in).isLessThan(2);
			assertThat(kept()).hasSize((int) in);
			assertThat(allowance.taken(second, 80_000)).isPresent();
		}
	}
}
