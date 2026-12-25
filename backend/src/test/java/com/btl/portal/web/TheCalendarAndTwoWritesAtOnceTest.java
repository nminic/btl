package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;

/** The two moments at which two writes of a calendar can meet, each forced and not waited for. */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TheCalendarAndTwoWritesAtOnceTest {

	private static final String HIS_NUMBER = "001344";

	private static final String HIS_ADDRESS = "kalendar-istovremeno@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	private long him;

	private long event;

	private String cookie;

	@BeforeEach
	void aMemberGoingToARace() {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Istovremeni', 'Clan', 'M', date '1980-01-01',"
						+ " (select id from place where rank = 1), 2027, '0011aabbccdd1344', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(HIS_NUMBER).query(Long.class).single();
		HeldOn.activeAt(db, him, ZonedDateTime.now(clock).withZoneSameInstant(SeasonClock.ZONE));
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Istovremeni', 'Clan',"
				+ " ?, (select id from role where code = 'competitor'), ?)").params(HIS_ADDRESS, him).update();
		cookie = ASessionOfACase.openFor(db, HIS_ADDRESS, clock.instant()).secret();
		event = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
						+ " ('kalendar-istovremeno', 'Istovremeni', date '2099-05-05', (select id from place where rank = 1),"
						+ " 'race', false, '', '') returning id").query(Long.class).single();
		db.sql("with r as (insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
				+ " descent_m) values (?, 'Istovremena', false, date '2099-05-05', 'length', 0, 10, 0, 0) returning id)"
				+ " insert into attending (race_id, competitor_id) select r.id, ? from r").params(event, him).update();
	}

	@AfterEach
	void takeThemBackOut() {
		db.sql("delete from btl_event where id = ?").param(event).update();
		db.sql("delete from calendar_cancelled where event_id = ?").param(event).update();
		db.sql("delete from account where email = ?").param(HIS_ADDRESS).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private MockHttpServletResponse chooses(String contents) throws Exception {
		return http.perform(ACalendarOfACase.choosing("{\"contents\":\"" + contents + "\"}").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie))).andReturn().getResponse();
	}

	/** Two first choices end in ONE calendar, under the address the first of them made, holding the later choice. */
	@Test
	void twoFirstChoicesAtOnceEndInOneCalendar() throws Exception {
		ExecutorService sending = Executors.newSingleThreadExecutor();
		String hash = SecretToken.fresh().hash();

		try (AHeldTransaction first = new AHeldTransaction(pool)) {
			first.db().sql("insert into calendar_address (competitor_id, contents, salt, token_hash) values (?, 'mine', ?, ?)")
					.params(him, SecretToken.fresh().secret(), hash).update();
			assertThat(first.behind()).isZero();

			Future<MockHttpServletResponse> second = sending.submit(() -> chooses("whole"));

			first.untilBehind(1, List.of(second));
			first.commit();

			assertThat(second.get().getStatus()).isEqualTo(200);
			assertThat(second.get().getContentAsString()).contains("\"contents\":\"whole\"");
		}
		finally {
			sending.shutdownNow();
		}

		assertThat(db.sql("select contents || ' ' || token_hash from calendar_address where competitor_id = ?").param(him)
				.query(String.class).list()).containsExactly("whole " + hash);
	}

	/**
	 * AN EVENT IS DELETED WHILE A MEMBER GOING TO IT IS HELD BY SOMEBODY ELSE, and does not wait for him. A comment of his
	 * holds him first and asks for the event after ({@code CommentWriteApi}); a deletion that held the event and asked
	 * for him would stand with it each behind the other.
	 */
	@Test
	void aDeletionOfAnEventDoesNotWaitForAMember() throws Exception {
		assertThat(chooses("mine").getStatus()).isEqualTo(200);

		try (AHeldTransaction holdingHim = new AHeldTransaction(pool);
				AHeldTransaction deleting = new AHeldTransaction(pool)) {
			holdingHim.db().sql("select id from competitor where id = ? for update").param(him).query(Long.class).single();
			deleting.db().sql("set local lock_timeout = '3s'").update();

			assertThat(deleting.db().sql("delete from btl_event where id = ?").param(event).update()).isOne();
			deleting.commit();
		}

		assertThat(db.sql("select count(*) from calendar_cancelled where event_id = ? and competitor_id = ?")
				.params(event, him).query(Long.class).single()).isOne();
	}
}
