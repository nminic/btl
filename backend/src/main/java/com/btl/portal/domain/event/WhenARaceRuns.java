package com.btl.portal.domain.event;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;

/**
 * FROM WHEN TO WHEN A RACE RUNS: its limit, the end worked out of it, and how long a race without a limit is likely to
 * last.
 *
 * <p>Owner, 26.12.2026 (PDL, „vreme starta i kraj trke"): the limit is typed and the portal works the end out („Start
 * 9.00, limit 6 sati, do 15.00"), and where no limit is typed no end is said anywhere on the portal: „ukoliko ne popunim
 * limit ne treba ni da se popuni vreme kraja, ali bi bilo lepo da mesto u kalendaru ipak bude nekog trajanja". So
 * {@link #likely} is read by the calendar of a phone and by nothing else.
 */
public final class WhenARaceRuns {

	/** What a race that fixes no length, a training and a gathering take in a phone. Mine: the owner named none. */
	public static final Duration WITHOUT_A_LENGTH = Duration.ofHours(2);

	/**
	 * The owner's four, 26.12.2026: „za 5 km sat vremena, za 10 km sat i po, za polumaraton 3h, za maraton 6h", in
	 * kilometres and in hours.
	 */
	private static final double[][] THE_OWNERS = {{5, 1}, {10, 1.5}, {21.1, 3}, {42.2, 6}};

	/** A hundred metres of climb take as long as a kilometre, which is how trail races count their effort. */
	private static final double CLIMB_OF_A_KILOMETRE = 100;

	/**
	 * How much faster than the length the time grows past the last of the four. Between the last two it grows as the
	 * length does; past them the limits of mountain and ultra races grow by this power (UTMB, CCC and OCC all lie within
	 * a tenth of what it gives).
	 */
	private static final double PAST_THE_MARATHON = 1.1;

	private static final Duration LEAST = Duration.ofMinutes(30);

	private static final int A_QUARTER = 15 * 60;

	private static final int SECONDS_IN_AN_HOUR = 3600;

	private WhenARaceRuns() {
	}

	/**
	 * How long the course is open, in seconds, or nought where nobody said. A timed race IS its limit and no other race
	 * has one ({@code race_only_a_timed_race_has_a_limit}, V7), so the other figure is not asked of it, whatever stands
	 * beside it.
	 */
	public static int limitOf(int limitSeconds, int cutoffSeconds) {
		return limitSeconds > 0 ? limitSeconds : cutoffSeconds;
	}

	/**
	 * THE MOMENT OF A START, which is what two starts in two countries are compared by: ten in the morning in London is
	 * after half past ten in Belgrade. Or null where nobody wrote the hour, or where the portal does not know whose clock
	 * it is by ({@link ZoneOfACountry}).
	 */
	public static Instant startsAt(LocalDate day, LocalTime start, ZoneId zone) {
		return start == null || zone == null ? null : day.atTime(start).atZone(zone).toInstant();
	}

	/**
	 * The end by the clock of the place, or null where the start or the limit is not known.
	 *
	 * <p>Worked out over the moment and not over the clock face, so a race that is run while the clocks are moved ends
	 * when its runners stop and not an hour from it.
	 *
	 * @param zone the clock of the country, or null where the portal does not know which it is
	 */
	public static LocalDateTime endsAt(LocalDate day, LocalTime start, int limit, ZoneId zone) {
		if (start == null || limit == 0) {
			return null;
		}

		return LocalDateTime.of(day, start).atZone(zone == null ? ZoneOffset.UTC : zone).plusSeconds(limit)
				.toLocalDateTime();
	}

	/** The limit where there is one, and a guess where there is none. */
	public static Duration forAPhone(int limit, BigDecimal distanceKm, int ascentM) {
		return limit > 0 ? Duration.ofSeconds(limit) : likely(distanceKm, ascentM);
	}

	/**
	 * How long a race of this length and this climb is likely to last, by its slower runners: the owner's four figures
	 * exactly, a straight line between them in the logarithms, whole quarters of an hour. It rises with the length and
	 * with the climb, and never says less than half an hour.
	 */
	static Duration likely(BigDecimal distanceKm, int ascentM) {
		if (distanceKm.signum() == 0) {
			return WITHOUT_A_LENGTH;
		}

		double effort = distanceKm.doubleValue() + ascentM / CLIMB_OF_A_KILOMETRE;
		long seconds = Math.round(hours(effort) * SECONDS_IN_AN_HOUR);
		Duration quarters = Duration.ofSeconds(Math.ceilDiv(seconds, A_QUARTER) * A_QUARTER);

		return quarters.compareTo(LEAST) < 0 ? LEAST : quarters;
	}

	private static double hours(double effort) {
		double[] last = THE_OWNERS[THE_OWNERS.length - 1];

		if (effort > last[0]) {
			return last[1] * Math.pow(effort / last[0], PAST_THE_MARATHON);
		}

		int to = 1;

		while (effort > THE_OWNERS[to][0]) {
			to++;
		}

		double[] near = THE_OWNERS[to - 1];
		double[] far = THE_OWNERS[to];

		return near[1] * Math.pow(effort / near[0], Math.log(far[1] / near[1]) / Math.log(far[0] / near[0]));
	}
}
