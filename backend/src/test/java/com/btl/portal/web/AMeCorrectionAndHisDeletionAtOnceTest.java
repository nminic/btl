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
import org.springframework.dao.DataAccessException;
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
 * A MEMBER'S OWN CORRECTION THAT MOVES HIS COUNTRY AND A DELETION OF HIM AT ONE INSTANT ARE ONE AFTER THE OTHER, AND
 * NEITHER IS THROWN OUT AS A DEADLOCK (open question of the review of PR 916, measured here before it was fixed).
 *
 * <p>Every deletion of a member holds his account first and his row second. {@code MeWriteApi.write} took his row
 * first, by the {@code update competitor}, and a country that changes the money he is billed in (RSD to EUR, over a
 * balance that is not nought) then writes a line of his book naming his own account, which takes {@code FOR KEY SHARE}
 * on it. A deletion holding the account and waiting for his row, and the correction holding his row and waiting for
 * the account, made PostgreSQL answer {@code deadlock detected}. The deletion is played by a transaction of the case
 * that takes the two holds every deletion takes, in their order, with the correction stopped between.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is taken
 * away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AMeCorrectionAndHisDeletionAtOnceTest {

	private static final String HIS = "ispravka-me-brisanje@primer.rs";

	private static final String THE_CODE_OF_THE_OTHER = "0d1a00000000e919";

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
	void aMemberBilledInDinarsWithABalanceInThem() {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, city,"
						+ " country_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values (null, 'Probni',"
						+ " 'Dvoje', 'M', date '1990-01-01', 'Beograd', (select id from country where code = 'RS'),"
						+ " 2027, '0d1a00000000e918', '', false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, password_hash,"
						+ " email_confirmed_at, created_at) values ('Probni', 'Dvoje', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " now(), now())")
				.params(HIS, him).update();

		long newcomer = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values (null, 'Drugi',"
						+ " 'Doveden', 'M', date '1990-01-01', (select id from place where rank = 1), 2027, ?, '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.param(THE_CODE_OF_THE_OTHER).query(Long.class).single();
		db.sql("insert into balance_entry (competitor_id, amount, currency, reason, referred_competitor_id,"
						+ " occurred_at, recorded_by_name) values (?, 1200, 'RSD', 'referral', ?, now(), 'Probni')")
				.params(him, newcomer).update();

		hisSession = ASessionOfACase.openFor(db, HIS, clock.instant()).secret();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		for (String table : List.of("email_verification_token", "password_reset_token", "account_session")) {
			db.sql("delete from " + table + " where account_id in (select id from account where email = ?)")
					.param(HIS).update();
		}

		db.sql("delete from balance_entry where competitor_id = ? or referred_competitor_id = ?")
				.params(him, him).update();
		db.sql("delete from message where to_id = ?").param(him).update();
		db.sql("delete from account where email = ?").param(HIS).update();
		db.sql("delete from competitor where id = ? or referral_code = ?").params(him, THE_CODE_OF_THE_OTHER).update();
	}

	private int movedToGermany() throws Exception {
		return http.perform(put("/api/me").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content("{\"city\": \"Berlin\", \"country\": \"DE\"}")
						.cookie(new Cookie(SessionCookie.NAME, hisSession)))
				.andReturn().getResponse().getStatus();
	}

	/** The deletion takes his account, the correction stops behind it, and the deletion takes his row. */
	private String theDeletionTakesHisRowWhileTheCorrectionWaits(AHeldTransaction deleting,
			List<Future<Integer>> pressed, ExecutorService pressing) throws Exception {

		deleting.db().sql("select id from account where competitor_id = ? for update").param(him)
				.query(Long.class).single();

		pressed.add(pressing.submit(this::movedToGermany));
		deleting.untilBehind(1, pressed);

		try {
			deleting.db().sql("select id from competitor where id = ? for update").param(him)
					.query(Long.class).single();

			return "held";
		} catch (DataAccessException thrownOut) {
			return thrownOut.getMostSpecificCause().getMessage();
		}
	}

	@Test
	void aDeletionThatIsConfirmedLeavesTheCorrectionAnAccountThatIsGoneAndItIsAnswered404() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();

		try {
			String hisRow;

			try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
				hisRow = theDeletionTakesHisRowWhileTheCorrectionWaits(deleting, pressed, pressing);
				deleting.db().sql("delete from balance_entry where competitor_id = ? or referred_competitor_id = ?")
						.params(him, him).update();
				deleting.db().sql("delete from account where competitor_id = ?").param(him).update();
				deleting.db().sql("delete from competitor where id = ?").param(him).update();
				deleting.commit();
			}

			assertThat(hisRow).as("the deletion could not take his row").isEqualTo("held");
			assertThat(pressed.getFirst().get(30, TimeUnit.SECONDS)).as("the correction of an account that is gone")
					.isEqualTo(404);
			assertThat(db.sql("select count(*) from competitor where id = ?").param(him).query(Long.class).single())
					.as("he stays deleted").isZero();
		} finally {
			pressing.shutdownNow();
		}
	}

	@Test
	void aDeletionThatIsGivenUpLeavesTheCorrectionToPassAndHisCountryIsMoved() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();

		try {
			String hisRow;

			try (AHeldTransaction deleting = new AHeldTransaction(pool)) {
				hisRow = theDeletionTakesHisRowWhileTheCorrectionWaits(deleting, pressed, pressing);
			}

			assertThat(hisRow).as("the deletion could not take his row").isEqualTo("held");
			assertThat(pressed.getFirst().get(30, TimeUnit.SECONDS)).as("the correction").isEqualTo(200);
			assertThat(db.sql("select c.code from competitor m left join place p on p.id = m.place_id join country c on c.id = coalesce(p.country_id, m.country_id) where m.id = ?")
					.param(him).query(String.class).single()).as("his country").isEqualTo("DE");
			assertThat(db.sql("select count(*) from balance_entry where competitor_id = ? and currency = 'EUR'")
					.param(him).query(Long.class).single()).as("his balance restated in euro").isPositive();
		} finally {
			pressing.shutdownNow();
		}
	}
}
