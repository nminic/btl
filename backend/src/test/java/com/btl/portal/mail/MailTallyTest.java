package com.btl.portal.mail;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.mail.WhatItIsAbout;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE COUNT OF THE POST, over a real database and with nothing rolled back, because what is measured is whose transaction it is in.
 *
 * <p>The day is one no other case writes on, and it is taken off the table after every case. The clock stands at 22:30 of the
 * fifth of May by Greenwich, which is half past midnight of the SIXTH in Belgrade, so the day the count goes under can come
 * from the zone of the league and from no other.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class MailTallyTest {

	private static final Instant NOW = Instant.parse("2031-05-05T22:30:00Z");

	private static final LocalDate THE_SIXTH = LocalDate.of(2031, 5, 6);

	@Autowired
	private JdbcClient db;

	@Autowired
	private TransactionTemplate inOneTransaction;

	private MailTally tally;

	@BeforeEach
	void aTallyOfThatDay() {
		tally = new MailTally(db, Clock.fixed(NOW, ZoneOffset.UTC), inOneTransaction);
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		db.sql("delete from mail_count where day > date '2031-01-01'").update();
	}

	/** Every row of these cases, as {@code day kind sent refused copies}. */
	private List<String> counted() {
		return db.sql("select day || ' ' || kind || ' ' || sent || ' ' || refused || ' ' || copies from mail_count"
				+ " where day > date '2031-01-01' order by day, kind").query(String.class).list();
	}

	/** Three kinds and three different counts of each, so none could be read off another. */
	@Test
	void eachLetterAddsToTheCountOfItsOwnKindOnTheDayItIsInBelgrade() {
		tally.went(WhatItIsAbout.ACCOUNT, false);
		tally.refused(WhatItIsAbout.PAYMENT);
		tally.refused(WhatItIsAbout.PAYMENT);
		tally.went(WhatItIsAbout.PAYMENT, false);
		tally.went(WhatItIsAbout.RESULT, true);
		tally.went(WhatItIsAbout.RESULT, true);
		tally.went(WhatItIsAbout.RESULT, false);
		tally.refused(WhatItIsAbout.RESULT);

		assertThat(counted()).containsExactly(THE_SIXTH + " account 1 0 0", THE_SIXTH + " payment 1 2 0",
				THE_SIXTH + " result 3 1 2");
	}

	/** And the next day begins from nothing, with the day before it left as it was. */
	@Test
	void theNextDayHasACountOfItsOwn() {
		tally.went(WhatItIsAbout.ACCOUNT, false);
		new MailTally(db, Clock.fixed(NOW.plus(Duration.ofDays(1)), ZoneOffset.UTC), inOneTransaction)
				.went(WhatItIsAbout.ACCOUNT, false);

		assertThat(counted()).containsExactly(THE_SIXTH + " account 1 0 0", THE_SIXTH.plusDays(1) + " account 1 0 0");
	}

	/** LETTERS GOING AT ONE INSTANT ARE ALL COUNTED: a count read and then written loses some of them. */
	@Test
	void lettersGoingAtOneInstantAreAllCounted() throws Exception {
		int senders = 6;
		int each = 20;
		CountDownLatch together = new CountDownLatch(1);
		List<Future<?>> sending = new ArrayList<>();

		try (ExecutorService pool = Executors.newFixedThreadPool(senders)) {
			for (int one = 0; one < senders; one++) {
				sending.add(pool.submit(() -> {
					together.await();

					for (int letter = 0; letter < each; letter++) {
						tally.went(WhatItIsAbout.RESULT, true);
					}

					return null;
				}));
			}

			together.countDown();

			for (Future<?> one : sending) {
				one.get();
			}
		}

		assertThat(counted()).containsExactly(THE_SIXTH + " result " + senders * each + " 0 " + senders * each);
	}

	/** A LETTER THAT HAS GONE CANNOT BE TAKEN BACK, so whoever sent it taking back his own work leaves the count standing. */
	@Test
	void aCallerWhoTakesHisWorkBackDoesNotTakeTheCountBack() {
		inOneTransaction.executeWithoutResult(callers -> {
			tally.went(WhatItIsAbout.ACCOUNT, false);
			callers.setRollbackOnly();
		});

		assertThat(counted()).containsExactly(THE_SIXTH + " account 1 0 0");
	}

	/**
	 * A COUNT THAT CANNOT BE WRITTEN NEITHER THROWS, NOR WAITS LONG, NOR SPOILS WHAT THE CALLER IS IN THE MIDDLE OF.
	 *
	 * <p>The row is held by another connection, which is the slowest way there is for the write to fail: without a limit of its
	 * own it would wait for as long as the row is held. The caller's own work is the count of ANOTHER kind, written by his own
	 * connection, and it is there afterwards.
	 */
	@Test
	void aCountThatCannotBeWrittenLeavesTheCallerAlone() throws Exception {
		tally.went(WhatItIsAbout.ACCOUNT, false);

		CountDownLatch held = new CountDownLatch(1);
		CountDownLatch done = new CountDownLatch(1);
		long[] took = new long[1];

		try (ExecutorService other = Executors.newSingleThreadExecutor()) {
			Future<?> holding = other.submit(() -> inOneTransaction.executeWithoutResult(holder -> {
				try {
					db.sql("select 1 from mail_count where day = ? and kind = 'account' for update").param(THE_SIXTH)
							.query(Integer.class).single();
				} finally {
					/* Also when there was no such row to hold, so this case fails and does not wait for ever. */
					held.countDown();
				}

				await(done);
			}));

			held.await();

			try {
				inOneTransaction.executeWithoutResult(callers -> {
					db.sql("insert into mail_count (day, kind, sent) values (?, 'result', 7)").param(THE_SIXTH).update();

					long began = System.nanoTime();

					tally.went(WhatItIsAbout.ACCOUNT, false);
					took[0] = Duration.ofNanos(System.nanoTime() - began).toMillis();
				});
			} finally {
				done.countDown();
			}

			holding.get();
		}

		assertThat(took[0]).as("milliseconds the caller waited for a count that could not be written")
				.isBetween(1_000L, 10_000L);
		assertThat(counted()).as("the second letter about an account was not counted, and what the caller wrote is there")
				.containsExactly(THE_SIXTH + " account 1 0 0", THE_SIXTH + " result 7 0 0");
	}

	/** Bounded, so a caller who waits with no limit of his own is a failure of this case and not a build that never ends. */
	private static void await(CountDownLatch latch) {
		try {
			latch.await(30, java.util.concurrent.TimeUnit.SECONDS);
		} catch (InterruptedException stopped) {
			Thread.currentThread().interrupt();
		}
	}
}
