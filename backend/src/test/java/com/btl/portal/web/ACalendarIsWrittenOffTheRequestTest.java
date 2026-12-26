package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.web.AGoogleOfItsOwn.Reply;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * WHAT ONLY SHOWS WHERE ROWS ARE COMMITTED: a run of its own thread, two runs at one instant, and a member who leaves while
 * his calendar is being made. Commits, and takes its own member away again.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class ACalendarIsWrittenOffTheRequestTest {

	private static final AGoogleOfItsOwn GOOGLE = new AGoogleOfItsOwn();

	private static final String PERMISSION = "permission-of-a-thread";

	private static final String ACCOUNT = "a-thread";

	private static final Duration A_WHILE = Duration.ofSeconds(20);

	@Autowired
	private JdbcClient db;

	@Autowired
	private GoogleSettings settings;

	@Autowired
	private GoogleCalendarsAreKept kept;

	@Autowired
	private GoogleCalendars google;

	@Autowired
	private RacesForGoogle races;

	@Autowired
	private Clock clock;

	private long member;

	@DynamicPropertySource
	static void theServerSpeaksToThisGoogle(DynamicPropertyRegistry registry) {
		AGoogleOfItsOwn.isSpokenTo(registry, GOOGLE::address);
	}

	@BeforeEach
	void aMemberWhoHasGivenThePermission() {
		GOOGLE.forget();
		GOOGLE.permissions.put(PERMISSION, ACCOUNT);
		member = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id,"
						+ " first_season, referral_code, bio, profile_hidden, birthday_shown, father_name, address,"
						+ " shirt_size, health_statement_at) values ('001387', 'Uporedni', 'Clan', 'M', date '1980-01-01',"
						+ " (select id from place where rank = 1), 2027, '0011aabbccdd1387', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00') returning id")
				.query(Long.class).single();
		HeldOn.activeAt(db, member, clock.instant().atZone(SeasonClock.ZONE));
		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id) values ('Uporedni', 'Clan',"
				+ " 'google-uporedo@primer.rs', (select id from role where code = 'competitor'), ?)").param(member).update();
		db.sql("insert into google_calendar (competitor_id, contents, sealed_grant) values (?, 'mine', ?)")
				.params(member, settings.key().seal(PERMISSION, member)).update();
	}

	@AfterEach
	void nothingOfItStays() {
		GOOGLE.forget();
		db.sql("delete from account where competitor_id = ?").param(member).update();
		db.sql("delete from competitor where id = ?").param(member).update();
		db.sql("delete from google_calendar_leaving where member = ?").param(member).update();
	}

	@AfterAll
	static void close() {
		GOOGLE.close();
	}

	private static void until(BooleanSupplier so) throws InterruptedException {
		Instant end = Instant.now().plus(A_WHILE);

		while (!so.getAsBoolean()) {
			assertThat(Instant.now()).as("it did not come to that").isBefore(end);
			Thread.sleep(20);
		}
	}

	private String state() {
		return db.sql("select state from google_calendar where competitor_id = ?").param(member).query(String.class)
				.single();
	}

	private boolean isLeaving() {
		return db.sql("select exists (select 1 from google_calendar_leaving where member = ?)").param(member)
				.query(Boolean.class).single();
	}

	private long made() {
		return GOOGLE.asked.stream().filter(one -> one.path().equals("/calendar/v3/calendars")).count();
	}

	@Test
	void hisCalendarIsMadeOnAnotherThreadAndTakenOffOnAnother() throws Exception {
		kept.now(member);
		until(() -> state().equals("on"));

		assertThat(GOOGLE.calendarsOf(ACCOUNT)).hasSize(1);

		db.sql("delete from google_calendar where competitor_id = ?").param(member).update();
		kept.someoneHasLeft();
		until(() -> !isLeaving());

		assertThat(GOOGLE.calendarsOf(ACCOUNT)).isEmpty();
		assertThat(GOOGLE.permissions).isEmpty();
	}

	@Test
	void theClockComesToHimToo() throws Exception {
		kept.pass();
		until(() -> state().equals("on"));

		assertThat(GOOGLE.calendarsOf(ACCOUNT)).hasSize(1);
	}

	/** The first is held inside the making itself while the second comes, asks, and goes away with nothing done. */
	@Test
	void twoRunsAtOnceMakeOneCalendar() throws Exception {
		CountDownLatch inside = new CountDownLatch(1);
		CountDownLatch goOn = new CountDownLatch(1);
		GOOGLE.meanwhile = one -> {
			if (one.path().equals("/calendar/v3/calendars")) {
				inside.countDown();
				await(goOn);
			}
		};

		try (ExecutorService threads = Executors.newSingleThreadExecutor()) {
			Future<?> first = threads.submit(kept::everything);
			assertThat(inside.await(A_WHILE.toSeconds(), TimeUnit.SECONDS)).isTrue();

			kept.everything();
			assertThat(made()).isOne();

			goOn.countDown();
			first.get(A_WHILE.toSeconds(), TimeUnit.SECONDS);
		}

		assertThat(made()).isOne();
		assertThat(GOOGLE.calendarsOf(ACCOUNT)).hasSize(1);
		assertThat(state()).isEqualTo("on");
	}

	/** A server that is stopping starts no run, by the clock or for anybody. */
	@Test
	void aServerThatStopsStartsNoRun() {
		GoogleCalendarsAreKept stopping = new GoogleCalendarsAreKept(db, google, settings, races, clock);

		stopping.stop();
		stopping.pass();

		assertThatThrownBy(() -> stopping.now(member)).isInstanceOf(RejectedExecutionException.class);
		assertThatThrownBy(stopping::someoneHasLeft).isInstanceOf(RejectedExecutionException.class);
	}

	/**
	 * The request of the member who leaves starts a run of its own, and it comes to Google while the calendar is there and the
	 * run that made it has not heard so: it gives nothing back, or nobody could delete that calendar afterwards.
	 */
	@Test
	void whoeverIsToldOfAsLeftWhileItIsBeingMadeHasNone() {
		GOOGLE.instead = one -> {
			if (!one.path().equals("/calendar/v3/calendars")) {
				return null;
			}

			Reply made = GOOGLE.asGoogleWould(one);
			db.sql("delete from google_calendar where competitor_id = ?").param(member).update();
			kept.tellGoogleWhoLeft();
			assertThat(GOOGLE.calendarsOf(ACCOUNT)).hasSize(1);

			return made;
		};

		kept.everything();

		assertThat(made()).isOne();
		assertThat(GOOGLE.calendarsOf(ACCOUNT)).isEmpty();
		assertThat(GOOGLE.permissions).isEmpty();
	}

	/** And where Google does not hear of it at once, it is told again, as of any other. */
	@Test
	void aCalendarMadeForWhoeverLeftIsWrittenDownUntilGoogleHasDeletedIt() {
		GOOGLE.instead = one -> one.verb().equals("DELETE") ? Reply.refusing(503, "backendError") : null;
		GOOGLE.meanwhile = one -> {
			if (one.path().equals("/calendar/v3/calendars")) {
				db.sql("delete from google_calendar where competitor_id = ?").param(member).update();
			}
		};

		kept.everything();

		assertThat(GOOGLE.calendarsOf(ACCOUNT)).hasSize(1);
		assertThat(GOOGLE.permissions).containsKey(PERMISSION);

		GOOGLE.instead = one -> null;
		db.sql("update google_calendar_leaving set retry_at = null where member = ?").param(member).update();
		kept.everything();

		assertThat(GOOGLE.calendarsOf(ACCOUNT)).isEmpty();
		assertThat(GOOGLE.permissions).isEmpty();
		assertThat(isLeaving()).isFalse();
	}

	/** Nobody else will ever know of that calendar, so the run that made it writes it down to be deleted. */
	@Test
	void whoeverLeavesWhileItIsBeingMadeHasNone() {
		GOOGLE.meanwhile = one -> {
			if (one.path().equals("/calendar/v3/calendars")) {
				db.sql("delete from google_calendar where competitor_id = ?").param(member).update();
			}
		};

		kept.everything();

		assertThat(made()).isOne();
		assertThat(GOOGLE.calendarsOf(ACCOUNT)).isEmpty();
		assertThat(GOOGLE.permissions).as("the same run tells Google that he left").isEmpty();
	}

	/** He leaves after his hour of access is given and before anything is made: nothing is. */
	@Test
	void whoeverLeavesBeforeItIsMadeIsNotGivenOne() {
		GOOGLE.meanwhile = one -> {
			if ("refresh_token".equals(one.form().get("grant_type"))) {
				db.sql("delete from google_calendar where competitor_id = ?").param(member).update();
			}
		};

		kept.everything();

		assertThat(made()).isZero();
	}

	/** No connection of the database is held while Google is waited for, so an administrator is not made to wait. */
	@Test
	void theDatabaseIsNotHeldWhileGoogleIsWaitedFor() {
		AtomicReference<List<String>> open = new AtomicReference<>();
		GOOGLE.meanwhile = one -> {
			if (one.path().equals("/calendar/v3/calendars")) {
				open.set(db.sql("select l.mode from pg_locks l join pg_class c on c.oid = l.relation"
								+ " where c.relname = 'google_calendar' and l.pid <> pg_backend_pid()").query(String.class)
						.list());
			}
		};

		kept.everything();

		assertThat(open.get()).isEmpty();
	}

	private static void await(CountDownLatch latch) {
		try {
			latch.await(A_WHILE.toSeconds(), TimeUnit.SECONDS);
		}
		catch (InterruptedException over) {
			Thread.currentThread().interrupt();
		}
	}
}
