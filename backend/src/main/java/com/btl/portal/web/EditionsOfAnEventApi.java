package com.btl.portal.web;

import com.btl.portal.domain.event.WhatAnEventCarries;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * EVERY EDITION OF ONE EVENT, OLDEST FIRST, WITH ITS RACES AND THE RUNS OF OUR MEMBERS AT THEM.
 *
 * <p>What the screen of an event draws about the years before it. Until 26.12.2026 that screen read the whole
 * calendar and every result of the league to find a handful of rows; this answers those rows alone.
 *
 * <p><b>An edition is an event tied to another by {@code copied_from}, and never by its name.</b> Owner, PDL
 * 11.08.2026, „Kopiranje povezuje izdanja": the relation is made when an event is copied, so a race that changed
 * its name keeps its editions and two races of one name are not taken for one. Since 26.12.2026 an event nobody
 * copied, made by an approval or entered in the administration, is given that link when it is made, where the name and
 * the town are the same ({@link TheEditionsOfAName}); this still reads the link and nothing else.
 *
 * <p><b>THE LINKS ARE FOLLOWED BOTH WAYS, so every edition of one race gets the same answer.</b> {@code copied_from}
 * points at the past alone; followed only that way, the page of 2019 would know nothing of 2026. Two events copied
 * from one are both editions of it, and so of each other. That reading is the assistant's, not the owner's words.
 * The comments of an event are drawn off another walk, backwards only ({@code frontend/src/data/editions.ts}),
 * which this does not touch: the owner's sentence about those is about the editions BEFORE.
 *
 * <p><b>Nothing here decides who is seen or what a run is worth.</b> The races are {@link CalendarApi#racesOf} and
 * the runs {@link ResultApi#resultsAt}, each the public list's own query with one condition more, so a member whose
 * fee has lapsed, a hidden profile and the points of a run are answered here as they are there.
 *
 * <p><b>A training and a gathering hold no races</b> (owner, 23.08.2026), and an event moved into one of those kinds
 * may still have rows left under it. The page of such an event draws neither races nor runs, so none are answered.
 */
@RestController
class EditionsOfAnEventApi {

	/** The address, and the string {@link ApiSecurity} opens: one text, so what is mapped is what is open. */
	static final String ASKED_AT = "/api/events/{slug}/editions";

	/**
	 * The key of every edition, walked from the one asked about.
	 *
	 * <p>{@code union} and not {@code union all}: a row already found is not walked again, which is what ends the
	 * walk where the links make a circle. The table refuses only an event copied from ITSELF
	 * ({@code btl_event_not_copied_from_itself}), so a circle of two is a thing it can hold.
	 */
	private static final String THE_EDITIONS = "with recursive edition(id, copied_from) as ("
			+ "select id, copied_from from btl_event where slug = ?"
			+ " union select near.id, near.copied_from from edition join btl_event near"
			+ " on near.copied_from = edition.id or near.id = edition.copied_from)";

	private final JdbcClient db;

	private final CalendarApi calendar;

	private final ResultApi results;

	EditionsOfAnEventApi(JdbcClient db, CalendarApi calendar, ResultApi results) {
		this.db = db;
		this.calendar = calendar;
		this.results = results;
	}

	/** An event as {@link CalendarApi.Event} names its fields, before its races and its runs are put to it. */
	private record Found(long id, String slug, String name, LocalDate date, String city, String country,
			String kind, Long copiedFrom) {
	}

	/**
	 * @param race   the race exactly as {@code /api/races} answers it, its fields beside {@code scored} and not
	 *               under a name of their own
	 * @param scored whether the league scores it, which is the kind of its event and the question
	 *               {@code scored_race} (V99) asks
	 */
	record RaceOfAnEdition(@JsonUnwrapped CalendarApi.Race race, boolean scored) {
	}

	/**
	 * @param date       the day of the event, and the only place its year is said
	 * @param copiedFrom the edition it was copied from, or null
	 * @param results    the runs exactly as {@code /api/results} and {@code /api/unscored-results} answer them
	 */
	record Edition(long id, String slug, String name, LocalDate date, String city, String country, String kind,
			Long copiedFrom, List<RaceOfAnEdition> races, List<ResultApi.Result> results) {
	}

	/**
	 * @param slug the address of any one of the editions
	 * @return every edition with the one asked about among them, or 404 where no event answers at that address:
	 *         the calendar is public whole, so which addresses exist is not a secret this could tell
	 */
	@GetMapping(ASKED_AT)
	ResponseEntity<List<Edition>> editions(@PathVariable String slug) {
		List<Found> found = db.sql(THE_EDITIONS + " select e.id, e.slug, e.name, e.date,"
						+ " " + CalendarApi.ITS_TOWN_AND_COUNTRY + ", e.kind, e.copied_from"
						+ " from btl_event e" + CalendarApi.JOINED_TO_ITS_TOWN
						+ " where e.id in (select id from edition) order by e.date, e.id")
				.param(slug)
				.query((row, one) -> new Found(row.getLong(1), row.getString(2), row.getString(3),
						row.getDate(4).toLocalDate(), row.getString(5), row.getString(6), row.getString(7),
						row.getObject(8, Long.class)))
				.list();

		if (found.isEmpty()) {
			return ResponseEntity.notFound().build();
		}

		List<Long> holdingRaces = found.stream().filter(one -> WhatAnEventCarries.holdsRaces(one.kind()))
				.map(Found::id).toList();
		List<CalendarApi.Race> races = calendar.racesOf(holdingRaces);
		List<ResultApi.Result> runs = results.resultsAt(holdingRaces);

		return ResponseEntity.ok(found.stream().map(one -> edition(one, races, runs)).toList());
	}

	/** One edition with the races that are its own, and the runs at those races and at no other. */
	private static Edition edition(Found one, List<CalendarApi.Race> races, List<ResultApi.Result> runs) {
		List<RaceOfAnEdition> its = races.stream().filter(race -> race.eventId() == one.id())
				.map(race -> new RaceOfAnEdition(race, WhatAnEventCarries.A_RACE.equals(one.kind())))
				.toList();
		List<Long> itsRaces = its.stream().map(race -> race.race().id()).toList();

		return new Edition(one.id(), one.slug(), one.name(), one.date(), one.city(), one.country(), one.kind(),
				one.copiedFrom(), its, runs.stream().filter(run -> itsRaces.contains(run.raceId())).toList());
	}
}
