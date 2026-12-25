package com.btl.portal.domain.calendar;

import com.btl.portal.domain.mail.MailLanguage;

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

	static final String NAME = "name";

	static final String ASCENT = "ascent";

	/** What the calendar is called in the list of calendars on the phone. */
	public String name() {
		return said(NAME);
	}

	/** „uspon 42 m". */
	String ascent(int metres) {
		return said(ASCENT).replace("{0}", String.valueOf(metres));
	}

	private String said(String key) {
		return ResourceBundle.getBundle(WORDS + language.code(), Locale.ROOT).getString(key);
	}
}
