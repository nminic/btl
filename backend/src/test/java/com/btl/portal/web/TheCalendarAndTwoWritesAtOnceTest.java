package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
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
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

/** The moments at which two writes of a calendar can meet, each forced and not waited for. */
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

	@Autowired
	private TransactionTemplate transaction;

	@Autowired
	private RaceWriteApi races;

	@Autowired
	private EventWriteApi events;

	private long him;

	private long event;

	/** Entered before his, so that „an event” and „his event” are not one row. */
	private long otherEvent;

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
		otherEvent = db.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link) values"
						+ " ('kalendar-drugi', 'Drugi', date '2099-06-06', (select id from place where rank = 1),"
						+ " 'race', false, '', '') returning id").query(Long.class).single();
		db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
				+ " descent_m) values (?, 'Tudja', false, date '2099-06-06', 'length', 0, 10, 0, 0)").param(otherEvent)
				.update();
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
		db.sql("delete from btl_event where id = ?").param(otherEvent).update();
		db.sql("delete from calendar_cancelled where event_id in (?, ?)").params(event, otherEvent).update();
		db.sql("delete from account where email = 'kalendar-urednik@primer.rs'").update();
		db.sql("delete from account where email = ?").param(HIS_ADDRESS).update();
		db.sql("delete from competitor where id = ?").param(him).update();
		db.sql("delete from message where to_id in (select id from competitor where member_number = '001346')").update();
		db.sql("delete from competitor where member_number = '001346'").update();
	}

	private MockHttpServletResponse chooses(String contents) throws Exception {
		return http.perform(ACalendarOfACase.choosing("{\"contents\":\"" + contents + "\"}").with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie))).andReturn().getResponse();
	}

	private int says(HttpMethod verb, long race) throws Exception {
		return http.perform(request(verb, "/api/attendance/" + race).with(csrf())
				.cookie(new Cookie(SessionCookie.NAME, cookie))).andReturn().getResponse().getStatus();
	}

	private long theRaceHeIsGoingTo() {
		return db.sql("select id from race where event_id = ? and name = 'Istovremena'").param(event).query(Long.class)
				.single();
	}

	private long anotherRaceOfTheEvent() {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
				+ " descent_m) values (?, 'Druga', false, date '2099-05-05', 'length', 0, 21, 0, 0) returning id")
				.param(event).query(Long.class).single();
	}

	private long toldOfAsGone() {
		return db.sql("select count(*) from calendar_cancelled where event_id = ?").param(event).query(Long.class)
				.single();
	}

	/**
	 * HE SAYS HE IS GOING TO A RACE WHILE SOMETHING OF ITS EVENT IS BEING DELETED. The announcement waits for the
	 * deletion and then speaks of what stands: a deleted race or event is an address that is not there, and what his
	 * calendar was told of the other race of the event is forgotten, because the event is in it again.
	 */
	@ParameterizedTest
	@CsvSource({"THE_OTHER_RACE, 204", "THE_RACE_HE_SAYS, 404", "THE_EVENT, 404"})
	void anAnnouncementBehindADeletionSpeaksOfWhatStands(Deleted what, int answer) throws Exception {
		assertThat(chooses("mine").getStatus()).isEqualTo(200);
		long first = theRaceHeIsGoingTo();
		long said = anotherRaceOfTheEvent();
		ExecutorService sending = Executors.newSingleThreadExecutor();

		try {
			Future<Integer> announcement = transaction.execute(deleting -> {
				switch (what) {
					case THE_OTHER_RACE -> races.remove(first);
					case THE_RACE_HE_SAYS -> races.remove(said);
					case THE_EVENT -> events.remove(event);
				}

				Future<Integer> sent = sending.submit(() -> says(HttpMethod.PUT, said));
				long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);

				while (BlockedBehindThisHold.count(db) < 1 && !sent.isDone() && System.nanoTime() < until) {
					pause();
				}

				return sent;
			});

			assertThat(announcement.get(20, TimeUnit.SECONDS)).isEqualTo(answer);
		}
		finally {
			sending.shutdownNow();
		}

		/* A deleted event is told to the whole calendar and to him; a deleted race he did not go to, to nobody. */
		assertThat(toldOfAsGone()).isEqualTo(what == Deleted.THE_EVENT ? 2 : 0);
	}

	private enum Deleted {
		THE_OTHER_RACE, THE_RACE_HE_SAYS, THE_EVENT
	}

	private static void pause() {
		try {
			Thread.sleep(20);
		} catch (InterruptedException interrupted) {
			throw new IllegalStateException(interrupted);
		}
	}

	/** And the other way round: the deletion waits for him, and then sees what he said or took back. */
	@ParameterizedTest
	@CsvSource({"PUT", "DELETE"})
	void aDeletionOfARaceBehindAnAnnouncementSeesIt(String verb) throws Exception {
		assertThat(chooses("mine").getStatus()).isEqualTo(200);
		long first = theRaceHeIsGoingTo();
		/* He says he goes to another race, or takes back the only one he said and the one that is then deleted. */
		long said = verb.equals("PUT") ? anotherRaceOfTheEvent() : first;
		if (verb.equals("DELETE")) {
			anotherRaceOfTheEvent();
		}
		ExecutorService sending = Executors.newFixedThreadPool(2);

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("select competitor_id from calendar_address where competitor_id = ? for update").param(him)
					.query(Long.class).single();
			Future<Integer> announcement = sending.submit(() -> says(HttpMethod.valueOf(verb), said));
			holding.untilBehind(1, List.of(announcement));

			Future<?> deletion = sending.submit(() -> races.remove(first));
			holding.untilBehind(2, List.of(announcement, deletion));
			holding.commit();

			assertThat(announcement.get(20, TimeUnit.SECONDS)).isEqualTo(204);
			deletion.get(20, TimeUnit.SECONDS);
		}
		finally {
			sending.shutdownNow();
		}

		assertThat(toldOfAsGone()).isZero();
	}

	/** Two who only need the event to stay, as two announcements of it are, do not wait for each other. */
	@ParameterizedTest
	@CsvSource({"for share", "for key share"})
	void anAnnouncementDoesNotWaitForOneWhoOnlyNeedsTheEventToStay(String strength) throws Exception {
		ExecutorService sending = Executors.newSingleThreadExecutor();

		try (AHeldTransaction holding = new AHeldTransaction(pool)) {
			holding.db().sql("select id from btl_event where id = ? " + strength).param(event).query(Long.class).single();

			assertThat(sending.submit(() -> says(HttpMethod.PUT, theRaceHeIsGoingTo())).get(10, TimeUnit.SECONDS))
					.isEqualTo(204);
		}
		finally {
			sending.shutdownNow();
		}
	}

	/**
	 * AN EVENT BROUGHT BACK BY HAND, WITH ITS ANNOUNCEMENTS, AND THEN HE AND IT ARE DELETED AT ONCE. What was told of
	 * its first deletion would be held by both deletions, each behind the other; it is forgotten when the event is put
	 * back, so neither waits on it. The steps of the deletion of a member are written out, to stop between them.
	 */
	@Test
	void anEventPutBackAndItsMemberAreDeletedAtOnce() throws Exception {
		assertThat(chooses("mine").getStatus()).isEqualTo(200);
		long race = theRaceHeIsGoingTo();
		db.sql("delete from btl_event where id = ?").param(event).update();
		assertThat(toldOfAsGone()).isEqualTo(2);

		db.sql("insert into btl_event (id, slug, name, date, place_id, kind, featured, description, link) values"
				+ " (?, 'kalendar-istovremeno', 'Istovremeni', date '2099-05-05', (select id from place where rank = 1),"
				+ " 'race', false, '', '')").param(event).update();
		db.sql("insert into race (id, event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
				+ " descent_m) values (?, ?, 'Istovremena', false, date '2099-05-05', 'length', 0, 10, 0, 0)")
				.params(race, event).update();
		db.sql("insert into attending (race_id, competitor_id) values (?, ?)").params(race, him).update();
		assertThat(toldOfAsGone()).isZero();

		ExecutorService sending = Executors.newSingleThreadExecutor();

		try (AHeldTransaction deletingHim = new AHeldTransaction(pool)) {
			deletingHim.db().sql("delete from attending where competitor_id = ?").param(him).update();
			Future<Integer> deletingIt = sending
					.submit(() -> db.sql("delete from btl_event where id = ?").param(event).update());
			deletingHim.untilBehind(1, List.of(deletingIt));

			deletingHim.db().sql("delete from calendar_address where competitor_id = ?").param(him).update();
			deletingHim.commit();

			assertThat(deletingIt.get(20, TimeUnit.SECONDS)).isOne();
		}
		finally {
			sending.shutdownNow();
		}
	}

	/**
	 * A RING OF THREE (review of PR 1046). His activation holds the older member who brought him and then him; an edit
	 * of a race holds the event and waits for that older member, who ran it; he says he is going to another race of the
	 * event. He must not hold his own row while he waits for the event, or each stands behind the next. The two holds
	 * of the activation are written out, to stop between them.
	 */
	@Test
	void anActivationAnEditOfARaceAndHisAnnouncementDoNotStandInARing() throws Exception {
		long older = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values ('001346', 'Stariji', 'Clan', 'M', date '1970-01-01',"
						+ " (select id from place where rank = 1), 2027, '0011aabbccdd1346', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id").query(Long.class).single();
		long run = theRaceHeIsGoingTo();
		long other = anotherRaceOfTheEvent();
		db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds, points)"
				+ " select ?, id, date, 10, 0, 0, 3600, 5 from race where id = ?").params(older, run).update();
		db.sql("insert into account (first_name, last_name, email, role_id) values ('Ured', 'Nik',"
				+ " 'kalendar-urednik@primer.rs', (select id from role where code = 'moderator'))").update();
		db.sql("insert into account_admin_right (account_id, right_code) select id, 'entity:events' from account where"
				+ " email = 'kalendar-urednik@primer.rs'").update();
		Cookie editor = new Cookie(SessionCookie.NAME,
				ASessionOfACase.openFor(db, "kalendar-urednik@primer.rs", clock.instant()).secret());
		ExecutorService sending = Executors.newFixedThreadPool(2);

		try (AHeldTransaction activation = new AHeldTransaction(pool)) {
			activation.db().sql("select id from competitor where id = ? for no key update").param(older)
					.query(Long.class).single();
			Future<Integer> edit = sending.submit(() -> http.perform(put("/api/races/" + run).with(csrf()).cookie(editor)
					.contentType(MediaType.APPLICATION_JSON).content("{\"eventId\":" + event + ",\"name\":\"Istovremena\","
							+ "\"renamed\":false,\"date\":\"2099-05-05\",\"kind\":\"length\",\"limitSeconds\":null,"
							+ "\"distanceKm\":12,\"ascentM\":0,\"descentM\":0,\"startTime\":\"\",\"cutoffSeconds\":0}")).andReturn().getResponse().getStatus());
			activation.untilBehind(1, List.of(edit));
			Future<Integer> announcement = sending.submit(() -> says(HttpMethod.PUT, other));
			activation.untilBehind(2, List.of(edit, announcement));

			activation.db().sql("select id from competitor where id = ? for update").param(him).query(Long.class).single();
			activation.commit();

			assertThat(edit.get(20, TimeUnit.SECONDS)).isEqualTo(200);
			assertThat(announcement.get(20, TimeUnit.SECONDS)).isEqualTo(204);
		}
		finally {
			sending.shutdownNow();
		}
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
