package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.mail.Postman;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

import javax.sql.DataSource;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doNothing;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A CORRECTION OF A MEMBER'S DATA AND HIS ACTIVATION FROM THE BALANCE AT ONE INSTANT ARE ONE AFTER THE OTHER,
 * AND NEITHER IS THROWN OUT AS A DEADLOCK (review of PR 918).
 *
 * <p>His activation from the balance holds his row first ({@code MyMembershipWriteApi.lockHim}) and then writes
 * a line of his book naming his own account as the one who recorded it ({@code BalanceBook.spentOnAMembership}),
 * and that foreign key takes {@code FOR KEY SHARE} on his account. A correction holds his account first and his
 * row second ({@link ACorrectionOfHisAddressAsHeIsDeletedTest}); held {@code for update}, the account stopped
 * that {@code FOR KEY SHARE}, so each waited for what the other held. The activation is played here by a
 * transaction of the case that takes his row and then writes the line, with the correction stopped between; it
 * rolls back, so nothing of the line is left.
 *
 * <p>Two cases, because they are two different holds: a correction that names no address, and one that moves
 * the address, which also writes the account below.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is
 * taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ACorrectionOfHisDataAsHisBalancePaysHisFeeTest {

	private static final String HIS = "ispravka-aktivacija-clan@primer.rs";

	private static final String HIS_NEW = "ispravka-aktivacija-nova@primer.rs";

	private static final String THE_MODERATOR = "ispravka-aktivacija-moderator@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private Postman postman;

	private long him;

	private long hisAccount;

	private String moderatorsSession;

	@BeforeEach
	void aMemberWhoseAddressIsNotConfirmedAndAModeratorOverTheMembers() {
		doNothing().when(postman).send(any(Said.class), anyString());

		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values ('009918', 'Probni',"
						+ " 'Aktivirani', 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
						+ " '0d1a00000000e918', '', false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		hisAccount = db.sql("insert into account (first_name, last_name, email, role_id, competitor_id,"
						+ " password_hash, email_confirmed_at, created_at) values ('Probni', 'Aktivirani', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " null, now()) returning id")
				.params(HIS, him).query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
						+ " ('Mira', 'Ispravljac', ?, (select id from role where code = 'moderator'), now())")
				.param(THE_MODERATOR).update();
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), ?)")
				.params(THE_MODERATOR, CompetitorApi.OVER_THE_MEMBERS).update();

		moderatorsSession = ASessionOfACase.openFor(db, THE_MODERATOR, clock.instant()).secret();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		for (String table : List.of("email_verification_token", "password_reset_token", "account_session",
				"account_admin_right")) {
			db.sql("delete from " + table + " where account_id in (select id from account where email in (?, ?, ?))")
					.params(HIS, HIS_NEW, THE_MODERATOR).update();
		}

		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from account where email in (?, ?, ?)").params(HIS, HIS_NEW, THE_MODERATOR).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private int corrected(String body) throws Exception {
		return http.perform(put("/api/members/009918/data").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(body)
						.cookie(new Cookie(SessionCookie.NAME, moderatorsSession)))
				.andReturn().getResponse().getStatus();
	}

	/**
	 * The activation takes his row, the correction stops behind it, and the activation then writes the line of
	 * his book that names his account. Hands back what became of the line ("written", or the reason it was thrown
	 * out) and what became of the correction ("status N", or the reason it was thrown out).
	 */
	private List<String> anActivationAndACorrection(String body) throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();
		String line;

		try {
			try (AHeldTransaction activating = new AHeldTransaction(pool)) {
				activating.db().sql("select id from competitor where id = ? for update").param(him)
						.query(Long.class).single();

				pressed.add(pressing.submit(() -> corrected(body)));
				activating.untilBehind(1, pressed);

				try {
					activating.db().sql("insert into balance_entry (competitor_id, amount, currency, reason, season,"
									+ " occurred_at, recorded_by, recorded_by_name) values (?, -35, 'EUR', 'membership',"
									+ " 2027, now(), ?, 'Probni Aktivirani')")
							.params(him, hisAccount).update();
					line = "written";
				} catch (DataAccessException thrownOut) {
					line = thrownOut.getMostSpecificCause().getMessage();
				}
			}

			String correction;

			try {
				correction = "status " + pressed.getFirst().get(30, TimeUnit.SECONDS);
			} catch (ExecutionException thrownOut) {
				Throwable cause = thrownOut;

				while (cause.getCause() != null) {
					cause = cause.getCause();
				}

				correction = "threw " + cause.getMessage();
			}

			return List.of(line, correction);
		} finally {
			pressing.shutdownNow();
		}
	}

	@Test
	void aCorrectionThatNamesNoAddressWaitsForTheActivationAndBothAreWritten() throws Exception {
		List<String> outcome = anActivationAndACorrection("{\"address\": \"Ulica 2\"}");

		assertThat(outcome).as("the line of his book, then the correction").containsExactly("written", "status 200");
		assertThat(db.sql("select address from competitor where id = ?").param(him).query(String.class).single())
				.isEqualTo("Ulica 2");
	}

	@Test
	void aCorrectionThatMovesTheAddressWaitsForTheActivationAndBothAreWritten() throws Exception {
		List<String> outcome = anActivationAndACorrection("{\"email\": \"" + HIS_NEW + "\"}");

		assertThat(outcome).as("the line of his book, then the correction").containsExactly("written", "status 200");
		assertThat(db.sql("select email from account where id = ?").param(hisAccount).query(String.class).single())
				.isEqualTo(HIS_NEW);
	}
}
