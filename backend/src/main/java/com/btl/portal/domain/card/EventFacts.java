package com.btl.portal.domain.card;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

/**
 * WHAT IS SAID OF AN EVENT WHERE ITS ADDRESS IS SHARED: its name, its days, its town and its races.
 *
 * <p>Everything here is in the calendar anybody reads. Who is going to it and what is commented under it are not here,
 * and so cannot reach the title, the description or the card (owner's package of 27.12.2026, step 2, rule 6).
 *
 * @param kind      {@code race}, {@code unscored}, {@code training} or {@code gathering}
 * @param startTime the hour of an event without races, {@code 09:00}, or empty
 * @param races     the races in the order they are run; none for a training and a gathering
 */
public record EventFacts(String name, LocalDate date, String city, String country, String kind, String startTime,
		List<Race> races) {

	/** @param cutoffSeconds how long the course of a race of a length is open, and nought where nobody wrote it */
	public record Race(LocalDate date, String kind, int limitSeconds, BigDecimal kilometres, int ascent,
			String category, String startTime, int cutoffSeconds) {

		private Race run() {
			return new Race(date, kind, limitSeconds, kilometres, ascent, category, "", 0);
		}

		boolean timed() {
			return "time".equals(kind);
		}

		/** A race that fixes neither a length nor a time, which the runner makes as long as he likes. */
		boolean free() {
			return "free".equals(kind);
		}
	}

	public EventFacts {
		races = List.copyOf(races);
	}

	/**
	 * WHAT IS SAID OF IT ON A DAY: a race that has been run has no hour and no limit any more, race by race, exactly as on
	 * the page of the event („Kad trka prođe, start i limit se sklanjaju sa strane događaja”, owner, 26.12.2026). One of
	 * today still has both.
	 */
	public EventFacts on(LocalDate today) {
		return new EventFacts(name, date, city, country, kind, date.isBefore(today) ? "" : startTime,
				races.stream().map(race -> race.date().isBefore(today) ? race.run() : race).toList());
	}

	/** The first day, off the races and not off the event, which carries only the day it begins (`data/eventDays.ts`). */
	LocalDate first() {
		return races.stream().map(Race::date).min(LocalDate::compareTo).orElse(date);
	}

	LocalDate last() {
		return races.stream().map(Race::date).max(LocalDate::compareTo).orElse(date);
	}

	/** How many days lie between the first and the last: nought for an event of one day. */
	long daysBetween() {
		return ChronoUnit.DAYS.between(first(), last());
	}
}
