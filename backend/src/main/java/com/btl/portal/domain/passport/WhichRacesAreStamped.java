package com.btl.portal.domain.passport;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Stream;

/**
 * WHICH OF A MEMBER'S RACES GET A STAMP IN HIS PASSPORT, by one rule for every member.
 *
 * <p>PDL, 26.12.2026, „trkački pasoš, izgled", in the owner's words: „uzmi u obzir da sam iz Srbije, dakle ne lepi
 * pečat iz nje", „Računaj da je Ex-Yu nižeg prioriteta u odnosu na druge u koliko postoje", and „da se recimo nađe i
 * neka dalja država ako je moguće". The exact rule is written beside them as derived and not asked:
 *
 * <ol>
 * <li>One stamp per country, for the longest race he ran in it; of two of one length, the later.
 * <li>The countries outside the former Yugoslavia first, then those of it, never his own; within each, the longer race
 *     first, and {@value #AT_MOST} stamps at most.
 * <li>The country farthest from his always has one. Where it is not among those, it takes the place of the chosen
 *     country with the shortest race that borders on his, or of the shortest race of all when none does.
 * <li>With fewer than {@value #FILLED_UP_TO}, other towns fill the places, those of his own country before the rest:
 *     one stamp per town, no race twice, and the stamp carries the name of the town.
 * </ol>
 *
 * <p>Pure: what he ran arrives as the portal answers it to a visitor, and nothing here asks who may see it.
 */
public final class WhichRacesAreStamped {

	/** The most stamps the page holds. */
	static final int AT_MOST = 9;

	/** How many the towns fill up to, when there are fewer countries. */
	static final int FILLED_UP_TO = 6;

	private static final Set<String> FORMER_YUGOSLAVIA = Set.of("RS", "ME", "BA", "HR", "SI", "MK");

	private static final Comparator<Run> LONGEST_FIRST =
			Comparator.comparing(Run::kilometres).thenComparing(Run::day).reversed();

	/**
	 * One race he ran.
	 *
	 * @param countryCode of the country it was run in
	 * @param country     its name, in the language of the passport
	 * @param town        the name of the town as the codebook has it, which with the country tells one town from
	 *                    another in every language (V52)
	 * @param townShown   its name in the language of the passport
	 * @param race        the name of the race
	 * @param kind        its length, or {@code unscored}: one of {@code WhatACardSays.KINDS}
	 * @param kilometres  what HE covered, which on a race against the clock is not the length of the race
	 */
	public record Run(String countryCode, String country, String town, String townShown, String race, LocalDate day,
			String kind, BigDecimal kilometres) {

		/** What tells one town from another. */
		String place() {
			return countryCode + " " + town;
		}
	}

	/** A race that is stamped, and the country or the town at the head of the stamp. */
	public record Stamped(String heading, Run run) {
	}

	private WhichRacesAreStamped() {
	}

	/**
	 * The races that are stamped, the longest first.
	 *
	 * @param home the code of the country he lives in, or null where the portal does not have one
	 */
	public static List<Stamped> of(Collection<Run> runs, String home) {
		List<Run> all = runs.stream().sorted(LONGEST_FIRST).toList();
		List<Run> abroad = longestOfEachCountry(all).stream()
				.filter(run -> !Objects.equals(run.countryCode(), home)).toList();
		List<Run> chosen = new ArrayList<>(Stream.concat(
						abroad.stream().filter(run -> !FORMER_YUGOSLAVIA.contains(run.countryCode())),
						abroad.stream().filter(run -> FORMER_YUGOSLAVIA.contains(run.countryCode())))
				.limit(AT_MOST).toList());

		theFarthest(abroad, home).filter(run -> !chosen.contains(run))
				.ifPresent(run -> chosen.set(chosen.indexOf(givesWay(chosen, home)), run));

		List<Stamped> stamped = new ArrayList<>(chosen.stream().map(run -> new Stamped(run.country(), run)).toList());

		stamped.addAll(towns(all, chosen, home));
		stamped.sort(Comparator.comparing(Stamped::run, LONGEST_FIRST));

		return List.copyOf(stamped);
	}

	private static Collection<Run> longestOfEachCountry(List<Run> longestFirst) {
		Map<String, Run> first = new LinkedHashMap<>();
		longestFirst.forEach(run -> first.putIfAbsent(run.countryCode(), run));

		return first.values();
	}

	/** Nothing where the portal does not know his country, because then no country is far from it. */
	private static Optional<Run> theFarthest(List<Run> abroad, String home) {
		return abroad.stream()
				.filter(run -> CountryOnTheMap.kilometresBetween(home, run.countryCode()) > 0)
				.max(Comparator.comparingDouble(run -> CountryOnTheMap.kilometresBetween(home, run.countryCode())));
	}

	/** The one whose place the farthest takes. */
	private static Run givesWay(List<Run> chosen, String home) {
		List<String> bordering = CountryOnTheMap.of(home).map(CountryOnTheMap::neighbours).orElse(List.of());
		List<Run> neighbours = chosen.stream().filter(run -> bordering.contains(run.countryCode())).toList();

		return (neighbours.isEmpty() ? chosen : neighbours).stream().max(LONGEST_FIRST).orElseThrow();
	}

	private static List<Stamped> towns(List<Run> longestFirst, List<Run> chosen, String home) {
		List<Stamped> filling = new ArrayList<>();
		Set<String> places = new HashSet<>();
		Set<String> races = new HashSet<>();

		chosen.forEach(run -> {
			places.add(run.place());
			races.add(run.race());
		});

		Stream.concat(longestFirst.stream().filter(run -> Objects.equals(run.countryCode(), home)),
				longestFirst.stream().filter(run -> !Objects.equals(run.countryCode(), home))).forEach(run -> {
			if (chosen.size() + filling.size() < FILLED_UP_TO && !places.contains(run.place())
					&& races.add(run.race())) {
				places.add(run.place());
				filling.add(new Stamped(run.townShown(), run));
			}
		});

		return filling;
	}
}
