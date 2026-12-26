package com.btl.portal.web;

import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.event.WhatAnEventCarries;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * AN EVENT NOBODY COPIED IS TIED TO THE OTHER EDITIONS OF ITS RACE BY ITSELF, whether an approval makes it or the form of
 * the administration.
 *
 * <p>Owner, PDL, 26.12.2026, chosen among what he was offered: „Kad su ime i mesto isti". The words he read beside it:
 * „Bez tvog posla za večinu trka. Ako se ime ili mesto razlikuju, ostaju razdvojene, pa se ne može pogrešno spojiti."
 * The link is {@code btl_event.copied_from}, the one a copy made in the administration writes (PDL, 11.08.2026). Asked the
 * same day whether it does this for an event entered in the administration and not copied, he answered „Da, sam".
 *
 * <p><b>It is asked once, when the event is made.</b> A copy is tied to the event it was copied from and to nothing found
 * here ({@link EventWriteApi#add}), and an event given another name, town, day or kind later keeps the link it has or has
 * not. The event needs no races yet: it is its kind that says whether it holds them, since the form enters the event
 * first and its races after.
 *
 * <p><b>The same name is the name the address is built from</b> ({@link EventAddress#written}): capitals, diacritics,
 * the script and the punctuation do not tell two apart, a year or a number of the running does. A name in an alphabet
 * that rule does not spell is compared as typed, capitals aside, because what the rule would leave of it is its digits.
 * <b>The same town</b> is one row of the codebook. A typed town, and the panel of an approval sends only those, is the
 * same as another town of the same country whose name it reads as, by the rule of the name: another typed one, or a
 * town of the codebook by its name or its English name. Two rows of the codebook are two towns, however alike.
 *
 * <p><b>The name is asked of an edition of the line and not of the neighbour.</b> A line is one race by the copies that
 * made it, and a race renamed keeps its editions (PDL, 11.08.2026), so a neighbour with another name is tied to when the
 * line holds an edition of this name and town.
 *
 * <p><b>WHERE MORE THAN ONE ANSWER FITS, NOTHING IS WRITTEN</b>, which is the assistant's reading of „ne može pogrešno
 * spojiti": two lines of editions under one name and town, an edition of that year already in the line (the rounds of a
 * series), a line that forks, or a neighbour the new event would be tied to that is in another town or holds no races.
 *
 * <p>Every event is read, about fifteen hundred rows, because the name is compared by a rule the database does not
 * hold.
 */
final class TheEditionsOfAName {

	/** An event as this rule reads it: the town and its country are the codebook's where the event names a row of it. */
	private record Edition(long id, String name, LocalDate date, String kind, Long placeId, String town,
			String townInEnglish, long countryId, Long copiedFrom) {

		/** An event that holds races, of this name and this town. */
		boolean isAnEditionOf(Edition other) {
			return isHeldInTheTownOf(other) && keyOf(name).equals(keyOf(other.name));
		}

		/** An event that holds races, in the town of the other. */
		boolean isHeldInTheTownOf(Edition other) {
			return WhatAnEventCarries.holdsRaces(kind) && (placeId != null && other.placeId != null
					? placeId.equals(other.placeId)
					: countryId == other.countryId && !Collections.disjoint(townKeys(), other.townKeys()));
		}

		private List<String> townKeys() {
			return Stream.of(town, townInEnglish).filter(Objects::nonNull).map(TheEditionsOfAName::keyOf).toList();
		}
	}

	private TheEditionsOfAName() {
	}

	/**
	 * TWO EVENTS OF ONE NAME ARE MADE IN TURNS, held until the commit: each is made where the other cannot see it, and
	 * both would be tied to the same edition. Taken before any row is, so whoever waits here holds nothing.
	 */
	static void oneEventOfANameAtATime(JdbcClient db, String name) {
		db.sql("select pg_advisory_xact_lock(hashtextextended(?, 0))::text")
				.param("event-editions:" + keyOf(name))
				.query(String.class).single();
	}

	/**
	 * THE LINES OF THE EVENTS OF THIS NAME HELD IN THE ORDER OF THEIR KEYS, as a deletion of an event takes them, and
	 * before anything is written: {@link #tie} names one and writes another, either of which may have another name, and a
	 * deletion of the first holds both, so a writer that came to them one at a time would wait for it while it waited
	 * back.
	 */
	static void theEventsItCouldJoinAreHeld(JdbcClient db, String name) {
		Map<Long, Edition> all = everyEvent(db);
		List<Long> theirLines = all.values().stream()
				.filter(edition -> keyOf(edition.name).equals(keyOf(name)))
				.flatMap(edition -> lineOf(edition, all).stream())
				.map(Edition::id)
				.distinct()
				.toList();

		if (!theirLines.isEmpty()) {
			db.sql("select id from btl_event where id in (:lines) order by id for no key update")
					.param("lines", theirLines)
					.query(Long.class).list();
		}
	}

	/**
	 * THE NEW EVENT PUT INTO THE LINE OF ITS EDITIONS, BY THE DAY: after the latest, between two, or before the oldest.
	 * The one that followed its predecessor follows it now, so the line neither forks nor closes into a circle, and
	 * every edition still reaches what it reached before. An event that holds no races is an edition of none.
	 */
	static void tie(JdbcClient db, long made) {
		Map<Long, Edition> all = everyEvent(db);
		Edition it = all.remove(made);
		List<Edition> same = all.values().stream().filter(edition -> edition.isAnEditionOf(it)).toList();

		if (!WhatAnEventCarries.holdsRaces(it.kind) || same.isEmpty()) {
			return;
		}

		List<Edition> line = lineOf(same.getFirst(), all);

		if (!line.containsAll(same)
				|| line.stream().anyMatch(edition -> edition.date.getYear() == it.date.getYear())) {
			return;
		}

		Optional<List<Edition>> inOrder = fromTheOldest(line);

		if (inOrder.isEmpty()) {
			return;
		}

		Optional<Edition> before = inOrder.get().stream().filter(edition -> edition.date.isBefore(it.date))
				.reduce((earlier, later) -> later);
		Optional<Edition> after = inOrder.get().stream().filter(edition -> edition.date.isAfter(it.date))
				.findFirst();

		if (before.filter(edition -> !edition.isHeldInTheTownOf(it)).isPresent()
				|| after.filter(edition -> !edition.isHeldInTheTownOf(it)).isPresent()) {
			return;
		}

		before.ifPresent(edition -> follows(db, made, edition.id));
		after.ifPresent(edition -> follows(db, edition.id, made));
	}

	private static void follows(JdbcClient db, long event, long predecessor) {
		db.sql("update btl_event set copied_from = ? where id = ?").params(predecessor, event).update();
	}

	/** Every event tied to this one by {@code copied_from}, either way, itself among them. */
	private static List<Edition> lineOf(Edition start, Map<Long, Edition> all) {
		List<Edition> line = new ArrayList<>(List.of(start));

		for (int at = 0; at < line.size(); at++) {
			Edition here = line.get(at);

			all.values().stream()
					.filter(near -> !line.contains(near))
					.filter(near -> Long.valueOf(here.id).equals(near.copiedFrom)
							|| Long.valueOf(near.id).equals(here.copiedFrom))
					.forEach(line::add);
		}

		return line;
	}

	/**
	 * The line from the oldest on, and empty where it forks or a copy is not later than what it was copied from. A line
	 * closed into a circle has no oldest, so nothing of it is in the answer and nothing is tied to it.
	 */
	private static Optional<List<Edition>> fromTheOldest(List<Edition> line) {
		List<Edition> inOrder = line.stream().filter(edition -> edition.copiedFrom == null)
				.collect(Collectors.toCollection(ArrayList::new));

		for (int at = 0; at < inOrder.size(); at++) {
			Edition here = inOrder.get(at);
			List<Edition> next = line.stream().filter(edition -> Long.valueOf(here.id).equals(edition.copiedFrom))
					.toList();

			if (next.size() > 1 || next.stream().anyMatch(edition -> !edition.date.isAfter(here.date))) {
				return Optional.empty();
			}

			inOrder.addAll(next);
		}

		return Optional.of(inOrder);
	}

	/** What two names are compared by. */
	private static String keyOf(String name) {
		boolean spelt = name.codePoints().filter(Character::isLetter)
				.mapToObj(Character.UnicodeScript::of)
				.allMatch(script -> script == Character.UnicodeScript.LATIN
						|| script == Character.UnicodeScript.CYRILLIC);
		String written = spelt ? EventAddress.written(name) : "";

		return written.isEmpty() ? name.strip().toLowerCase(Locale.ROOT) : written;
	}

	private static Map<Long, Edition> everyEvent(JdbcClient db) {
		return db.sql("select event.id, event.name, event.date, event.kind, event.place_id,"
						+ " coalesce(place.name, event.city), place.english_name,"
						+ " coalesce(place.country_id, event.country_id), event.copied_from"
						+ " from btl_event event left join place on place.id = event.place_id")
				.query((row, one) -> new Edition(row.getLong(1), row.getString(2), row.getDate(3).toLocalDate(),
						row.getString(4), row.getObject(5, Long.class), row.getString(6), row.getString(7),
						row.getLong(8), row.getObject(9, Long.class)))
				.list()
				.stream()
				.collect(Collectors.toMap(Edition::id, Function.identity()));
	}
}
