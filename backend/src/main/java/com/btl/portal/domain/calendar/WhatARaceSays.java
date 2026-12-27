package com.btl.portal.domain.calendar;

import com.btl.portal.domain.event.WhenARaceRuns;
import com.btl.portal.domain.mail.MailLanguage;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Collectors;

/**
 * A RACE AS ONE LINE OF THE DESCRIPTION: „Mrazaton: start 10:00, 10 km, uspon 42 m, limit 2 h".
 *
 * <p>What it fixes is what it says (V7): a race of a length its length, a race to a limit its limit, a free race
 * nothing. An ascent of nought is not said, because nought is also what a race whose ascent nobody typed carries. The
 * start is said by the clock of the place, which is what a member abroad and a member whose entry stands over the whole
 * day have it from.
 *
 * @param name         what the race is called
 * @param day          the day it is run
 * @param start        when it starts, or null where nobody wrote it
 * @param distanceKm   nought where the race fixes no length
 * @param ascentM      nought where it is not known
 * @param limitSeconds nought where the race fixes no time
 * @param cutoffSeconds how long the course is open, nought where there is no limit; not read on a race that fixes a time
 */
public record WhatARaceSays(String name, LocalDate day, LocalTime start, BigDecimal distanceKm, int ascentM,
		int limitSeconds, int cutoffSeconds) {

	private static final DateTimeFormatter IN_SERBIAN = DateTimeFormatter.ofPattern("d.M.", Locale.ROOT);

	private static final DateTimeFormatter IN_ENGLISH = DateTimeFormatter.ofPattern("d MMMM", Locale.ENGLISH);

	/**
	 * The races of one event, a line each, and under them the page of the event.
	 *
	 * <p>The day of a race stands beside its name only where the entry covers more than one day: on an entry of one
	 * day it would say again what the calendar says already.
	 *
	 * @param races none on a training or a gathering
	 */
	public static String all(List<WhatARaceSays> races, String page, CalendarWords words) {
		boolean onMoreDays = races.stream().map(WhatARaceSays::day).distinct().count() > 1;
		List<String> lines = races.stream().map(one -> one.line(onMoreDays, words))
				.collect(Collectors.toCollection(ArrayList::new));

		lines.add(page);

		return String.join("\n", lines);
	}

	/** How long it takes in a phone: until its limit runs out, or a guess where it has none. */
	Duration forAPhone() {
		return WhenARaceRuns.forAPhone(WhenARaceRuns.limitOf(limitSeconds, cutoffSeconds), distanceKm, ascentM);
	}

	private String line(boolean withItsDay, CalendarWords words) {
		List<String> facts = new ArrayList<>();

		if (start != null) {
			facts.add(words.start(start));
		}

		if (distanceKm.signum() > 0) {
			facts.add(number(words.language()) + " km");
		}

		if (limitSeconds > 0) {
			facts.add(inWords(limitSeconds));
		}

		if (ascentM > 0) {
			facts.add(words.ascent(ascentM));
		}

		if (limitSeconds == 0 && cutoffSeconds > 0) {
			facts.add(words.limit(inWords(cutoffSeconds)));
		}

		String called = withItsDay ? name + " (" + shortDay(words.language()) + ")" : name;

		return facts.isEmpty() ? called : called + ": " + String.join(", ", facts);
	}

	/** „4.7." and „4 July": the month in words for a reader who cannot tell which of two numbers it is. */
	private String shortDay(MailLanguage language) {
		return day.format(language == MailLanguage.ENGLISH ? IN_ENGLISH : IN_SERBIAN);
	}

	/** 21,1 in Serbian and 21.1 in English, without the noughts the column pads it with. */
	private String number(MailLanguage language) {
		String plain = distanceKm.stripTrailingZeros().toPlainString();

		return language == MailLanguage.ENGLISH ? plain : plain.replace('.', ',');
	}

	/** „6 h", „1 h 30 min": the parts that are not nought. */
	private static String inWords(int seconds) {
		Duration whole = Duration.ofSeconds(seconds);
		List<String> parts = new ArrayList<>();

		add(parts, whole.toHours(), " h");
		add(parts, whole.toMinutesPart(), " min");
		add(parts, whole.toSecondsPart(), " s");

		return String.join(" ", parts);
	}

	private static void add(List<String> parts, long howMany, String unit) {
		if (howMany > 0) {
			parts.add(howMany + unit);
		}
	}
}
