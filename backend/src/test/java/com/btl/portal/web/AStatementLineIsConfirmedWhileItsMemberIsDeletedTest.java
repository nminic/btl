package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.statement.ASyntheticStatement;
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
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE ADMINISTRATION DELETES THE MAN A LINE OF A STATEMENT IS PAIRED WITH AT THE MOMENT THE CASHIER CONFIRMS THAT LINE
 * (review of PR 943, round 2, V1: a deadlock, measured with real beans, and the cashier read a 500).
 *
 * <p><b>The cycle, and why one thread cannot show it.</b> Booking takes the row of the member and then the row of the
 * line ({@link PaymentApi#booked}, {@link StatementApi#confirmReliable}). The deleting took his ACCOUNT, then the row of
 * the line ({@link StatementApi#rememberThatHeWent}), then his row, so the two held one each and waited for the
 * other. Committed rows and requests that really overlap, so not {@code @Transactional}: a connection of the case
 * holds the row of the line, both requests are let in behind it, and each one is stopped by the lock manager
 * ({@link BlockedBehindThisHold}) before the hold is let go and the queue moves.
 *
 * <p><b>The axes, each with both states:</b> which of the two came first (so the queue is the other way round), and
 * which door the cashier used (the group „Potvrdi sve pouzdane" or the single „Potvrdi" on the Payments screen). What
 * is asserted is the one outcome that is consistent, whichever way: no request is answered 5xx, and the line is
 * either booked and then the member went, or it names nobody and says that its man went and the confirmation was
 * refused in order.
 *
 * <p>Everything the fixture writes is taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AStatementLineIsConfirmedWhileItsMemberIsDeletedTest {

	private static final Instant NOW = Instant.parse("2027-11-26T09:00:00Z");

	private static final String MODERATOR = "izvod-brisanje-moderator@primer.rs";

	private static final String HIS_NUMBER = "094301";

	private static final String HIS_EMAIL = "izvod-brisanje-clan@primer.rs";

	private static final int STATEMENT = 9431;

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockThisFileUses {

		@Bean
		@Primary
		Clock theTwentySixthOfNovember() {
			return Clock.fixed(NOW, ZoneOffset.UTC);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@Autowired
	private ObjectMapper mapper;

	private long him;

	private long line;

	private String cookie;

	@BeforeEach
	void aMemberAReliableLineNamingHimAndACashierWhoIsAlsoOverTheMembers() throws Exception {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Probni', 'Istovremeni', 'M', date '1990-05-15',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, '00ccddeeff094301', '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(HIS_NUMBER).query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Istovremeni', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " now(), now())")
				.params(HIS_EMAIL, him).update();
		db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
						+ " ('Blagajnik', 'Brisanja', ?, (select id from role where code = 'moderator'), now())")
				.param(MODERATOR).update();

		for (String right : List.of("queue:payments", CompetitorApi.OVER_THE_MEMBERS)) {
			db.sql("insert into account_admin_right (account_id, right_code)"
							+ " values ((select id from account where email = ?), ?)")
					.params(MODERATOR, right).update();
		}

		cookie = ASessionOfACase.openFor(db, MODERATOR, clock.instant()).secret();

		byte[] bytes = ASyntheticStatement.number(STATEMENT).dated("16.11.2027")
				.credit("PROBNI ISTOVREMENI, ULICA 1, BEOGRAD", "4200.00", "2028" + HIS_NUMBER,
						"59000000000943100 (19000000000943100-1)")
				.bytes();
		MockHttpServletResponse taken = http.perform(multipart("/api/statements")
						.file(new MockMultipartFile("statement", "izvod.pdf", "application/pdf", bytes))
						.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();

		assertThat(taken.getStatus()).as(taken.getContentAsString()).isEqualTo(200);

		line = db.sql("select l.id from bank_statement_line l join bank_statement s on s.id = l.statement_id"
				+ " where s.number = ?").param(STATEMENT).query(Long.class).single();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("update bank_statement_line set payment_id = null where id = ?").param(line).update();
		db.sql("delete from bank_statement_line_unbound where line_id = ?").param(line).update();
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from balance_entry where competitor_id = ?").param(him).update();
		db.sql("delete from payment where competitor_id = ?").param(him).update();
		db.sql("delete from membership where competitor_id = ?").param(him).update();
		db.sql("delete from bank_statement_line where id = ?").param(line).update();
		db.sql("delete from bank_statement where number = ?").param(STATEMENT).update();
		db.sql("delete from account_session where account_id in (select id from account where email in (?, ?))")
				.params(MODERATOR, HIS_EMAIL).update();
		db.sql("delete from account_admin_right where account_id in (select id from account where email = ?)")
				.param(MODERATOR).update();
		db.sql("delete from account where email in (?, ?)").params(MODERATOR, HIS_EMAIL).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private MockHttpServletResponse deleting() throws Exception {
		return http.perform(delete("/api/competitors/" + HIS_NUMBER + "?account=delete").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse();
	}

	/** „Potvrdi sve pouzdane" over this one line: what it came to, or the status when it was not answered 200. */
	private String confirmingTheGroup() throws Exception {
		MockHttpServletResponse answer = http.perform(post("/api/statements/lines/confirm-reliable").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
						.content("{\"lines\": [" + line + "]}"))
				.andReturn().getResponse();

		if (answer.getStatus() != 200) {
			return "HTTP " + answer.getStatus();
		}

		return mapper.readTree(answer.getContentAsString(StandardCharsets.UTF_8)).get(0).get("outcome").asString();
	}

	/** „Potvrdi" on the row of the Payments screen opened from the line: what it came to, as a status. */
	private String confirmingTheOne() throws Exception {
		return "HTTP " + http.perform(post("/api/payments").with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie))
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"competitorId\": " + him + ", \"received\": 4200.00, \"useTheBalance\": false,"
								+ " \"method\": \"ips\", \"statementLine\": " + line + "}"))
				.andReturn().getResponse().getStatus();
	}

	private record Came(int deleted, String confirmed) {
	}

	/**
	 * The two requests, the first of them stopped by the line and then the second stopped behind the first, and
	 * both let go together. The count is the lock manager's ({@link BlockedBehindThisHold}), so the second request
	 * is known to be in the queue, behind whatever the first one is holding, before the line is let go.
	 */
	private Came raced(boolean deletionFirst, Callable<String> confirming) throws Exception {
		ExecutorService pool2 = Executors.newFixedThreadPool(2);
		List<Future<?>> submitted = new ArrayList<>();
		Future<Integer> deleted;
		Future<String> confirmed;

		try {
			try (AHeldTransaction holdingTheLine = new AHeldTransaction(pool)) {
				holdingTheLine.db().sql("select id from bank_statement_line where id = ? for update").param(line)
						.query(Long.class).single();

				if (deletionFirst) {
					deleted = pool2.submit(() -> deleting().getStatus());
					submitted.add(deleted);
					holdingTheLine.untilBehind(1, submitted);
					confirmed = pool2.submit(confirming);
					submitted.add(confirmed);
				} else {
					confirmed = pool2.submit(confirming);
					submitted.add(confirmed);
					holdingTheLine.untilBehind(1, submitted);
					deleted = pool2.submit(() -> deleting().getStatus());
					submitted.add(deleted);
				}

				holdingTheLine.untilBehind(2, submitted);
				holdingTheLine.commit();
			}

			return new Came(deleted.get(30, TimeUnit.SECONDS), confirmed.get(30, TimeUnit.SECONDS));
		} finally {
			pool2.shutdownNow();
		}
	}

	private boolean booked() {
		return db.sql("select payment_id is not null from bank_statement_line where id = ?").param(line)
				.query(Boolean.class).single();
	}

	private boolean markedAsOneWhoseManWent() {
		return db.sql("select paired_member_left_at is not null from bank_statement_line where id = ?").param(line)
				.query(Boolean.class).single();
	}

	private boolean stands() {
		return db.sql("select count(*) from competitor where id = ?").param(him).query(Long.class).single() == 1;
	}

	@Test
	void theDeletionFirstAndTheGroupConfirmationBehindItIsRefusedInOrder() throws Exception {
		Came came = raced(true, this::confirmingTheGroup);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came(204, "notReliable"));
		assertThat(stands()).isFalse();
		assertThat(booked()).isFalse();
		assertThat(markedAsOneWhoseManWent()).isTrue();
	}

	@Test
	void theGroupConfirmationFirstBooksTheLineAndTheDeletionComesAfter() throws Exception {
		Came came = raced(false, this::confirmingTheGroup);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came(204, "booked"));
		assertThat(stands()).isFalse();
	}

	@Test
	void theDeletionFirstAndTheSingleConfirmationBehindItIsRefusedInOrder() throws Exception {
		Came came = raced(true, this::confirmingTheOne);

		assertThat(came.deleted()).as("the deletion").isEqualTo(204);
		assertThat(came.confirmed()).as("the single confirmation, not a 5xx").isIn("HTTP 404", "HTTP 409", "HTTP 400");
		assertThat(stands()).isFalse();
		assertThat(booked()).isFalse();
		assertThat(markedAsOneWhoseManWent()).isTrue();
	}

	@Test
	void theSingleConfirmationFirstBooksTheLineAndTheDeletionComesAfter() throws Exception {
		Came came = raced(false, this::confirmingTheOne);

		assertThat(came).as("no deadlock, no 500").isEqualTo(new Came(204, "HTTP 201"));
		assertThat(stands()).isFalse();
	}
}
