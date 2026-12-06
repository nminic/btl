package com.btl.portal;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE SETTING THAT PINS THE DAY: empty is the machine, a moment with its offset starts the clock there
 * and lets it run, anything else stops the server.
 *
 * <p>The machine is handed in, so every case here is the same on every day it runs: a clock the case
 * moves stands in for the machine's, and the pinned clock is measured against it rather than against
 * the real one. That the bean is what a running server really uses, with the setting read off its
 * configuration, is {@code TheServerRunsOnThePinnedDayTest}'s.
 */
class WhatTimeItIsTest {

	private static final Instant THE_MACHINE_SAYS = Instant.parse("2031-02-03T04:05:06Z");

	/** An address outside the league's domain, where a pinned clock is let start (see {@code ThePinnedClockNeverStartsOnTheLeaguesAddressTest}). */
	private static final String ELSEWHERE = "https://probni-portal.primer.rs";

	/** A machine whose time a case moves on its own, so that „it runs" is measured without waiting. */
	private static final class AMachine extends Clock {

		private Instant now = THE_MACHINE_SAYS;

		void movesOn(Duration by) {
			now = now.plus(by);
		}

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			throw new UnsupportedOperationException("nothing here asks for another zone");
		}

		@Override
		public Instant instant() {
			return now;
		}
	}

	@Test
	void emptyOrAbsentIsTheMachineItself() {
		AMachine machine = new AMachine();

		assertThat(WhatTimeItIs.startingAt(null, ELSEWHERE, machine)).isSameAs(machine);
		assertThat(WhatTimeItIs.startingAt("", ELSEWHERE, machine)).isSameAs(machine);
		assertThat(WhatTimeItIs.startingAt("  ", ELSEWHERE, machine)).isSameAs(machine);
	}

	@Test
	void theBeanWithNothingSetIsTheMachinesClockInItsOwnZone() {
		assertThat(new WhatTimeItIs().clock("", ELSEWHERE)).isEqualTo(Clock.systemDefaultZone());
	}

	@Test
	void aPinnedMomentIsWhatTheClockReadsAndItRunsFromThere() {
		AMachine machine = new AMachine();
		Clock pinned = WhatTimeItIs.startingAt(" 2051-06-15T10:00:00+02:00 ", ELSEWHERE, machine);

		assertThat(pinned.instant()).isEqualTo(Instant.parse("2051-06-15T08:00:00Z"));

		machine.movesOn(Duration.ofMinutes(17));

		assertThat(pinned.instant())
				.as("the pinned clock stood while the machine moved on, so a lock would never run out")
				.isEqualTo(Instant.parse("2051-06-15T08:17:00Z"));
		assertThat(pinned.getZone()).isEqualTo(machine.getZone());
	}

	@Test
	void aPinnedMomentInThePastWorksTheSameWay() {
		AMachine machine = new AMachine();
		Clock pinned = WhatTimeItIs.startingAt("2026-09-30T12:00:00Z", ELSEWHERE, machine);

		machine.movesOn(Duration.ofSeconds(3));

		assertThat(pinned.instant()).isEqualTo(Instant.parse("2026-09-30T12:00:03Z"));
	}

	@Test
	void aMomentWithoutItsOffsetOrNotAMomentStopsTheServer() {
		AMachine machine = new AMachine();

		for (String rubbish : List.of("2051-06-15T10:00:00", "2051-06-15", "sutra", "2051-13-01T00:00:00Z")) {
			assertThatThrownBy(() -> WhatTimeItIs.startingAt(rubbish, ELSEWHERE, machine))
					.as("%s was taken for a moment, so the server would start on a day nobody chose", rubbish)
					.isInstanceOf(DateTimeParseException.class);
		}
	}

	@Test
	void anAddressOfTheLeagueWrittenWithoutItsSchemeIsRefusedToo() {
		AMachine machine = new AMachine();

		for (String bare : List.of("balkanskatrkackaliga.net", "qa.balkanskatrkackaliga.net")) {
			assertThatThrownBy(() -> WhatTimeItIs.startingAt("2051-06-15T10:00:00+02:00", bare, machine))
					.as("%s is the league's host written without a scheme, and a pinned clock started on it", bare)
					.isInstanceOf(IllegalStateException.class);
		}
	}

	@Test
	void aPinnedClockIsSaidOnceInTheLogAndTheMachineNever() {
		Logger speaking = (Logger) LoggerFactory.getLogger(WhatTimeItIs.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();

		heard.start();
		speaking.addAppender(heard);

		try {
			WhatTimeItIs.startingAt("", ELSEWHERE, new AMachine());

			assertThat(heard.list).as("the machine's own clock was announced as pinned").isEmpty();

			WhatTimeItIs.startingAt("2051-06-15T10:00:00+02:00", ELSEWHERE, new AMachine());

			assertThat(heard.list).hasSize(1);
			assertThat(heard.list.getFirst().getLevel()).isEqualTo(Level.WARN);
			assertThat(heard.list.getFirst().getFormattedMessage())
					.contains("PINNED").contains("2051-06-15T08:00:00Z").contains("btl.clock.pinned");
		}
		finally {
			speaking.detachAppender(heard);
		}
	}
}
