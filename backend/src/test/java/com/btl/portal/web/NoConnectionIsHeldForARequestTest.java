package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.statement.ASyntheticStatement;
import com.btl.portal.mail.Postman;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A CONNECTION TO THE DATABASE IS HELD FOR A TRANSACTION AND NOT FOR A REQUEST: {@code spring.jpa.open-in-view} is off,
 * and a letter goes once the transaction that caused it is over (reviews of PR 992, N3, and of PR 996).
 *
 * <p>The connections in use are counted in the pool at the moment something is done after a transaction: the relay is
 * handed a letter, or the member's ducats begin to be read. Every road an activation confirms an address by is counted,
 * since each opens a transaction of its own ({@link AnActivationConfirmsTheAddress#withItsLetters}).
 *
 * <p>Not {@code @Transactional}: a transaction of the case would be the connection it counts.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class NoConnectionIsHeldForARequestTest {

	/** 2028 on sale. */
	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final String MODERATOR = "veza-moderator@primer.rs";

	private static final String HIS_ADDRESS = "veza-clan@primer.rs";

	private static final String HIS_NUMBER = "094511";

	private static final int STATEMENT = 9451;

	private static final String BY_PAYMENT = "{\"competitorId\": %d, \"received\": 4200, \"useTheBalance\": false,"
			+ " \"method\": \"ips\"}";

	private static final String FREED = "{\"competitorId\": %d, \"ground\": \"feeExempt\"}";

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock theTwentySixthOfNovember() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}

	/** Every road an activation of a member whose address is unconfirmed comes by. */
	enum Road {

		A_PAYMENT, A_LINE_OF_A_STATEMENT, AN_EXEMPTION, AN_EXEMPTION_FROM_HIS_ROW, ANOTHER_BASIS, A_REACTIVATION
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private HikariDataSource pool;

	@Autowired
	private Clock clock;

	@MockitoSpyBean
	private Postman postman;

	@MockitoSpyBean
	private DucatsFollowTheResults ducats;

	private final List<Integer> inUse = new CopyOnWriteArrayList<>();

	private long him;

	private String cookie;

	@BeforeEach
	void aCashierOverTheMembersAndAMemberWithAnAddressNobodyConfirmed() {
		inUse.clear();
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Probni', 'Vezic', 'M', date '1990-05-15',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, '00ccddeeff094511', '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(HIS_NUMBER).query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash) values"
						+ " ('Probni', 'Vezic', ?, (select id from role where code = 'competitor'), ?,"
						+ " '{bcrypt}$2a$10$abcdefghijklmnopqrstuv')")
				.params(HIS_ADDRESS, him).update();
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
				+ " ('Blagajnik', 'Veza', ?, (select id from role where code = 'moderator'), now())").param(MODERATOR).update();

		for (String right : List.of("queue:payments", CompetitorApi.OVER_THE_MEMBERS)) {
			db.sql("insert into account_admin_right (account_id, right_code)"
					+ " values ((select id from account where email = ?), ?)").params(MODERATOR, right).update();
		}

		cookie = ASessionOfACase.openFor(db, MODERATOR, clock.instant()).secret();

		doAnswer(sending -> counted()).when(postman).send(any(Said.class), anyString());
		doAnswer(sending -> counted()).when(postman).sendWith(any(Said.class), anyString(), any(Postman.Slip.class));
	}

	private Object counted() {
		inUse.add(pool.getHikariPoolMXBean().getActiveConnections());

		return null;
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("update bank_statement_line set payment_id = null where statement_id in"
				+ " (select id from bank_statement where number = ?)").param(STATEMENT).update();
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from balance_entry where competitor_id = ?").param(him).update();
		db.sql("delete from membership_change where competitor_id = ?").param(him).update();
		db.sql("delete from membership where competitor_id = ?").param(him).update();
		db.sql("delete from payment where competitor_id = ?").param(him).update();
		db.sql("delete from bank_statement_line where statement_id in (select id from bank_statement where number = ?)")
				.param(STATEMENT).update();
		db.sql("delete from bank_statement where number = ?").param(STATEMENT).update();

		for (String table : List.of("account_session", "account_admin_right", "password_reset_token")) {
			db.sql("delete from " + table + " where account_id in (select id from account where email in (?, ?))")
					.params(MODERATOR, HIS_ADDRESS).update();
		}

		db.sql("delete from account where email in (?, ?)").params(MODERATOR, HIS_ADDRESS).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private void answers(int status, MockHttpServletRequestBuilder asked, String body) throws Exception {
		MockHttpServletResponse answer = http.perform(asked.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
				.contentType(MediaType.APPLICATION_JSON).content(body.contains("%d") ? body.formatted(him) : body))
				.andReturn().getResponse();

		assertThat(answer.getStatus()).as(answer.getContentAsString()).isEqualTo(status);
	}

	/** Activated and then cancelled, with an address that is unconfirmed again, so the next activation confirms it. */
	private void unconfirmedAgain() {
		db.sql("update account set email_confirmed_at = null where email = ?").param(HIS_ADDRESS).update();
		inUse.clear();
	}

	private void activated(Road road) throws Exception {
		String hisSeason = "/api/members/" + HIS_NUMBER + "/membership";

		switch (road) {
			case A_PAYMENT -> answers(201, post("/api/payments"), BY_PAYMENT);
			case A_LINE_OF_A_STATEMENT -> {
				byte[] bytes = ASyntheticStatement.number(STATEMENT).dated("16.11.2027")
						.credit("PROBNI VEZIC, ULICA 1, BEOGRAD", "4200.00", "2028" + HIS_NUMBER,
								"59000000000945100 (19000000000945100-1)").bytes();
				MockHttpServletResponse taken = http.perform(multipart("/api/statements")
								.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes))
								.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))).andReturn().getResponse();

				assertThat(taken.getStatus()).as(taken.getContentAsString()).isEqualTo(200);
				answers(200, post("/api/statements/lines/confirm-reliable"), "{\"lines\": ["
						+ db.sql("select l.id from bank_statement_line l join bank_statement s on s.id = l.statement_id"
								+ " where s.number = ?").param(STATEMENT).query(Long.class).single() + "]}");
			}
			case AN_EXEMPTION -> answers(201, post("/api/memberships"), FREED);
			case AN_EXEMPTION_FROM_HIS_ROW -> answers(201, post(hisSeason), "{\"basis\": \"feeExempt\", \"season\": 2028}");
			case ANOTHER_BASIS -> {
				activated(Road.AN_EXEMPTION);
				unconfirmedAgain();
				answers(200, put(hisSeason),
						"{\"from\": \"feeExempt\", \"to\": \"payment\", \"received\": 4200, \"method\": \"ips\"}");
			}
			case A_REACTIVATION -> {
				activated(Road.A_PAYMENT);
				answers(200, delete(hisSeason), "{\"basis\": \"payment\", \"season\": 2028, \"reason\": \"withdrawal\"}");
				unconfirmedAgain();
				answers(201, post(hisSeason), "{\"basis\": \"payment\", \"season\": 2028}");
			}
		}
	}

	@ParameterizedTest
	@EnumSource(Road.class)
	void noneIsInUseWhileTheLetterOfAnActivationIsWithTheRelay(Road road) throws Exception {
		activated(road);

		assertThat(inUse).as("one letter, and the connections in use while it was with the relay").containsExactly(0);
	}

	/** A road whose letter always went after its transaction, and whose request kept the connection all the same. */
	@Test
	void noneIsInUseWhileALetterWrittenInATransactionThatIsOverIsWithTheRelay() throws Exception {
		answers(204, post("/api/password-reset/request"), "{\"email\": \"" + HIS_ADDRESS + "\"}");

		assertThat(inUse).containsExactly(0);
	}

	/** What is read after the transaction of a request takes one connection, and not a second beside the transaction's. */
	@Test
	void noneIsInUseWhenWhatFollowsTheTransactionBegins() throws Exception {
		activated(Road.AN_EXEMPTION);
		inUse.clear();
		doAnswer(following -> {
			counted();

			return following.callRealMethod();
		}).when(ducats).follow(anyLong());

		answers(200, delete("/api/members/" + HIS_NUMBER + "/membership"),
				"{\"basis\": \"feeExempt\", \"season\": 2028, \"reason\": \"withdrawal\"}");

		assertThat(inUse).containsExactly(0);
	}
}
