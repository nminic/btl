package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.web.SeasonTables.Member;
import com.btl.portal.web.SeasonTables.Placed;
import com.btl.portal.web.SeasonTables.Run;
import com.btl.portal.web.SeasonTables.Standing;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.YearMonth;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;

/**
 * WHERE ONE MEMBER STANDS, MONTH BY MONTH, AND WHICH OF HIS RUNS ARE HIS PERSONAL RECORDS: the two cards of
 * the profile the screen cannot work out from his own runs (PDL, owner, 25.12.2026, „profil takmičara").
 *
 * <p><b>A SEASON THAT IS NOT FROZEN IS PLACED BY THE LADDER THE FREEZE WILL USE, OVER THE READING IT WILL
 * USE.</b> Who stands and which runs count are read by {@link TheTablesOfASeason}, and the order is
 * {@link SeasonTables#standing}, held equal to the screen's own ladder by {@code SeasonTablesTest}. The
 * place at the end of a month is that ladder over the runs of the season up to its last day; the last month
 * answered is the one the league is in, so its place is the place of today.
 *
 * <p><b>A FROZEN SEASON IS READ AND NEVER WORKED OUT</b> (PDL, 31.07.2026, „Zamrznuta sezona je
 * materijalizovan zapis, ne izračun", and P12, „Zamrznute tabele i rang liste su konstante koje se nikad ne
 * preračunavaju"): the place and the category are the row of {@code season_competitor}, answered as the
 * place of December and of no other month. The months before it are written nowhere, and {@code result} is
 * no source for them: a run may be entered, corrected and deleted after the freeze, and a place worked out
 * from it would move in a season that is over. Whether a season is frozen is its row in
 * {@code season_frozen} and never the clock, as in {@link FrozenSeasonApi}.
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
 * anybody's. No caller is taken, a member who hides his profile is answered as he is on those two (the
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

	/** His two places at the end of a month, or today in the month that is running. */
	record Place(int month, int overall, int category) {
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

	private List<Season> frozen(long competitor) {
		return db.sql("select h.season, h.category, h.position, h.category_position, count(*),"
						+ " count(*) filter (where o.category = h.category)"
						+ " from season_competitor h"
						+ " join season_competitor o on o.season = h.season and o.gender = h.gender"
						+ " where h.competitor_id = ?"
						+ " group by h.id order by h.season")
				.param(competitor)
				.query((row, one) -> new Season(row.getInt(1), true, row.getString(2), row.getInt(5), row.getInt(6),
						List.of(new Place(DECEMBER, row.getInt(3), row.getInt(4)))))
				.list();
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

		List<Run> runs = tables.runs(season, members);
		String gender = him.get().gender();
		String category = him.get().category();
		List<Place> months = new ArrayList<>();
		int overallOf = 0;
		int categoryOf = 0;

		for (YearMonth month = YearMonth.of(season, 1); month.getYear() == season && !month.isAfter(running);
				month = month.plusMonths(1)) {
			YearMonth upTo = month;
			List<Run> soFar = runs.stream().filter(run -> !YearMonth.from(run.date()).isAfter(upTo)).toList();

			if (soFar.stream().noneMatch(run -> run.member() == competitor)) {
				continue;
			}

			List<Placed<Standing>> overall = SeasonTables.standing(members, soFar, gender, null);
			List<Placed<Standing>> inHisCategory = SeasonTables.standing(members, soFar, gender, category);

			months.add(new Place(month.getMonthValue(), placeOf(competitor, overall), placeOf(competitor, inHisCategory)));
			overallOf = overall.size();
			categoryOf = inHisCategory.size();
		}

		return Optional.of(new Season(season, false, category, overallOf, categoryOf, months));
	}

	/** His place in a standing he is in: he has a run in it, which is the whole of what puts a member there. */
	private static int placeOf(long competitor, List<Placed<Standing>> standing) {
		return standing.stream()
				.filter(placed -> placed.row().member().id() == competitor)
				.mapToInt(Placed::position)
				.sum();
	}
}
