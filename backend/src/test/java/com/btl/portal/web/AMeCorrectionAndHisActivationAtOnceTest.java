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
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * A MEMBER'S OWN CORRECTION AND HIS ACTIVATION FROM THE BALANCE AT ONE INSTANT ARE ONE AFTER THE OTHER, AND NEITHER IS
 * THROWN OUT AS A DEADLOCK. This is the case that holds {@code for no key update} on the member's own route
 * ({@code MeWriteApi.write}), and the review of PR 922 measured that the lock mode there is a hole this case closes and
 * not a boundary: put back as {@code for update}, every case of {@link AMeCorrectionAndHisDeletionAtOnceTest} stays green,
 * because a deletion holds the account {@code for update} either way.
 *
 * <p>His activation from the balance holds his row first and then writes a line of his book naming his own account as
 * the one who recorded it, and that foreign key takes {@code FOR KEY SHARE} on the account. The correction holds the
 * account first and his row second. {@code for update} on the account stops that {@code FOR KEY SHARE}, so the
 * activation waited for the account while the correction, holding it, waited for his row, and PostgreSQL answered
 * {@code deadlock detected} to one of the two. {@code for no key update} does not stop it. The activation is played by
 * a transaction of the case that takes his row, with the correction stopped behind it, and then writes the line;
 * it is rolled back, so nothing of the line is left. The shape is that of
 * {@link ACorrectionOfHisDataAsHisBalancePaysHisFeeTest}, which holds the same thing for the administration's route.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is taken
 * away after each case.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AMeCorrectionAndHisActivationAtOnceTest {

	private static final String HIS = "ispravka-me-aktivacija@primer.rs";

	private static final String THE_CODE_OF_THE_OTHER = "0d1a00000000e929";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	private long him;

	private long hisAccount;

	private String hisSession;

	@BeforeEach
	void aMemberBilledInDinarsWithABalanceInThem() {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, city,"
						+ " country_id, first_season, referral_code, bio, profile_hidden, birthday_shown,"
						+ " father_name, address, shirt_size, health_statement_at) values (null, 'Probni',"
						+ " 'Aktivacija', 'M', date '1990-01-01', 'Beograd', (select id from country where code = 'RS'),"
						+ " 2027, '0d1a00000000e928', '', false, 'none', 'Otac', 'Ulica 1', 'M', now()) returning id")
				.query(Long.class).single();
		hisAccount = db.sql("insert into account (first_name, last_name, email, role_id, competitor_id,"
						+ " password_hash, email_confirmed_at, created_at) values ('Probni', 'Aktivacija', ?,"
						+ " (select id from role where code = 'competitor'), ?, '{bcrypt}$2a$10$abcdefghijklmnopqrstuv',"
						+ " now(), now()) returning id")
				.params(HIS, him).query(Long.class).single();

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

	/**
	 * The activation takes his row, the correction stops behind it, and the activation then writes the line of his
	 * book that names his account. Hands back what became of the line ("written", or the reason it was thrown out)
	 * and what became of the correction ("status N", or the reason it was thrown out).
	 */
	private List<String> anActivationAndACorrection() throws Exception {
		ExecutorService pressing = Executors.newSingleThreadExecutor();
		List<Future<Integer>> pressed = new ArrayList<>();
		String line;

		try {
			try (AHeldTransaction activating = new AHeldTransaction(pool)) {
				activating.db().sql("select id from competitor where id = ? for update").param(him)
						.query(Long.class).single();

				pressed.add(pressing.submit(this::movedToGermany));
				activating.untilBehind(1, pressed);

				try {
					activating.db().sql("insert into balance_entry (competitor_id, amount, currency, reason, season,"
									+ " occurred_at, recorded_by, recorded_by_name) values (?, -35, 'RSD', 'membership',"
									+ " 2027, now(), ?, 'Probni Aktivacija')")
							.params(him, hisAccount).update();
					line = "written";
				} catch (DataAccessException thrownOut) {
					line = thrownOut.getMostSpecificCause().getMessage();
				}
			}

			String correction;

			try {
				correction = "status " + pressed.getFirst().get(30, TimeUnit.SECONDS);
			} catch (ExecutionException thrownOut) {
				Throwable cause = thrownOut;

				while (cause.getCause() != null) {
					cause = cause.getCause();
				}

				correction = "threw " + cause.getMessage();
			}

			return List.of(line, correction);
		} finally {
			pressing.shutdownNow();
		}
	}

	@Test
	void aCorrectionOfHisCountryWaitsForTheActivationAndBothAreWrittenAndNeitherIsADeadlock() throws Exception {
		List<String> outcome = anActivationAndACorrection();

		assertThat(outcome).as("the line of his book, then the correction").containsExactly("written", "status 200");
		assertThat(db.sql("select c.code from competitor m left join place p on p.id = m.place_id join country c on c.id = coalesce(p.country_id, m.country_id) where m.id = ?")
				.param(him).query(String.class).single()).as("his country").isEqualTo("DE");
	}
}
