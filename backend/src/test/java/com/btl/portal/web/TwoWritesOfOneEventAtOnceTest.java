package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.scoring.BtlScoreCalculator;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

/**
 * TWO WRITES OF ONE EVENT'S RACES AT ONE INSTANT, EACH MEASURED WITH THE OTHER ALREADY IN THE DATABASE
 * (PENDING: review of PR 504, S1, and review of PR 577).
 *
 * <p><b>The rule they all keep.</b> A race is written under its event's row, held {@code FOR NO KEY UPDATE} from the
 * first question to the commit, the way the approval of a member's run holds it
 * ({@code TheDayOfAnEvent#theEventHeldForThisWrite}). The event's day is the day of its first race
 * (owner, 10.08.2026), and the write that sets it works it out from the races it READ, so a writer that
 * read before another one committed sets a day the other's race contradicts. The schema refuses that
 * outcome at COMMIT (V29's deferred trigger), which reached an administrator as a 500 after the form was
 * filled in. A second change of one race with a form from before the first read the race as it WAS, and
 * its recount compared the form with that: a form that put the old measure back was „nothing moved", and
 * the runs stayed at the measure the first change left them on.
 *
 * <p><b>The other writer is simulated by a transaction of the case's own, and that is deliberate.</b> The
 * approval of a run on a race the calendar does not hold is a long road (a member, a submission, a queue
 * row, a moderator) and what matters here is only what it does to the event: it takes the event row, puts
 * a race on an earlier day, and moves the event's day to it. {@link AHeldTransaction} does exactly that
 * in three statements, and commits when the case says, so the order is the case's and not the
 * scheduler's.
 *
 * <p><b>Failures are answers, not exceptions.</b> A transaction that the schema refuses at commit throws
 * out of {@code MockMvc.perform}; a real server answers 500 for it. {@link #answered} turns the exception
 * into that 500 and keeps its message, so a broken rule fails on the status the case asserts and says what
 * the database said.
 *
 * <p><b>NOT {@code @Transactional}</b>: the writers are different connections and their rows are real
 * commits, taken back out by {@link #andNothingOfItIsLeftBehind}. The clock is fixed in October 2027,
 * where 2027 runs and nothing is frozen, which is what a recount needs.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class TwoWritesOfOneEventAtOnceTest {

	/** Distinct from every other fixture's, on purpose: these rows are committed. */
	private static final String THE_NUMBER = "000988";

	private static final String THE_MODERATOR = "dve-trke-odjednom-moderator@primer.rs";

	private static final String THE_SUPERADMIN = "dve-trke-odjednom-superadmin@primer.rs";

	private static final String THE_ADDRESS = "dve-trke-odjednom-2027";

	private static final String THE_COPY = "maraton-dve-trke-2028";

	/** A name no event of any fixture carries. */
	private static final String A_NEW_SERIES = "Staza dva unosa";

	private static final LocalDate THE_MARATHONS_DAY = LocalDate.parse("2027-05-09");

	/** A week before it, in the same year, so the event's address does not move with its day. */
	private static final LocalDate THE_EARLIER_DAY = LocalDate.parse("2027-05-02");

	@TestConfiguration(proxyBeanMethods = false)
	static class TheClockTheseCasesUse {

		@Bean
		@Primary
		Clock aClockInOctober2027() {
			return Clock.fixed(Instant.parse("2027-10-15T10:00:00Z"), ZoneOffset.UTC);
		}
	}

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private Clock clock;

	@Autowired
	private DataSource pool;

	/** What the requests threw, by message: an exception out of {@code perform} is a 500. */
	private final List<String> thrown = new CopyOnWriteArrayList<>();

	/** And what they answered, the last one last. */
	private final List<String> said = new CopyOnWriteArrayList<>();

	private long runner;

	private long event;

	private long marathon;

	private long run;

	private String cookie;

	@BeforeEach
	void aMarathonWithOneCountedRun() {
		thrown.clear();
		said.clear();

		db.sql("insert into btl_event (slug, name, date, place_id, city, country_id, kind, featured,"
						+ " description, link) values (?, 'Maraton dve trke', ?,"
						+ " (select id from place where rank = 1), null, null, 'race', false, '', '')")
				.params(THE_ADDRESS, THE_MARATHONS_DAY).update();

		event = db.sql("select id from btl_event where slug = ?").param(THE_ADDRESS)
				.query(Long.class).single();

		marathon = db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
						+ " distance_km, ascent_m, descent_m) values (?, 'Maraton', false, ?, 'length', 0,"
						+ " cast('42.2' as numeric), 300, 280) returning id")
				.params(event, THE_MARATHONS_DAY).query(Long.class).single();

		runner = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio,"
						+ " profile_hidden, birthday_shown, father_name, address, shirt_size,"
						+ " health_statement_at) values (?, 'Dvaput', 'Trkac', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, '0011aabbccddee88', '',"
						+ " false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"
						+ " returning id")
				.param(THE_NUMBER).query(Long.class).single();

		run = db.sql("insert into result (competitor_id, race_id, race_date, distance_km, ascent_m,"
						+ " descent_m, seconds, points) select ?, id, date, cast('42.2' as numeric), 300, 280,"
						+ " 12600, ? from race where id = ? returning id")
				.params(runner, counted("42.2"), marathon).query(Long.class).single();

		db.sql("insert into account (first_name, last_name, email, role_id) values ('Mod', 'Eratorka', ?,"
						+ " (select id from role where code = 'moderator'))")
				.param(THE_MODERATOR).update();
		db.sql("insert into account_admin_right (account_id, right_code)"
						+ " values ((select id from account where email = ?), 'entity:events')")
				.param(THE_MODERATOR).update();

		SecretToken session = ASessionOfACase.openFor(db, THE_MODERATOR, clock.instant());

		cookie = session.secret();
	}

	/** Real commits, so a real delete, children before parents. */
	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from message where to_id = ?").param(runner).update();
		db.sql("delete from verification where competitor_id = ?").param(runner).update();
		db.sql("delete from ducat_award where competitor_id = ?").param(runner).update();
		db.sql("delete from result where competitor_id = ?").param(runner).update();
		db.sql("delete from result_submission where competitor_id = ?").param(runner).update();
		db.sql("delete from account_session where account_id = (select id from account where email = ?)")
				.param(THE_SUPERADMIN).update();
		db.sql("delete from account where email = ?").param(THE_SUPERADMIN).update();
		db.sql("delete from race where event_id = ? or event_id in (select id from btl_event where name in (?, upper(?)))")
				.params(event, A_NEW_SERIES, A_NEW_SERIES).update();
		db.sql("delete from btl_event where id = ? or slug = ? or name in (?, upper(?))")
				.params(event, THE_COPY, A_NEW_SERIES, A_NEW_SERIES).update();
		db.sql("delete from competitor where id = ?").param(runner).update();
		db.sql("delete from account_session where account_id = (select id from account where email = ?)")
				.param(THE_MODERATOR).update();
		db.sql("delete from account_admin_right where account_id = (select id from account where email = ?)")
				.param(THE_MODERATOR).update();
		db.sql("delete from account where email = ?").param(THE_MODERATOR).update();
	}

	/**
	 * A SECOND CHANGE OF ONE RACE WITH A FORM FROM BEFORE THE FIRST IS RECOUNTED AGAINST WHAT THE FIRST LEFT.
	 * The marathon is 42.2 km and has one counted run. One administrator saves 42.195; another, whose screen
	 * still shows 42.2, saves it back. The second form is the race as it WAS, so a write that compared it with
	 * the race as it was when it began would find nothing moved and leave the run at 42.195 on a race of
	 * 42.2. Forced: the event row is held, the first change is sent and waited for, then the second.
	 */
	@Test
	void aSecondChangeSentFromTheOldScreenRecountsTheRunTheFirstOneMoved() throws Exception {
		List<Integer> both = twoChangesBehindTheEvent(
				() -> change(marathon, ofALength("Maraton", THE_MARATHONS_DAY, "42.195")),
				() -> change(marathon, ofALength("Maraton", THE_MARATHONS_DAY, "42.2")));

		assertThat(both)
				.as("each change is taken; what the database said otherwise: " + thrown)
				.containsExactly(200, 200);
		assertThat(db.sql("select distance_km from race where id = ?").param(marathon)
				.query(BigDecimal.class).single())
				.as("the race stands at what the second form said")
				.isEqualByComparingTo("42.2");
		assertThat(db.sql("select distance_km from result where id = ?").param(run)
				.query(BigDecimal.class).single())
				.as("the run stands at the race's measure, and not at what the first change left")
				.isEqualByComparingTo("42.2");
		assertThat(db.sql("select points from result where id = ?").param(run)
				.query(BigDecimal.class).single())
				.as("and is counted at it")
				.isEqualByComparingTo(counted("42.2"));
	}

	/**
	 * A RACE ADDED WHILE ANOTHER WRITER IS PUTTING AN EARLIER ONE ON THE SAME EVENT LEAVES THE EVENT ON THE
	 * EARLIER DAY (PENDING, review of PR 577). The other writer holds the event row, puts a race a week
	 * before the marathon and moves the event's day to it; the addition, which had read the event before,
	 * works out its day from the races it saw (the marathon alone) and used to write that day over the
	 * earlier one, which the schema refuses at commit as a 500.
	 */
	@Test
	void aRaceAddedWhileAnEarlierOneIsBeingPutOnTheEventLeavesTheEventOnTheEarlierDay() throws Exception {
		List<Integer> answers = oneRequestBehindAnApprovalOfAnEarlierRace(
				() -> added("Polumaraton", THE_MARATHONS_DAY, "21.1"));

		assertThat(answers)
				.as("the race is added; what the database said otherwise: " + thrown)
				.containsExactly(201);
		assertThat(db.sql("select count(*) from race where event_id = ?").param(event)
				.query(Long.class).single())
				.as("the marathon, the earlier race and the one added")
				.isEqualTo(3);
		assertThat(theEventsDay()).isEqualTo(THE_EARLIER_DAY);
	}

	/**
	 * AND THE SAME FOR TAKING A RACE OUT: the marathon is deleted while the earlier race is being put on its
	 * event. Its write works out the day from the races that remain, which it read before the earlier one
	 * existed (none), and so keeps the day it read for the event. The earlier race is the first race now.
	 */
	@Test
	void aRaceDeletedWhileAnEarlierOneIsBeingPutOnTheEventLeavesTheEventOnTheEarlierDay() throws Exception {
		List<Integer> answers = oneRequestBehindAnApprovalOfAnEarlierRace(() -> deleted(marathon));

		assertThat(answers)
				.as("the race is deleted; what the database said otherwise: " + thrown)
				.containsExactly(204);
		assertThat(db.sql("select count(*) from race where event_id = ?").param(event)
				.query(Long.class).single())
				.as("only the earlier race is left")
				.isOne();
		assertThat(theEventsDay()).isEqualTo(THE_EARLIER_DAY);
	}

	/**
	 * AND THE SAME FOR CHANGING A RACE: the marathon is saved with a new name, on its own day, while the
	 * earlier race is being put on its event. Its write works out the day from the races it read (none but
	 * itself, which it leaves out) and would keep the day it read for the event. This is the case that a
	 * lock on the RACE alone cannot answer: the other writer never touches the marathon's row.
	 */
	@Test
	void aRaceChangedWhileAnEarlierOneIsBeingPutOnTheEventLeavesTheEventOnTheEarlierDay() throws Exception {
		List<Integer> answers = oneRequestBehindAnApprovalOfAnEarlierRace(
				() -> change(marathon, ofALength("Maraton, preimenovan", THE_MARATHONS_DAY, "42.2")));

		assertThat(answers)
				.as("the race is changed; what the database said otherwise: " + thrown)
				.containsExactly(200);
		assertThat(db.sql("select name from race where id = ?").param(marathon).query(String.class).single())
				.as("and it is the change that was asked for")
				.isEqualTo("Maraton, preimenovan");
		assertThat(theEventsDay()).isEqualTo(THE_EARLIER_DAY);
	}

	/**
	 * A CHANGE OF A RACE THAT IS DELETED WHILE IT WAITS IS A 404, NOT A 500. The change takes the event first
	 * and reads the race after, so a race gone in the meantime is a race that is not there, the answer of an
	 * address that maps nothing.
	 */
	@Test
	void aChangeOfARaceDeletedWhileItWaitsForTheEventIsAnAddressThatMapsNothing() throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theEvent = new AHeldTransaction(pool)) {
			holdTheEvent(theEvent);

			submitted.add(requests.submit(() -> change(marathon,
					ofALength("Maraton", THE_MARATHONS_DAY, "42.195"))));
			theEvent.untilBehind(1, submitted);

			theEvent.db().sql("delete from race where id = ?").param(marathon).update();
			theEvent.commit();

			assertThat(submitted.get(0).get(30, TimeUnit.SECONDS))
					.as("the race was gone when the change got the event; what the database said: " + thrown)
					.isEqualTo(404);
		} finally {
			requests.shutdownNow();
		}
	}

	/**
	 * A COPY SAVED WHILE THE EVENT IT WAS COPIED FROM IS BEING DELETED IS WRITTEN WITH NO TIE, and is not a 500.
	 * The deletion has taken the row and has not committed, so the write that names it waits; read without the
	 * hold, the row would still be there to name and its key would be gone by the time the tie is checked.
	 */
	@Test
	void aCopyOfAnEventBeingDeletedIsWrittenAndTiedToNothing() throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theDeletion = new AHeldTransaction(pool)) {
			theDeletion.db().sql("delete from btl_event where id = ?").param(event).update();

			submitted.add(requests.submit(() -> copied(event)));
			theDeletion.untilBehind(1, submitted);
			theDeletion.commit();

			assertThat(submitted.get(0).get(30, TimeUnit.SECONDS))
					.as("the source was gone when the copy got to it; what the database said: " + thrown)
					.isEqualTo(201);
		} finally {
			requests.shutdownNow();
		}

		assertThat(db.sql("select count(*) from btl_event where slug = ? and copied_from is null").param(THE_COPY)
				.query(Long.class).single()).isOne();
	}

	/**
	 * AN EVENT ENTERED WHILE ANOTHER YEAR OF ITS RACE IS BEING MADE is tied to it (PDL, 26.12.2026). Nothing of the name
	 * stands yet, so there is no row to wait at: the other writer, an approval or a second administrator, has the turn of
	 * the links and has not committed its event, and an event entered without a turn would not see it.
	 */
	@Test
	void anEventEnteredWhileAnotherYearOfItsRaceIsBeingMadeFollowsIt() throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();
		long other;

		try (AHeldTransaction theOther = new AHeldTransaction(pool)) {
			TheEditionsOfAName.oneWriterOfTheLinksAtATime(theOther.db());
			other = anEdition(theOther.db(), A_NEW_SERIES.toUpperCase(), "2027-05-02", null);

			submitted.add(requests.submit(() -> entered(LocalDate.parse("2028-05-07"))));
			theOther.untilBehind(1, submitted);
			theOther.commit();

			assertThat(submitted.get(0).get(30, TimeUnit.SECONDS))
					.as("what the database said: " + thrown).isEqualTo(201);
		} finally {
			requests.shutdownNow();
		}

		assertThat(whatItFollows("staza-dva-unosa-2028")).isEqualTo(other);
	}

	/**
	 * AND ONE ENTERED WHILE AN EDITION OF ITS RACE IS BEING DELETED waits for the deletion before it writes anything, and
	 * is tied to what stands. The deletion holds the edition and the one copied from it ({@code EventWriteApi.remove}),
	 * and the event goes between the two: named the first and then come for the second, it would close a circle with it.
	 */
	@Test
	void anEventEnteredWhileAnEditionItWouldFollowIsBeingDeletedIsTiedToWhatStands() throws Exception {
		long earlier = anEdition(db, A_NEW_SERIES, "2027-05-02", null);
		long later = anEdition(db, A_NEW_SERIES, "2029-05-06", earlier);
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theDeletion = new AHeldTransaction(pool)) {
			theDeletion.db().sql("select id from btl_event where id = ? or copied_from = ? order by id"
					+ " for no key update").params(earlier, earlier).query(Long.class).list();

			submitted.add(requests.submit(() -> entered(LocalDate.parse("2028-05-07"))));
			theDeletion.untilBehind(1, submitted);

			assertThatNoException().isThrownBy(() -> {
				theDeletion.db().sql("delete from btl_event where id = ?").param(earlier).update();
				theDeletion.commit();
			});

			assertThat(submitted.get(0).get(30, TimeUnit.SECONDS))
					.as("what the database said: " + thrown).isEqualTo(201);
		} finally {
			requests.shutdownNow();
		}

		assertThat(whatItFollows("staza-dva-unosa-2028")).isNull();
		assertThat(db.sql("select slug from btl_event where id = (select copied_from from btl_event where id = ?)")
				.param(later).query(String.class).single()).isEqualTo("staza-dva-unosa-2028");
	}

	/**
	 * TWO NEIGHBOURS OF ONE LINE DELETED AT ONCE: the second waits for the first and then closes the line over what the
	 * first one handed to it, so the newest still reaches the oldest. The first deletion is the three statements
	 * {@code EventWriteApi.remove} makes of it, held uncommitted.
	 */
	@Test
	void twoNeighboursDeletedAtOnceLeaveTheRestOfTheLineTied() throws Exception {
		long oldest = anEdition(db, A_NEW_SERIES, "2026-05-02", null);
		long earlier = anEdition(db, A_NEW_SERIES, "2027-05-02", oldest);
		long later = anEdition(db, A_NEW_SERIES, "2028-05-07", earlier);
		long newest = anEdition(db, A_NEW_SERIES, "2029-05-06", later);
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theOther = new AHeldTransaction(pool)) {
			theOther.db().sql("select id from btl_event where id = ? or copied_from = ? order by id"
					+ " for no key update").params(later, later).query(Long.class).list();
			theOther.db().sql("update btl_event set copied_from = ? where id = ?").params(earlier, newest).update();
			theOther.db().sql("delete from btl_event where id = ?").param(later).update();

			submitted.add(requests.submit(() -> answered(() -> http.perform(delete("/api/events/" + earlier)
							.with(csrf()).cookie(new Cookie(SessionCookie.NAME, cookie)))
					.andReturn().getResponse())));
			theOther.untilBehind(1, submitted);
			theOther.commit();

			assertThat(submitted.get(0).get(30, TimeUnit.SECONDS))
					.as("what the database said: " + thrown).isEqualTo(204);
		} finally {
			requests.shutdownNow();
		}

		assertThat(db.sql("select copied_from from btl_event where id = ?").param(newest)
				.query((row, one) -> row.getObject(1, Long.class)).list().getFirst()).isEqualTo(oldest);
	}

	/**
	 * AND THE OTHER WAY ROUND: the earlier one is being deleted and the later one is asked for (review of PR 1058, round 2,
	 * N2). What the later one followed is read after the wait, since the first deletion has handed it on meanwhile.
	 */
	@Test
	void aLaterNeighbourDeletedWhileTheEarlierOneIsBeingDeletedLeavesTheRestOfTheLineTied() throws Exception {
		long oldest = anEdition(db, A_NEW_SERIES, "2026-05-02", null);
		long earlier = anEdition(db, A_NEW_SERIES, "2027-05-02", oldest);
		long later = anEdition(db, A_NEW_SERIES, "2028-05-07", earlier);
		long newest = anEdition(db, A_NEW_SERIES, "2029-05-06", later);

		assertThat(answerBehind(by -> aDeletionOf(by, earlier, later, oldest), () -> eventDeleted(later)))
				.as("what the database said: " + thrown).isEqualTo(204);

		assertThat(whatItFollows(newest)).isEqualTo(oldest);
	}

	/**
	 * TWO RACES THAT MOVE THE DAYS OF TWO EDITIONS OF ONE LINE AT ONCE are both written, and each then waits for its turn
	 * of the links holding nothing: both races are there to be seen and every event of the line can be taken from under
	 * them while the turn is held. The line is in the order of its days once both have had it.
	 */
	@Test
	void twoRacesThatMoveDaysOfOneLineAreWrittenAndThenTakeTurnsAtTheLink() throws Exception {
		long first = anEdition(db, A_NEW_SERIES, "2020-05-02", null);
		long second = anEdition(db, A_NEW_SERIES, "2021-05-02", first);
		long third = anEdition(db, A_NEW_SERIES, "2022-05-07", second);
		ExecutorService requests = Executors.newFixedThreadPool(2);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theTurn = new AHeldTransaction(pool)) {
			TheEditionsOfAName.oneWriterOfTheLinksAtATime(theTurn.db());

			submitted.add(requests.submit(() -> addedTo(third, "Prva", LocalDate.parse("2019-05-05"))));
			submitted.add(requests.submit(() -> addedTo(second, "Druga", LocalDate.parse("2021-06-06"))));
			theTurn.untilBehind(2, submitted);

			assertThat(theTurn.db().sql("select count(*) from race where event_id in (?, ?)").params(second, third)
					.query(Long.class).single()).isEqualTo(2);
			assertThatNoException().isThrownBy(() -> theTurn.db()
					.sql("select id from btl_event where id in (?, ?, ?) for update nowait")
					.params(first, second, third).query(Long.class).list());
			theTurn.commit();

			assertThat(List.of(submitted.get(0).get(30, TimeUnit.SECONDS), submitted.get(1).get(30, TimeUnit.SECONDS)))
					.as("what the database said: " + thrown).containsExactly(201, 201);
		} finally {
			requests.shutdownNow();
		}

		assertThat(whatItFollows(third)).isNull();
		assertThat(whatItFollows(first)).isEqualTo(third);
		assertThat(whatItFollows(second)).isEqualTo(first);
	}

	/**
	 * A WRITER OF A RACE OF THE SAME EVENT, WHO TAKES NO TURN, IS NOT IN A CIRCLE WITH THE LINK BEING PUT RIGHT. He holds the
	 * event while the link waits for it, and then writes its address, as a race that moves its year does. The link holds
	 * the line before it writes a neighbour, so nothing of it stands in his way.
	 */
	@Test
	void aWriterOfTheSameEventIsNotInACircleWithItsLinkBeingPutRight() throws Exception {
		long first = anEdition(db, A_NEW_SERIES, "2021-05-02", null);
		long moved = anEdition(db, A_NEW_SERIES, "2022-05-07", first);
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theTurn = new AHeldTransaction(pool); AHeldTransaction theOther = new AHeldTransaction(pool)) {
			TheEditionsOfAName.oneWriterOfTheLinksAtATime(theTurn.db());
			submitted.add(requests.submit(() -> addedTo(moved, "Prva", LocalDate.parse("2019-05-05"))));
			theTurn.untilBehind(1, submitted);
			theOther.db().sql("select id from btl_event where id = ? for no key update").param(moved)
					.query(Long.class).single();
			theTurn.commit();
			theOther.untilBehind(1, submitted);

			assertThatNoException().isThrownBy(() -> theOther.db()
					.sql("update btl_event set slug = slug || '-b' where id = ?").param(moved).update());
			theOther.commit();

			assertThat(submitted.get(0).get(30, TimeUnit.SECONDS))
					.as("what the database said: " + thrown).isEqualTo(201);
		} finally {
			requests.shutdownNow();
		}

		assertThat(whatItFollows(moved)).isNull();
		assertThat(whatItFollows(first)).isEqualTo(moved);
	}

	/**
	 * AND A LINK THAT CANNOT BE PUT RIGHT LEAVES THE WRITE MADE AND ANSWERED AS MADE, an approval's as much as a race's,
	 * and says so in the log with the key of the event and what the database said.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"race", "approval"})
	void aLinkThatCannotBePutRightLeavesTheWriteAnswered(String write) throws Exception {
		long first = anEdition(db, A_NEW_SERIES, "2021-05-02", null);
		long moved = anEdition(db, A_NEW_SERIES, "2022-05-07", first);
		long item = write.equals("approval") ? aRunWaiting(LocalDate.parse("2019-05-05")) : 0;
		Logger logger = (Logger) LoggerFactory.getLogger(TheEditionsOfAName.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();
		int answer;

		db.sql("create function no_link_is_written() returns trigger language plpgsql"
				+ " as 'begin raise exception ''no link is written''; end'").update();
		db.sql("create trigger no_link_is_written before update of copied_from on btl_event"
				+ " for each row execute function no_link_is_written()").update();
		heard.start();
		logger.addAppender(heard);

		try {
			answer = write.equals("race") ? addedTo(moved, "Prva", LocalDate.parse("2019-05-05")) : approvedOn(item, moved);
		} finally {
			logger.detachAppender(heard);
			db.sql("drop trigger no_link_is_written on btl_event").update();
			db.sql("drop function no_link_is_written()").update();
		}

		assertThat(answer).as("what the database said: " + thrown).isEqualTo(write.equals("race") ? 201 : 200);
		assertThat(db.sql("select count(*) from race where event_id = ?").param(moved).query(Long.class).single())
				.isEqualTo(1);
		assertThat(whatItFollows(moved)).isEqualTo(first);
		assertThat(heard.list).singleElement().satisfies(line -> {
			assertThat(line.getLevel()).isEqualTo(Level.WARN);
			assertThat(line.getFormattedMessage()).contains("event " + moved + " ");
			assertThat(line.getThrowableProxy()).isNotNull();
			assertThat(line.getThrowableProxy().getMessage()).contains("no link is written");
		});
	}

	/**
	 * THE ADDRESS A WRITE IS MOVING ITS EVENT TO IS TAKEN AFTER THE WRITE ASKED WHETHER IT WAS FREE, AND THE ANSWER IS
	 * THE ONE AN ADDRESS TAKEN BEFORE THE QUESTION GETS, on every road that moves an event to another year. The other
	 * writer is held open with the address written and not committed, so the question finds it free and the write stops
	 * at {@code btl_event_slug_unique} until he commits: the order is forced, on every run. The copy is the road that
	 * asks the index itself and always answered so.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"added", "changed", "deleted", "approved", "edited", "copied"})
	void anAddressTakenWhileAWriteMovesItsEventToItIsRefusedAndNothingIsWritten(String road) throws Exception {
		boolean forward = "deleted".equals(road);
		long mine = anEdition(db, A_NEW_SERIES, forward ? "2026-05-02" : "2027-05-02", null);
		long first = aRaceOf(mine, forward ? "2026-05-02" : "2027-05-02");
		if (forward) {
			aRaceOf(mine, "2027-05-02");
		}
		LocalDate earlier = LocalDate.parse("2026-05-02");
		long waiting = "approved".equals(road) ? aRunWaiting(earlier) : 0;
		List<String> before = theNewSeries();

		int answer = answerBehind(by -> takeTheAddress(by, forward ? 2027 : 2026), () -> switch (road) {
			case "added" -> addedTo(mine, "Druga", earlier);
			case "changed" -> change(first, ofALength("Prva", earlier, "10"));
			case "deleted" -> deleted(first);
			case "approved" -> approvedOn(waiting, mine);
			case "edited" -> eventDated(mine, earlier);
			case "copied" -> written(A_NEW_SERIES, earlier, mine);
			default -> throw new IllegalArgumentException(road);
		});

		assertThat(answer).as("what the database said: " + thrown).isEqualTo(409);
		assertThat(said.getLast()).contains("approved".equals(road)
				? "Trka bi pomerila događaj u godinu u kojoj" : "\"theAddressIsTaken\"");
		assertThat(theNewSeries()).as("part of the refused write stayed").isEqualTo(before);
		if ("approved".equals(road)) {
			assertThat(db.sql("select state from verification where id = ?").param(waiting)
					.query(String.class).single()).isEqualTo("waiting");
			assertThat(db.sql("select count(*) from result where competitor_id = ?").param(runner)
					.query(Long.class).single()).as("the marathon's run and no other").isOne();
		}
	}

	/**
	 * TWO EVENTS OF ONE NAME MOVED INTO ONE YEAR AT ONE INSTANT: one is written and the other refused. Both are made to
	 * ask about the address before either writes it, by holding it for a writer who then takes it back.
	 */
	@Test
	void ofTwoEventsOfOneNameMovedIntoOneYearAtOnceOneIsWrittenAndTheOtherRefused() throws Exception {
		long one = anEdition(db, A_NEW_SERIES, "2027-05-02", null);
		long two = anEdition(db, A_NEW_SERIES, "2027-06-06", null);
		LocalDate earlier = LocalDate.parse("2026-05-02");
		ExecutorService requests = Executors.newFixedThreadPool(2);
		List<Future<Integer>> submitted = new ArrayList<>();

		try {
			try (AHeldTransaction theOther = new AHeldTransaction(pool)) {
				takeTheAddress(theOther.db(), 2026);
				submitted.add(requests.submit(() -> addedTo(one, "Prva", earlier)));
				submitted.add(requests.submit(() -> addedTo(two, "Prva", earlier)));
				theOther.untilBehind(2, submitted);
			}

			assertThat(List.of(submitted.get(0).get(30, TimeUnit.SECONDS), submitted.get(1).get(30, TimeUnit.SECONDS)))
					.as("what the database said: " + thrown)
					.containsExactlyInAnyOrder(201, 409);
			assertThat(db.sql("select count(*) from race where event_id in (?, ?)").params(one, two)
					.query(Long.class).single()).as("the refused one wrote no race").isOne();
			assertThat(db.sql("select count(*) from btl_event where id in (?, ?) and slug like 'dva-unosa-%'")
					.params(one, two).query(Long.class).single()).as("and kept its address").isOne();
		} finally {
			requests.shutdownNow();
		}
	}

	/**
	 * ONLY THE ADDRESS IS ANSWERED AS A TAKEN ADDRESS: another refusal of the database at the same statement is not one.
	 * The refusal is a constraint of the case's own, added for it and dropped after it.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"added", "edited"})
	void anotherRefusalOfTheDatabaseIsNotAnsweredAsATakenAddress(String road) {
		long mine = anEdition(db, A_NEW_SERIES, "2027-05-02", null);
		aRaceOf(mine, "2027-05-02");
		LocalDate earlier = LocalDate.parse("2026-05-02");

		db.sql("alter table btl_event add constraint a_case_of_two_writes check (slug <> '"
				+ EventAddress.of(A_NEW_SERIES, earlier) + "') not valid").update();

		try {
			int answer = "added".equals(road) ? addedTo(mine, "Druga", earlier) : eventDated(mine, earlier);

			assertThat(answer).isEqualTo(500);
			assertThat(thrown).singleElement().asString().contains("a_case_of_two_writes");
		} finally {
			db.sql("alter table btl_event drop constraint a_case_of_two_writes").update();
		}
	}

	/** Another writer's event at the address the new series has in that year, written and not committed. */
	private static void takeTheAddress(JdbcClient by, int year) {
		by.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link)"
						+ " values (?, upper(?), make_date(?, 9, 1), (select id from place where rank = 1), 'training',"
						+ " false, '', '')")
				.params(EventAddress.of(A_NEW_SERIES, LocalDate.of(year, 9, 1)), A_NEW_SERIES, year)
				.update();
	}

	private long aRaceOf(long of, String day) {
		return db.sql("insert into race (event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m,"
						+ " descent_m) values (?, 'Prva', true, cast(? as date), 'length', 0, 10, 0, 0) returning id")
				.params(of, day).query(Long.class).single();
	}

	/** The events of the new series with their addresses, days and races, as one reads them. */
	private List<String> theNewSeries() {
		return db.sql("select e.id || ' ' || e.slug || ' ' || e.date || ' ' || coalesce((select string_agg("
						+ "r.id || '@' || r.date, ',' order by r.id) from race r where r.event_id = e.id), '-')"
						+ " from btl_event e where e.name = ? order by e.id")
				.param(A_NEW_SERIES).query(String.class).list();
	}

	/** A run of the runner's waiting in the queue, on a race the calendar does not hold. */
	private long aRunWaiting(LocalDate day) {
		long submission = db.sql("insert into result_submission (competitor_id, race_id, race_date, race_name,"
						+ " race_kind, event_kind, place_id, distance_km, ascent_m, descent_m, seconds, link, comment)"
						+ " values (?, null, ?, 'Prva', 'length', 'race', (select id from place where rank = 1), 10, 0, 0,"
						+ " 3000, 'https://primer.rs/r', '') returning id")
				.params(runner, day).query(Long.class).single();

		db.sql("insert into account (first_name, last_name, email, role_id) values ('Super', 'Admin', ?,"
				+ " (select id from role where code = 'superadmin'))").param(THE_SUPERADMIN).update();

		return db.sql("insert into verification (queue, competitor_id, subject, body, result_submission_id)"
						+ " values ('results', ?, 'Prva', '', ?) returning id")
				.params(runner, submission).query(Long.class).single();
	}

	private int approvedOn(long item, long on) {
		String session = ASessionOfACase.openFor(db, THE_SUPERADMIN, clock.instant()).secret();
		String body = "{\"approved\":true,\"newRace\":{\"eventId\":" + on
				+ ",\"raceName\":\"Prva\",\"raceKind\":\"length\"}}";

		return answered(() -> http.perform(post("/api/verification/" + item + "/decision").with(csrf())
						.contentType(MediaType.APPLICATION_JSON).content(TheRunHeSaw.beside(db, item, TheTeamHeSaw.beside(db, item, body)))
						.cookie(new Cookie(SessionCookie.NAME, session)))
				.andReturn().getResponse());
	}

	/** And an event deleted before the race that moved its day had its turn is an answered race all the same. */
	@Test
	void anEventDeletedBeforeItsRaceHadItsTurnAtTheLinkLeavesTheRaceAnswered() throws Exception {
		long edition = anEdition(db, A_NEW_SERIES, "2021-05-02", null);

		assertThat(answerBehind(by -> TheEditionsOfAName.oneWriterOfTheLinksAtATime(by),
				() -> addedTo(edition, "Prva", LocalDate.parse("2019-05-05")), by -> {
					by.sql("delete from race where event_id = ?").param(edition).update();
					by.sql("delete from btl_event where id = ?").param(edition).update();
				})).as("what the database said: " + thrown).isEqualTo(201);
	}

	/**
	 * WHOEVER WRITES A LINK WAITS FOR HIS TURN AND HOLDS NOTHING WHILE HE WAITS (review of PR 1058, round 2, N1). A deletion
	 * that had held its event and what followed it came late for an event handed to it meanwhile, and closed a circle with
	 * the writer who held that one. The turn is held here and nothing else is, and every event of the line is then taken
	 * at once from under the request that waits.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"entered", "copied", "changed", "deleted"})
	void aWriterOfALinkWaitsForTheOneBeforeHimAndHoldsNothing(String write) throws Exception {
		long earlier = anEdition(db, A_NEW_SERIES, "2027-05-02", null);
		long later = anEdition(db, A_NEW_SERIES, "2029-05-06", earlier);

		int answer = answerBehind(by -> TheEditionsOfAName.oneWriterOfTheLinksAtATime(by), () -> switch (write) {
			case "entered" -> entered(LocalDate.parse("2028-05-07"));
			case "copied" -> written(A_NEW_SERIES, LocalDate.parse("2030-05-07"), later);
			case "changed" -> eventDated(earlier, LocalDate.parse("2030-05-02"));
			case "deleted" -> eventDeleted(earlier);
			default -> throw new IllegalArgumentException(write);
		}, by -> assertThatNoException().isThrownBy(() ->
				by.sql("select id from btl_event where id in (?, ?) for update nowait").params(earlier, later)
						.query(Long.class).list()));

		assertThat(answer).as("what the database said: " + thrown).isBetween(200, 204);
	}

	/**
	 * AN EDITION PUT ON ITS RIGHT DAY WHILE A RACE OF ANOTHER ONE MOVES THAT ONE'S DAY goes to its place among the days that
	 * stand once both are written. A write of a race moves the day before it takes the turn of the links, so the whole line
	 * is held before a day of it is read, the event's own line too, which no event of the name typed is in.
	 */
	@Test
	void anEditionPutOnItsDayWhileAnotherOnesDayIsMovedReadsTheDayItIsMovedTo() throws Exception {
		long oldest = anEdition(db, A_NEW_SERIES, "2023-05-02", null);
		long mistaken = anEdition(db, A_NEW_SERIES, "2024-05-02", oldest);
		long other = anEdition(db, A_NEW_SERIES, "2026-05-02", mistaken);

		db.sql("update btl_event set name = 'Stara staza' where id in (?, ?, ?)")
				.params(oldest, mistaken, other).update();
		int answer = answerBehind(by -> by.sql("update btl_event set date = date '2029-05-02' where id = ?").param(other)
				.update(), () -> eventDated(mistaken, LocalDate.parse("2028-05-07")));
		db.sql("update btl_event set name = ? where id in (?, ?)").params(A_NEW_SERIES, oldest, other).update();

		assertThat(answer).as("what the database said: " + thrown).isEqualTo(200);
		assertThat(whatItFollows(mistaken)).isEqualTo(oldest);
		assertThat(whatItFollows(other)).isEqualTo(mistaken);
	}

	/**
	 * AND THE LINE UNDER THE NAME TYPED IS HELD BY AN EDIT TOO, which the event's own line does not stand for: an event
	 * entered under a wrong name is alone until the edit ties it to that line. The day of the edition it goes beside is
	 * being moved past it, by a writer who takes no turn of the links, and the edit goes beside it where that day leaves
	 * it (review of 27.12.2026, N4).
	 */
	@Test
	void anEventPutRightWaitsForTheLineOfTheNameTypedAndReadsTheDayItIsMovedTo() throws Exception {
		/* Entered first, so the line of the name typed is not the first one the edit comes to. */
		long mistaken = anEdition(db, "Stara staza", "2028-05-07", null);
		long standing = anEdition(db, A_NEW_SERIES, "2026-05-02", null);

		assertThat(answerBehind(by -> by.sql("update btl_event set date = date '2030-05-02' where id = ?").param(standing)
				.update(), () -> eventDated(mistaken, LocalDate.parse("2028-05-07"))))
				.as("what the database said: " + thrown).isEqualTo(200);

		assertThat(whatItFollows(standing)).isEqualTo(mistaken);
		assertThat(whatItFollows(mistaken)).isNull();
	}

	/**
	 * A COPY AND THE DELETION OF WHAT IT WAS COPIED FROM, AT ONE INSTANT (review of PR 1058, round 2, N3): whichever comes
	 * first, the copy stays in the line. The deletion first: the copy names nothing any more, and is tied by its name and
	 * town.
	 */
	@Test
	void aCopyOfAnEditionBeingDeletedIsTiedToTheRestOfTheLine() throws Exception {
		long oldest = anEdition(db, A_NEW_SERIES, "2026-05-02", null);
		long source = anEdition(db, A_NEW_SERIES, "2027-05-02", oldest);
		long newest = anEdition(db, A_NEW_SERIES, "2029-05-06", source);

		assertThat(answerBehind(by -> aDeletionOf(by, source, newest, oldest),
				() -> written(A_NEW_SERIES, LocalDate.parse("2028-05-07"), source)))
				.as("what the database said: " + thrown).isEqualTo(201);

		assertThat(whatItFollows("staza-dva-unosa-2028")).isEqualTo(oldest);
		assertThat(whatItFollows(newest)).isEqualTo(
				db.sql("select id from btl_event where slug = 'staza-dva-unosa-2028'").query(Long.class).single());
	}

	/** And the copy first, written and not committed: the deletion waits for it and hands it on like the one it saw. */
	@Test
	void aDeletionOfAnEditionBeingCopiedHandsTheCopyOn() throws Exception {
		long oldest = anEdition(db, A_NEW_SERIES, "2026-05-02", null);
		long source = anEdition(db, A_NEW_SERIES, "2027-05-02", oldest);
		List<Long> copy = new ArrayList<>();

		assertThat(answerBehind(by -> {
			TheEditionsOfAName.oneWriterOfTheLinksAtATime(by);
			copy.add(anEdition(by, "Nova staza", "2028-05-07", source));
		}, () -> eventDeleted(source))).as("what the database said: " + thrown).isEqualTo(204);

		Long followed = whatItFollows(copy.getFirst());
		db.sql("delete from btl_event where id = ?").param(copy.getFirst()).update();

		assertThat(followed).isEqualTo(oldest);
	}

	/** What {@code EventWriteApi.remove} writes of the deletion of an edition between two others. */
	private static void aDeletionOf(JdbcClient by, long event, long follower, long predecessor) {
		by.sql("select id from btl_event where id = ? or copied_from = ? order by id for no key update")
				.params(event, event).query(Long.class).list();
		by.sql("update btl_event set copied_from = ? where id = ?").params(predecessor, follower).update();
		by.sql("delete from btl_event where id = ?").param(event).update();
	}

	private int answerBehind(Consumer<JdbcClient> first, Callable<Integer> request) throws Exception {
		return answerBehind(first, request, by -> { });
	}

	/** The other writer's statements, then the request, sent and waited for until it stops behind them, and then his commit. */
	private int answerBehind(Consumer<JdbcClient> first, Callable<Integer> request, Consumer<JdbcClient> whileItWaits)
			throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theOther = new AHeldTransaction(pool)) {
			first.accept(theOther.db());
			submitted.add(requests.submit(request));
			theOther.untilBehind(1, submitted);
			whileItWaits.accept(theOther.db());
			theOther.commit();

			return submitted.get(0).get(30, TimeUnit.SECONDS);
		} finally {
			requests.shutdownNow();
		}
	}

	private int eventDeleted(long one) {
		return answered(() -> http.perform(delete("/api/events/" + one).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse());
	}

	private int eventDated(long one, LocalDate day) {
		return answered(() -> http.perform(put("/api/events/" + one).with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(new ObjectMapper().writeValueAsString(theForm(A_NEW_SERIES, day, null)))
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse());
	}

	private Long whatItFollows(long one) {
		return db.sql("select copied_from from btl_event where id = ?").param(one)
				.query((row, at) -> row.getObject(1, Long.class)).list().getFirst();
	}

	/** An event of the calendar in the first town, with no races. */
	private static long anEdition(JdbcClient by, String name, String day, Long after) {
		return by.sql("insert into btl_event (slug, name, date, place_id, kind, featured, description, link,"
						+ " copied_from) values ('dva-unosa-' || nextval('btl_event_id_seq'), ?, cast(? as date),"
						+ " (select id from place where rank = 1), 'race', false, '', '', ?) returning id")
				.params(name, day, after).query(Long.class).single();
	}

	private Long whatItFollows(String slug) {
		return db.sql("select copied_from from btl_event where slug = ?").param(slug)
				.query((row, one) -> row.getObject(1, Long.class)).list().getFirst();
	}

	/** An event of the new series, entered by the form and copied from nothing. */
	private int entered(LocalDate day) {
		return written(A_NEW_SERIES, day, null);
	}

	/** The event row held {@code FOR NO KEY UPDATE}, which is how an approval holds it. */
	private void holdTheEvent(AHeldTransaction by) {
		by.db().sql("select 1 from btl_event where id = ? for no key update").param(event)
				.query(Integer.class).single();
	}

	/**
	 * THE OTHER WRITER, THEN ONE REQUEST: the event is held, an earlier race is put on it and the event moved
	 * to its day (all uncommitted), the request is sent and waited for until it stops behind the hold, and
	 * the writer commits.
	 */
	private List<Integer> oneRequestBehindAnApprovalOfAnEarlierRace(Callable<Integer> request)
			throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(1);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theApproval = new AHeldTransaction(pool)) {
			holdTheEvent(theApproval);

			theApproval.db().sql("insert into race (event_id, name, renamed, date, kind, limit_seconds,"
							+ " distance_km, ascent_m, descent_m) values (?, 'Ranija trka', false, ?,"
							+ " 'length', 0, 10, 0, 0)")
					.params(event, THE_EARLIER_DAY).update();
			theApproval.db().sql("update btl_event set date = ? where id = ?")
					.params(THE_EARLIER_DAY, event).update();

			assertThat(theApproval.behind())
					.as("the event is held and nothing has been submitted yet")
					.isZero();

			submitted.add(requests.submit(request));
			theApproval.untilBehind(1, submitted);

			assertThat(submitted)
					.as("a request was answered before it reached the held event")
					.noneMatch(Future::isDone);

			theApproval.commit();

			return List.of(submitted.get(0).get(30, TimeUnit.SECONDS));
		} finally {
			requests.shutdownNow();
		}
	}

	/**
	 * THE EVENT HELD, THE FIRST REQUEST SENT AND WAITED FOR, THEN THE SECOND, THEN LET GO: the order both reach
	 * the database in is the order they are sent in, and the count behind the hold (recursive) proves the
	 * second stopped too, behind the first or behind the same lock.
	 */
	private List<Integer> twoChangesBehindTheEvent(Callable<Integer> first,
			Callable<Integer> second) throws Exception {
		ExecutorService requests = Executors.newFixedThreadPool(2);
		List<Future<Integer>> submitted = new ArrayList<>();

		try (AHeldTransaction theEvent = new AHeldTransaction(pool)) {
			holdTheEvent(theEvent);

			submitted.add(requests.submit(first));
			theEvent.untilBehind(1, submitted);
			submitted.add(requests.submit(second));
			theEvent.untilBehind(2, submitted);

			assertThat(submitted)
					.as("a request was answered before it reached the held event")
					.noneMatch(Future::isDone);

			theEvent.commit();

			return List.of(submitted.get(0).get(30, TimeUnit.SECONDS),
					submitted.get(1).get(30, TimeUnit.SECONDS));
		} finally {
			requests.shutdownNow();
		}
	}

	private LocalDate theEventsDay() {
		return db.sql("select date from btl_event where id = ?").param(event)
				.query((row, one) -> row.getDate(1).toLocalDate()).single();
	}

	private static BigDecimal counted(String km) {
		return BtlScoreCalculator.calculate(new BigDecimal(km).doubleValue(), 300, 280, 12600);
	}

	/** The status a real server would answer: an exception out of {@code perform} is the 500 it becomes. */
	private int answered(Callable<MockHttpServletResponse> request) {
		try {
			MockHttpServletResponse answer = request.call();

			said.add(answer.getContentAsString(StandardCharsets.UTF_8));

			return answer.getStatus();
		} catch (Exception failure) {
			thrown.add(failure.toString());

			return 500;
		}
	}

	private int change(long race, Form typed) {
		return answered(() -> http.perform(put("/api/races/" + race).with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(new ObjectMapper().writeValueAsString(typed))
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse());
	}

	private int added(String name, LocalDate day, String km) {
		return posted(new Form(event, name, true, day, "length", null, new BigDecimal(km), 150, 140, "", 0));
	}

	private int addedTo(long another, String name, LocalDate day) {
		return posted(new Form(another, name, true, day, "length", null, new BigDecimal("10"), 0, 0, "", 0));
	}

	private int posted(Form typed) {

		return answered(() -> http.perform(post("/api/races").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(new ObjectMapper().writeValueAsString(typed))
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse());
	}

	private int deleted(long race) {
		return answered(() -> http.perform(delete("/api/races/" + race).with(csrf())
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse());
	}

	/** The copy of an event for the next season, as the form „Kopiranje događaja" enters it. */
	private int copied(long source) {
		return written("Maraton dve trke", LocalDate.parse("2028-05-07"), source);
	}

	private EventWriteApi.Upsert theForm(String name, LocalDate day, Long source) {
		long town = db.sql("select geonames_id from place where rank = 1").query(Long.class).single();

		return new EventWriteApi.Upsert(name, day, town, null, null, "race", false, "", "", source, "");
	}

	private int written(String name, LocalDate day, Long source) {
		EventWriteApi.Upsert typed = theForm(name, day, source);

		return answered(() -> http.perform(post("/api/events").with(csrf())
						.contentType(MediaType.APPLICATION_JSON)
						.content(new ObjectMapper().writeValueAsString(typed))
						.cookie(new Cookie(SessionCookie.NAME, cookie)))
				.andReturn().getResponse());
	}

	/** What the event screen sends for one race, every field of it (ADL A54). */
	private record Form(Long eventId, String name, Boolean renamed, LocalDate date, String kind,
			Integer limitSeconds, BigDecimal distanceKm, Integer ascentM, Integer descentM,
			String startTime, Integer cutoffSeconds) {
	}

	private static Form ofALength(String name, LocalDate day, String km) {
		return new Form(null, name, true, day, "length", null, new BigDecimal(km), 300, 280, "", 0);
	}
}
