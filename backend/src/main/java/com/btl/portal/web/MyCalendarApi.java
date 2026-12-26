package com.btl.portal.web;

import com.btl.portal.domain.calendar.CalendarEntry;
import com.btl.portal.domain.calendar.CalendarFile;
import com.btl.portal.domain.calendar.CalendarWords;
import com.btl.portal.domain.calendar.HoursOfAnEntry;
import com.btl.portal.domain.calendar.WhatARaceSays;
import com.btl.portal.domain.event.WhatAnEventCarries;
import com.btl.portal.domain.event.ZoneOfACountry;
import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.token.SecretToken;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * THE CALENDAR A PHONE COMES FOR, at an address only its member knows.
 *
 * <p><b>THE ADDRESS IS THE WHOLE RIGHT</b> (ADL: „URL feeda je tajna koja vredi kao pristup"): the application that
 * reads it cannot sign in. So the route is open and what stands in front of it is 256 bits nobody can guess, and these
 * hold because of that:
 *
 * <ul>
 * <li><b>What arrived is hashed before anything is asked with it</b>, and only the hash reaches a statement, so
 * neither the log of the database nor an exception that carries the statement can carry the address.
 * <li><b>Every address that opens nothing is answered the same</b>: one that was never made, one that was replaced, one
 * whose member was deleted, and one that is not of the shape. One branch, one 404.
 * <li><b>The address is written into no log</b>, here or in {@code frontend/nginx.conf}, which says how for its own.
 * </ul>
 *
 * <p><b>A FEE THAT HAS LAPSED GIVES AN EMPTY CALENDAR AND NOT A REFUSAL.</b> PDL: „Izvoz kalendara je benefit samo za
 * članove", so the races go. An error would leave them standing instead: an application that cannot read a calendar
 * keeps what it had. The address stays his, and the races come back by themselves with the next season he pays for.
 *
 * <p><b>A FAILURE IS A FAILURE</b>: a database that does not answer is a 500 and never an empty calendar, because an
 * empty one is an instruction to take every race out of the phone.
 */
@RestController
class MyCalendarApi {

	/** Read by {@link ApiSecurity} as well, so what is opened and what is mapped cannot part. */
	static final String AN_ADDRESS_OF_A_CALENDAR = "/api/my-calendar/{address}";

	/** How far back a calendar goes: a member sees where he was, and a phone does not carry every season there was. */
	static final int MONTHS_BACK = 12;

	private final JdbcClient db;

	private final Clock clock;

	private final String portal;

	private final TransactionTemplate atOneReading;

	MyCalendarApi(JdbcClient db, Clock clock, @Value("${btl.portal.address}") String portal,
			TransactionTemplate transaction) {
		this.db = db;
		this.clock = clock;
		this.portal = portal;
		this.atOneReading = new TransactionTemplate(transaction.getTransactionManager());
		this.atOneReading.setIsolationLevel(TransactionDefinition.ISOLATION_REPEATABLE_READ);
		this.atOneReading.setReadOnly(true);
	}

	/** The whole address, of the last part of it. */
	static String addressAt(String portal, String lastPart) {
		return portal + AN_ADDRESS_OF_A_CALENDAR.replace("{address}", lastPart);
	}

	/**
	 * Whose calendar it is and how he set it.
	 *
	 * @param changed the moment of his own that a number of a change may be made of: in his own races, when one of them
	 *                or the choice last changed; in the whole calendar, when he chose it, because what he says he is
	 *                going to changes nothing in it
	 */
	private record His(long member, boolean whole, Instant changed, boolean active, MailLanguage language) {
	}

	/**
	 * @param address the last part of the path, {@code .ics} included, hashed as it arrived
	 */
	@GetMapping(AN_ADDRESS_OF_A_CALENDAR)
	ResponseEntity<byte[]> calendar(@PathVariable String address) {
		/* ONE READING OF THE DATABASE for all three questions: read apart, an event deleted between the living ones and
		   the cancelled ones would stand in neither, and vanish from the phone without a word. */
		byte[] file = atOneReading.execute(reading -> theFileAt(address));

		return ResponseEntity.ok()
				.contentType(new MediaType("text", "calendar", StandardCharsets.UTF_8))
				/* SAID HERE, or Spring says it for an address that ends so and names the file „f.txt". */
				.header(HttpHeaders.CONTENT_DISPOSITION,
						ContentDisposition.inline().filename("btl.ics").build().toString())
				/* NOBODY ON THE WAY KEEPS IT, and whoever reads it asks every time whether it changed. */
				.cacheControl(CacheControl.noCache().cachePrivate())
				/* OF THE BYTES, so everything that changes them changes it, the name of a town included, and Spring
				   answers 304 to a reader who has them already. */
				.eTag(SecretToken.hashOf(new String(file, StandardCharsets.UTF_8)))
				.body(file);
	}

	private byte[] theFileAt(String address) {
		ZonedDateTime now = ZonedDateTime.now(clock);
		His his = db.sql("select m.competitor_id, m.contents = 'whole',"
						+ " case when m.contents = 'whole' then m.contents_since else m.changed_at end, "
						+ AMemberIsActive.of("m.competitor_id", now) + ", a.mail_language"
						+ " from calendar_address m join account a on a.competitor_id = m.competitor_id"
						+ " where m.token_hash = ?")
				.param(SecretToken.hashOf(address))
				.query((row, one) -> new His(row.getLong(1), row.getBoolean(2), row.getTimestamp(3).toInstant(),
						row.getBoolean(4), MailLanguage.ofTheColumn(row.getString(5))))
				.optional()
				.orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));

		return CalendarFile.of(new CalendarWords(his.language()).name(), his.active() ? entriesOf(his) : List.of());
	}

	private List<CalendarEntry> entriesOf(His his) {
		LocalDate today = AttendanceApi.today(clock);
		List<CalendarEntry> entries = new ArrayList<>(standing(his, today));
		Set<Long> alive = entries.stream().map(CalendarEntry::event).collect(Collectors.toSet());

		/* THE LIVING ONE WINS where both are there: he was told of a race that was deleted and is going to another race
		   of the same event now. One UID twice in one file is a file each reader understands in its own way. */
		cancelled(his, today).stream().filter(one -> !alive.contains(one.event())).forEach(entries::add);

		return entries;
	}

	/**
	 * The races of an event as they arrive, a row a race, gathered under it.
	 *
	 * @param start of a training or a gathering, and null on an event whose races have their own
	 */
	private record AnEvent(long id, String slug, String name, Instant changed, String place, ZoneId zone, LocalTime start,
			List<WhatARaceSays> races, LocalDate first, LocalDate last) {
	}

	/**
	 * The events of his calendar that stand: those with a race he said he is going to, or every one there is.
	 *
	 * <p><b>In the first case only HIS races are read</b>, so an event of two days is in his calendar on the day he
	 * runs, and what is written under it is what he is going to.
	 */
	private List<CalendarEntry> standing(His his, LocalDate today) {
		Map<Long, AnEvent> events = new LinkedHashMap<>();

		db.sql("with shown as (select e.id as event_id, r.id as race_id, coalesce(r.date, e.date) as day"
						+ " from btl_event e left join race r on r.event_id = e.id"
						+ " where :whole or exists (select 1 from attending a"
						+ " where a.race_id = r.id and a.competitor_id = :member)),"
						+ " days as (select event_id, min(day) as first_day, max(day) as last_day from shown"
						+ " group by event_id)"
						+ " select e.id, e.slug, e.name, e.changed_at, coalesce(p.name, e.city) as town,"
						+ " coalesce(p.english_name, p.name, e.city) as english_town, c.name as country,"
						+ " c.code as country_code, d.first_day, d.last_day, r.name as race, r.date as race_day,"
						+ " r.distance_km, r.ascent_m, r.limit_seconds, r.start_time as race_start, r.cutoff_seconds,"
						+ " e.kind, e.start_time"
						+ " from days d join btl_event e on e.id = d.event_id"
						+ " left join place p on p.id = e.place_id"
						+ " join country c on c.id = coalesce(p.country_id, e.country_id)"
						+ " join shown s on s.event_id = e.id left join race r on r.id = s.race_id"
						+ " where d.last_day >= :since order by d.first_day, e.id, r.date, r.id")
				.param("whole", his.whole())
				.param("member", his.member())
				.param("since", today.minusMonths(MONTHS_BACK))
				.query((row, one) -> {
					AnEvent event = events.get(row.getLong("id"));

					if (event == null) {
						event = eventOf(row, his.language());
						events.put(event.id(), event);
					}

					if (row.getString("race") != null) {
						event.races().add(raceOf(row));
					}

					return event;
				})
				.list();

		return events.values().stream().map(one -> entryOf(one, his)).toList();
	}

	private static AnEvent eventOf(ResultSet row, MailLanguage language) throws SQLException {
		return new AnEvent(row.getLong("id"), row.getString("slug"), row.getString("name"),
				row.getTimestamp("changed_at").toInstant(), placeOf(row, language),
				ZoneOfACountry.of(row.getString("country_code")),
				WhatAnEventCarries.holdsRaces(row.getString("kind")) ? null : row.getObject("start_time", LocalTime.class),
				new ArrayList<>(),
				row.getDate("first_day").toLocalDate(), row.getDate("last_day").toLocalDate());
	}

	static WhatARaceSays raceOf(ResultSet row) throws SQLException {
		return new WhatARaceSays(row.getString("race"), row.getDate("race_day").toLocalDate(),
				row.getObject("race_start", LocalTime.class), row.getBigDecimal("distance_km"),
				row.getInt("ascent_m"), row.getInt("limit_seconds"), row.getInt("cutoff_seconds"));
	}

	static String pageOf(String portal, MailLanguage language, String slug) {
		return portal + "/" + language.code() + "/kalendar/" + slug;
	}

	static String placeOf(ResultSet row, MailLanguage language) throws SQLException {
		return language == MailLanguage.ENGLISH
				? row.getString("english_town") + ", "
						+ Locale.of("", row.getString("country_code")).getDisplayCountry(Locale.ENGLISH)
				: row.getString("town") + ", " + row.getString("country");
	}

	private CalendarEntry entryOf(AnEvent event, His his) {
		String page = pageOf(portal, his.language(), event.slug());

		return new CalendarEntry(event.id(), event.name(), event.first(), event.last(),
				HoursOfAnEntry.of(event.races(), event.first(), event.last(), event.start(), event.zone()),
				later(event.changed(), his.changed()), false, event.place(),
				WhatARaceSays.all(event.races(), page, new CalendarWords(his.language())), page);
	}

	/**
	 * What was deleted and is still told of (PDL: „Obrisan događaj se u feedu šalje kao `STATUS:CANCELLED`, ne briše se
	 * nemo").
	 *
	 * <p><b>What was HIS, always; what was of the whole calendar, only where he had the whole calendar when it was
	 * deleted.</b> Otherwise a member who chose it today would find in his phone, crossed out, races that were never
	 * in it. The days of the whole one are taken where there are both, because those are the days his phone shows.
	 */
	private List<CalendarEntry> cancelled(His his, LocalDate today) {
		return db.sql("select distinct on (g.event_id) g.event_id, g.name, g.first_day, g.last_day, g.cancelled_at"
						+ " from calendar_cancelled g join calendar_address m on m.competitor_id = :member"
						+ " where (g.competitor_id = :member or (:whole and g.competitor_id is null"
						+ " and g.cancelled_at >= m.contents_since))"
						+ " and g.last_day >= :since and " + OldCancellationsAreForgotten.STILL_TOLD
						+ " order by g.event_id, g.competitor_id nulls first")
				.param("member", his.member())
				.param("whole", his.whole())
				.param("since", today.minusMonths(MONTHS_BACK))
				.param("zone", SeasonClock.ZONE.getId())
				.param("today", today)
				.query((row, one) -> CalendarEntry.cancelled(row.getLong(1), row.getString(2),
						row.getDate(3).toLocalDate(), row.getDate(4).toLocalDate(),
						later(row.getTimestamp(5).toInstant(), his.changed())))
				.list();
	}

	/**
	 * The later of two moments, one of the event and one of his own. In his own races his moment is one for all of
	 * them, so a change of one moves the number of every other: the schema holds no moment an event of his last changed
	 * FOR HIM, and a race he takes back leaves no row to work one out of. Each of the two moves by a second at least (V134),
	 * so the number made of this grows with every change except where both changed within one second and a phone read
	 * the calendar in between; the bytes and their {@code ETag} still differ then.
	 */
	private static Instant later(Instant one, Instant other) {
		return one.isAfter(other) ? one : other;
	}
}

