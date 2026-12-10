package com.btl.portal.web;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.AppenderBase;
import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;

/**
 * THE ONE LINE IN THE LOG THAT A DELETED ACCOUNT LEAVES, WRITTEN AFTER THE DELETION HAS COMMITTED, AND ONCE.
 *
 * <p>The owner, PDL 20.11.2026: „Brisanje naloga ostavlja jedan red u logu servera, samo sa brojem naloga i
 * vremenom, bez imena i adrese. Važi za dugme „Obriši nalog” i za administrativno brisanje.” What the line
 * says, and that a refusal writes none, is held by {@code MeLeavingApiTest} and {@code CompetitorWriteApiTest}.
 * What neither of them can hold is WHEN it is written, because both run inside a transaction of the test and
 * a line written inside the deletion's own transaction reads the same there (independent review of PR 911,
 * medium: the line moved into the transaction survived both). So this class is not {@code @Transactional}:
 * the line is heard by an appender that asks, at the moment it is written, whether a transaction is still
 * open on that thread and whether a connection of its own still sees the account. A line written before the
 * commit is a line for a deletion that may yet roll back.
 *
 * <p><b>And once, for one deletion</b> (security review of PR 911, low). Two administrators deleting the same
 * member at once: the second waits behind the first and must find nothing to delete, so it writes nothing.
 * The first is played here by a transaction of the case that holds his account and deletes it, which is the
 * part of the first deletion the second can meet.
 *
 * <p>Committed rows, so everything the fixture writes is taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TheLineOfAnAccountDeletedTest {

	private static final String HIS = "red-u-logu-clan@primer.rs";

	private static final String ADMIN = "red-u-logu-admin@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	private long him;

	private long hisAccount;

	@BeforeEach
	void aMemberWithAnAccountAndTheAdministration() {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values ('009912', 'Probni',"
						+ " 'Zapisani', 'M', date '1990-01-01', (select id from place where rank = 1), 2027,"
						+ " '0d1a00000000e912', '', false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		hisAccount = db.sql("insert into account (first_name, last_name, email, role_id, competitor_id,"
						+ " password_hash, email_confirmed_at, created_at) values ('Probni', 'Zapisani', ?,"
						+ " (select id from role where code = 'competitor'), ?,"
						+ " '{bcrypt}$2a$10$abcdefghijklmnopqrstuv', now(), now()) returning id")
				.params(HIS, him).query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id) values"
						+ " ('Super', 'Zapisani', ?, (select id from role where code = 'superadmin'))")
				.param(ADMIN).update();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from account where email in (?, ?)").params(HIS, ADMIN).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private String session(String email) {
		SecretToken token = SecretToken.fresh();

		db.sql("insert into account_session (account_id, token_hash) values"
						+ " ((select id from account where email = ?), ?)")
				.params(email, token.hash()).update();

		return token.secret();
	}

	/** A line as it was written: what it says, and what was true of the deletion at that moment. */
	private record Heard(String line, boolean inATransaction, long accountsSeenFromOutside) {
	}

	private interface Passing {
		void run() throws Exception;
	}

	/** Every line {@code who} writes while {@code passing} runs, each with what was true as it was written. */
	private List<Heard> heard(Class<?> who, Passing passing) throws Exception {
		Logger speaking = (Logger) LoggerFactory.getLogger(who);
		List<Heard> heard = new ArrayList<>();
		AppenderBase<ILoggingEvent> appender = new AppenderBase<>() {
			@Override
			protected void append(ILoggingEvent event) {
				heard.add(new Heard(event.getFormattedMessage(),
						TransactionSynchronizationManager.isActualTransactionActive(), seenFromOutside()));
			}
		};

		appender.start();
		speaking.addAppender(appender);

		try {
			passing.run();
		} finally {
			speaking.detachAppender(appender);
			appender.stop();
		}

		return heard;
	}

	/** Whether a connection that is not the deletion's still sees his account. */
	private long seenFromOutside() {
		try (Connection outside = pool.getConnection();
				PreparedStatement asking = outside.prepareStatement("select count(*) from account where id = ?")) {
			asking.setLong(1, hisAccount);

			try (ResultSet answer = asking.executeQuery()) {
				answer.next();

				return answer.getLong(1);
			}
		} catch (Exception cannot) {
			throw new IllegalStateException(cannot);
		}
	}

	private int deletedByTheAdministration(String cookie) throws Exception {
		return http.perform(delete("/api/competitors/009912").param("account", "delete").with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse().getStatus();
	}

	/** One line, naming his account, written once the deletion was no longer a transaction anybody could undo. */
	private void writtenAfterTheCommit(List<Heard> heard) {
		assertThat(heard).as("lines").hasSize(1);
		assertThat(heard.getFirst().line()).startsWith("the account " + hisAccount + " was deleted ");
		assertThat(heard.getFirst().inATransaction()).as("written inside the transaction: %s", heard).isFalse();
		assertThat(heard.getFirst().accountsSeenFromOutside())
				.as("the account still stood for another connection: %s", heard).isZero();
	}

	@Test
	void hisOwnPressIsWrittenAfterTheCommit() throws Exception {
		db.sql("update competitor set member_number = null where id = ?").param(him).update();
		String cookie = session(HIS);
		int[] status = new int[1];

		List<Heard> heard = heard(MeLeavingApi.class, () -> status[0] = http.perform(delete("/api/me").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie))).andReturn().getResponse().getStatus());

		assertThat(status[0]).isEqualTo(204);
		writtenAfterTheCommit(heard);
	}

	@Test
	void theAdministrationsDeletionIsWrittenAfterTheCommit() throws Exception {
		String cookie = session(ADMIN);
		int[] status = new int[1];

		List<Heard> heard = heard(CompetitorWriteApi.class, () -> status[0] = deletedByTheAdministration(cookie));

		assertThat(status[0]).isEqualTo(204);
		writtenAfterTheCommit(heard);
	}

	@Test
	void aSecondDeletionThatWaitedForTheFirstWritesNothing() throws Exception {
		String cookie = session(ADMIN);
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();

		try {
			List<Heard> heard = heard(CompetitorWriteApi.class, () -> {
				try (AHeldTransaction first = new AHeldTransaction(pool)) {
					first.db().sql("select id from account where id = ? for update").param(hisAccount)
							.query(Long.class).single();

					pressed.add(pressing.submit(() -> deletedByTheAdministration(cookie)));
					first.untilBehind(1, pressed);

					first.db().sql("delete from account where id = ?").param(hisAccount).update();
					first.commit();
				}

				assertThat(pressed.getFirst().get(30, TimeUnit.SECONDS)).isEqualTo(204);
			});

			assertThat(heard).as("the second deletion wrote a line for the account the first one deleted")
					.isEmpty();
		} finally {
			pressing.shutdownNow();
		}
	}

	/**
	 * The other end of the same wait (review of PR 916, low): the first deletion rolls back, so the account is
	 * still there when the second one is let through, and the second deletes it and writes its one line. A
	 * second deletion that did not wait for the first ({@code for update skip locked}) would find nothing to
	 * delete here and write nothing, which the case above cannot tell from waiting.
	 */
	@Test
	void aSecondDeletionThatWaitedForAFirstThatRolledBackWritesExactlyOneLine() throws Exception {
		String cookie = session(ADMIN);
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();

		try {
			List<Heard> heard = heard(CompetitorWriteApi.class, () -> {
				try (AHeldTransaction first = new AHeldTransaction(pool)) {
					first.db().sql("select id from account where id = ? for update").param(hisAccount)
							.query(Long.class).single();

					pressed.add(pressing.submit(() -> deletedByTheAdministration(cookie)));
					first.untilBehind(1, pressed);

					first.db().sql("delete from account where id = ?").param(hisAccount).update();
				}

				assertThat(pressed.getFirst().get(30, TimeUnit.SECONDS)).isEqualTo(204);
			});

			writtenAfterTheCommit(heard);
		} finally {
			pressing.shutdownNow();
		}
	}
}
