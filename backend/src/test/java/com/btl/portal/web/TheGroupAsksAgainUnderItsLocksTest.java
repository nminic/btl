package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.pricing.Currency;
import com.btl.portal.domain.pricing.MembershipPrice;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * „POTVRDI SVE POUZDANE (N)” ASKS AGAIN UNDER ITS LOCKS WHETHER A LINE IS STILL RELIABLE, which one thread cannot
 * show: the plan of the screen, „Stavka proknjižena pojedinačno dok je prozor otvoren ne ulazi više u grupnu
 * potvrdu”, and „Uvoz izvoda razlikuje „pouzdano prepoznat uplatilac” od „sme u grupno knjiženje”” (owner,
 * 19.12.2026). The precedent is {@link ARegistrationIsDeletedAsSomethingIsWrittenForHimTest}.
 *
 * <p>The group reads the line once to learn whose row to take, and that read is reliable. This case holds his row,
 * lets the group stop behind it, and while it waits settles the line (set aside) or makes it a question for a person
 * (an exemption of the season, so he holds it): the group must read the line again once it has the row, and book
 * nothing. Removing the second read books him in both.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything is taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TheGroupAsksAgainUnderItsLocksTest {

	private static final String THE_ADMINISTRATION = "uprava-grupa-istovremeno@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private TransactionTemplate holding;

	@Autowired
	private Clock clock;

	@Autowired
	private PriceRows priceRows;

	private long him;

	private long line;

	private int season;

	private SecretToken theAdministration;

	@BeforeEach
	void aMemberAReliableLineOfHisAndTheAdministration() {
		season = SeasonClock.seasonBeingPaidFor(ZonedDateTime.now(clock));
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values ('098127', 'Grupni', 'Pouzdan', 'M', date '1990-05-15',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, '0d1a00000000e127', '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " now()) returning id")
				.query(Long.class).single();

		BigDecimal expected = MembershipPrice.on(priceRows.all(), LocalDate.ofInstant(clock.instant(),
				SeasonClock.ZONE), 1990, season, Currency.RSD).expected();

		db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name) values"
				+ " ('105-0000000003284-71', 9127, date '2026-12-01', now(), 'Probni')").update();
		line = db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount, purpose,"
						+ " reference, season) values ((select id from bank_statement where number = 9127), 1, 'G9127',"
						+ " 'GRUPNI POUZDAN', ?, 'Clanarina', ?, ?) returning id")
				.params(expected, season + "098127", season).query(Long.class).single();

		db.sql("insert into account (first_name, last_name, email, role_id, password_hash, email_confirmed_at,"
						+ " created_at) values ('Uprava', 'Grupa', ?, (select id from role where code = 'moderator'),"
						+ " '{bcrypt}$2a$10$abcdefghijklmnopqrstuv', now(), now())")
				.param(THE_ADMINISTRATION).update();
		db.sql("insert into account_admin_right (account_id, right_code)"
				+ " values ((select id from account where email = ?), 'queue:payments')").param(THE_ADMINISTRATION).update();

		theAdministration = SecretToken.fresh();
		db.sql("insert into account_session (account_id, token_hash) values ((select id from account where email = ?), ?)")
				.params(THE_ADMINISTRATION, theAdministration.hash()).update();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from membership where competitor_id = ?").param(him).update();
		db.sql("delete from payment where competitor_id = ?").param(him).update();
		db.sql("delete from bank_statement where number = 9127").update();
		db.sql("delete from account where email = ?").param(THE_ADMINISTRATION).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	@Test
	void aLineSetAsideWhileTheGroupWaitsIsSettledAndNotBooked() throws Exception {
		assertThat(outcomeWhile("update bank_statement_line set set_aside_at = now(), set_aside_by_name = 'Probni'"
				+ " where id = " + line)).contains("\"outcome\":\"settled\"");
		assertThat(paymentsOfHim()).isZero();
	}

	@Test
	void aLineWhoseManIsFreedOfTheFeeWhileTheGroupWaitsIsNotReliableAndNotBooked() throws Exception {
		assertThat(outcomeWhile("insert into membership (competitor_id, season, basis, decided_by_name, decided_at)"
				+ " values (" + him + ", " + season + ", 'feeExempt', 'Probni', now())"))
				.contains("\"outcome\":\"notReliable\"");
		assertThat(paymentsOfHim()).isZero();
	}

	/** The group pressed while his row is held, and the act done in that same transaction before it lets go. */
	private String outcomeWhile(String act) throws Exception {
		ExecutorService pool = Executors.newSingleThreadExecutor();
		List<Future<MockHttpServletResponse>> pressed = new ArrayList<>();

		try {
			holding.execute(heldOpen -> {
				db.sql("select id from competitor where id = ? for update").param(him).query(Long.class).single();

				pressed.add(pool.submit(() -> http.perform(post("/api/statements/lines/confirm-reliable").with(csrf())
								.cookie(new Cookie(SessionCookie.NAME, theAdministration.secret()))
								.contentType(MediaType.APPLICATION_JSON).content("{\"lines\": [" + line + "]}"))
						.andReturn().getResponse()));

				untilBehind(pressed);
				db.sql(act).update();

				return null;
			});

			MockHttpServletResponse answer = pressed.get(0).get(30, TimeUnit.SECONDS);

			assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(200);

			return answer.getContentAsString(StandardCharsets.UTF_8);
		}
		finally {
			pool.shutdownNow();
		}
	}

	private long paymentsOfHim() {
		return db.sql("select count(*) from payment where competitor_id = ?").param(him).query(Long.class).single();
	}

	private void untilBehind(List<Future<MockHttpServletResponse>> pressed) {
		try {
			long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);

			while (BlockedBehindThisHold.count(db) < 1 && System.nanoTime() < deadline
					&& pressed.stream().noneMatch(Future::isDone)) {
				Thread.sleep(20);
			}
		}
		catch (InterruptedException stopped) {
			Thread.currentThread().interrupt();
		}

		assertThat(BlockedBehindThisHold.count(db)).as("the group stopped behind the hold on his row").isGreaterThanOrEqualTo(1);
	}
}
