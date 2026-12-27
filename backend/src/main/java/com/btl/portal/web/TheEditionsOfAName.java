package com.btl.portal.web;

import com.btl.portal.domain.event.EventAddress;
import com.btl.portal.domain.event.WhatAnEventCarries;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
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
 * <p><b>It is asked when the event is made, and once more when an edit makes it an edition.</b> A copy is tied to the
 * event it was copied from and to nothing found here ({@link EventWriteApi#add}), unless that event is gone. An edit of an
 * event asks in one case only: the event is tied to none, and it was no edition of the name, the town and the kind it now
 * has, which is a mistyped town put right ({@link #afterAnEdit}). Every other edit leaves the link it has or has not, so
 * two editions somebody left apart stay apart, and a race renamed or moved keeps its line, but for one year put right
 * ({@link #afterAnEdit}). A day moved through a race is
 * an edit of the event's day too and is asked the same ({@link #afterTheDayMoved}). The event needs no races yet:
 * it is its kind that says whether it holds them, since the form enters the event first and its races after.
 *
 * <p><b>The day is the one thing an edit moves an event along its own line for</b>, see {@link #afterAnEdit}.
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

	private static final Logger LOG = LoggerFactory.getLogger(TheEditionsOfAName.class);

	/** An event as this rule reads it: the town and its country are the codebook's where the event names a row of it. */
	record Edition(long id, String name, LocalDate date, String kind, Long placeId, String town,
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

		Edition following(Long another) {
			return new Edition(id, name, date, kind, placeId, town, townInEnglish, countryId, another);
		}

		private List<String> townKeys() {
			return Stream.of(town, townInEnglish).filter(Objects::nonNull).map(TheEditionsOfAName::keyOf).toList();
		}
	}

	private TheEditionsOfAName() {
	}

	/**
	 * THE LINKS BETWEEN EDITIONS ARE WRITTEN BY ONE TRANSACTION AT A TIME, held until its commit: an event entered, copied,
	 * changed or deleted, an approval that may make one, and the link put right after a race moved an event's day. Two events of one name are each made where the other cannot
	 * see it, and both would be tied to the same edition; and a deletion takes the events that follow it, which another
	 * deletion may still be handing to it, so what it had not held it came for late and out of order, against a writer
	 * who held it (review of PR 1058, round 2, N1: {@code deadlock detected}).
	 *
	 * <p><b>One turn for all names and not one for each</b>, because a line holds events of several names and a deletion
	 * reaches them by the link. Taken before any row is, so whoever waits here holds nothing.
	 */
	static void oneWriterOfTheLinksAtATime(JdbcClient db) {
		db.sql("select pg_advisory_xact_lock(hashtextextended('event-editions', 0))::text")
				.query(String.class).single();
	}

	/**
	 * THE LINES OF THE EVENTS OF THIS NAME, and the line of the event being changed where one is ({@code itself}, or
	 * null), HELD IN THE ORDER OF THEIR KEYS, as a deletion of an event takes them, and
	 * before anything is written: {@link #tie} names one and writes another, either of which may have another name, and a
	 * deletion of the first holds both, so a writer that came to them one at a time would wait for it while it waited
	 * back.
	 */
	static void theEventsItCouldJoinAreHeld(JdbcClient db, String name, Long itself) {
		Map<Long, Edition> all = everyEvent(db);
		String key = keyOf(name);
		List<Long> theirLines = linesOf(all.values().stream()
				.filter(edition -> keyOf(edition.name).equals(key) || Long.valueOf(edition.id).equals(itself))
				.toList(), all)
				.stream()
				.map(Edition::id)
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

	/** The event as this rule reads it before an edit is written, for {@link #afterAnEdit}. */
	static Edition asItStands(JdbcClient db, long event) {
		return everyEvent(db).get(event);
	}

	/**
	 * THE LINKS OF THE EVENTS WHOSE DAY A COMMITTED WRITE HAS MOVED, each in a transaction of its own.
	 *
	 * <p><b>A link that cannot be put right is logged and nothing else</b>, the way the ducats after the same commit are
	 * ({@link DucatsFollowTheResults}): the write is made and the answer is the caller's, so a failure told as his would
	 * have him send the same race a second time. The event is named by its key and by nothing else.
	 */
	static void followTheDaysThatMoved(JdbcClient db, TransactionTemplate inOneTransaction, List<Edition> stood) {
		for (Edition was : stood) {
			try {
				inOneTransaction.executeWithoutResult(committing -> afterTheDayMoved(db, was));
			}
			catch (RuntimeException failed) {
				LOG.warn("the link of editions of event {} was not put right after its day moved; the write that moved"
						+ " the day stands", was.id(), failed);
			}
		}
	}

	/**
	 * THE SAME FOR A DAY MOVED THROUGH A RACE, which is a race added, changed or deleted, or a run approved on one, and
	 * moves its event to the day of its first race: the event is where its day was, and may now stand before what it
	 * follows. Asked AFTER that write has committed, in a transaction of its own and only where the day moved.
	 *
	 * <p><b>After and not inside</b>, because a write of a race holds its event first, and the turn of the links is taken
	 * before any row is ({@link #oneWriterOfTheLinksAtATime}): asked for under the event, it would wait for an edit that
	 * holds the turn and waits for that event.
	 *
	 * <p><b>The lines are held before anything is written</b> ({@link #theEventsItCouldJoinAreHeld}), since a write of a
	 * race takes no turn and holds its event: the neighbour written first holds that event too, by the key it points at,
	 * and the two would wait for each other. What another writer did to the event in between is what is read, a deletion
	 * included.
	 *
	 * @param stood the event as it was before the write moved its day
	 */
	static void afterTheDayMoved(JdbcClient db, Edition stood) {
		oneWriterOfTheLinksAtATime(db);
		theEventsItCouldJoinAreHeld(db, stood.name, stood.id);
		afterAnEdit(db, stood);
	}

	/**
	 * WHAT AN EDIT OF AN EVENT DOES TO ITS LINK, asked once the edit is written: two mistakes put right, and nothing else.
	 *
	 * <p><b>A mistyped town or name.</b> The event is tied to none because it was entered under the wrong one, and while it
	 * is not, its line and it are two, so no later year is tied either (review of PR 1058, N1). Made an edition by this
	 * edit, it is tied as an event entered now would be ({@link #tie}). One that was an edition of that name and town
	 * before the edit was left apart by somebody, and stays apart, but for one: where a line of two or more editions had
	 * the year it stood in, it could not have been tied there by anybody, and with that year put right it is asked again
	 * ({@link #tie}, which refuses as before where its year is still taken). <b>A line, and not a lone event</b>: of two
	 * events that stand alone the data do not tell a mistyped year from two left apart, which the owner agreed to have
	 * tied by their name and town made alike and not by a day (PDL, 27.12.2026), so they stay apart.
	 *
	 * <p><b>A mistyped year.</b> The event was put into the line by the wrong day, and by the right one it is later than
	 * the edition that follows it, or earlier than the one it follows (same review, S1). It is taken out, as a deletion
	 * takes it out, and put back where its day belongs, in the line it already has: the events of the line stay the ones
	 * somebody tied. An event still between its neighbours is not touched, and neither is a line that is out of order
	 * without it or closed into a circle, where no place is the right one.
	 */
	static void afterAnEdit(JdbcClient db, Edition stood) {
		Map<Long, Edition> all = everyEvent(db);
		Edition it = all.get(stood.id);

		if (it == null) {
			return;
		}

		List<Edition> line = lineOf(it, all);

		if (line.size() == 1) {
			if (!stood.isAnEditionOf(it) || aLineHadItsYear(it, stood, all)) {
				tie(db, it.id);
			}
		} else if (!it.date.equals(stood.date) && line.stream().anyMatch(edition -> isAfterWhatFollowsIt(edition, it)
				|| isAfterWhatFollowsIt(it, edition))) {
			putWhereItsDayBelongs(db, it, line);
		}
	}

	/** Another edition had the year the event stood in, one that is tied to at least one more. */
	private static boolean aLineHadItsYear(Edition it, Edition stood, Map<Long, Edition> all) {
		return all.values().stream().anyMatch(other -> other.id != it.id && other.isAnEditionOf(it)
				&& other.date.getYear() == stood.date.getYear() && lineOf(other, all).size() > 1);
	}

	private static boolean isAfterWhatFollowsIt(Edition edition, Edition follower) {
		return Long.valueOf(edition.id).equals(follower.copiedFrom) && edition.date.isAfter(follower.date);
	}

	private static void putWhereItsDayBelongs(JdbcClient db, Edition it, List<Edition> line) {
		/* WHAT FOLLOWED IT FOLLOWS WHAT IT FOLLOWED. Where it was the oldest and a copy forked the line at it, they follow the
		   oldest of themselves, or each of them would be the first of a line of its own. */
		Edition eldest = whatFollows(it, line).stream().min(Comparator.comparing(Edition::date)).orElse(it);
		Long handedTo = it.copiedFrom == null ? Long.valueOf(eldest.id) : it.copiedFrom;
		List<Edition> without = downFromTheOldest(line.stream()
				.filter(edition -> edition.id != it.id)
				.map(edition -> Long.valueOf(it.id).equals(edition.copiedFrom)
						? edition.following(handedTo.equals(edition.id) ? null : handedTo) : edition)
				.toList());

		if (without.size() < line.size() - 1 || without.stream().anyMatch(edition -> without.stream()
				.anyMatch(follower -> isAfterWhatFollowsIt(edition, follower)))) {
			return;
		}

		/* THE LATEST THAT IS NOT LATER THAN IT, and of one day the one furthest down the line, so that whatever follows
		   that one is later than the event and follows the event from now on. Where there is none it is the oldest. */
		Long before = without.stream().filter(edition -> !edition.date.isAfter(it.date))
				.reduce((latest, next) -> next.date.isBefore(latest.date) ? latest : next)
				.map(Edition::id).orElse(null);

		without.stream().filter(edition -> !line.contains(edition))
				.forEach(edition -> follows(db, edition.id, edition.copiedFrom));
		without.stream().filter(edition -> Objects.equals(edition.copiedFrom, before))
				.forEach(edition -> follows(db, edition.id, it.id));
		follows(db, it.id, before);
	}

	private static void follows(JdbcClient db, long event, Long predecessor) {
		db.sql("update btl_event set copied_from = ? where id = ?").params(predecessor, event).update();
	}

	/** Every event tied to this one by {@code copied_from}, either way, itself among them. */
	private static List<Edition> lineOf(Edition start, Map<Long, Edition> all) {
		return linesOf(List.of(start), all);
	}

	/**
	 * THE LINES OF ALL OF THEM, EACH EVENT ONCE AND EACH LINE WALKED ONCE. A line holds one event of a name a year and
	 * the rounds of a series many more, so it is walked from what stands beside each event, found once, and not once for
	 * every edition of the name over every event of the calendar: an edit of one Wednesday of two hundred held every other
	 * write of an event for seconds (review of 27.12.2026, S1). What stands beside an event is in the order of the keys
	 * ({@link #everyEvent}), which is what decides between two that a fork offers on one day.
	 */
	private static List<Edition> linesOf(List<Edition> starts, Map<Long, Edition> all) {
		Map<Long, List<Long>> tied = new HashMap<>();

		all.values().stream().filter(edition -> all.containsKey(edition.copiedFrom)).forEach(edition -> {
			tied.computeIfAbsent(edition.id, id -> new ArrayList<>()).add(edition.copiedFrom);
			tied.computeIfAbsent(edition.copiedFrom, id -> new ArrayList<>()).add(edition.id);
		});

		Map<Long, List<Edition>> beside = new HashMap<>();

		all.values().forEach(near -> tied.getOrDefault(near.id, List.of())
				.forEach(id -> beside.computeIfAbsent(id, one -> new ArrayList<>()).add(near)));

		Set<Edition> met = new HashSet<>(starts);
		List<Edition> lines = new ArrayList<>(starts);

		for (int at = 0; at < lines.size(); at++) {
			beside.getOrDefault(lines.get(at).id, List.of()).stream().filter(met::add).forEach(lines::add);
		}

		return lines;
	}

	/**
	 * The line from the oldest on, and empty where it forks or a copy is not later than what it was copied from. A line
	 * closed into a circle has no oldest, so nothing of it is in the answer and nothing is tied to it.
	 */
	private static Optional<List<Edition>> fromTheOldest(List<Edition> line) {
		boolean straight = line.stream().allMatch(edition -> {
			List<Edition> next = whatFollows(edition, line);

			return next.size() < 2 && next.stream().allMatch(follower -> follower.date.isAfter(edition.date));
		});

		return straight ? Optional.of(downFromTheOldest(line)) : Optional.empty();
	}

	/** The oldest, what follows it, and so on: every event of the line after the one it follows, and none of a circle. */
	private static List<Edition> downFromTheOldest(List<Edition> line) {
		List<Edition> down = line.stream().filter(edition -> edition.copiedFrom == null)
				.collect(Collectors.toCollection(ArrayList::new));

		for (int at = 0; at < down.size(); at++) {
			down.addAll(whatFollows(down.get(at), line));
		}

		return down;
	}

	private static List<Edition> whatFollows(Edition edition, List<Edition> line) {
		return line.stream().filter(near -> Long.valueOf(edition.id).equals(near.copiedFrom)).toList();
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
		Map<Long, Edition> all = new LinkedHashMap<>();

		db.sql("select event.id, event.name, event.date, event.kind, event.place_id,"
						+ " coalesce(place.name, event.city), place.english_name,"
						+ " coalesce(place.country_id, event.country_id), event.copied_from"
						+ " from btl_event event left join place on place.id = event.place_id order by event.id")
				.query((row, one) -> new Edition(row.getLong(1), row.getString(2), row.getDate(3).toLocalDate(),
						row.getString(4), row.getObject(5, Long.class), row.getString(6), row.getString(7),
						row.getLong(8), row.getObject(9, Long.class)))
				.list()
				.forEach(edition -> all.put(edition.id, edition));

		return all;
	}
}
