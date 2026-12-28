package com.btl.portal.web;

import com.btl.portal.domain.card.EventCard;
import com.btl.portal.domain.card.EventFacts;
import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.card.WhatAnEventSays;
import com.btl.portal.domain.event.AStart;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.btl.portal.domain.photo.SmallPicture;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.town.ForeignTowns;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalTime;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * THE CARDS OF EVENTS: what one shows as the calendar stands now, the address it is asked for at, and the picture.
 *
 * <p>Everything about how a card is named, kept and drawn in turn is {@link CompetitorCards}', whose shape this is
 * (owner, 15.11.2026, on the card of a profile): the digest of everything drawn stands in the address, so a change of the
 * day, the name, the town or a race is another address and a network that remembers a picture by its address asks again;
 * and whatever digest is asked for, the card that comes back is the one of today.
 *
 * <p><b>The cards of the events stand in the queue and in the memory of the cards of the profiles</b>
 * ({@link CompetitorCards#drawings}), and not in ones of their own: the server has two processors, and one card at a time
 * is one card at a time whatever is drawn on it.
 *
 * <p><b>Nothing here asks who is asking.</b> The calendar is public whole, and who is going to an event is not read.
 */
@Component
class EventCards {

	/** The address a card is asked for at, and the string {@link ApiSecurity} opens. */
	static final String ASKED_AT = "/api/cards/event/{card}.jpg";

	private static final String THE_FOLDER = "/api/cards/event/";

	/** The number of the event, the language, the version of the drawing and the digest of what is drawn. */
	private static final Pattern A_NAME = Pattern.compile("^([0-9]{1,18})-(sr|en)[1-9][0-9]{0,3}-[0-9a-f]{16}$");

	private static final int SHORT = 16;

	private final JdbcClient db;
	private final CalendarApi calendar;
	private final SmallPictures drawn;
	private final Clock clock;

	@Autowired
	EventCards(JdbcClient db, CalendarApi calendar, CompetitorCards cards, Clock clock) {
		this(db, calendar, cards.drawings(), clock);
	}

	/** With the queue handed in, which is how a case holds a card in the middle. */
	EventCards(JdbcClient db, CalendarApi calendar, SmallPictures drawn, Clock clock) {
		this.db = db;
		this.calendar = calendar;
		this.drawn = drawn;
		this.clock = clock;
	}

	/** An event of the calendar, its own address in it, and the address of its card. */
	record Shown(EventFacts facts, String slug, String card) {
	}

	/** The event at an address of the calendar, as it is now, or nothing where there is none. */
	Optional<Shown> at(String slug, WhatACardSays language) {
		return found("e.slug = ?", slug, language).map(one -> new Shown(one.facts(), slug,
				THE_FOLDER + one.id() + "-" + language.code() + EventCard.DESIGN + "-"
						+ faceOf(one, language).digest().substring(0, SHORT) + ".jpg"));
	}

	/** The card of a name, drawn as the event stands now. */
	CompetitorCards.Answer card(String name) {
		Matcher spelt = A_NAME.matcher(name);

		if (!spelt.matches()) {
			return new CompetitorCards.NothingIsHere();
		}

		WhatACardSays language = WhatACardSays.of(spelt.group(2)).orElseThrow();
		Optional<Found> event = found("e.id = ?", Long.valueOf(spelt.group(1)), language);

		if (event.isEmpty()) {
			return new CompetitorCards.NothingIsHere();
		}

		EventCard.Face face = faceOf(event.get(), language);

		return CompetitorCards.answerOf(drawn.of(new SmallPictures.Key(face.digest(), "event"),
				() -> Optional.of(new SmallPicture.Cut(EventCard.jpeg(face), "image/jpeg"))));
	}

	private static EventCard.Face faceOf(Found event, WhatACardSays language) {
		return new WhatAnEventSays(language).face(event.facts());
	}

	private record Found(long id, EventFacts facts) {

		private Found with(List<EventFacts.Race> races) {
			return new Found(id, new EventFacts(facts.name(), facts.date(), facts.city(), facts.country(), facts.kind(),
					facts.startTime(), races));
		}
	}

	private Optional<Found> found(String which, Object value, WhatACardSays language) {
		return db.sql("select e.id, e.name, e.date, " + CalendarApi.ITS_TOWN_AND_COUNTRY + ", e.kind, e.start_time,"
						+ " coalesce(town_country.name, typed_country.name), town.english_name, town.geonames_id"
						+ " from btl_event e" + CalendarApi.JOINED_TO_ITS_TOWN + " where " + which)
				.param(value)
				.query((row, one) -> new Found(row.getLong(1), new EventFacts(row.getString(2), row.getDate(3).toLocalDate(),
						/* The town by the language of the card (owner, 27.12.2026): a foreign town has its English
						   name beside its Serbian one, and every other is written the same in both. */
						language == WhatACardSays.SERBIAN ? row.getString(4)
								: Objects.toString(ForeignTowns.englishName(row.getObject(10, Long.class), row.getString(9)),
										row.getString(4)),
						/* In English as the running passport says it (MyPassport). */
						language == WhatACardSays.SERBIAN ? row.getString(8)
								: Locale.of("", row.getString(5)).getDisplayCountry(Locale.ENGLISH),
						row.getString(6), Objects.toString(row.getObject(7, LocalTime.class), AStart.NOT_WRITTEN), List.of())))
				.optional()
				/* AFTER THE ROW IS READ AND ITS CONNECTION IS BACK, never inside the reading of it: with two connections a
				   request, sixty networks at once held every one the server has and waited for each other half a minute
				   (measured 27.12.2026, TheHeadOfAnEventTakesOneConnectionTest). */
				.map(event -> WhatAnEventCarries.holdsRaces(event.facts().kind()) ? event.with(racesOf(event.id())) : event)
				.map(event -> new Found(event.id(),
						event.facts().on(ZonedDateTime.now(clock).withZoneSameInstant(SeasonClock.ZONE).toLocalDate())));
	}

	private List<EventFacts.Race> racesOf(long event) {
		return calendar.racesOf(List.of(event)).stream()
				.map(race -> new EventFacts.Race(race.date(), race.kind(), race.limitSeconds(), race.distanceKm(),
						race.ascentM(), race.category(), race.startTime()))
				.toList();
	}
}
