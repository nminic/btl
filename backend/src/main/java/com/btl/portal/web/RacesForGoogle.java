package com.btl.portal.web;

import com.btl.portal.domain.calendar.CalendarWords;
import com.btl.portal.domain.calendar.EntryForGoogle;
import com.btl.portal.domain.calendar.EntryForGoogle.ARace;
import com.btl.portal.domain.calendar.EntryForGoogle.AnEvent;
import com.btl.portal.domain.calendar.WhatARaceSays;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.btl.portal.domain.event.ZoneOfACountry;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.token.SecretToken;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;

/**
 * WHAT IS TO STAND IN THE CALENDAR ON A GOOGLE ACCOUNT: from today on, the soonest first.
 *
 * <p>The words, the hours, the clocks and the description are the ones of the calendar in a phone
 * ({@link MyCalendarApi}); what differs is what one entry is ({@link EntryForGoogle}). What has passed is not here and is
 * not taken out of his calendar either ({@link GoogleCalendarsAreKept}).
 */
@Component
class RacesForGoogle {

	private final JdbcClient db;

	private final Clock clock;

	private final String portal;

	private final ObjectMapper json;

	RacesForGoogle(JdbcClient db, Clock clock, @Value("${btl.portal.address}") String portal, ObjectMapper json) {
		this.db = db;
		this.clock = clock;
		this.portal = portal;
		this.json = json;
	}

	/** @param sha256 of what Google is sent, which is how an entry that did not change is known */
	record ToStand(EntryForGoogle entry, String sha256) {
	}

	/** Every event there is, an entry a day. The same for everybody who reads it in one language. */
	List<ToStand> whole(MailLanguage language) {
		/* EVERY RACE OF THE EVENT IS READ and not only those from today on, or its second day would become its first the
		   morning after the first one. */
		return entries("coalesce((select max(day.date) from race day where day.event_id = e.id), e.date) >= :today", 0,
				language, EntryForGoogle::aDayEach);
	}

	/** The races this member said he is going to, an entry a race. */
	List<ToStand> hisOwn(long member, MailLanguage language) {
		return entries("exists (select 1 from attending a where a.race_id = r.id and a.competitor_id = :member)", member,
				language, EntryForGoogle::aRaceEach);
	}

	private List<ToStand> entries(String which, long member, MailLanguage language,
			BiFunction<AnEvent, CalendarWords, List<EntryForGoogle>> made) {
		LocalDate today = AttendanceApi.today(clock);
		Map<Long, AnEvent> events = new LinkedHashMap<>();

		db.sql("select e.id, e.slug, e.name, e.date, e.kind, e.start_time, coalesce(p.name, e.city) as town,"
						+ " coalesce(p.english_name, p.name, e.city) as english_town, c.name as country,"
						+ " c.code as country_code, r.id as race_id, r.name as race, r.date as race_day, r.distance_km,"
						+ " r.ascent_m, r.limit_seconds, r.start_time as race_start, r.cutoff_seconds"
						+ " from btl_event e left join race r on r.event_id = e.id left join place p on p.id = e.place_id"
						+ " join country c on c.id = coalesce(p.country_id, e.country_id)"
						+ " where " + which + " order by e.id, r.date, r.id")
				.param("today", today)
				.param("member", member)
				.query((row, one) -> {
					AnEvent event = events.get(row.getLong("id"));

					if (event == null) {
						event = eventOf(row, language);
						events.put(event.id(), event);
					}

					if (row.getString("race") != null) {
						event.races().add(new ARace(row.getLong("race_id"), MyCalendarApi.raceOf(row)));
					}

					return event;
				})
				.list();

		return events.values().stream()
				.flatMap(event -> made.apply(event, new CalendarWords(language)).stream())
				.filter(entry -> !entry.day().isBefore(today))
				.sorted(Comparator.comparing(EntryForGoogle::day))
				.map(entry -> new ToStand(entry, SecretToken.hashOf(json.writeValueAsString(entry.body()))))
				.toList();
	}

	private AnEvent eventOf(ResultSet row, MailLanguage language) throws SQLException {
		return new AnEvent(row.getLong("id"), row.getString("name"), row.getDate("date").toLocalDate(),
				MyCalendarApi.placeOf(row, language), ZoneOfACountry.of(row.getString("country_code")),
				WhatAnEventCarries.holdsRaces(row.getString("kind")) ? null : row.getObject("start_time", LocalTime.class),
				MyCalendarApi.pageOf(portal, language, row.getString("slug")), new ArrayList<>());
	}
}
