package com.btl.portal.domain.calendar;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * ONE ENTRY OF THE CALENDAR ON A MEMBER'S GOOGLE ACCOUNT.
 *
 * <p>Owner, 26.12.2026: „Ako se uzima ceo BTL kalendar, onda svaki događaj kao event po danu (npr. Beogradski maraton - 1.
 * dan i Beogradski maraton - 2. dan, a za oba dana se uzimaju početak prve i kraj poslednje trke). U suprotnom, unose se
 * samo Eventi TRKA na koje je član rekao da Ide".
 *
 * <p><b>THE NAME GOOGLE KNOWS IT UNDER IS WORKED OUT AND NEVER DRAWN</b>, so sending the same entry twice is the same entry
 * and not a second one. Google takes the digits and the letters a to v and no others. A day of an event is named by which
 * day of it it is and not by its date, so an event that is moved keeps its entry and the entry moves.
 *
 * @param id    what Google knows it under
 * @param day   the day it stands on, by the clock of the place
 * @param hours from when to when, or null for an entry over the whole day
 * @param zone  the clock of the place; not read where there are no hours
 */
public record EntryForGoogle(String id, LocalDate day, String title, HoursOfAnEntry hours, ZoneId zone, String place,
		String description) {

	/**
	 * @param day   the day of an event that holds no races
	 * @param zone  the clock of the place, or null where the portal does not know it
	 * @param ofIt  the hour of a training or a gathering, or null
	 * @param page  its page on the portal
	 * @param races by the day they are run
	 */
	public record AnEvent(long id, String name, LocalDate day, String place, ZoneId zone, LocalTime ofIt,
			String page, List<ARace> races) {

		/** The days it is held on, in order. */
		private List<LocalDate> days() {
			return races.isEmpty() ? List.of(day) : races.stream().map(one -> one.says().day()).distinct().sorted().toList();
		}

		private EntryForGoogle entry(String id, LocalDate on, String title, List<WhatARaceSays> shown, CalendarWords words) {
			return new EntryForGoogle(id, on, title, HoursOfAnEntry.of(shown, on, on, ofIt, zone), zone, place,
					WhatARaceSays.all(shown, page, words));
		}
	}

	public record ARace(long id, WhatARaceSays says) {
	}

	/** The whole calendar: an entry a day of the event, from the start of the first race of that day to the end of the last. */
	public static List<EntryForGoogle> aDayEach(AnEvent event, CalendarWords words) {
		List<LocalDate> days = event.days();
		List<EntryForGoogle> entries = new ArrayList<>();

		for (LocalDate day : days) {
			int which = entries.size() + 1;

			entries.add(event.entry("btla" + event.id() + "n" + which, day,
					days.size() > 1 ? words.day(event.name(), which) : event.name(),
					event.races().stream().map(ARace::says).filter(one -> one.day().equals(day)).toList(), words));
		}

		return entries;
	}

	/** His own races: an entry a race, called what the race is called. */
	public static List<EntryForGoogle> aRaceEach(AnEvent event, CalendarWords words) {
		return event.races().stream()
				.map(one -> event.entry("btlr" + one.id(), one.says().day(), one.says().name(), List.of(one.says()), words))
				.toList();
	}

	/**
	 * What Google is sent. In an order that is always the same, because what was sent is remembered by the hash of it.
	 *
	 * <p>{@code confirmed} is said every time: an entry that was taken out and comes back is still there under its name,
	 * cancelled. {@code transparent}, as the calendar in a phone says it: a race he may go to does not make him busy.
	 */
	public Map<String, Object> body() {
		return inOrder("id", id, "status", "confirmed", "summary", title, "location", place, "description", description,
				"transparency", "transparent",
				"start", hours == null ? inOrder("date", day.toString()) : at(hours.from()),
				"end", hours == null ? inOrder("date", day.plusDays(1).toString()) : at(hours.to()));
	}

	private Map<String, Object> at(Instant moment) {
		return inOrder("dateTime", moment.toString(), "timeZone", zone.getId());
	}

	private static Map<String, Object> inOrder(Object... pairs) {
		Map<String, Object> all = new LinkedHashMap<>();

		for (int at = 0; at < pairs.length; at += 2) {
			all.put((String) pairs[at], pairs[at + 1]);
		}

		return all;
	}
}
