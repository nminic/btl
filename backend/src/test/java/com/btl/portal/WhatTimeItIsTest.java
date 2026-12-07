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

	/**
	 * Review of PR 881, SREDNJI 1: three spellings a browser reads kindly, that lead to the league's server,
	 * and that the old cut of the host at {@code / ? # :} let through. Each is refused with a pinned clock,
	 * for the reason the check gives and not the other one, and each is still fine with no pinned clock.
	 */
	@Test
	void anAddressWhoseHostCannotBeReadCleanlyIsRefusedWithAPinnedClockForThatReason() {
		AMachine machine = new AMachine();

		for (String unreadable : List.of("https:///balkanskatrkackaliga.net", "https:///qa.balkanskatrkackaliga.net",
				"https://balkanskatrkackaliga.net\\", "https://qa.balkanskatrkackaliga.net\\",
				"https://balkanskatrkackaliga.net%2e", "https://", "https://:8443", "https://bal kanska.net",
				/* A SCHEME AND ONE SLASH (review of PR 883, SREDNJI 1): a browser reads these as the league's host, and
				   java.net.URI as a host called https, so the old check let both through with a pinned clock. */
				"https:/qa.balkanskatrkackaliga.net", "http:/balkanskatrkackaliga.net", "HTTPS:/balkanskatrkackaliga.net",
				/* STRICTER THAN A BROWSER, on purpose and written (review of PR 883, NIZAK 5): no host for java.net.URI. */
				"https://btl_e2e.test", "http://btl_frontend", "https://portal.123")) {
			assertThat(WhatTimeItIs.hostOf(unreadable)).as("%s", unreadable).isNull();
			assertThatThrownBy(() -> WhatTimeItIs.startingAt("2051-06-15T10:00:00+02:00", unreadable, machine))
					.as("%s has no host a parser reads, and a pinned clock started on it", unreadable)
					.isInstanceOf(IllegalStateException.class)
					.hasMessageContaining("cannot be read cleanly")
					.hasMessageNotContaining("2051");
			assertThat(WhatTimeItIs.startingAt("", unreadable, machine)).as("no pinned clock, no refusal").isSameAs(machine);
		}
	}

	@Test
	void aHostThatIsReadCleanlyAndIsNotTheLeaguesStartsWhatEverItLooksLike() {
		AMachine machine = new AMachine();

		for (String clean : List.of(ELSEWHERE, "https://alkanskatrkackaliga.net", "https://qa.alkanskatrkackaliga.net",
				"https://localhost:8443/x?y#z", "btl-e2e.test", "localhost:8443", "https://btl-e2e.test")) {
			assertThat(WhatTimeItIs.hostOf(clean)).as("%s", clean).isNotNull();
			assertThat(WhatTimeItIs.startingAt("2051-06-15T10:00:00+02:00", clean, machine)).as("%s", clean).isNotSameAs(machine);
		}
	}

	@Test
	void aUserBeforeTheHostDoesNotHideTheLeaguesHost() {
		assertThat(WhatTimeItIs.isTheLeagues("https://someone@balkanskatrkackaliga.net")).isTrue();
		assertThat(WhatTimeItIs.isTheLeagues("https://someone:secret@qa.balkanskatrkackaliga.net:8443/x")).isTrue();
	}

	/**
	 * Review of PR 880, bezbednosni NIZAK 3. The range is the author's reasoning, written in the class as
	 * such; the edges are measured on both sides, and the refusal names the range and not the value.
	 */
	@Test
	void aPinnedYearOutsideTheRangeStopsTheServerAndNamesTheRangeNotTheValue() {
		AMachine machine = new AMachine();

		for (String outside : List.of("+999999999-01-01T00:00:00Z", "1899-12-31T23:59:59Z", "+10000-01-01T00:00:00Z",
				"-0001-01-01T00:00:00Z")) {
			assertThatThrownBy(() -> WhatTimeItIs.startingAt(outside, ELSEWHERE, machine))
					.as("%s is outside the years a pinned moment may name", outside)
					.isInstanceOf(IllegalStateException.class)
					.hasMessageContaining("1900 to 9999")
					.hasMessageNotContaining("999999999")
					.hasMessageNotContaining("1899");
		}

		for (String inside : List.of("1900-01-01T00:00:00Z", "9999-12-31T23:59:59Z", "2051-06-15T10:00:00+02:00")) {
			assertThat(WhatTimeItIs.startingAt(inside, ELSEWHERE, machine)).as("%s", inside).isNotSameAs(machine);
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
