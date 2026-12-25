package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.account.StoredPassword;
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
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import javax.sql.DataSource;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * WHAT A MEMBER SENDS ABOUT HIMSELF WHILE SOMEBODY ELSE'S CHANGE OF HIM IS BEING CONFIRMED is judged by the row as that
 * change left it, and is never a 500. The change is played by a transaction of the case that holds his account and then
 * his row, the order both the deletion and the administration's correction keep; his request stops behind it, and the
 * case confirms it or gives it up.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is taken away
 * after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class HisOwnRequestAsHeIsDeletedOrCorrectedTest {

	private static final String HIS = "svoj-zahtev-u-trenutku@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	private long him;

	private String hisSession;

	@BeforeEach
	void aMemberWithATelephoneAndAnAccount() {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, city,"
						+ " country_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, phone, health_statement_at) values (null, 'Probni',"
						+ " 'Trenutak', 'M', date '1990-01-01', 'Beograd', (select id from country where code = 'RS'),"
						+ " 2027, '0d1a00000000e1b1', '', false, 'none', 'Otac', 'Ulica 1', 'M', '+381 60 0000001',"
						+ " now()) returning id")
				.query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Trenutak', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " now(), now())")
				.params(HIS, him).update();
		hisSession = ASessionOfACase.openFor(db, HIS, clock.instant()).secret();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from account_session where account_id in (select id from account where email = ?)")
				.param(HIS).update();
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from account where email = ?").param(HIS).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	/** The answer, or what was thrown out of the route, which over HTTP is a 500. */
	private String sent(MockHttpServletRequestBuilder request, String body) {
		try {
			MockHttpServletResponse answer = http.perform(request.with(csrf()).contentType(MediaType.APPLICATION_JSON)
					.content(body).cookie(new Cookie(SessionCookie.NAME, hisSession))).andReturn().getResponse();

			return "HTTP " + answer.getStatus() + (answer.getStatus() == 200 ? "" : " " + answer.getContentAsString());
		} catch (Exception thrown) {
			return "THROWN " + thrown.getMessage();
		}
	}

	/** What he is answered when his request stops behind a change of him that is then confirmed, or given up. */
	private String behind(Consumer<JdbcClient> theChange, boolean confirmed, MockHttpServletRequestBuilder request,
			String body) throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try {
			Future<String> pressed;

			try (AHeldTransaction changing = new AHeldTransaction(pool)) {
				changing.db().sql("select id from account where competitor_id = ? for update").param(him)
						.query(Long.class).single();
				changing.db().sql("select id from competitor where id = ? for update").param(him)
						.query(Long.class).single();
				pressed = pressing.submit(() -> sent(request, body));
				changing.untilBehind(1, List.of(pressed));
				theChange.accept(changing.db());

				if (confirmed) {
					changing.commit();
				}
			}

			return pressed.get(30, TimeUnit.SECONDS);
		} finally {
			pressing.shutdownNow();
		}
	}

	private void deleted(JdbcClient by) {
		by.sql("delete from account where competitor_id = ?").param(him).update();
		by.sql("delete from competitor where id = ?").param(him).update();
	}

	private void leftWithNoTelephone(JdbcClient by) {
		by.sql("update competitor set phone = null where id = ?").param(him).update();
	}

	private boolean asksForViber() {
		return db.sql("select viber_community_at is not null from competitor where id = ?").param(him)
				.query(Boolean.class).single();
	}

	/**
	 * HIS OWN ACTIVATION, AND HE IS GONE BY THE TIME IT HOLDS HIM: the answer of an account no member stands behind,
	 * which is the one an address that maps nothing gives (ADL A8). The invoice was asked of a man who is not there.
	 */
	@Test
	void hisActivationBehindHisDeletionIsAnsweredAsAnAccountWithNoMember() throws Exception {
		assertThat(behind(this::deleted, true, post("/api/me/membership"), TheFeeHeSaw.body("4200", "RSD")))
				.startsWith("HTTP 404");
	}

	/**
	 * THE QUESTION WHETHER HIS FEE HAS LAPSED IS ASKED BEFORE ANYTHING IS HELD, so the deletion can be confirmed between
	 * the question which member his account names and that one. The case stops the request exactly there, at the table of
	 * memberships, which only the second question reads.
	 */
	private String stoppedAtTheFeeQuestion(boolean confirmed, MockHttpServletRequestBuilder request, String body)
			throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();

		try {
			Future<String> pressed;

			try (AHeldTransaction changing = new AHeldTransaction(pool)) {
				changing.db().sql("lock table membership in access exclusive mode").update();
				pressed = pressing.submit(() -> sent(request, body));
				changing.untilBehind(1, List.of(pressed));
				deleted(changing.db());

				if (confirmed) {
					changing.commit();
				}
			}

			return pressed.get(30, TimeUnit.SECONDS);
		} finally {
			pressing.shutdownNow();
		}
	}

	private static final String A_NEW_PASSWORD = "{\"oldPassword\": \"staraLozinka-1234\","
			+ " \"password\": \"novaLozinka-5678-xq\", \"passwordRepeat\": \"novaLozinka-5678-xq\"}";

	private void hisPasswordIsTheOldOne() {
		db.sql("update account set password_hash = ? where email = ?")
				.params(new StoredPassword().of("staraLozinka-1234"), HIS).update();
	}

	@Test
	void theChangeOfHisDataStoppedAtTheFeeQuestionBehindHisDeletionIsAnAddressThatIsNotThere() throws Exception {
		assertThat(stoppedAtTheFeeQuestion(true, put("/api/me"), "{\"address\": \"Ulica 2\"}")).isEqualTo("HTTP 404 ");
	}

	@Test
	void theChangeOfHisDataStoppedAtTheFeeQuestionBehindADeletionThatIsGivenUpIsWritten() throws Exception {
		assertThat(stoppedAtTheFeeQuestion(false, put("/api/me"), "{\"address\": \"Ulica 2\"}")).isEqualTo("HTTP 200");
	}

	/** A body nobody can read, so the answer is the one given before the body is looked at. */
	@Test
	void theChangeOfHisPasswordStoppedAtTheFeeQuestionBehindHisDeletionIsAnAddressThatIsNotThere() throws Exception {
		assertThat(stoppedAtTheFeeQuestion(true, put("/api/me/password"), "{")).isEqualTo("HTTP 404 ");
	}

	@Test
	void theChangeOfHisPasswordStoppedAtTheFeeQuestionBehindADeletionThatIsGivenUpIsMade() throws Exception {
		hisPasswordIsTheOldOne();

		assertThat(stoppedAtTheFeeQuestion(false, put("/api/me/password"), A_NEW_PASSWORD)).isEqualTo("HTTP 204 ");
	}

	/** And past that question, at the hold of his own account: the account is gone when the hold is given. */
	@Test
	void theChangeOfHisPasswordBehindHisDeletionIsAnAddressThatIsNotThere() throws Exception {
		hisPasswordIsTheOldOne();

		assertThat(behind(this::deleted, true, put("/api/me/password"), A_NEW_PASSWORD)).isEqualTo("HTTP 404 ");
	}

	@Test
	void theChangeOfHisPasswordBehindADeletionThatIsGivenUpIsMade() throws Exception {
		hisPasswordIsTheOldOne();

		assertThat(behind(this::deleted, false, put("/api/me/password"), A_NEW_PASSWORD)).isEqualTo("HTTP 204 ");
	}

	/** And a deletion that is given up leaves him the answer of his own book, which holds nothing. */
	@Test
	void hisActivationBehindADeletionThatIsGivenUpIsJudgedByHisBook() throws Exception {
		assertThat(behind(this::deleted, false, post("/api/me/membership"), TheFeeHeSaw.body("4200", "RSD")))
				.startsWith("HTTP 409").contains(MyMembershipWriteApi.NOT_ENOUGH);
	}

	/**
	 * HE ASKS TO JOIN THE COMMUNITY ON VIBER AS THE ADMINISTRATION TAKES HIS TELEPHONE OUT: the question whether he has
	 * one is asked of the row as he holds it, so he is told what is missing. Asked before the hold, it read the telephone
	 * that was about to go, and the row was refused by {@code competitor_viber_community_needs_a_phone} as a 500.
	 */
	@Test
	void hisWishForViberBehindTheTakingOutOfHisTelephoneSaysWhatIsMissing() throws Exception {
		assertThat(behind(this::leftWithNoTelephone, true, put("/api/me"), "{\"viberCommunity\": true}"))
				.startsWith("HTTP 400").contains(MeWriteApi.THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE)
				.contains("\"fields\":[\"phone\"]");
		assertThat(asksForViber()).isFalse();
	}

	/** And when the telephone stays after all, so does his wish. */
	@Test
	void hisWishForViberBehindACorrectionThatIsGivenUpIsWritten() throws Exception {
		assertThat(behind(this::leftWithNoTelephone, false, put("/api/me"), "{\"viberCommunity\": true}"))
				.isEqualTo("HTTP 200");
		assertThat(asksForViber()).isTrue();
	}

	/**
	 * The telephone he takes out himself, as the administration writes his wish down: the same row, the other field. It
	 * is the wish that is read under the hold here.
	 */
	@Test
	void theTakingOutOfHisTelephoneBehindAWishWrittenForHimSaysWhatIsMissing() throws Exception {
		assertThat(behind(by -> by.sql("update competitor set viber_community_at = now() where id = ?").param(him)
				.update(), true, put("/api/me"), "{\"phone\": \"\"}"))
				.startsWith("HTTP 400").contains(MeWriteApi.THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE);
		assertThat(db.sql("select phone from competitor where id = ?").param(him).query(String.class).single())
				.isEqualTo("+381 60 0000001");
	}
}
