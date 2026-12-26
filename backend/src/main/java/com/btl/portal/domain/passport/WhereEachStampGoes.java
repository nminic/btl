package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.StampPlace.Form;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.ToDoubleBiFunction;
import java.util.stream.Collectors;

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
		Map<StampPlace, Stamp> placed = atFirst(stamps, places);
		List<StampPlace> exchangeable = places.stream().filter(place -> place.form() != Form.BANNER).toList();
		Map<Stamp, Map<StampPlace, Double>> costs = new IdentityHashMap<>();

		exchangeable.forEach(one -> costs.put(placed.get(one), exchangeable.stream()
				.collect(Collectors.toMap(place -> place, place -> cost.applyAsDouble(placed.get(one), place)))));

		boolean better = true;

		/* It ends because every exchange makes the page cost less, and there are only so many pages. */
		while (better) {
			better = false;

			for (StampPlace one : exchangeable) {
				for (StampPlace other : exchangeable) {
					Map<StampPlace, Double> here = costs.get(placed.get(one));
					Map<StampPlace, Double> there = costs.get(placed.get(other));

					if (there.get(one) + here.get(other) < here.get(one) + there.get(other)) {
						placed.put(other, placed.put(one, placed.get(other)));
						better = true;
					}
				}
			}
		}

		return placed;
	}

	/** By length and by how short the names are, in the order the places are written. */
	private static Map<StampPlace, Stamp> atFirst(List<Stamp> stamps, List<StampPlace> places) {
		List<StampPlace> given = new ArrayList<>(places.stream().filter(place -> place.form() == Form.BANNER).toList());
		List<Stamp> rest = stamps.subList(given.size(), stamps.size());
		List<StampPlace> circles = places.stream().filter(place -> place.form() == Form.CIRCLE).sorted(LARGEST_FIRST)
				.toList();
		List<Stamp> shortest = rest.stream().sorted(Comparator.comparingDouble(WhereEachStampGoes::widest))
				.limit(circles.size()).toList();
		List<Stamp> to = new ArrayList<>(stamps.subList(0, given.size()));

		given.addAll(circles);
		to.addAll(rest.stream().filter(shortest::contains).toList());
		given.addAll(places.stream().filter(place -> place.form() != Form.CIRCLE && place.form() != Form.BANNER)
				.sorted(LARGEST_FIRST).toList());
		to.addAll(rest.stream().filter(stamp -> !shortest.contains(stamp)).toList());

		Map<StampPlace, Stamp> placed = new LinkedHashMap<>();
		places.forEach(place -> placed.put(place, to.get(given.indexOf(place))));
		return placed;
	}

	/** How wide the widest line of a stamp would be at one size, which is what a circle has least room for. */
	private static double widest(Stamp stamp) {
		return Math.max(Lettering.HEADING.width(stamp.heading(), 34, 2) / 1.2,
				Lettering.PLAIN.widest(Lettering.PLAIN.wrapped(stamp.race(), 34, 34, 150, 150)));
	}
}
