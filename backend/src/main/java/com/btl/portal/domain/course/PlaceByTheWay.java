package com.btl.portal.domain.course;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * A NAME THE PAGE MAY WRITE ON THE MAP. The page writes as many as there is room for, so they are given in the order they
 * should be given room: towns before villages before hills, and of each the nearest to a course first.
 *
 * @param ele how high a hill is, where it is known
 */
public record PlaceByTheWay(String name, String kind, double lat, double lon, Integer ele) {

	static final int AT_MOST = 200;

	private static final List<String> FIRST_TO_LAST = List.of("town", "village", "peak", "suburb", "hamlet", "locality");

	private static String kindOf(String word) {
		return switch (word) {
			case "city", "town" -> "town";
			case "neighbourhood", "quarter" -> "suburb";
			case "isolated_dwelling" -> "hamlet";
			default -> word;
		};
	}

	/**
	 * @param shown   the ground the farthest of the pictures shows
	 * @param courses the lines of the courses, latitude and longitude one after the other in hundred thousandths of a degree
	 */
	public static List<PlaceByTheWay> of(Ground ground, Box shown, List<int[]> courses) {
		record Found(PlaceByTheWay place, double away) {
		}

		List<Found> found = new ArrayList<>();

		for (Ground.Named one : ground.named) {
			if (shown.holds(one.lat(), one.lon())) {
				found.add(new Found(new PlaceByTheWay(one.name(), kindOf(one.kind()), one.lat(), one.lon(), one.ele()),
						courses.stream().mapToDouble(line -> away(one, line)).min().orElseThrow()));
			}
		}

		return found.stream()
				.sorted(Comparator.<Found>comparingInt(one -> FIRST_TO_LAST.indexOf(one.place().kind()))
						.thenComparingDouble(Found::away))
				.limit(AT_MOST)
				.map(Found::place)
				.toList();
	}

	/** To the nearest point of the line: enough to say which of two places is nearer. */
	private static double away(Ground.Named place, int[] line) {
		double nearest = Double.POSITIVE_INFINITY;

		for (int at = 0; at < line.length; at += 2) {
			nearest = Math.min(nearest, OnTheEllipsoid.flat(place.lat(), place.lon(), line[at] / 1e5, line[at + 1] / 1e5));
		}

		return nearest;
	}
}
