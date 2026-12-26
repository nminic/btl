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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.sql.DataSource;
import java.time.Clock;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * THE SAME RIGHTS GIVEN TWICE AT ONE INSTANT ARE TWO ANSWERS AND NEVER A 500 (security review of PR 1067, N3).
 *
 * <p>A transaction of the case holds the moderator's account row, so both saves stand behind it before either writes a
 * box. Committed rows and a second transaction, so not {@code @Transactional}.
 *
 * <p><b>A save beside a taking away and beside the deletion of the moderator</b> (review of e31b5ab2f, N2), each in
 * both orders. The first request is stopped on its first write of a box, by a hold of the table of the boxes that stops
 * a write and no read, so it already holds whatever it holds of the moderator; the second is then sent and seen to stand
 * behind the same hold, straight or through the first. A hold on anything but his account lets the second past it.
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
		return saved("[\"entity:events\", \"entity:teams\"]");
	}

	/** Every box taken off him. */
	private int takenAway() {
		return saved("[]");
	}

	private int saved(String rights) {
		return status(put("/api/moderators/" + moderator).contentType(MediaType.APPLICATION_JSON)
				.content("{\"rights\": " + rights + "}"));
	}

	private int deleted() {
		return status(delete("/api/moderators/" + moderator));
	}

	private int status(MockHttpServletRequestBuilder asks) {
		try {
			return http.perform(asks.with(csrf()).cookie(new Cookie(SessionCookie.NAME, session)))
					.andReturn().getResponse().getStatus();
		} catch (Exception thrown) {
			return 500;
		}
	}

	/** The first request and the second behind it, both let go together; what each was answered. */
	private List<Integer> oneThenTheOther(Callable<Integer> first, Callable<Integer> second) throws Exception {
		ExecutorService pressing = Executors.newFixedThreadPool(2);
		List<Future<Integer>> pressed = new ArrayList<>();

		try {
			try (AHeldTransaction holding = new AHeldTransaction(pool)) {
				holding.db().sql("lock table account_admin_right in share mode").update();

				pressed.add(pressing.submit(first));
				holding.untilBehind(1, pressed);
				pressed.add(pressing.submit(second));
				holding.untilBehind(2, pressed);
				holding.commit();
			}

			return List.of(pressed.get(0).get(30, TimeUnit.SECONDS), pressed.get(1).get(30, TimeUnit.SECONDS));
		} finally {
			pressing.shutdownNow();
		}
	}

	private List<String> rights() {
		return db.sql("select right_code from account_admin_right where account_id = ? order by right_code")
				.param(moderator).query(String.class).list();
	}

	private void heldAlready(String right) {
		db.sql("insert into account_admin_right (account_id, right_code) values (?, ?)").params(moderator, right)
				.update();
	}

	@Test
	void aSaveAndThenATakingAwayLeaveHimNoBox() throws Exception {
		assertThat(oneThenTheOther(this::given, this::takenAway)).containsExactly(200, 200);
		assertThat(rights()).isEmpty();
	}

	@Test
	void aTakingAwayAndThenASaveLeaveWhatWasSaved() throws Exception {
		heldAlready("entity:events");

		assertThat(oneThenTheOther(this::takenAway, this::given)).containsExactly(200, 200);
		assertThat(rights()).containsExactly("entity:events", "entity:teams");
	}

	@Test
	void aSaveAndThenHisDeletionLeaveHimNoBox() throws Exception {
		assertThat(oneThenTheOther(this::given, this::deleted)).containsExactly(200, 204);
		assertThat(rights()).isEmpty();
	}

	@Test
	void hisDeletionAndThenASaveFindNoModerator() throws Exception {
		assertThat(oneThenTheOther(this::deleted, this::given)).containsExactly(204, 404);
		assertThat(rights()).isEmpty();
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
