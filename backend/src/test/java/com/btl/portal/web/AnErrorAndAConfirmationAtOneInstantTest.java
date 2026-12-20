package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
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
 * „GREŠKA U EVIDENCIJI” OF ONE MEMBER AND THE CONFIRMATION OF THE SAME LINE FOR ANOTHER, AT ONE INSTANT (the probe of
 * the fourth round of review of PR 936, taken in as a case). Both are held behind the line of the statement, the lock
 * both triggers of V126 take, and let go together, in both orders and with the credit spent in part or whole. Whatever
 * the order, one surplus of the line stands at most, and nobody is answered 500.
 *
 * <p><b>NOT {@code @Transactional}</b>, the shape of {@code MemberMembershipTwiceAtOneInstantTest}: the two requests
 * must commit for each to see the other, so what they wrote is taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AnErrorAndAConfirmationAtOneInstantTest {

	private static final Instant AFTER_THE_FIFTEENTH = Instant.parse("2027-11-26T09:00:00Z");

	private static final String ADMIN = "rec936-superadmin@primer.rs";

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClock {
		@Bean
		@Primary
		Clock aClockAfterTheFifteenth() {
			return Clock.fixed(AFTER_THE_FIFTEENTH, ZoneOffset.UTC);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private TransactionTemplate holding;

	private String cookie;

	private long first;

	private long second;

	private long line;

	@BeforeEach
	void twoMembersInDinarsAndOneFreeLine() {
		db.sql("insert into account (first_name, last_name, email, role_id) values"
				+ " ('Rec', 'Admin', ?, (select id from role where code = 'superadmin'))").param(ADMIN).update();
		SecretToken session = ASessionOfACase.openForAnyDay(db, ADMIN);
		cookie = session.secret();

		first = aMember("000981", "0011aabbccdd9f81");
		second = aMember("000982", "0011aabbccdd9f82");

		long statement = db.sql("insert into bank_statement (account, number, dated, loaded_at, loaded_by_name)"
				+ " values ('160-0000000000000-00', 98100, date '2027-11-20', timestamptz '2027-11-20 10:00:00+00',"
				+ " 'Blagajnik Probni') returning id").query(Long.class).single();
		line = db.sql("insert into bank_statement_line (statement_id, position, order_number, payer, amount,"
				+ " purpose, season, payment_id) values (?, 1, 'NALOG-REC', 'Probni Clan', 6000.00,"
				+ " 'clanarina', 2028, null) returning id").param(statement).query(Long.class).single();
	}

	private long aMember(String number, String code) {
		return db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
				+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
				+ " shirt_size, health_statement_at) values (?, 'Probni', 'Rec', 'M', date '1990-05-15',"
				+ " (select id from place where country_id = (select id from country where code = 'RS')"
				+ " order by rank limit 1), 2027, ?, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
				+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.params(number, code).query(Long.class).single();
	}

	@org.junit.jupiter.api.AfterEach
	void whatTheCaseWroteGoes() {
		for (long one : new long[] {first, second}) {
			db.sql("delete from membership where competitor_id = ?").param(one).update();
			db.sql("delete from balance_entry where competitor_id = ?").param(one).update();
		}
		db.sql("update bank_statement_line set payment_id = null where id = ?").param(line).update();
		for (long one : new long[] {first, second}) {
			db.sql("delete from payment where competitor_id = ?").param(one).update();
			db.sql("delete from membership_change where competitor_id = ?").param(one).update();
			db.sql("delete from message where to_id = ?").param(one).update();
			db.sql("delete from ducat_award where competitor_id = ?").param(one).update();
		}
		db.sql("delete from bank_statement_line where id = ?").param(line).update();
		db.sql("delete from bank_statement where number = 98100").update();
		for (long one : new long[] {first, second}) {
			db.sql("delete from competitor where id = ?").param(one).update();
		}
		db.sql("delete from account_session where account_id = (select id from account where email = ?)").param(ADMIN)
				.update();
		db.sql("delete from account where email = ?").param(ADMIN).update();
	}

	/**
	 * The error first: it frees the line and the confirmation for the other member then gets its surplus (one standing).
	 * The confirmation first: it meets the line still bound to the first member's payment and is answered 409, and the
	 * error then frees that member's surplus (none standing).
	 */
	@org.junit.jupiter.params.ParameterizedTest
	@org.junit.jupiter.params.provider.CsvSource({"errorFirst, part, 200, 201, 1", "errorFirst, whole, 200, 201, 1",
			"confirmFirst, part, 200, 409, 0", "confirmFirst, whole, 200, 409, 0"})
	void anErrorAndAConfirmationForAnotherMemberAtOneInstant(String order, String spent, int errorAnswer,
			int confirmationAnswer, long standingAfter) throws Exception {
		MockHttpServletResponse booked = confirmed(first);
		assertThat(booked.getStatus()).isEqualTo(201);
		java.math.BigDecimal surplus = db.sql("select sum(amount) from balance_entry where competitor_id = ?")
				.param(first).query(java.math.BigDecimal.class).single();
		java.math.BigDecimal spend = "whole".equals(spent) ? surplus : new java.math.BigDecimal("500");
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, season, occurred_at,"
				+ " recorded_by_name) values (?, ?, 'RSD', 'membership', 2027, timestamptz '2027-01-10 10:00:00+00',"
				+ " 'Rec')").params(first, spend.negate()).update();

		ExecutorService pool = Executors.newFixedThreadPool(2);
		List<Future<MockHttpServletResponse>> submitted = new ArrayList<>();
		try {
			holding.execute(held -> {
				db.sql("select 1 from bank_statement_line where id = ? for update").param(line)
						.query(Integer.class).single();
				try {
					if ("errorFirst".equals(order)) {
						submitted.add(pool.submit(this::theError));
						until(1);
						submitted.add(pool.submit(() -> confirmed(second)));
						until(2);
					} else {
						submitted.add(pool.submit(() -> confirmed(second)));
						until(1);
						submitted.add(pool.submit(this::theError));
						until(2);
					}
				} catch (InterruptedException e) {
					throw new IllegalStateException(e);
				}
				assertThat(submitted).noneMatch(Future::isDone);
				return null;
			});
			MockHttpServletResponse a = submitted.get(0).get(30, TimeUnit.SECONDS);
			MockHttpServletResponse b = submitted.get(1).get(30, TimeUnit.SECONDS);
			long standing = db.sql("select (select count(*) from balance_entry where statement_line_id = ? and reason ="
					+ " 'overpayment') - (select count(*) from membership_change where freed_statement_line_id = ?)")
					.params(line, line).query(Long.class).single();
			MockHttpServletResponse error = "errorFirst".equals(order) ? a : b;
			MockHttpServletResponse confirmation = "errorFirst".equals(order) ? b : a;

			assertThat(List.of(a.getStatus(), b.getStatus())).doesNotContain(500);
			assertThat(error.getStatus()).as("the error").isEqualTo(errorAnswer);
			assertThat(confirmation.getStatus()).as("the confirmation for the other member")
					.isEqualTo(confirmationAnswer);
			assertThat(standing).as("surpluses of the line standing").isEqualTo(standingAfter).isLessThanOrEqualTo(1);
		} finally {
			pool.shutdownNow();
		}
	}

	private MockHttpServletResponse theError() throws Exception {
		try {
			return http.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
					.delete("/api/members/000981/membership").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
					.contentType(MediaType.APPLICATION_JSON)
					.content("{\"basis\": \"payment\", \"season\": 2028, \"reason\": \"recordingError\"}"))
					.andReturn().getResponse();
		} catch (ServletException fault) {
			MockHttpServletResponse failed = new MockHttpServletResponse();
			failed.setStatus(500);
			failed.getWriter().write(String.valueOf(NestedExceptionUtils.getMostSpecificCause(fault)));
			return failed;
		}
	}

	private void until(int expected) throws InterruptedException {
		Instant deadline = Instant.now().plusSeconds(10);
		while (BlockedBehindThisHold.count(db) < expected) {
			if (Instant.now().isAfter(deadline)) {
				throw new IllegalStateException(expected + " not stopped behind the held line");
			}
			Thread.sleep(20);
		}
	}

	private MockHttpServletResponse confirmed(long competitor) throws Exception {
		try {
			return http.perform(post("/api/payments").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
					.contentType(MediaType.APPLICATION_JSON)
					.content("{\"competitorId\": " + competitor + ", \"received\": 6000, \"useTheBalance\": false,"
							+ " \"method\": \"ips\", \"statementLine\": " + line + "}"))
					.andReturn().getResponse();
		} catch (ServletException fault) {
			MockHttpServletResponse failed = new MockHttpServletResponse();
			failed.setStatus(500);
			failed.getWriter().write(String.valueOf(NestedExceptionUtils.getMostSpecificCause(fault)));
			return failed;
		}
	}
}
