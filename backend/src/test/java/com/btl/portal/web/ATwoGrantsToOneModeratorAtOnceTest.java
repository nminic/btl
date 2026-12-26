package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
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
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE SAME RIGHTS GIVEN TWICE AT ONE INSTANT ARE TWO ANSWERS AND NEVER A 500 (security review of PR 1067, N3).
 *
 * <p>A transaction of the case holds the moderator's account row, so both saves stand behind it before either writes a
 * box. Committed rows and a second transaction, so not {@code @Transactional}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ATwoGrantsToOneModeratorAtOnceTest {

	private static final String THE_SUPERADMIN = "dva-davanja-super@primer.rs";

	private static final String THE_MODERATOR = "dva-davanja-moderator@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	private long moderator;

	private String session;

	@BeforeEach
	void aSuperadminAndAModeratorWithNothing() {
		account(THE_SUPERADMIN, "superadmin");
		moderator = account(THE_MODERATOR, "moderator");
		session = ASessionOfACase.openFor(db, THE_SUPERADMIN, clock.instant()).secret();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		for (String table : List.of("account_session", "account_admin_right")) {
			db.sql("delete from " + table + " where account_id in (select id from account where email in (?, ?))")
					.params(THE_SUPERADMIN, THE_MODERATOR).update();
		}

		db.sql("delete from account where email in (?, ?)").params(THE_SUPERADMIN, THE_MODERATOR).update();
	}

	private long account(String email, String role) {
		return db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
						+ " ('Probni', 'Davanje', ?, (select id from role where code = ?), now()) returning id")
				.params(email, role).query(Long.class).single();
	}

	/** The status, with a request that threw read as the 500 the server answers it with. */
	private int given() {
		try {
			return http.perform(put("/api/moderators/" + moderator).with(csrf())
							.contentType(MediaType.APPLICATION_JSON)
							.content("{\"rights\": [\"entity:events\", \"entity:teams\"]}")
							.cookie(new Cookie(SessionCookie.NAME, session)))
					.andReturn().getResponse().getStatus();
		} catch (Exception thrown) {
			return 500;
		}
	}

	@Test
	void bothAreAnsweredAndTheRightsAreTheOnesAsked() throws Exception {
		ExecutorService pressing = Executors.newFixedThreadPool(2);
		List<Future<Integer>> pressed = new ArrayList<>();

		try {
			try (AHeldTransaction first = new AHeldTransaction(pool)) {
				first.db().sql("select id from account where id = ? for update").param(moderator).query(Long.class)
						.single();

				pressed.add(pressing.submit(this::given));
				pressed.add(pressing.submit(this::given));
				first.untilBehind(2, pressed);
				first.commit();
			}

			assertThat(List.of(pressed.get(0).get(30, TimeUnit.SECONDS), pressed.get(1).get(30, TimeUnit.SECONDS)))
					.containsExactly(200, 200);
			assertThat(db.sql("select right_code from account_admin_right where account_id = ? order by right_code")
					.param(moderator).query(String.class).list()).containsExactly("entity:events", "entity:teams");
		} finally {
			pressing.shutdownNow();
		}
	}
}
