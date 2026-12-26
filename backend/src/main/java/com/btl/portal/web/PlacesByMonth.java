package com.btl.portal.web;

import com.btl.portal.web.SeasonTables.Member;
import com.btl.portal.web.SeasonTables.Placed;
import com.btl.portal.web.SeasonTables.Run;
import com.btl.portal.web.SeasonTables.Standing;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * WHERE THE MEMBERS OF A CATEGORY STOOD AT THE END OF EACH MONTH OF A SEASON, and the one place it is worked
 * out: a season that is running is drawn from this ({@link CompetitorStandingApi}), and the freeze writes down
 * what this says ({@link TheTablesOfASeason}), so the line of a profile cannot change its shape on 1 January.
 *
 * <p>The place at the end of a month is the ladder of the season, {@link SeasonTables#standing}, over the runs
 * up to its last day. The month is that of the DAY OF THE RACE and never of the approval: a run of March
 * approved in May moves March. So what the freeze writes is each month as everything approved by that moment
 * says it was, and not what the profile happened to show on the last day of it. The category is the one of the
 * season, one for all twelve months ({@link CategoryOfASeason}).
 */
final class PlacesByMonth {

	private PlacesByMonth() {
	}

	/** Both places at the end of a month, or today in the month that is running. */
	record Place(int month, int overall, int category) {
	}

	/**
	 * @param overallOf  how many stood in the general standing of the gender by the last month
	 * @param categoryOf how many of them in the category
	 * @param ofEach     by {@code competitor.id}, from the month of his first run on, one month after another;
	 *                   nobody without a run is in it
	 */
	record Places(int overallOf, int categoryOf, Map<Long, List<Place>> ofEach) {
	}

	/**
	 * @param members   everybody who stands in the season
	 * @param runs      the runs of that season its standings count
	 * @param lastMonth the last month worked out, 0 where none has come yet
	 */
	static Places of(List<Member> members, List<Run> runs, String gender, String category, int lastMonth) {
		Map<Long, List<Place>> ofEach = new HashMap<>();
		int overallOf = 0;
		int categoryOf = 0;

		for (int month = 1; month <= lastMonth; month++) {
			int upTo = month;
			List<Run> soFar = runs.stream().filter(run -> run.date().getMonthValue() <= upTo).toList();
			List<Placed<Standing>> overall = SeasonTables.standing(members, soFar, gender, null);
			List<Placed<Standing>> inTheCategory = SeasonTables.standing(members, soFar, gender, category);
			Map<Long, Integer> placeOverall = new HashMap<>();

			overall.forEach(placed -> placeOverall.put(placed.row().member().id(), placed.position()));

			for (Placed<Standing> placed : inTheCategory) {
				long member = placed.row().member().id();

				ofEach.computeIfAbsent(member, any -> new ArrayList<>())
						.add(new Place(month, placeOverall.get(member), placed.position()));
			}

			overallOf = overall.size();
			categoryOf = inTheCategory.size();
		}

		return new Places(overallOf, categoryOf, ofEach);
	}
}
