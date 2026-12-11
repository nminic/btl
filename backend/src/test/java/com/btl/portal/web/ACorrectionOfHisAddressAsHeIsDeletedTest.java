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
 * A CORRECTION OF A MEMBER'S ADDRESS AND A DELETION OF HIM AT ONE INSTANT ARE ONE AFTER THE OTHER, AND NEITHER IS
 * THROWN OUT AS A DEADLOCK (review of PR 916, a finding that stood before it: „Mogući zastoj”).
 *
 * <p>Every deletion of a member holds his account first and his row second ({@link MeLeavingApi},
 * {@link ARegistrationIsDeletedApi}, {@code CompetitorWriteApi.delete}). A correction that moves the address
 * of an account not yet confirmed writes both, and held his row first and his account second, so a deletion
 * that had his account and a correction that had his row each waited for the other, and PostgreSQL threw one
 * of the two out. The deletion is played here by a transaction of the case that takes the two holds every
 * deletion takes, in their order, with the correction stopped between; it rolls back, so the correction has
 * something to correct once it is let through.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is
 * taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ACorrectionOfHisAddressAsHeIsDeletedTest {

	private static final String HIS = "ispravka-brisanje-clan@primer.rs";

	private static final String HIS_NEW = "ispravka-brisanje-nova@primer.rs";

	private static final String THE_MODERATOR = "ispravka-brisanje-moderator@primer.rs";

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
	void aMemberWhoseAddressIsNotConfirmedAndAModeratorOverTheMembers() {
		doNothing().when(postman).send(any(Said.class), anyString());

		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values ('009916', 'Probni',"
						+ " 'Ispravljeni', 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
						+ " '0d1a00000000e916', '', false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Ispravljeni', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " null, now())")
				.params(HIS, him).update();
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

	private int corrected() throws Exception {
		return http.perform(put("/api/members/009916/data").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content("{\"email\": \"" + HIS_NEW + "\"}")
						.cookie(new Cookie(SessionCookie.NAME, moderatorsSession)))
				.andReturn().getResponse().getStatus();
	}

	@Test
	void aDeletionHoldingHisAccountTakesHisRowAndTheCorrectionWaitsForIt() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();
		String hisRow;

		try {
			try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
				deleting.db().sql("select id from account where competitor_id = ? for update").param(him)
						.query(Long.class).single();

				pressed.add(pressing.submit(this::corrected));
				deleting.untilBehind(1, pressed);

				try {
					deleting.db().sql("select id from competitor where id = ? for update").param(him)
							.query(Long.class).single();
					hisRow = "held";
				} catch (DataAccessException thrownOut) {
					hisRow = thrownOut.getMostSpecificCause().getMessage();
				}
			}

			assertThat(hisRow).as("the deletion could not take his row").isEqualTo("held");
			assertThat(pressed.getFirst().get(30, TimeUnit.SECONDS)).as("the correction").isEqualTo(200);
			assertThat(db.sql("select email from account where competitor_id = ?").param(him)
					.query(String.class).single()).isEqualTo(HIS_NEW);
		} finally {
			pressing.shutdownNow();
		}
	}

	/**
	 * A DELETION THAT IS CONFIRMED WHILE THE CORRECTION WAITS FOR IT LEAVES THE CORRECTION A MEMBER WHO IS GONE, and
	 * that is answered 404 as a number nobody has is (ADL A8), not 500 from a {@code .single()} over no row (review
	 * of PR 916, a finding that stood before it). The deletion is played as every deletion plays it, his account
	 * first and his row second, and this time it removes both and commits.
	 */
	@Test
	void aDeletionThatIsConfirmedLeavesTheCorrectionAMemberWhoIsGoneAndItIsAnswered404() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();

		try {
			try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
				deleting.db().sql("select id from account where competitor_id = ? for update").param(him)
						.query(Long.class).single();

				pressed.add(pressing.submit(this::corrected));
				deleting.untilBehind(1, pressed);

				deleting.db().sql("select id from competitor where id = ? for update").param(him)
						.query(Long.class).single();
				deleting.db().sql("delete from account where competitor_id = ?").param(him).update();
				deleting.db().sql("delete from competitor where id = ?").param(him).update();
				deleting.commit();
			}

			assertThat(pressed.getFirst().get(30, TimeUnit.SECONDS)).as("the correction of a member who is gone")
					.isEqualTo(404);
			assertThat(db.sql("select count(*) from competitor where id = ?").param(him).query(Long.class).single())
					.as("he stays deleted").isZero();
			assertThat(db.sql("select count(*) from account where email in (?, ?)").params(HIS, HIS_NEW)
					.query(Long.class).single()).as("and no account of his is left").isZero();
		} finally {
			pressing.shutdownNow();
		}
	}
}
