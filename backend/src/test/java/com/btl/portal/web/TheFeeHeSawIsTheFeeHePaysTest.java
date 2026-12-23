package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE PRICE MOVES WHILE THE PRESS IS ALREADY INSIDE THE SERVER, and as the year turns.
 *
 * <p>Owner, 23.12.2026: „Pokaži nov iznos, traži potvrdu”. {@code MyMembershipWriteApiTest} holds what is compared;
 * this class holds WHEN. The amount he saw is compared with the invoice read under the hold of his row, and that one
 * read is also what is taken, so a price saved before it is refused and one saved after it changes nothing: either
 * way no figure he did not see leaves his book.
 *
 * <p><b>Not {@code @Transactional}</b>: a price saved by somebody else is a commit on another connection. The rows
 * are real and {@link #nothingIsLeftBehind} takes them out and puts the prices back.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TheFeeHeSawIsTheFeeHePaysTest {

	private static final String HIS_ACCOUNT = "video-iznos@primer.rs";

	private static final String HIS_NUMBER = "000981";

	private static final ZoneId BELGRADE = SeasonClock.ZONE;

	private static final Instant IN_THE_EARLY_PERIOD = LocalDateTime.of(2027, 11, 26, 10, 0).atZone(BELGRADE).toInstant();

	private static final Instant THE_LAST_SECOND_OF_THE_YEAR = LocalDateTime.of(2027, 12, 31, 23, 59, 59)
			.atZone(BELGRADE).toInstant();

	private static final Instant A_SECOND_INTO_THE_NEXT = LocalDateTime.of(2028, 1, 1, 0, 0, 1).atZone(BELGRADE)
			.toInstant();

	static final class AClockTheCaseMoves extends Clock {

		private volatile Instant now = IN_THE_EARLY_PERIOD;

		void moveTo(Instant when) {
			this.now = when;
		}

		@Override
		public Instant instant() {
			return now;
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		AClockTheCaseMoves aClockTheCaseMoves() {
			return new AClockTheCaseMoves();
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private AClockTheCaseMoves clock;

	private long him;

	private String cookie;

	private BigDecimal theEarlyPriceBefore;

	/** A member of Serbia who holds nothing of 2028 and has 9.000 dinars, which covers every price in this file. */
	@BeforeEach
	void aMemberWithNineThousand() {
		clock.moveTo(IN_THE_EARLY_PERIOD);
		theEarlyPriceBefore = db.sql("select rsd from price_row where key = 'early'").query(BigDecimal.class).single();

		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Video', 'Iznos', 'M', date '1990-05-15',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, '0011aabbccdd9e81', '', false, 'none', 'Otac', 'Ulica 1',"
						+ " 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(HIS_NUMBER).query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Video', 'Iznos', ?,"
				+ " (select id from role where code = 'competitor'), ?)").params(HIS_ACCOUNT, him).update();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
						+ " recorded_by_name) values (?, 9000, 'RSD', 'overpayment', 2027,"
						+ " timestamptz '2027-01-10 10:00:00+00', 'Blagajnik Probni')")
				.param(him).update();

		cookie = ASessionOfACase.openForAnyDay(db, HIS_ACCOUNT).secret();
	}

	@AfterEach
	void nothingIsLeftBehind() {
		theEarlyPeriodCosts(theEarlyPriceBefore);
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from membership where competitor_id = ?").param(him).update();
		db.sql("delete from balance_entry where competitor_id = ?").param(him).update();
		db.sql("delete from account_session where account_id = (select id from account where email = ?)")
				.param(HIS_ACCOUNT).update();
		db.sql("delete from account where email = ?").param(HIS_ACCOUNT).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private void theEarlyPeriodCosts(BigDecimal dinars) {
		db.sql("update price_row set rsd = ? where key = 'early'").param(dinars).update();
	}

	private Callable<MockHttpServletResponse> pressing(String amount) {
		return () -> http.perform(post("/api/me/membership").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON).content(TheFeeHeSaw.body(amount, "RSD"))).andReturn().getResponse();
	}

	private List<String> whatWasTaken() {
		return db.sql("select amount::text from balance_entry where competitor_id = ? and reason = 'membership'")
				.param(him).query(String.class).list();
	}

	private void refusedWith(MockHttpServletResponse answered, String now) throws Exception {
		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(409);
		assertThat(answered.getContentAsString())
				.startsWith("{\"reason\":\"theFeeHasMoved\",\"now\":{\"amount\":" + now + ",\"currency\":\"RSD\"");
		assertThat(whatWasTaken()).as("an amount he did not see left his book").isEmpty();
	}

	/** The press is stopped by {@code holding}, {@code meanwhile} is done, and the hold is let go. */
	private MockHttpServletResponse stoppedBy(String holding, Runnable meanwhile) throws Exception {
		ExecutorService threads = Executors.newSingleThreadExecutor();

		try (AHeldTransaction hold = new AHeldTransaction(pool)) {
			hold.db().sql(holding).update();
			assertThat(hold.behind()).as("nothing was sent yet").isZero();

			Future<MockHttpServletResponse> press = threads.submit(pressing("4200"));

			hold.untilBehind(1, List.of(press));
			assertThat(press.isDone()).as("the press was answered past the hold").isFalse();

			meanwhile.run();
			hold.commit();

			return press.get(30, TimeUnit.SECONDS);
		} finally {
			threads.shutdownNow();
		}
	}

	/**
	 * THE PRICE IS SAVED WHILE THE PRESS WAITS FOR HIS ROW. The invoice is read after the row is his, so it carries the
	 * new price and he is asked again. Read before the hold, it would carry the 4.200 he saw and the two would agree
	 * about a fee that is no longer the fee.
	 */
	@Test
	void aPriceSavedWhileThePressWaitsForHisRowIsRefused() throws Exception {
		refusedWith(stoppedBy("update competitor set bio = '' where id = " + him,
				() -> theEarlyPeriodCosts(new BigDecimal("8000"))), "8000.00");

		assertThat(pressing("8000").call().getStatus()).isEqualTo(201);
		assertThat(whatWasTaken()).containsExactly("-8000.00");
	}

	/**
	 * THE PRICE IS SAVED BETWEEN THE COMPARISON AND THE LINE OF THE BOOK. The press has compared and stops at its own
	 * insert; the price is 8.000 by the time it goes on; and what leaves his book is the 4.200 he saw, because the figure
	 * compared is the figure handed to the insert.
	 */
	@Test
	void aPriceSavedBetweenTheComparisonAndTheLineChangesNothingThatIsTaken() throws Exception {
		MockHttpServletResponse answered = stoppedBy("lock table balance_entry in share mode",
				() -> theEarlyPeriodCosts(new BigDecimal("8000")));

		assertThat(answered.getStatus()).as(answered.getContentAsString()).isEqualTo(201);
		assertThat(whatWasTaken()).containsExactly("-4200.00");
	}

	/**
	 * THE YEAR TURNED WITH THE PAGE OPEN: 4.800 on the last second of December and 6.000 from the first of January, for
	 * the same season.
	 */
	@Test
	void aPeriodThatEndedAtMidnightIsRefusedAndTheAmountOfTheNewOneIsTaken() throws Exception {
		clock.moveTo(A_SECOND_INTO_THE_NEXT);
		refusedWith(pressing("4800").call(), "6000.00");

		assertThat(pressing("6000").call().getStatus()).isEqualTo(201);
		assertThat(whatWasTaken()).containsExactly("-6000.00");
	}

	/** And a second earlier the amount he saw is the amount that stands. */
	@Test
	void theLastSecondOfTheOldPeriodTakesWhatHeSaw() throws Exception {
		clock.moveTo(THE_LAST_SECOND_OF_THE_YEAR);

		assertThat(pressing("4800").call().getStatus()).isEqualTo(201);
		assertThat(whatWasTaken()).containsExactly("-4800.00");
	}
}
