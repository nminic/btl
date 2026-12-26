package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.web.PlacesByMonth.Place;
import com.btl.portal.web.PlacesByMonth.Places;
import com.btl.portal.web.SeasonTables.Member;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.YearMonth;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Stream;

/**
 * WHERE ONE MEMBER STANDS, MONTH BY MONTH, AND WHICH OF HIS RUNS ARE HIS PERSONAL RECORDS: the two cards of
 * the profile the screen cannot work out from his own runs (PDL, owner, 25.12.2026, „profil takmičara").
 *
 * <p><b>A SEASON THAT IS NOT FROZEN IS PLACED BY THE LADDER THE FREEZE WILL USE, OVER THE READING IT WILL
 * USE.</b> Who stands and which runs count are read by {@link TheTablesOfASeason}, and the order is
 * {@link SeasonTables#standing}, held equal to the screen's own ladder by {@code SeasonTablesTest}. The
 * place at the end of a month is worked out by {@link PlacesByMonth}, which the freeze calls as well; the last
 * month answered is the one the league is in, so its place is the place of today.
 *
 * <p><b>A FROZEN SEASON IS READ AND NEVER WORKED OUT</b> (PDL, 31.07.2026, „Zamrznuta sezona je
 * materijalizovan zapis, ne izračun", and P12, „Zamrznute tabele i rang liste su konstante koje se nikad ne
 * preračunavaju"): the place of December and the category are the row of {@code season_competitor}, and the
 * months before it are the rows of {@code season_competitor_month} under it, written by the same freeze (PDL,
 * 26.12.2026, „portal trajno čuva mesto na kraju svakog meseca"; V136). {@code result} is no source for them: a
 * run may be entered, corrected and deleted after the freeze, and a place worked out from it would move in a
 * season that is over. Whether a season is frozen is its row in {@code season_frozen} and never the clock, as in
 * {@link FrozenSeasonApi}.
 *
 * <p><b>A PERSONAL RECORD</b> is his fastest scored run of exactly 5, 10, 21.1 or 42.2 km (owner:
 * „Okrugo 5, 10, 21.1, 42.2"). Two halves of it are derived and are not his words: a run of a race of a set
 * TIME is not one, because every such run lasts as long as the race does; and a run of an unscored race is
 * not one either, because it „ne ulazi ni u šta što liga računa" (PDL, 14.11.2026). Of two equal times the
 * earlier is the record, since the second did not beat it. Only the key of the run is answered: its time,
 * its day and its race are on {@code /api/competitors/{memberNumber}/results} already.
 *
 * <p><b>NOTHING HERE TELLS A READER WHAT ANOTHER ADDRESS DOES NOT.</b> The runs are asked under
 * {@link ResultApi#aRunIsServed}, so the running season of a member whose fee has lapsed gives him neither a
 * place nor a record; the places follow from {@code /api/results} and {@code /api/frozen-tables}, which are
 * anybody's, and the months of a frozen season are what this address said of it while it ran. No caller is taken, a member who hides his profile is answered as he is on those two (the
 * screen decides who reaches the page, {@code pages/profile/visible.ts}), and a number nobody holds, a
 * deleted member and a member with no run are one answer, never a 404, for the reason
 * {@link ResultApi#resultsOf} gives.
 */
@RestController
class CompetitorStandingApi {

	private static final HisStanding NOTHING = new HisStanding(List.of(), List.of());

	private static final int DECEMBER = 12;

	private final JdbcClient db;

	private final Clock clock;

	private final TheTablesOfASeason tables;

	CompetitorStandingApi(JdbcClient db, Clock clock, TheTablesOfASeason tables) {
		this.db = db;
		this.clock = clock;
		this.tables = tables;
	}

	/** @param result the key of the run, as {@code /api/results} answers it in {@code id} */
	record PersonalRecord(BigDecimal distanceKm, long result) {
	}

	/**
	 * @param category   the code of his category in that season, as the tables name it
	 * @param overallOf  how many stand in the general standing of his gender, by the last month below
	 * @param categoryOf how many of them stand in his category
	 * @param months     from the month of his first scored run on, one after another
	 */
	record Season(int season, boolean frozen, String category, int overallOf, int categoryOf, List<Place> months) {
	}

	record HisStanding(List<PersonalRecord> records, List<Season> seasons) {
	}

	@GetMapping("/api/competitors/{memberNumber}/standing")
	HisStanding standingOf(@PathVariable String memberNumber) {
		return db.sql("select id from competitor where member_number = ?")
				.param(memberNumber)
				.query(Long.class)
				.optional()
				.map(this::standingOf)
				.orElse(NOTHING);
	}

	private HisStanding standingOf(long competitor) {
		/* The clock, read once: whose fee stands and which month is running are one moment. */
		ZonedDateTime now = ZonedDateTime.now(clock);

		return new HisStanding(records(competitor, now),
				Stream.concat(frozen(competitor).stream(), notFrozen(competitor, now).stream()).toList());
	}

	private List<PersonalRecord> records(long competitor, ZonedDateTime now) {
		return db.sql("select distinct on (r.distance_km) r.distance_km, r.id"
						+ " from result r join scored_race s on s.id = r.race_id join race ra on ra.id = r.race_id"
						+ " where r.competitor_id = ? and r.distance_km in (5, 10, 21.1, 42.2) and ra.kind <> 'time'"
						+ " and " + ResultApi.aRunIsServed("r.competitor_id", "r.race_date", now)
						+ " order by r.distance_km, r.seconds, r.race_date, r.id")
				.param(competitor)
				.query((row, one) -> new PersonalRecord(row.getBigDecimal(1), row.getLong(2)))
				.list();
	}

	/** One statement for all of it, so a freeze or a deletion that commits meanwhile cannot halve an answer. */
	private List<Season> frozen(long competitor) {
		Map<Integer, Season> seasons = new LinkedHashMap<>();

		db.sql("select h.season, h.category, stood.overall_of, stood.category_of, m.month, m.position, m.category_position"
						+ " from season_competitor h"
						+ " cross join lateral (select count(*) as overall_of,"
						+ " count(*) filter (where o.category = h.category) as category_of"
						+ " from season_competitor o where o.season = h.season and o.gender = h.gender) stood"
						+ " join (select season_competitor_id, month, position, category_position from season_competitor_month"
						+ " union all select id, " + DECEMBER + ", position, category_position from season_competitor) m"
						+ " on m.season_competitor_id = h.id"
						+ " where h.competitor_id = ? order by h.season, m.month")
				.param(competitor)
				.query(row -> {
					int season = row.getInt(1);

					if (!seasons.containsKey(season)) {
						seasons.put(season, new Season(season, true, row.getString(2), row.getInt(3), row.getInt(4),
								new ArrayList<>()));
					}

					seasons.get(season).months().add(new Place(row.getInt(5), row.getInt(6), row.getInt(7)));
				});

		return List.copyOf(seasons.values());
	}

	/** The seasons he ran in that have no snapshot yet: the running one, and one just ended until it freezes. */
	private List<Season> notFrozen(long competitor, ZonedDateTime now) {
		YearMonth running = YearMonth.from(now.withZoneSameInstant(SeasonClock.ZONE));

		return db.sql("select distinct extract(year from r.race_date)::int as season"
						+ " from result r join scored_race s on s.id = r.race_id"
						+ " where r.competitor_id = ? and extract(year from r.race_date) >= ?"
						+ " and extract(year from r.race_date) not in (select season from season_frozen)"
						+ " and " + ResultApi.aRunIsServed("r.competitor_id", "r.race_date", now)
						+ " order by season")
				.params(competitor, SeasonClock.FIRST_SEASON)
				.query(Integer.class)
				.list()
				.stream()
				.flatMap(season -> placed(competitor, season, running).stream())
				/* A run dated after this month has no month to stand at the end of yet. */
				.filter(season -> !season.months().isEmpty())
				.toList();
	}

	/** Empty where he does not stand in the season: he holds it without the right to rank, or not at all. */
	private Optional<Season> placed(long competitor, int season, YearMonth running) {
		List<Member> members = tables.members(season);
		Optional<Member> him = members.stream().filter(member -> member.id() == competitor).findFirst();

		if (him.isEmpty()) {
			return Optional.empty();
		}

		String category = him.get().category();
		Places places = PlacesByMonth.of(members, tables.runs(season, members), him.get().gender(), category,
				monthsThatHaveCome(season, running));

		return Optional.of(new Season(season, false, category, places.overallOf(), places.categoryOf(),
				places.ofEach().getOrDefault(competitor, List.of())));
	}

	/** Twelve of a season that is over, and none of one that has not begun. */
	private static int monthsThatHaveCome(int season, YearMonth running) {
		return Math.clamp(YearMonth.of(season, 1).until(running.plusMonths(1), ChronoUnit.MONTHS), 0, DECEMBER);
	}
}
