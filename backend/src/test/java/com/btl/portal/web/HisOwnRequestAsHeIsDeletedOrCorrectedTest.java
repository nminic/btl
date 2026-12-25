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
				.startsWith("HTTP 400").contains(MeWriteApi.THE_VIBER_COMMUNITY_NEEDS_A_TELEPHONE).contains("phone");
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
