package com.btl.portal.domain.event;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;

import static org.assertj.core.api.Assertions.assertThat;

/** Until when a race runs, and how long it is likely to where nobody wrote a limit. */
class WhenARaceRunsTest {

	private static final ZoneId BELGRADE = ZoneId.of("Europe/Belgrade");

	private static LocalDateTime endsAt(String day, String start, int limit, ZoneId zone) {
		return WhenARaceRuns.endsAt(LocalDate.parse(day), LocalTime.parse(start), limit, zone);
	}

	@Test
	void theEndIsTheStartAndTheLimit() {
		assertThat(endsAt("2027-05-09", "09:00", 6 * 3600, BELGRADE)).isEqualTo("2027-05-09T15:00");
		assertThat(endsAt("2027-05-09", "18:00", 24 * 3600, BELGRADE)).isEqualTo("2027-05-10T18:00");
	}

	/** On 28.03.2027 at 2.00 it is 3.00, on 31.10.2027 at 3.00 it is 2.00: the runner runs his six hours in both. */
	@Test
	void theNightTheClocksMoveTheEndIsWhereSixHoursEnd() {
		assertThat(endsAt("2027-03-27", "23:00", 6 * 3600, BELGRADE)).isEqualTo("2027-03-28T06:00");
		assertThat(endsAt("2027-10-30", "23:00", 6 * 3600, BELGRADE)).isEqualTo("2027-10-31T04:00");
	}

	/** Where the clock is not known the face of it is all there is. */
	@Test
	void withoutAZoneTheHoursAreCountedByTheFace() {
		assertThat(endsAt("2027-03-27", "23:00", 6 * 3600, null)).isEqualTo("2027-03-28T05:00");
	}

	@Test
	void withoutAStartOrWithoutALimitThereIsNoEnd() {
		assertThat(WhenARaceRuns.endsAt(LocalDate.parse("2027-05-09"), null, 3600, BELGRADE)).isNull();
		assertThat(endsAt("2027-05-09", "09:00", 0, BELGRADE)).isNull();
	}

	private static Instant startsAt(String day, String start, String zone) {
		return WhenARaceRuns.startsAt(LocalDate.parse(day), LocalTime.parse(start), ZoneId.of(zone));
	}

	/** Ten in London is after half past ten in Belgrade, and the clock of a place is two things in a year. */
	@Test
	void theMomentOfAStartIsReadByTheClockOfThePlace() {
		assertThat(startsAt("2027-05-09", "10:00", "Europe/London")).isEqualTo("2027-05-09T09:00:00Z")
				.isAfter(startsAt("2027-05-09", "10:30", "Europe/Belgrade"));
		assertThat(startsAt("2027-05-09", "10:30", "Europe/Belgrade")).isEqualTo("2027-05-09T08:30:00Z");
		assertThat(startsAt("2027-12-19", "10:30", "Europe/Belgrade")).isEqualTo("2027-12-19T09:30:00Z");
	}

	@Test
	void withoutAnHourOrWithoutAZoneNobodyKnowsTheMoment() {
		assertThat(WhenARaceRuns.startsAt(LocalDate.parse("2027-05-09"), null, BELGRADE)).isNull();
		assertThat(WhenARaceRuns.startsAt(LocalDate.parse("2027-05-09"), LocalTime.NOON, null)).isNull();
	}

	@Test
	void theLimitOfATimedRaceIsWhatItLasts() {
		assertThat(WhenARaceRuns.limitOf(3600, 7200)).isEqualTo(3600);
		assertThat(WhenARaceRuns.limitOf(0, 7200)).isEqualTo(7200);
		assertThat(WhenARaceRuns.limitOf(0, 0)).isZero();
	}

	@Test
	void aPhoneTakesTheLimitBeforeAnyGuess() {
		assertThat(WhenARaceRuns.forAPhone(5000, new BigDecimal("42.20"), 0)).isEqualTo(Duration.ofSeconds(5000));
		assertThat(WhenARaceRuns.forAPhone(0, new BigDecimal("42.20"), 0)).isEqualTo(Duration.ofHours(6));
	}

	/** Owner, 26.12.2026: „za 5 km sat vremena, za 10 km sat i po, za polumaraton 3h, za maraton 6h". */
	@ParameterizedTest
	@CsvSource({"5.00, 60", "10.00, 90", "21.10, 180", "42.20, 360"})
	void hisFourLengthsTakeWhatHeSaid(String km, long minutes) {
		assertThat(WhenARaceRuns.likely(new BigDecimal(km), 0)).isEqualTo(Duration.ofMinutes(minutes));
	}

	/** Between and past the four, and up a mountain; the last is UTMB, whose own limit is 46 h 30 min. */
	@ParameterizedTest
	@CsvSource({"0.00, 0, 120", "0.00, 900, 120", "0.40, 0, 30", "1.00, 0, 30", "7.00, 0, 75", "10.00, 600, 150", "30.00, 1800, 420",
			"100.00, 0, 930", "174.00, 9900, 2820"})
	void otherRacesTakeWhatFollowsFromThem(String km, int ascent, long minutes) {
		assertThat(WhenARaceRuns.likely(new BigDecimal(km), ascent)).isEqualTo(Duration.ofMinutes(minutes));
	}

	@Test
	void longerAndHigherNeverTakesLess() {
		Duration last = Duration.ZERO;

		for (int km = 1; km <= 250; km++) {
			Duration flat = WhenARaceRuns.likely(new BigDecimal(km), 0);

			assertThat(flat).as("%d km", km).isGreaterThanOrEqualTo(last);
			assertThat(WhenARaceRuns.likely(new BigDecimal(km), 1000)).as("%d km up", km).isGreaterThan(flat);
			last = flat;
		}
	}
}
