package com.btl.portal.domain.card;

import com.btl.portal.domain.card.EventFacts.Race;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * THE WORDS OF AN EVENT IN ONE LANGUAGE: its title and its description where a link to it is shared, and what its card
 * says.
 *
 * <p>The title is the one of the draft the owner accepted on 27.12.2026 („Beogradski maraton 2027, 17. i 18. april,
 * Beograd”). The description is the town and the days and nothing else: „Samo mesto i datum” (owner, 27.12.2026), of a
 * training and of a gathering too, so neither the races nor an hour stand in it. The browser writes the same two
 * ({@code pages/event/eventInTheHead.ts}), and {@code eventInTheHead.cases.json} is read by both sides.
 *
 * <p>The English words of the card are the owner's (27.12.2026: timed race, no set length, ascent, start at, Training,
 * Gathering). What the draft does not carry in Serbian is MY PROPOSAL: „Skup”, „Trka” and
 * „bez zadate dužine”, which are the portal's own words for those things.
 */
public final class WhatAnEventSays {

	/** Above this many figures the three longest are written, and how many there are beside them. */
	static final int AT_MOST = 4;

	private static final int WHEN_MORE = 3;

	/** Metres of ascent per kilometre from which a race is one of the hills, from the draft and not from the owner. */
	static final BigDecimal HILLS = BigDecimal.valueOf(19);

	static final String REST = "rest";
	static final String WHOLE = "whole";
	static final String TIMED = "time";
	static final String FREE = "unmeasured";

	private static final List<String> SERBIAN_MONTHS = List.of("januar", "februar", "mart", "april", "maj", "jun",
			"jul", "avgust", "septembar", "oktobar", "novembar", "decembar");

	private static final List<String> ENGLISH_MONTHS = List.of("January", "February", "March", "April", "May", "June",
			"July", "August", "September", "October", "November", "December");

	private final WhatACardSays language;
	private final boolean serbian;

	public WhatAnEventSays(WhatACardSays language) {
		this.language = language;
		this.serbian = language == WhatACardSays.SERBIAN;
	}

	private String say(String key, Map<String, String> values) {
		return WhatAPageSays.say(language, "seo.event." + key, values);
	}

	/** „17. april” and „17 April”. */
	private String dayAndMonth(LocalDate day) {
		return dayAlone(day) + " " + (serbian ? SERBIAN_MONTHS : ENGLISH_MONTHS).get(day.getMonthValue() - 1);
	}

	private String dayAlone(LocalDate day) {
		return day.getDayOfMonth() + (serbian ? "." : "");
	}

	/** „17. april 2027.” and „17 April 2027”, as the portal writes a day ({@code formatDate}). */
	public String day(LocalDate day) {
		return dayAndMonth(day) + " " + day.getYear() + (serbian ? "." : "");
	}

	/** The days of an event with the year they are in: „17. i 18. april 2027.” */
	String days(EventFacts event) {
		LocalDate first = event.first();
		LocalDate last = event.last();

		return between(event, first.getYear() == last.getYear() ? shortened(first, last) : day(first), day(last));
	}

	/** The same days with no year, for the title, which carries it beside the name. */
	private String daysWithNoYear(EventFacts event) {
		return between(event, shortened(event.first(), event.last()), dayAndMonth(event.last()));
	}

	private String shortened(LocalDate first, LocalDate last) {
		return first.getMonth() == last.getMonth() ? dayAlone(first) : dayAndMonth(first);
	}

	private String between(EventFacts event, String first, String last) {
		if (event.daysBetween() == 0) {
			return last;
		}

		return say(event.daysBetween() == 1 ? "andLast" : "upTo", Map.of("first", first, "last", last));
	}

	/** „Beogradski maraton 2027, 17. i 18. april, Beograd”; a name that carries the year is not given it twice. */
	public String title(EventFacts event) {
		String year = String.valueOf(event.first().getYear());
		boolean named = Arrays.asList(event.name().split("\\D+")).contains(year);

		return say("recordTitle", Map.of("name", named ? event.name() : event.name() + " " + year,
				"days", daysWithNoYear(event), "city", event.city()));
	}

	/** „Beograd, 17. i 18. april 2027.”, and the days alone where there is no town (the calendar keeps none without). */
	public String description(EventFacts event) {
		return say("recordDescription", Map.of("city", event.city(), "days", days(event))).replaceFirst("^, ", "");
	}

	private static boolean holdsRaces(EventFacts event) {
		return !List.of("training", "gathering").contains(event.kind());
	}

	/** Timed races first, by how long they last, and then by length; races that are alike stay in the order they are run. */
	private static List<Race> longestFirst(EventFacts event) {
		return event.races().stream().sorted(Comparator.comparing(Race::timed).thenComparing(Race::limitSeconds)
				.thenComparing(Race::kilometres).reversed()).toList();
	}

	/** „42,2 km”, „800 m” below a kilometre, and „24 h” of a race that lasts so long. */
	private String figure(Race race) {
		if (race.timed()) {
			return limit(race.limitSeconds());
		}

		return race.kilometres().compareTo(BigDecimal.ONE) < 0
				? language.count(race.kilometres().movePointRight(3).longValue()) + " m"
				: language.kilometresInShort(race.kilometres()) + " km";
	}

	/** „9:00” out of the „09:00” the calendar keeps. */
	private static String clock(String time) {
		return time.startsWith("0") ? time.substring(1) : time;
	}

	/** „24 h”, „5 h 30'” and „45'”, as {@code formatLimit} of the portal writes a quantity of time. */
	static String limit(int seconds) {
		String minutes = "%02d'".formatted(seconds % 3600 / 60);

		if (seconds < 3600) {
			return minutes;
		}

		return seconds / 3600 + " h" + (seconds % 3600 < 60 ? "" : " " + minutes);
	}

	// ------------------------------------------------------------------------------------- the card

	/** What the card of an event shows. */
	public EventCard.Face face(EventFacts event) {
		List<EventCard.Cell> all = cells(event);
		List<EventCard.Cell> shown = all;

		if (all.size() > AT_MOST) {
			long rest = all.stream().skip(WHEN_MORE).mapToLong(EventCard.Cell::count).sum();

			shown = new ArrayList<>(all.subList(0, WHEN_MORE));
			shown.add(new EventCard.Cell(REST, 1, serbian ? "još " + rest : rest + " more", language.racesWord(rest)));
		}

		return new EventCard.Face(days(event), quoted(event.name()), event.city() + ", " + event.country(),
				holdsRaces(event) ? all.stream().map(EventCard.Cell::kind).toList() : List.of(WHOLE), shown,
				WhatACardSays.ADDRESS);
	}

	/** Straight quotes in a name become the ones Serbian writes, as in the draft. */
	private static String quoted(String name) {
		return name.replaceAll("\"([^\"]*)\"", "„$1”");
	}

	private List<EventCard.Cell> cells(EventFacts event) {
		if (!holdsRaces(event)) {
			boolean training = "training".equals(event.kind());
			String word = serbian ? "početak u " : "start at ";

			return List.of(new EventCard.Cell(WHOLE, 1,
					serbian ? training ? "Trening" : "Skup" : training ? "Training" : "Gathering",
					event.startTime().isEmpty() ? "" : word + clock(event.startTime())));
		}

		boolean hills = event.races().stream().anyMatch(WhatAnEventSays::ofTheHills);
		Map<String, EventCard.Cell> each = new LinkedHashMap<>();

		for (Race race : longestFirst(event)) {
			EventCard.Cell one = cell(race, hills);

			each.merge(one.figure() + "\n" + one.word(), one,
					(before, same) -> new EventCard.Cell(before.kind(), before.count() + 1, before.figure(), before.word()));
		}

		List<EventCard.Cell> cells = List.copyOf(each.values());
		String start = event.races().isEmpty() ? "" : event.races().getFirst().startTime();

		/* One race, so there is one hour to write (the draft). Two that read alike may start apart, so theirs is not. */
		if (event.races().size() == 1 && !start.isEmpty()) {
			EventCard.Cell only = cells.getFirst();

			return List.of(new EventCard.Cell(only.kind(), only.count(), only.figure(),
					only.word() + (serbian ? ", start u " : ", start at ") + clock(start)));
		}

		return cells;
	}

	private static boolean ofTheHills(Race race) {
		return race.kilometres().signum() > 0
				&& BigDecimal.valueOf(race.ascent()).compareTo(race.kilometres().multiply(HILLS)) >= 0;
	}

	private EventCard.Cell cell(Race race, boolean hills) {
		if (race.timed()) {
			return new EventCard.Cell(TIMED, 1, figure(race), serbian ? "vremenska trka" : "timed race");
		}

		if (race.free()) {
			return new EventCard.Cell(FREE, 1, serbian ? "Trka" : "Race", serbian ? "bez zadate dužine" : "no set length");
		}

		return new EventCard.Cell(race.category(), 1, figure(race), hills && race.ascent() > 0
				? (serbian ? "uspon " : "ascent ") + language.count(race.ascent()) + " m"
				: language.kindWord(race.category(), 1));
	}
}
