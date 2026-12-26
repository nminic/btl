package com.btl.portal.domain.calendar;

import com.btl.portal.domain.event.WhenARaceRuns;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Collections;
import java.util.List;

/**
 * FROM WHEN TO WHEN AN ENTRY STANDS, for the one that stands at an hour and not over the whole day.
 *
 * <p>Owner, 26.12.2026 (PDL, „vreme starta i kraj trke"): a race with a start stands in the phone from its start until
 * its limit runs out, and „Trka bez upisanog starta ostaje preko celog dana, kao sada". One event is one entry (the
 * same UID for ever), so the entry of an event with more races begins with the first of them and ends with the last to
 * close, and one race of it without a start keeps the whole entry over the day, or that race would be told an hour
 * nobody wrote.
 *
 * <p>An event of more than one day stays over its days: from Saturday morning until Sunday noon is not when anything is
 * run. A member who chose his own races has the one he runs there, at its hour.
 */
public record HoursOfAnEntry(Instant from, Instant to) {

	/**
	 * @param races      the races this calendar shows of the event, none of a training or a gathering
	 * @param ofTheEvent the hour of a training or a gathering, or null
	 * @param zone       the clock they are run by, or null where the portal does not know it
	 * @return the hours, or null for an entry over whole days
	 */
	public static HoursOfAnEntry of(List<WhatARaceSays> races, LocalDate first, LocalDate last, LocalTime ofTheEvent,
			ZoneId zone) {
		if (zone == null || !first.equals(last)) {
			return null;
		}

		if (races.isEmpty()) {
			return ofTheEvent == null ? null : lasting(first, ofTheEvent, zone, WhenARaceRuns.WITHOUT_A_LENGTH);
		}

		if (races.stream().anyMatch(one -> one.start() == null)) {
			return null;
		}

		List<HoursOfAnEntry> each = races.stream().map(one -> lasting(first, one.start(), zone, one.forAPhone())).toList();

		return new HoursOfAnEntry(Collections.min(each.stream().map(HoursOfAnEntry::from).toList()),
				Collections.max(each.stream().map(HoursOfAnEntry::to).toList()));
	}

	private static HoursOfAnEntry lasting(LocalDate day, LocalTime start, ZoneId zone, Duration howLong) {
		Instant from = day.atTime(start).atZone(zone).toInstant();

		return new HoursOfAnEntry(from, from.plus(howLong));
	}
}
