package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.WhichRacesAreStamped.Run;
import com.btl.portal.domain.passport.WhichRacesAreStamped.Stamped;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHICH RACES ARE STAMPED, BY THE RULE OF PDL, 26.12.2026.
 *
 * <p>The runs are handed over with the one that must be chosen never first, and with a race of the same length, the
 * same town or the same name beside it wherever the rule has to tell them apart.
 */
class WhichRacesAreStampedTest {

	private static final String HOME = "RS";

	private static Run run(String country, String town, String race, String day, double kilometres) {
		return new Run(country, "Država " + country, town, "Grad " + town, race, LocalDate.parse(day), "short",
				BigDecimal.valueOf(kilometres));
	}

	private static List<String> headings(List<Stamped> stamped) {
		return stamped.stream().map(Stamped::heading).toList();
	}

	private static List<String> races(List<Stamped> stamped) {
		return stamped.stream().map(one -> one.run().race()).toList();
	}

	@Test
	void aCountryHasTheLongestRaceRunInItAndOfTwoOfOneLengthTheLater() {
		List<Run> runs = new ArrayList<>(List.of(
				run("AT", "Beč", "kratka", "2026-05-01", 10),
				run("AT", "Grac", "duga ranije", "2020-05-01", 42.2),
				run("AT", "Linc", "duga kasnije", "2024-05-01", 42.2),
				run("AT", "Salcburg", "duga najranije", "2019-05-01", 42.2),
				run("IT", "Rim", "rimska", "2025-01-01", 5)));

		for (int turn = 0; turn < runs.size(); turn++) {
			Collections.rotate(runs, 1);
			assertThat(WhichRacesAreStamped.of(runs, HOME)).filteredOn(one -> one.heading().equals("Država AT"))
					.extracting(one -> one.run().race()).containsExactly("duga kasnije");
		}
	}

	/** Eight foreign countries and two of the former Yugoslavia, whose races are the longest of all. */
	@Test
	void theFormerYugoslaviaComesAfterTheRestHoweverLongItsRacesAre() {
		List<Run> runs = new ArrayList<>(List.of(run("RS", "Beograd", "kućna", "2026-01-01", 200),
				run("HR", "Zagreb", "hrvatska", "2026-01-01", 150), run("BA", "Sarajevo", "bosanska", "2026-01-01", 160)));
		int kilometres = 10;

		for (String code : List.of("AT", "IT", "GR", "BG", "SK", "PL", "ES", "CY")) {
			runs.add(run(code, "u " + code, "trka " + code, "2026-02-01", kilometres++));
		}

		assertThat(headings(WhichRacesAreStamped.of(runs, HOME)))
				.as("nine: the eight, and the one of the former Yugoslavia with the longer race")
				.hasSize(9).contains("Država BA", "Država AT").doesNotContain("Država HR", "Država RS");
	}

	@Test
	void theLongestIsFirstAndNoMoreThanNineAre() {
		List<Run> runs = new ArrayList<>();
		int kilometres = 10;

		for (String code : List.of("AT", "IT", "GR", "BG", "SK", "PL", "ES", "CY", "DE", "FR", "US")) {
			runs.add(run(code, "u " + code, "trka " + code, "2026-02-01", kilometres++));
		}

		assertThat(races(WhichRacesAreStamped.of(runs, HOME)))
				.containsExactly("trka US", "trka FR", "trka DE", "trka CY", "trka ES", "trka PL", "trka SK", "trka BG",
						"trka GR");
	}

	/**
	 * THE FARTHEST COUNTRY ALWAYS HAS A STAMP. Ten foreign countries, of which the farthest has the shortest race and
	 * so is left out: it takes the place of the chosen one that borders on his country and has the shortest race,
	 * and not of the shortest of all, which borders on nothing of his.
	 */
	@Test
	void theFarthestTakesThePlaceOfTheShortestRaceNextDoor() {
		List<Run> runs = new ArrayList<>(List.of(run("US", "Orlando", "daleka", "2026-01-01", 5)));
		int kilometres = 10;

		for (String code : List.of("CY", "HU", "BG", "RO", "IT", "GR", "SK", "PL", "ES")) {
			runs.add(run(code, "u " + code, "trka " + code, "2026-02-01", kilometres++));
		}

		assertThat(headings(WhichRacesAreStamped.of(runs, HOME))).hasSize(9)
				.contains("Država US", "Država CY", "Država BG", "Država RO").doesNotContain("Država HU");
	}

	@Test
	void theFarthestTakesThePlaceOfTheShortestRaceOfAllWhereNoneIsNextDoor() {
		List<Run> runs = new ArrayList<>(List.of(run("US", "Orlando", "daleka", "2026-01-01", 5)));
		int kilometres = 10;

		for (String code : List.of("CY", "IT", "GR", "SK", "PL", "ES", "DE", "FR", "PT")) {
			runs.add(run(code, "u " + code, "trka " + code, "2026-02-01", kilometres++));
		}

		assertThat(headings(WhichRacesAreStamped.of(runs, HOME))).hasSize(9)
				.contains("Država US", "Država IT").doesNotContain("Država CY");
	}

	/** The farthest is among the nine already, so nobody gives way: the country next door with the shortest race stays. */
	@Test
	void aFarthestThatIsChosenAlreadyTakesNobodysPlace() {
		List<Run> runs = new ArrayList<>(List.of(run("US", "Orlando", "daleka", "2026-01-01", 50)));
		int kilometres = 10;

		for (String code : List.of("HU", "CY", "IT", "GR", "SK", "PL", "ES", "DE")) {
			runs.add(run(code, "u " + code, "trka " + code, "2026-02-01", kilometres++));
		}

		assertThat(headings(WhichRacesAreStamped.of(runs, HOME))).hasSize(9).contains("Država US", "Država HU");
	}

	/** With no country of his on the map nothing is far from it, and none of them is his. */
	@Test
	void aMemberWhoseCountryIsNotKnownHasTheNineLongest() {
		List<Run> runs = new ArrayList<>(List.of(run("US", "Orlando", "daleka", "2026-01-01", 5)));
		int kilometres = 10;

		for (String code : List.of("CY", "HU", "BG", "RO", "IT", "GR", "SK", "PL", "ES")) {
			runs.add(run(code, "u " + code, "trka " + code, "2026-02-01", kilometres++));
		}

		assertThat(headings(WhichRacesAreStamped.of(runs, null))).hasSize(9).doesNotContain("Država US");
	}

	/**
	 * THE TOWNS FILL UP TO SIX: his own country first though another has longer races, one stamp per town, no race
	 * twice, and never a town whose race the stamp of its country already carries.
	 */
	@Test
	void townsFillThePagesOfAMemberWithFewCountries() {
		List<Run> runs = List.of(
				run("RS", "Beograd", "beogradska kraća", "2026-03-01", 10),
				run("RS", "Beograd", "beogradska", "2026-03-02", 21.1),
				/* Longer, and of the name that already stands on the stamp of Austria. */
				run("RS", "Beograd", "bečka", "2026-03-02", 30),
				run("RS", "Niš", "ista trka", "2026-03-03", 20),
				run("RS", "Novi Sad", "ista trka", "2026-03-04", 19),
				run("RS", "Novi Sad", "novosadska", "2026-03-05", 9),
				run("AT", "Beč", "bečka", "2026-03-06", 42.2),
				run("AT", "Beč", "bečka druga", "2026-03-07", 41),
				run("AT", "Grac", "gradačka", "2026-03-08", 40),
				run("AT", "Linc", "lincerska", "2026-03-09", 39),
				run("AT", "Salcburg", "salcburška", "2026-03-10", 38));

		assertThat(WhichRacesAreStamped.of(runs, HOME)).extracting(one -> one.heading() + ": " + one.run().race())
				.containsExactly("Država AT: bečka", "Grad Grac: gradačka", "Grad Linc: lincerska",
						"Grad Beograd: beogradska", "Grad Niš: ista trka", "Grad Novi Sad: novosadska");
	}

	/** Six countries, and towns to spare: no town, though there is room for nine stamps. */
	@Test
	void withSixCountriesNoTownIsStamped() {
		List<Run> runs = new ArrayList<>(List.of(run("RS", "Beograd", "kućna", "2026-01-01", 200)));

		for (String code : List.of("AT", "IT", "GR", "BG", "SK", "PL")) {
			runs.add(run(code, "u " + code, "trka " + code, "2026-02-01", 10));
			runs.add(run(code, "drugi u " + code, "druga trka " + code, "2025-02-01", 9));
		}

		assertThat(headings(WhichRacesAreStamped.of(runs, HOME))).hasSize(6).allMatch(one -> one.startsWith("Država"))
				.doesNotContain("Država RS");
	}

	@Test
	void twoTownsOfOneNameInTwoCountriesAreTwoTowns() {
		assertThat(headings(WhichRacesAreStamped.of(List.of(
				run("RS", "Kosovska", "prva", "2026-01-01", 10),
				run("RS", "Druga", "druga", "2026-01-02", 9),
				run("BA", "Druga", "treća", "2026-01-03", 8)), HOME)))
				.containsExactly("Grad Kosovska", "Grad Druga", "Država BA");
	}

	@Test
	void oneRaceIsOneStampOfItsTown() {
		assertThat(headings(WhichRacesAreStamped.of(List.of(run("RS", "Beograd", "prva", "2026-01-01", 10)), HOME)))
				.containsExactly("Grad Beograd");
	}
}
