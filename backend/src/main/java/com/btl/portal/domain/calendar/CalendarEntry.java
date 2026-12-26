package com.btl.portal.domain.calendar;

import java.time.Instant;
import java.time.LocalDate;

/**
 * ONE EVENT AS A CALENDAR SHOWS IT.
 *
 * @param event       the key of the event, which the UID is made of and which no event is ever given twice
 * @param name        what the event is called
 * @param first       the first day of it that this calendar shows
 * @param last        the last one, the same day on an event of one day
 * @param hours       from when to when on the one day it has, or nothing where the calendar shows whole days
 * @param changed     when what the calendar shows of it last changed
 * @param cancelled   whether it is not there any more
 * @param place       the town and the country, or nothing on a cancelled one
 * @param description the races and the link, or nothing on a cancelled one
 * @param page        the page of the event on the portal, or nothing on a cancelled one
 */
public record CalendarEntry(long event, String name, LocalDate first, LocalDate last, HoursOfAnEntry hours, Instant changed,
		boolean cancelled, String place, String description, String page) {

	/** An event that is gone: the name and the days it stood under, and nothing else is known of it, its hour included. */
	public static CalendarEntry cancelled(long event, String name, LocalDate first, LocalDate last, Instant changed) {
		return new CalendarEntry(event, name, first, last, null, changed, true, null, null, null);
	}
}
