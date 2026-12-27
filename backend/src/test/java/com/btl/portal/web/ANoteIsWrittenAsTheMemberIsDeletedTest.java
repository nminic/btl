package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/**
 * WHAT ONE THREAD CANNOT SHOW ABOUT {@link CompetitorNotesApi}: a note written as its member is deleted, and two changes of
 * one note that both read it before either was written. The precedent is
 * {@link ARegistrationIsDeletedAsSomethingIsWrittenForHimTest}: the other half is a transaction this class keeps open until
 * the request is measured standing behind it.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything written is taken away after.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ANoteIsWrittenAsTheMemberIsDeletedTest {

	private static final String THE_SUPERADMIN = "uprava-beleska-istovremeno@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private TransactionTemplate holding;

	private long he;

	private long note;

	private SecretToken session;

	@BeforeEach
	void aMemberWithANote() {
		he = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values ('009991', 'Beleska',"
						+ " 'Istovremeno', 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
						+ " '0b1e5ca000000001', '', false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		note = db.sql("insert into competitor_note (competitor_id, body, written_at, written_by_name)"
				+ " values (?, 'Prvo.', now(), 'Neko Raniji') returning id").param(he).query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id)"
						+ " values ('Uprava', 'Beleska', ?, (select id from role where code = 'superadmin'))")
				.param(THE_SUPERADMIN).update();
		session = ASessionOfACase.openFor(db, THE_SUPERADMIN, Instant.now());
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from account where email = ?").param(THE_SUPERADMIN).update();
		db.sql("delete from competitor where id = ?").param(he).update();
	}

	@Test
	void aNoteWrittenAsTheMemberIsDeletedIsAnsweredThatHeIsNotThere() throws Exception {
		MockHttpServletResponse answer = whileHeld("delete from competitor where id = ?", he, "POST",
				"/api/roster/" + he + "/notes", "{\"body\":\"Kasno.\"}");

		assertThat(answer.getStatus()).isEqualTo(404);
		assertThat(db.sql("select count(*) from competitor_note where competitor_id = ?").param(he).query(Long.class).single())
				.isZero();
	}

	@Test
	void theSecondOfTwoChangesAtOnceIsToldTheNoteHasMovedOn() throws Exception {
		MockHttpServletResponse answer = whileHeld("update competitor_note set body = 'Prvi je stigao.', revision = 2 where id = ?",
				note, "PUT", "/api/roster/" + he + "/notes/" + note, "{\"body\":\"Drugi.\",\"revision\":1}");

		assertThat(answer.getStatus()).isEqualTo(409);
		assertThat(answer.getContentAsString()).isEqualTo("{\"reason\":\"theNoteHasMovedOn\"}");
		assertThat(db.sql("select body from competitor_note where id = ?").param(note).query(String.class).single())
				.isEqualTo("Prvi je stigao.");
	}

	/** The answer of a request that arrived while another transaction, not yet committed, had done {@code sql}. */
	private MockHttpServletResponse whileHeld(String sql, long key, String how, String where, String body) throws Exception {
		ExecutorService pool = Executors.newSingleThreadExecutor();
		List<Future<MockHttpServletResponse>> asked = new ArrayList<>();

		try {
			holding.executeWithoutResult(open -> {
				db.sql(sql).param(key).update();
				asked.add(pool.submit(() -> http.perform(request(HttpMethod.valueOf(how), where).with(csrf())
								.cookie(new Cookie(SessionCookie.NAME, session.secret()))
								.contentType(MediaType.APPLICATION_JSON).content(body))
						.andReturn().getResponse()));
				untilItStandsBehind();
			});

			return asked.get(0).get(30, TimeUnit.SECONDS);
		} finally {
			pool.shutdownNow();
		}
	}

	private void untilItStandsBehind() {
		long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(15);

		while (BlockedBehindThisHold.count(db) < 1 && System.nanoTime() < deadline) {
			try {
				Thread.sleep(20);
			} catch (InterruptedException stopped) {
				Thread.currentThread().interrupt();
			}
		}

		assertThat(BlockedBehindThisHold.count(db)).as("the request stood behind the hold").isOne();
	}
}
