package com.btl.portal.domain.calendar;

import com.btl.portal.domain.mail.MailLanguage;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.ResourceBundle;

/**
 * THE WORDS OF THE CALENDAR IN A MEMBER'S PHONE, in the language his account is written to in.
 *
 * <p>Their own files, {@code calendar/sr} and {@code calendar/en}, because the bundles of the letters and of the
 * notices are each held to being exactly the keys of their own messages. The language is chosen by naming the file
 * and never by a locale of the machine ({@code WhatANoticeSays} says why).
 */
public record CalendarWords(MailLanguage language) {

	private static final String WORDS = "calendar/";

	/** „9.00" and „16.30", as the portal writes an hour in both languages („1. januara u 10.00"). */
	private static final DateTimeFormatter AN_HOUR = DateTimeFormatter.ofPattern("H.mm", Locale.ROOT);

	static final String NAME = "name";

	static final String ASCENT = "ascent";

	static final String START = "start";

	static final String LIMIT = "limit";

	static final String DAY = "day";

	/** What the calendar is called in the list of calendars on the phone. */
	public String name() {
		return said(NAME);
	}

	/** „uspon 42 m". */
	String ascent(int metres) {
		return said(ASCENT).replace("{0}", String.valueOf(metres));
	}

	/** „start 9.00", by the clock of the place. */
	String start(LocalTime at) {
		return said(START).replace("{0}", at.format(AN_HOUR));
	}

	/** „limit 6 h". */
	String limit(String howLong) {
		return said(LIMIT).replace("{0}", howLong);
	}

	/** „Beogradski maraton - 1. dan". The name goes in last, so nothing written in a name is read as a place for a number. */
	String day(String event, int which) {
		return said(DAY).replace("{1}", String.valueOf(which)).replace("{0}", event);
	}

	private String said(String key) {
		return ResourceBundle.getBundle(WORDS + language.code(), Locale.ROOT).getString(key);
	}
}
