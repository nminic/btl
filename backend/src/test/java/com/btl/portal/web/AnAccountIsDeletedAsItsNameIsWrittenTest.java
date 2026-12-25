package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import javax.sql.DataSource;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * THE NAME A WRITE CARRIES IS THE NAME OF THE ACCOUNT THAT ASKED, AND THAT ACCOUNT IS DELETED IN THE MIDDLE OF IT: it is
 * answered as one with no right to be there and writes nothing. It was a 500, off the name that was not there or, a
 * moment later, off the key of the row that carries it.
 *
 * <p>The axes: the deletion first, committed and not yet committed when the name is asked for; and the write first, which
 * the deletion then waits for.
 *
 * <p>Not {@code @Transactional}: the two are two connections, and the rows are taken away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AnAccountIsDeletedAsItsNameIsWrittenTest {

	private static final String MODERATOR = "ime-odlazi-moderator@primer.rs";

	private static final String HIS_NUMBER = "094521";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@Autowired
	private MemberOfAccount memberOfAccount;

	@Autowired
	private TransactionTemplate inOneTransaction;

	private long him;

	private long moderator;

	private String cookie;

	@BeforeEach
	void aCashierAndAMember() {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Probni', 'Imenic', 'M', date '1990-05-15',"
						+ " (select id from place where country_id = (select id from country where code = 'RS')"
						+ " order by rank limit 1), 2027, '00ccddeeff094521', '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(HIS_NUMBER).query(Long.class).single();
		moderator = db.sql("insert into account (first_name, last_name, email, role_id, email_confirmed_at) values"
				+ " ('Blagajnik', 'Ime', ?, (select id from role where code = 'moderator'), now()) returning id")
				.param(MODERATOR).query(Long.class).single();

		for (String right : List.of("queue:payments", CompetitorApi.OVER_THE_MEMBERS)) {
			db.sql("insert into account_admin_right (account_id, right_code) values (?, ?)").params(moderator, right).update();
		}

		cookie = ASessionOfACase.openFor(db, MODERATOR, clock.instant()).secret();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from balance_entry where competitor_id = ?").param(him).update();
		db.sql("delete from membership_change where competitor_id = ?").param(him).update();
		db.sql("delete from membership where competitor_id = ?").param(him).update();
		db.sql("delete from payment where competitor_id = ?").param(him).update();
		gone(db);
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private void gone(JdbcClient by) {
		by.sql("delete from account_session where account_id = ?").param(moderator).update();
		by.sql("delete from account_admin_right where account_id = ?").param(moderator).update();
		by.sql("delete from account where id = ?").param(moderator).update();
	}

	/** Its status and its body; what it threw is the 500 a real server answers. */
	private String sent(String path, String body) {
		try {
			MockHttpServletResponse answer = http.perform(post(path).with(csrf())
					.cookie(new Cookie(SessionCookie.NAME, cookie)).contentType(MediaType.APPLICATION_JSON)
					.content(body.formatted(him))).andReturn().getResponse();

			return answer.getStatus() + answer.getContentAsString();
		} catch (Exception thrown) {
			return "500 " + thrown;
		}
	}

	private int rows(String table) {
		return db.sql("select count(*) from " + table + " where competitor_id = ?").param(him).query(Integer.class).single();
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"/api/payments | {\"competitorId\": %d, \"received\": 9000, \"useTheBalance\": false, \"method\": \"ips\"}",
			"/api/memberships | {\"competitorId\": %d, \"ground\": \"feeExempt\"}"})
	void aDeletionThatIsNotYetCommittedIsWaitedForAndNothingIsWritten(String path, String body) throws Exception {
		ExecutorService requests = Executors.newSingleThreadExecutor();

		try (AHeldTransaction deletion = new AHeldTransaction(pool)) {
			gone(deletion.db());

			List<Future<String>> sent = List.of(requests.submit(() -> sent(path, body)));

			deletion.untilBehind(1, sent);
			deletion.commit();

			assertThat(sent.get(0).get(30, TimeUnit.SECONDS)).isEqualTo("404");
		} finally {
			requests.shutdownNow();
		}

		assertThat(rows("membership") + rows("payment") + rows("balance_entry")).isZero();
	}

	@Test
	void anAccountThatIsGoneHasNoName() {
		assertThat(memberOfAccount.nameOf(moderator)).isEqualTo("Blagajnik Ime");
		gone(db);

		assertThatThrownBy(() -> memberOfAccount.nameOf(moderator)).isInstanceOfSatisfying(ResponseStatusException.class,
				answer -> assertThat(answer.getStatusCode().value()).isEqualTo(404));
	}

	/** The write first: his account is not deleted from under the name, and nobody who only changes it waits. */
	@Test
	void anAccountWhoseNameIsBeingWrittenIsNotDeletedUntilThatIsWritten() throws Exception {
		try (AHeldTransaction another = new AHeldTransaction(pool)) {
			inOneTransaction.executeWithoutResult(writing -> {
				memberOfAccount.nameOf(moderator);

				assertThat(free(another, "for update")).isEmpty();
				assertThat(free(another, "for no key update")).containsExactly(moderator);
			});

			assertThat(free(another, "for update")).containsExactly(moderator);
		}
	}

	private List<Long> free(AHeldTransaction to, String held) {
		return to.db().sql("select id from account where id = ? " + held + " skip locked").param(moderator)
				.query(Long.class).list();
	}
}
