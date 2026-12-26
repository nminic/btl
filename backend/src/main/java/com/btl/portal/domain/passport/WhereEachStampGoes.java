package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.StampPlace.Form;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.ToDoubleBiFunction;

/**
 * WHICH STAMP STANDS IN WHICH PLACE: one member always gets one layout.
 *
 * <p>The longest race takes the prominent place (owner, 26.12.2026). The rest are given out longer race to larger
 * place, the shortest names to the circles, and then two of them change places for as long as the page reads better
 * by it ({@link StampComposer#cost}).
 */
final class WhereEachStampGoes {

	private static final Comparator<StampPlace> LARGEST_FIRST =
			Comparator.comparingDouble(StampPlace::area).reversed();

	private WhereEachStampGoes() {
	}

	/** @param stamps the longest race first */
	static Map<StampPlace, Stamp> of(List<Stamp> stamps, Format format) {
		return of(stamps, StampPlace.of(format, stamps.size()), StampComposer::cost);
	}

	static Map<StampPlace, Stamp> of(List<Stamp> stamps, List<StampPlace> places,
			ToDoubleBiFunction<Stamp, StampPlace> cost) {
		List<StampPlace> given = new ArrayList<>(places.stream().filter(place -> place.form() == Form.BANNER).toList());
		List<Stamp> to = new ArrayList<>(stamps.subList(0, given.size()));
		List<Stamp> rest = stamps.subList(given.size(), stamps.size());
		List<StampPlace> circles = places.stream().filter(place -> place.form() == Form.CIRCLE).sorted(LARGEST_FIRST)
				.toList();
		List<Stamp> shortest = rest.stream().sorted(Comparator.comparingDouble(WhereEachStampGoes::widest))
				.limit(circles.size()).toList();
		int first = given.size();

		given.addAll(circles);
		to.addAll(rest.stream().filter(shortest::contains).toList());
		given.addAll(places.stream().filter(place -> place.form() != Form.CIRCLE && place.form() != Form.BANNER)
				.sorted(LARGEST_FIRST).toList());
		to.addAll(rest.stream().filter(stamp -> !shortest.contains(stamp)).toList());

		double[][] costs = new double[to.size()][to.size()];

		for (int stamp = first; stamp < to.size(); stamp++) {
			for (int place = first; place < to.size(); place++) {
				costs[stamp][place] = cost.applyAsDouble(to.get(stamp), given.get(place));
			}
		}

		int[] holds = exchanged(costs, first);
		Map<StampPlace, Stamp> placed = new LinkedHashMap<>();

		for (int place = 0; place < holds.length; place++) {
			placed.put(given.get(place), to.get(holds[place]));
		}

		return placed;
	}

	/** Which stamp each place holds once no exchange of two makes the page cost less; it only ever goes down. */
	private static int[] exchanged(double[][] costs, int first) {
		int[] holds = new int[costs.length];
		boolean better = true;

		for (int place = 0; place < holds.length; place++) {
			holds[place] = place;
		}

		while (better) {
			better = false;

			for (int one = first; one < holds.length; one++) {
				for (int other = one + 1; other < holds.length; other++) {
					double now = costs[holds[one]][one] + costs[holds[other]][other];

					if (costs[holds[other]][one] + costs[holds[one]][other] < now) {
						int held = holds[one];
						holds[one] = holds[other];
						holds[other] = held;
						better = true;
					}
				}
			}
		}

		return holds;
	}

	/** How wide the widest line of a stamp would be at one size, which is what a circle has least room for. */
	private static double widest(Stamp stamp) {
		return Math.max(Lettering.HEADING.width(stamp.heading(), 34, 2) / 1.2,
				Lettering.PLAIN.widest(Lettering.PLAIN.wrapped(stamp.race(), 34, 34, 150, 150)));
	}
}
