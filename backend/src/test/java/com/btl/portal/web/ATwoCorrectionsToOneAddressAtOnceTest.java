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
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;

import javax.sql.DataSource;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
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
 * TWO CORRECTIONS THAT GIVE ONE ADDRESS TO TWO ACCOUNTS AT ONE INSTANT ARE ONE ANSWER AND ONE REFUSAL, NEVER A 500 (review
 * of PR 916, a finding that stood before it).
 *
 * <p>The count of accounts that already carry the address reads only what is committed, so the correction that
 * comes second reads none, goes on to {@code update account set email} and waits there for the first, then meets
 * {@code account_email_unique} (V6) when the first commits. It is answered as the first question answers it,
 * {@code theAddressIsTaken}. The first correction is played by a transaction of the case that has written the
 * address on another account and not committed.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is
 * taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ATwoCorrectionsToOneAddressAtOnceTest {

	private static final String HIS = "ispravka-dve-clan@primer.rs";

	private static final String THE_OTHERS = "ispravka-dve-drugi@primer.rs";

	private static final String THE_ONE_BOTH_WANT = "ispravka-dve-ista@primer.rs";

	private static final String THE_MODERATOR = "ispravka-dve-moderator@primer.rs";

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

	private String moderatorsSession;

	@BeforeEach
	void aMemberWhoseAddressIsNotConfirmedAnotherAccountAndAModerator() {
		doNothing().when(postman).send(any(Said.class), anyString());

		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values ('009917', 'Probni',"
						+ " 'Dvaput', 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
						+ " '0d1a00000000e917', '', false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Dvaput', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " null, now())")
				.params(HIS, him).update();
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
						+ " ('Drugi', 'Nalog', ?, (select id from role where code = 'competitor'), null)")
				.param(THE_OTHERS).update();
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
			db.sql("delete from " + table + " where account_id in (select id from account where email in (?, ?, ?, ?))")
					.params(HIS, THE_OTHERS, THE_ONE_BOTH_WANT, THE_MODERATOR).update();
		}

		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from account where email in (?, ?, ?, ?)")
				.params(HIS, THE_OTHERS, THE_ONE_BOTH_WANT, THE_MODERATOR).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private String corrected() throws Exception {
		var answer = http.perform(put("/api/members/009917/data").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content("{\"email\": \"" + THE_ONE_BOTH_WANT + "\"}")
						.cookie(new Cookie(SessionCookie.NAME, moderatorsSession)))
				.andReturn().getResponse();

		return answer.getStatus() + " " + answer.getContentAsString();
	}

	@Test
	void theAddressAnotherCorrectionHoldsUncommittedIsRefusedAsTakenAndNotAnsweredWith500() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<String>> pressed = new ArrayList<>();

		try {
			try (AHeldTransaction first = new AHeldTransaction(pool)) {
				first.db().sql("update account set email = ? where email = ?").params(THE_ONE_BOTH_WANT, THE_OTHERS)
						.update();

				pressed.add(pressing.submit(this::corrected));
				first.untilBehind(1, pressed);
				first.commit();
			}

			assertThat(pressed.getFirst().get(30, TimeUnit.SECONDS)).as("the correction that came second")
					.isEqualTo("409 {\"reason\":\"" + MemberDataWriteApi.THE_ADDRESS_IS_TAKEN + "\"}");
			assertThat(db.sql("select email from account where competitor_id = ?").param(him)
					.query(String.class).single()).as("his address is as it stood").isEqualTo(HIS);
			assertThat(db.sql("select count(*) from account where lower(email) = lower(?)")
					.param(THE_ONE_BOTH_WANT).query(Long.class).single()).as("one account holds the address").isEqualTo(1);
		} finally {
			pressing.shutdownNow();
		}
	}
}
