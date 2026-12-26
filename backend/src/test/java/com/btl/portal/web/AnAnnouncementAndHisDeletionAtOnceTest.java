package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import javax.sql.DataSource;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * AN ANNOUNCEMENT AND THE DELETION OF THE MEMBER WHO MAKES IT MEET, IN BOTH ORDERS, each forced and not waited for.
 * The deletion goes through whichever came first; the announcement behind it is answered as an address that is not
 * there, with a calendar of his and without one.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class AnAnnouncementAndHisDeletionAtOnceTest {

	private static final String HIS_NUMBER = "001345";

	private static final String HIS_ADDRESS = "najava-i-brisanje@primer.rs";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@Autowired
	private Clock clock;

	@Autowired
	private TransactionTemplate transaction;

	@Autowired
	private CompetitorWriteApi members;

	private long him;

	private long event;

	private long race;

	private String cookie;

	@BeforeEach
	void aMemberAndARaceAhead() {
		him = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values (?, 'Najavljen', 'Clan', 'M', date '1980-01-01',"
						+ " (select id from place where rank = 1), 2027, '0011aabbccdd1345', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.param(HIS_NUMBER).query(Long.class).single();
		HeldOn.activeAt(db, him, ZonedDateTime.now(clock).withZoneSameInstant(SeasonClock.ZONE));
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Najavljen', 'Clan',"
				+ " ?, (select id from role where code = 'competitor'), ?)").params(HIS_ADDRESS, him).update();
		cookie = ASessionOfACase.openFor(db, HIS_ADDRESS, clock.instant()).secret();
		event = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
						+ " ('najava-i-brisanje', 'Najava', date '2099-05-05', (select id from place where rank = 1),"
						+ " 'race', false, '', '') returning id").query(Long.class).single();
		race = db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, 'Najavljena', false, date '2099-05-05', 'length', 0, 10, 0, 0) returning id")
				.param(event).query(Long.class).single();
	}

	@AfterEach
	void takeThemBackOut() {
		db.sql("delete from btl_event where id = ?").param(event).update();
		db.sql("delete from calendar_cancelled where event_id = ?").param(event).update();
		db.sql("delete from account where email = ?").param(HIS_ADDRESS).update();
		db.sql("delete from competitor where id = ?").param(him).update();
	}

	private void his(boolean calendar, String verb) {
		if (calendar) {
			db.sql("insert into calendar_address (competitor_id, contents, salt, token_hash) values (?, 'mine', ?, ?)")
					.params(him, "a".repeat(43), "c".repeat(64)).update();
		}

		if (verb.equals("DELETE")) {
			db.sql("insert into attending (race_id, competitor_id) values (?, ?)").params(race, him).update();
		}
	}

	private int says(String verb) throws Exception {
		var asking = verb.equals("PUT") ? put("/api/attendance/" + race) : delete("/api/attendance/" + race);

		return http.perform(asking.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse().getStatus();
	}

	private long rowsOfHim() {
		return db.sql("select (select count(*) from competitor where id = :him) + (select count(*) from attending where"
						+ " competitor_id = :him) + (select count(*) from calendar_address where competitor_id = :him)")
				.param("him", him).query(Long.class).single();
	}

	@ParameterizedTest
	@CsvSource({"PUT, true", "PUT, false", "DELETE, true", "DELETE, false"})
	void behindTheDeletionOfHimItIsAnAddressThatIsNotThere(String verb, boolean calendar) throws Exception {
		his(calendar, verb);
		ExecutorService sending = Executors.newSingleThreadExecutor();

		try {
			List<Future<Integer>> sent = transaction.execute(deleting -> {
				members.holdHimAndEveryMemberHisGoingTouches(him);
				Future<Integer> announcement = sending.submit(() -> says(verb));

				try {
					long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);

					while (BlockedBehindThisHold.count(db) < 1 && !announcement.isDone() && System.nanoTime() < until) {
						Thread.sleep(20);
					}
				} catch (InterruptedException interrupted) {
					throw new IllegalStateException(interrupted);
				}

				members.takeAwayWithoutAWord(him);

				return List.of(announcement);
			});

			assertThat(sent.getFirst().get(20, TimeUnit.SECONDS)).isEqualTo(404);
		} finally {
			sending.shutdownNow();
		}

		assertThat(rowsOfHim()).isZero();
	}

	/** Stopped on the row of his calendar, the last thing it writes, so the deletion comes while it is under way. */
	@ParameterizedTest
	@CsvSource({"PUT", "DELETE"})
	void theDeletionThatComesWhileItIsUnderWayWaitsForIt(String verb) throws Exception {
		his(true, verb);
		ExecutorService sending = Executors.newFixedThreadPool(2);

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("select competitor_id from calendar_address where competitor_id = ? for update").param(him)
					.query(Long.class).single();
			Future<Integer> announcement = sending.submit(() -> says(verb));
			holding.untilBehind(1, List.of(announcement));

			Future<?> deletion = sending.submit(() -> transaction.executeWithoutResult(
					deleting -> members.takeAwayWithoutAWord(him)));
			holding.untilBehind(2, List.of(announcement, deletion));
			holding.commit();

			assertThat(announcement.get(20, TimeUnit.SECONDS)).isEqualTo(204);
			deletion.get(20, TimeUnit.SECONDS);
		} finally {
			sending.shutdownNow();
		}

		assertThat(rowsOfHim()).isZero();
	}
}
