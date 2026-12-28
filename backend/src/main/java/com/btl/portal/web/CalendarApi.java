package com.btl.portal.web;

import com.btl.portal.domain.event.AStart;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.btl.portal.domain.event.WhatARaceCarries;
import com.btl.portal.domain.event.WhenARaceRuns;
import com.btl.portal.domain.event.ZoneOfAPlace;
import com.btl.portal.domain.season.SeasonClock;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * THE CALENDAR: what was run, and what was run at it.
 *
 * <p>Two resources and one file each, because that is how the portal already
 * reads them: an event is a day and a place, and a race is one of the distances
 * that day offered. Joined into one answer they could not be asked for
 * separately, and the calendar page asks for events while the page under it asks
 * for races.
 *
 * <p><b>In date order, ascending, and the order is the answer.</b> That is the
 * order this route answers in and the order a calendar is read in; the screens' mock
 * file {@code races.json} is NOT in it (it follows the key, and its first dates are
 * 2019-09-14, 2015-04-17, 2016-04-15), so the order is a fact about this route and
 * not about the file a screen is drawn from. Sorted by
 * the key instead, the list would come back in whatever order the rows were
 * written, which for an imported history is no order at all.
 *
 * <p><b>The shapes are the schema's and not the file's, and that is a decision
 * taken on 12.09.2026 rather than an oversight.</b> Until 20.09.2026 the file
 * carried text identifiers like {@code evt-fruskogorski-maraton-2010-05-08} and
 * the strings {@code "no"} and {@code "yes"} where a yes or no belongs, both
 * artefacts of one import, while the schema said {@code bigserial} and
 * {@code boolean} - A36 O1 having refused a speaking natural key with a measured
 * reason - and the server answered with what the schema said regardless. PR 325
 * rewrote the file into the schema's own shapes that day, so the two agree now;
 * what the decision still governs is that the server answers with the schema
 * and never with the file, if they ever disagree again. What the portal must
 * keep is the NAMES of the fields, which is what {@code CalendarApiTest} holds
 * against the file it serves.
 *
 * <p><b>A town is one of two things and never two.</b> From the codebook it is
 * {@code place_id} and its name and country are the codebook's; typed by hand it
 * is {@code city} and the country beside it. The pair of checks in V7 says
 * exactly one of the two is there, so a coalesce here is a choice between a value
 * and nothing rather than between two values that might disagree.
 */
@RestController
class CalendarApi {

	private final JdbcClient db;

	/**
	 * THE TOWN AND THE COUNTRY OF AN EVENT, whichever of the two ways it was entered in, and the one home of
	 * that choice: {@link EditionsOfAnEventApi} answers the same two fields and reads them from here.
	 */
	static final String ITS_TOWN_AND_COUNTRY = "coalesce(town.name, e.city) as city,"
			+ " coalesce(town_country.code, typed_country.code) as country";

	/** What {@link #ITS_TOWN_AND_COUNTRY} is read from, joined to {@code btl_event e}. */
	static final String JOINED_TO_ITS_TOWN = " left join place town on town.id = e.place_id"
			+ " left join country town_country on town_country.id = town.country_id"
			+ " left join country typed_country on typed_country.id = e.country_id";

	/** What {@link #zoneOf} needs of the same join beside the country: the number of the town, or null for one typed by hand. */
	static final String ITS_TOWNS_NUMBER = "town.geonames_id as town";

	/**
	 * THE HOUR OF THE FIRST RACE OF THE DAY AN EVENT BEGINS ON, of {@code btl_event e}, or null where no race of that day
	 * has one. {@link TheTablesOfASeason} asks it as well: the columns of a frozen league stand in the order the screen
	 * drew them in.
	 */
	static final String THE_FIRST_START_OF_ITS_RACES =
			"(select min(r.start_time) from race r where r.event_id = e.id and r.date = e.date)";

	/** The server's one clock ({@code WhatTimeItIs}), which is what the day a league becomes public is read off. */
	private final Clock clock;

	CalendarApi(JdbcClient db, Clock clock) {
		this.db = db;
		this.clock = clock;
	}

	/** The parameters of the list of events: the latest public season always, and the language when one is asked. */
	private Map<String, Object> theyAreAskedWith(String lang) {
		Map<String, Object> asked = new HashMap<>();

		asked.put("latestPublicSeason", SeasonClock.theLatestSeasonOfAPublicLeague(ZonedDateTime.now(clock)));

		if (lang != null) {
			asked.put("language", lang);
		}

		return asked;
	}

	/**
	 * @param featured    the event's OWN choice, „Istaknuto: Da" or „Ne" on its form, and
	 *                    nothing besides. The form of the event reads this and only this
	 *                    (owner, PDL 24.11.2026: „Polje „Istaknuto” na formi događaja se ne
	 *                    menja: pokazuje samo ručni izbor, a istaknutost iz lige se vidi u
	 *                    kalendaru"), so it is never the field {@code highlighted} is
	 * @param highlighted whether the calendar draws the event as highlighted: its own
	 *                    choice, or a race of it counted by a league whose box „Istakni
	 *                    događaje" is ticked and that is public at this moment ({@link #HIGHLIGHTED})
	 * @param copiedFrom  the event this one was copied from when the year turned,
	 *                    or null. A calendar is built by copying the year before it
	 *                    and the link back is what says which
	 * @param description the description AS IT WAS WRITTEN, in every answer and in every
	 *                    language. It is what the form of the event edits and what the copy
	 *                    of an event carries into the next year (`event/copyOf.ts`), so it is
	 *                    never a translation: a translation saved back as the original would
	 *                    be the machine's words standing as the administration's
	 * @param startsAt    the moment of the first start on the day of the event, „2027-05-09T07:00:00Z", or an empty text
	 *                    where nobody wrote an hour or the portal does not know the clock of the place. It is what two
	 *                    events of one day are put in order by (owner, 27.12.2026: „hronološki od prve do poslednje") and
	 *                    what the page of the event counts down to; the hour that is shown is the clock of the place
	 * @param descriptionShown what a reader of the language asked for is shown of the
	 *                    description (TranslatedText#shown), and only in an answer asked for in
	 *                    a language: the answer with no {@code lang} is the answer it always
	 *                    was, field for field
	 */
	record Event(long id, String slug, String name, LocalDate date, String city, String country,
			String kind, boolean featured, boolean highlighted, String description, String link,
			Long copiedFrom, String startTime, String startsAt,
			@JsonInclude(JsonInclude.Include.NON_NULL) TranslatedText.Shown descriptionShown) {
	}

	/**
	 * WHETHER THE CALENDAR DRAWS AN EVENT HIGHLIGHTED, and the one place that decides it.
	 *
	 * <p><b>Owner, PDL 24.11.2026:</b> „Ukoliko je to štiklirano, svi događaji te lige
	 * automatski dobijaju istaknutost u kalendaru. Ako ih izbacim iz lige, istaknutost se
	 * gubi." And of the event's own choice, chosen among the outcomes offered: „Ručno
	 * „Istaknuto: Da” na događaju je zaseban izbor i ostaje kad se događaj izbaci iz lige;
	 * događaj bez ručnog „Da” gubi istaknutost čim izađe iz lige."
	 *
	 * <p><b>Worked out on every read and written nowhere</b>, which is the plan he approved
	 * („istaknutost se računa pri čitanju kalendara iz ručnog izbora ili iz lige, bez
	 * prepisivanja na događaj"). So taking a race out of a league, unticking the box or
	 * deleting the league ends the highlight with nothing to undo, and the event's own
	 * {@code featured} is never touched by any of them.
	 *
	 * <p><b>An event of a league is an event with at least one race that league counts</b>,
	 * because from V19 a league counts races and not days; another race of the same day
	 * that the league does not count does not take the highlight away. <b>And one ticked
	 * league is enough</b> where an event's races count towards several. Both of those are
	 * the assistant's reading of „svi događaji te lige", not the owner's words.
	 *
	 * <p>The highlight is the CALENDAR'S and nobody else reads it: the copy of an event is
	 * never featured (owner, 11.08.2026), which is about {@code featured}, and a copy counts
	 * no race of any league until somebody puts one in.
	 */
	private static final String HIGHLIGHTED = "(e.featured or exists (select 1 from race r"
			+ " join league_race lr on lr.race_id = r.id"
			+ " join league l on l.id = lr.league_id"
			+ " where r.event_id = e.id and l.highlights_events"
			+ " and l.season <= :latestPublicSeason))";

	/*
	 * AND ONLY A LEAGUE THAT IS PUBLIC HIGHLIGHTS ANYTHING, bound as {@code :latestPublicSeason}. The owner, 09.12.2026,
	 * chose between the outcomes offered, with the assistant's recommendation: the events of a league that is not
	 * public yet are highlighted for nobody until it is, the administration included, so the calendar stays one
	 * answer for every reader and a hidden league of the next season leaves no trace on it. Asked of the league's OWN
	 * season and of {@link SeasonClock#theLatestSeasonOfAPublicLeague}, the one answer {@link LeagueApi} asks as well.
	 */

	/**
	 * @param renamed whether the name was changed after the event was created,
	 *                which is what stops an import matching on it
	 * @param dots    the lengths the calendar draws for this race, worked out by
	 *                {@link #DOTS} and by nothing on the screen
	 * @param startTime     „09:00" by the clock of the place, or an empty text where nobody wrote it
	 * @param cutoffSeconds how long the course is open, nought where there is no limit; what a timed race lasts is
	 *                      {@code limitSeconds}
	 * @param endsAt        „2027-05-09T15:00" by the same clock, worked out of the start and of whichever of the two
	 *                      limits is the race's, or an empty text where either is missing ({@link WhenARaceRuns#endsAt})
	 * @param startsAt      the moment of its start, as an {@link Event} says it and for the same reason
	 */
	record Race(long id, long eventId, String name, boolean renamed, LocalDate date, String kind,
			int limitSeconds, BigDecimal distanceKm, int ascentM, int descentM, String category,
			List<String> dots, String startTime, int cutoffSeconds, String endsAt,
			String startsAt) {
	}

	/**
	 * THE DOTS A RACE CARRIES IN THE CALENDAR, and the one place that decides them.
	 *
	 * <p><b>A race over a length</b> carries the dot of its own length, which is
	 * {@code race.category}, generated off {@code race.distance_km}. What its results say
	 * is not read: on such a race the length is the race's and not the runner's.
	 *
	 * <p><b>A free race</b> carries the sixth dot, the one without a set length (PDL,
	 * 30.08.2026, chosen by the owner among three outcomes offered, with his words „Jedna nova
	 * boja i njeno ime u legendi"). Its results are not read either; the decision below is
	 * about a timed race and nothing else.
	 *
	 * <p><b>A timed race carries the sixth dot until its results say otherwise</b> (PDL, owner
	 * 12.11.2026, who changed his decision of 16.10.2026): „Zimski BTL dezorijentiring se kao
	 * vremenska trka tumači kao ultramaraton jer ima crvenu tačku. To nije tačno - ukoliko je
	 * trka vremenska, treba da ima tačku ljubičaste boje (Bez zadate dužine)", chosen among the
	 * outcomes offered with „Ljubičasta dok nema rezultata". Refused: always purple, and purple
	 * beside the dots of the results. Once results exist the 16.10.2026 rule stands unchanged:
	 * „Kad stignu rezultati, tačke su tačno one koje rezultati nose", so the purple dot goes
	 * away where there is a result, and an ultra is drawn only where a result is an ultra. Its
	 * own {@code category} cannot answer this: the race fixes no length, carries nought, and
	 * the column says „short".
	 *
	 * <p><b>A result is a row of {@code result}</b>, which only an approval writes
	 * ({@code VerificationWriteApi}); a submission still waiting is in
	 * {@code result_submission} and is not read. Each result brings its own generated
	 * {@code category}, off the kilometres that runner covered, so this rule decides which
	 * dots are drawn and never what length a result is.
	 *
	 * <p><b>Only the calendar reads this.</b> {@code category} stays what it is for every
	 * other reader, and the rankings, the awards and the profile read the category of the
	 * result, not of the race.
	 */
	private static final String DOTS = "case r.kind"
			+ " when 'length' then array[r.category]"
			+ " when 'free' then array['unmeasured']"
			+ " when 'time' then coalesce(ran.lengths, array['unmeasured'])"
			+ " end";

	/**
	 * @param lang the reader's language, absent for the description as it was written and nothing else. Asked
	 *             for, every event says what that reader is shown of its description
	 *             ({@code descriptionShown}): its machine translation into that language, or the description
	 *             as written where there is none yet, where the service did not answer, where the description
	 *             has changed since it was translated, or where it is written in that language already (owner,
	 *             PDL P18, 25.11.2026, „Automatski prevod sadržaja koji posetilac vidi”). A value not shaped like
	 *             a language tag is refused with 400 and no body, as {@code PageApi} refuses it.
	 */
	@GetMapping("/api/events")
	ResponseEntity<List<Event>> events(
			@RequestParam(name = TranslatedText.THE_LANGUAGE_ASKED_FOR, required = false) String lang) {
		if (lang != null && !TranslatedText.A_LANGUAGE_TAG.matcher(lang).matches()) {
			return ResponseEntity.badRequest().build();
		}

		WhatIsTranslated description = WhatIsTranslated.EVENT_DESCRIPTION;

		return ResponseEntity.ok(db.sql("select e.id, e.slug, e.name, e.date,"
						+ " " + ITS_TOWN_AND_COUNTRY + ","
						+ " e.kind, e.featured, " + HIGHLIGHTED + " as highlighted,"
						+ " e.description, e.link, e.copied_from, e.start_time, " + THE_FIRST_START_OF_ITS_RACES
						+ (lang == null ? "" : ", " + description.joinedColumns())
						+ ", " + ITS_TOWNS_NUMBER + " from btl_event e" + JOINED_TO_ITS_TOWN
						+ (lang == null ? "" : description.joinedOver("e"))
						+ " order by e.date, e.id")
				.params(theyAreAskedWith(lang))
				.query((row, one) -> eventOf(row, lang))
				.list());
	}

	private static Event eventOf(ResultSet row, String lang) throws SQLException {
		LocalDate day = row.getDate(4).toLocalDate();
		/* An event that holds races has no hour of its own: each of them has. */
		boolean holdsRaces = WhatAnEventCarries.holdsRaces(row.getString(7));
		LocalTime its = holdsRaces ? null : row.getObject(13, LocalTime.class);

		return new Event(row.getLong(1), row.getString(2), row.getString(3), day, row.getString(5), row.getString(6),
				row.getString(7), row.getBoolean(8), row.getBoolean(9), row.getString(10), row.getString(11),
				row.getObject(12) == null ? null : row.getLong(12), hour(its),
				moment(day, holdsRaces ? row.getObject(14, LocalTime.class) : its, zoneOf(row)),
				lang == null ? null : TranslatedText.shown(row.getString(10), lang, row.getString(15), row.getString(16),
						row.getBoolean(17)));
	}

	@GetMapping("/api/races")
	List<Race> races() {
		return races("", List.of());
	}

	/**
	 * THE RACES OF THESE EVENTS AND OF NO OTHERS, in the shape and the order of {@link #races()} because it is
	 * the same query with one condition more. {@link EditionsOfAnEventApi} asks it, so that a race is answered
	 * there exactly as it is answered here.
	 */
	List<Race> racesOf(List<Long> events) {
		return races(" where r.event_id = any(?)", Collections.singletonList(events.toArray(new Long[0])));
	}

	private List<Race> races(String which, List<?> asked) {
		return db.sql("select r.id, r.event_id, r.name, r.renamed, r.date, r.kind,"
						+ " r.limit_seconds, r.distance_km, r.ascent_m, r.descent_m, r.category,"
						+ " " + DOTS + " as dots, r.start_time, r.cutoff_seconds, "
						+ " coalesce(town_country.code, typed_country.code) as country, " + ITS_TOWNS_NUMBER
						+ " from race r join btl_event e on e.id = r.event_id" + JOINED_TO_ITS_TOWN
						/* The lengths run at each race, joined by the race and never by its
						   event: two timed races of one event are two answers. */
						+ " left join (select res.race_id,"
						+ " array_agg(distinct res.category order by res.category) as lengths"
						+ " from result res group by res.race_id) ran on ran.race_id = r.id"
						+ which + " order by r.date, r.id")
				.params(asked)
				.query((row, one) -> raceOf(row))
				.list();
	}

	private static Race raceOf(ResultSet row) throws SQLException {
		LocalDate day = row.getDate(5).toLocalDate();
		LocalTime start = row.getObject(13, LocalTime.class);
		/* What a timed race lasts is its limit alone, so a number a return to the older server left beside it is not sent:
		   that server makes a race timed without knowing of the column (V137). */
		int cutoff = WhatARaceCarries.TO_A_LIMIT.equals(row.getString(6)) ? 0 : row.getInt(14);
		ZoneId zone = zoneOf(row);
		LocalDateTime end = WhenARaceRuns.endsAt(day, start, WhenARaceRuns.limitOf(row.getInt(7), cutoff), zone);

		return new Race(row.getLong(1), row.getLong(2), row.getString(3),
				row.getBoolean(4), day, row.getString(6), row.getInt(7), row.getBigDecimal(8), row.getInt(9),
				row.getInt(10), row.getString(11), List.of((String[]) row.getArray(12).getArray()), hour(start),
				cutoff, end == null ? AStart.NOT_WRITTEN : end.toString(), moment(day, start, zone));
	}

	/** The clock of the place, of a row that carries its country and {@link #ITS_TOWNS_NUMBER}, or null where it is not known. */
	static ZoneId zoneOf(ResultSet row) throws SQLException {
		return ZoneOfAPlace.of(row.getString("country"), row.getObject("town", Long.class));
	}

	private static String moment(LocalDate day, LocalTime start, ZoneId zone) {
		Instant at = WhenARaceRuns.startsAt(day, start, zone);

		return at == null ? AStart.NOT_WRITTEN : at.toString();
	}

	/** „09:00", or the empty text of none, which is how it is sent as well ({@link AStart}). */
	private static String hour(LocalTime start) {
		return start == null ? AStart.NOT_WRITTEN : start.toString();
	}
}
