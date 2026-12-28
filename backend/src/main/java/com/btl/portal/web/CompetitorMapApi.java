package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.town.ForeignTowns;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * WHERE THE RACES OF ONE MEMBER ARE, FOR THE MAP ON HIS PROFILE (owner, 28.12.2026: „Kreni sa izradom mape,
 * pravac Svetla”; every race of his is on it, and the planned ones only for a reader who may see them).
 *
 * <p><b>ONLY THE PLACE OF A RACE, AND THE KEY OF THE RACE.</b> Its day, its name, its event and its length are
 * on {@code /api/competitors/{memberNumber}/results}, on {@code unscored-results} and on {@code /api/races},
 * which the same page has read already, so a second copy of them here could only disagree.
 *
 * <p><b>IT TELLS A READER NOTHING THE PROFILE DOES NOT SHOW HIM.</b> Three questions, each asked in the words of
 * the door that already asks it:
 *
 * <ul>
 * <li><b>who reaches the profile</b>: the member himself; and, while his fee stands ({@link AMemberIsActive}),
 * anybody when the profile is open and an active member or the administration when it is hidden
 * ({@link CompetitorApi#THE_PROFILE_IS_OPEN_TO_THE_CALLER});</li>
 * <li><b>which runs are served</b>: {@link ResultApi#aRunIsServed}, so a member whose fee has lapsed sees his
 * own map without the running season, as he sees his own list;</li>
 * <li><b>which races are planned</b>: the ones {@link AttendanceApi} serves with his number on them, to the
 * readers it serves them to, less those his result is in for ({@link AttendanceApi#A_RESULT_OF_HIS_IS_IN}).</li>
 * </ul>
 *
 * <p>Whoever is not to see any of it is given three empty lists, and so is a number nobody holds: a 404 for one
 * and an answer for the other would let a visitor read off which numbers exist, which is the reason
 * {@link ResultApi#resultsOf} gives. A town only a planned race stands in is not among the places of a reader
 * the planned races are kept from, because a place is written down only when an item points at it.
 *
 * <p><b>A RACE STANDS WHERE ITS EVENT DOES</b>: in the town of the codebook the event is tied to, or in the
 * typed town V153 knows the position of, found by the country and the name. Where neither has a position the
 * race is answered with its country alone, and that is what the map draws it by.
 */
@RestController
class CompetitorMapApi {

	private static final HisMap NOTHING = new HisMap(List.of(), List.of(), List.of());

	/**
	 * The columns {@link Places#of} reads, over {@link #JOINED_TO_ITS_TOWN}. The mark of a typed town is the
	 * NEGATIVE of its key, so it can never be the number of a town of the codebook.
	 */
	private static final String ITS_TOWN = " case when town.latitude is not null then town.geonames_id"
			+ " else -typed.id end as place,"
			+ " coalesce(town.name, typed.name) as town_name,"
			+ " town.english_name, town.geonames_id,"
			+ " coalesce(town.latitude, typed.latitude) as latitude,"
			+ " coalesce(town.longitude, typed.longitude) as longitude,"
			+ " its_country.code as country";

	private static final String JOINED_TO_ITS_TOWN = " join btl_event e on e.id = r.event_id"
			+ " left join place town on town.id = e.place_id"
			+ " left join typed_town_position typed on typed.country_id = e.country_id and typed.name = e.city"
			+ " join country its_country on its_country.id = coalesce(town.country_id, e.country_id)";

	private final JdbcClient db;

	private final Clock clock;

	private final ActiveMemberOrAdministration readers;

	private final MemberOfAccount memberOfAccount;

	private final WhatHeMayDo mayHe;

	CompetitorMapApi(JdbcClient db, Clock clock, ActiveMemberOrAdministration readers, MemberOfAccount memberOfAccount,
			WhatHeMayDo mayHe) {
		this.db = db;
		this.clock = clock;
		this.readers = readers;
		this.memberOfAccount = memberOfAccount;
		this.mayHe = mayHe;
	}

	/**
	 * @param id          the number GeoNames gives the town, as {@code /api/places} answers it, and a negative
	 *                    number for a town somebody typed
	 * @param englishName null when the English portal writes the town as the Serbian one does ({@link ForeignTowns})
	 */
	record Place(long id, String name, String englishName, String country, BigDecimal latitude, BigDecimal longitude) {
	}

	/**
	 * @param result the key of the run, as {@code /results} and {@code /unscored-results} answer it in {@code id}
	 * @param place  the {@code id} of one of the places, or null when only the country is known
	 */
	record Race(long result, Long place, String country) {
	}

	/** @param race the key of the race, as {@code /api/races} answers it */
	record Planned(long race, Long place, String country) {
	}

	/** @param places every town an item below points at, once, by its first appearance */
	record HisMap(List<Place> places, List<Race> races, List<Planned> planned) {
	}

	/** @param asking read off the session, and null for a visitor: the address is open to anybody */
	@GetMapping("/api/competitors/{memberNumber}/map")
	HisMap mapOf(@PathVariable String memberNumber, @AuthenticationPrincipal WhoIsAsking.Member asking) {
		/* The clock, read once: whose fee stands, which season is running and which race is ahead are one moment. */
		ZonedDateTime now = ZonedDateTime.now(clock);
		boolean readsWhatIsForMembers = readers.includes(asking, now);

		return db.sql("select c.id from competitor c where c.member_number = :number"
						+ " and (coalesce(c.id = cast(:himself as bigint), false)"
						+ " or (" + AMemberIsActive.of("c.id", now)
						+ " and " + CompetitorApi.THE_PROFILE_IS_OPEN_TO_THE_CALLER + "))")
				.param("number", memberNumber)
				/* THE MEMBER THE ACCOUNT NAMES, WHETHER OR NOT HIS FEE STANDS: his own profile stays his (PDL P8). */
				.param("himself", asking == null ? null : memberOfAccount.competitorId(asking.account()))
				.param("readsHiddenProfiles", readsWhatIsForMembers)
				.query(Long.class)
				.optional()
				.map(competitor -> {
					Places places = new Places();
					List<Race> races = races(competitor, now, places);
					List<Planned> planned = readsWhatIsForMembers ? planned(competitor, asking, now, places) : List.of();

					return new HisMap(places.inOrder(), races, planned);
				})
				.orElse(NOTHING);
	}

	private List<Race> races(long competitor, ZonedDateTime now, Places places) {
		return db.sql("select res.id," + ITS_TOWN
						+ " from result res join race r on r.id = res.race_id" + JOINED_TO_ITS_TOWN
						+ " where res.competitor_id = ?"
						+ " and " + ResultApi.aRunIsServed("res.competitor_id", "res.race_date", now)
						+ " order by res.race_date, res.id")
				.param(competitor)
				.query((row, one) -> new Race(row.getLong(1), places.of(row), row.getString("country")))
				.list();
	}

	private List<Planned> planned(long competitor, WhoIsAsking.Member asking, ZonedDateTime now, Places places) {
		return db.sql("select r.id," + ITS_TOWN
						+ " from attending a join competitor c on c.id = a.competitor_id"
						+ " join race r on r.id = a.race_id" + JOINED_TO_ITS_TOWN
						+ " where c.id = :competitor and " + AttendanceApi.STILL_AHEAD
						+ " and " + AMemberIsActive.of("c.id", now)
						+ " and not " + AttendanceApi.A_RESULT_OF_HIS_IS_IN
						+ " order by r.date, r.id")
				.param("competitor", competitor)
				.param("today", now.withZoneSameInstant(SeasonClock.ZONE).toLocalDate())
				.param("theQueue", mayHe.may(asking, EventWriteApi.OVER_THE_EVENTS))
				.param("himself", readers.activeMember(asking, now).orElse(null))
				.query((row, one) -> new Planned(row.getLong(1), places.of(row), row.getString("country")))
				.list();
	}

	/** The towns the items point at, each written down once, when the first item points at it. */
	private static final class Places {

		private final Map<Long, Place> met = new LinkedHashMap<>();

		/** @return the mark of the town, or null when nothing knows where it stands */
		Long of(ResultSet row) throws SQLException {
			long mark = row.getLong("place");

			if (row.wasNull()) {
				return null;
			}

			met.putIfAbsent(mark, new Place(mark, row.getString("town_name"),
					ForeignTowns.englishName(row.getObject("geonames_id", Long.class), row.getString("english_name")),
					row.getString("country"), row.getBigDecimal("latitude"), row.getBigDecimal("longitude")));

			return mark;
		}

		List<Place> inOrder() {
			return List.copyOf(met.values());
		}
	}
}
