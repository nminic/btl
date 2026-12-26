package com.btl.portal.domain.calendar;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** When an entry stands at an hour, from when and until when; and when it stays over the whole day. */
class HoursOfAnEntryTest {

	private static final LocalDate SATURDAY = LocalDate.of(2027, 7, 3);

	private static final ZoneId BELGRADE = ZoneId.of("Europe/Belgrade");

	private static final ZoneId ATHENS = ZoneId.of("Europe/Athens");

	private static WhatARaceSays race(String start, String km, int limit, int cutoff) {
		return new WhatARaceSays("Trka", SATURDAY, start == null ? null : LocalTime.parse(start), new BigDecimal(km), 0,
				limit, cutoff);
	}

	private static HoursOfAnEntry of(ZoneId zone, WhatARaceSays... races) {
		return HoursOfAnEntry.of(List.of(races), SATURDAY, SATURDAY, null, zone);
	}

	private static HoursOfAnEntry between(String from, String to) {
		return new HoursOfAnEntry(Instant.parse(from), Instant.parse(to));
	}

	@Test
	void fromTheStartUntilTheLimitRunsOutByTheClockOfThePlace() {
		assertThat(of(BELGRADE, race("09:00", "42.20", 0, 5 * 3600)))
				.isEqualTo(between("2027-07-03T07:00:00Z", "2027-07-03T12:00:00Z"));
		assertThat(of(ATHENS, race("09:00", "42.20", 0, 5 * 3600)))
				.isEqualTo(between("2027-07-03T06:00:00Z", "2027-07-03T11:00:00Z"));
	}

	@Test
	void withoutALimitItTakesWhatIsLikely() {
		assertThat(of(BELGRADE, race("09:00", "10.00", 0, 0)))
				.isEqualTo(between("2027-07-03T07:00:00Z", "2027-07-03T08:30:00Z"));
	}

	@Test
	void aTimedRaceTakesItsTimeAndRunsIntoTheNextDay() {
		assertThat(of(BELGRADE, race("10:00", "0.00", 24 * 3600, 0)))
				.isEqualTo(between("2027-07-03T08:00:00Z", "2027-07-04T08:00:00Z"));
	}

	/** From the first to start until the last to close, which are neither the first nor the last written, nor one race. */
	@Test
	void moreRacesAreOneEntryFromTheFirstStartUntilTheLastClosing() {
		assertThat(of(BELGRADE, race("10:00", "10.00", 0, 0), race("08:00", "42.20", 0, 6 * 3600), race("09:00", "5.00", 0, 0)))
				.isEqualTo(between("2027-07-03T06:00:00Z", "2027-07-03T12:00:00Z"));
		assertThat(of(BELGRADE, race("08:00", "5.00", 0, 0), race("10:00", "10.00", 0, 0)))
				.isEqualTo(between("2027-07-03T06:00:00Z", "2027-07-03T09:30:00Z"));
	}

	@Test
	void oneRaceWithoutAStartKeepsItOverTheWholeDay() {
		assertThat(of(BELGRADE, race("08:00", "10.00", 0, 0), race(null, "5.00", 0, 3600))).isNull();
		assertThat(of(BELGRADE, race(null, "5.00", 0, 3600))).isNull();
	}

	@Test
	void anEventOfMoreDaysAndACountryOfMoreClocksStayOverWholeDays() {
		WhatARaceSays known = race("08:00", "10.00", 0, 0);

		assertThat(HoursOfAnEntry.of(List.of(known), SATURDAY, SATURDAY.plusDays(1), null, BELGRADE)).isNull();
		assertThat(of(null, known)).isNull();
	}

	@Test
	void aTrainingTakesTwoHoursFromItsOwnStartAndTheWholeDayWithoutOne() {
		assertThat(HoursOfAnEntry.of(List.of(), SATURDAY, SATURDAY, LocalTime.of(18, 30), BELGRADE))
				.isEqualTo(between("2027-07-03T16:30:00Z", "2027-07-03T18:30:00Z"));
		assertThat(HoursOfAnEntry.of(List.of(), SATURDAY, SATURDAY, null, BELGRADE)).isNull();
	}

	/** The night of 28.03.2027 is an hour shorter: a race of six hours takes six hours, and the start is before it. */
	@Test
	void theNightTheClocksMoveTakesNothingFromARace() {
		LocalDate before = LocalDate.of(2027, 3, 27);

		assertThat(HoursOfAnEntry.of(List.of(race("23:00", "0.00", 6 * 3600, 0)), before, before, null, BELGRADE))
				.isEqualTo(between("2027-03-27T22:00:00Z", "2027-03-28T04:00:00Z"));
	}
}
