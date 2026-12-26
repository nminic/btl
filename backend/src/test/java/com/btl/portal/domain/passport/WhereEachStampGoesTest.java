package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.StampPlace.Form;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.function.ToDoubleBiFunction;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/** WHICH STAMP STANDS WHERE: the longest race in the prominent place, and the others where they read best. */
class WhereEachStampGoesTest {

	private static final StampPlace BANNER = new StampPlace(Form.BANNER, 0, 0, 10, 10, 0, 1);
	private static final StampPlace LARGE = new StampPlace(Form.DOUBLE, 0, 0, 90, 10, 0, 1);
	private static final StampPlace SMALL = new StampPlace(Form.OVAL, 0, 0, 20, 10, 0, 1);
	private static final StampPlace LARGE_CIRCLE = new StampPlace(Form.CIRCLE, 0, 0, 30, 30, 0, 1);
	private static final StampPlace SMALL_CIRCLE = new StampPlace(Form.CIRCLE, 0, 0, 20, 20, 0, 1);

	private static Stamp stamp(String heading, String race) {
		return new Stamp(heading, race, "1. 1. 2026.", "short");
	}

	private static List<Stamp> stamps(int howMany) {
		return IntStream.range(0, howMany).mapToObj(at -> stamp("DRŽAVA " + at, "Trka broj " + at)).toList();
	}

	@ParameterizedTest
	@EnumSource(Format.class)
	void theLongestRaceIsTheProminentOneAndEveryStampIsPlacedOnce(Format format) {
		for (int howMany = 2; howMany <= 9; howMany++) {
			List<Stamp> stamps = stamps(howMany);
			Map<StampPlace, Stamp> placed = WhereEachStampGoes.of(stamps, format);

			assertThat(placed.keySet()).containsExactlyElementsOf(StampPlace.of(format, howMany));
			assertThat(placed.values()).containsExactlyInAnyOrderElementsOf(stamps);
			assertThat(placed.entrySet().stream().filter(one -> one.getKey().form() == Form.BANNER)
					.map(Map.Entry::getValue)).as("%s of %d", format, howMany).containsExactly(stamps.getFirst());
		}
	}

	@ParameterizedTest
	@EnumSource(Format.class)
	void aSingleStampIsTheOneCircle(Format format) {
		assertThat(WhereEachStampGoes.of(stamps(1), format).keySet()).extracting(StampPlace::form)
				.containsExactly(Form.CIRCLE);
	}

	/** With nothing to choose by, the short names go to the circles, and in each kind the longer race is larger. */
	@Test
	void theShortNamesGoToTheCirclesAndTheLongerRaceToTheLargerPlace() {
		List<Stamp> stamps = List.of(stamp("POLJSKA", "Prva"), stamp("BOSNA I HERCEGOVINA", "Druga"),
				stamp("RIM", "Treća"), stamp("UJEDINJENI ARAPSKI EMIRATI", "Četvrta"), stamp("NIŠ", "Peta"));

		assertThat(WhereEachStampGoes.of(stamps, List.of(SMALL_CIRCLE, SMALL, LARGE_CIRCLE, BANNER, LARGE),
				(stamp, place) -> 0)).containsExactlyInAnyOrderEntriesOf(Map.of(BANNER, stamps.get(0),
				LARGE, stamps.get(1), LARGE_CIRCLE, stamps.get(2), SMALL, stamps.get(3), SMALL_CIRCLE, stamps.get(4)));
	}

	/** And a stamp that reads badly where that puts it changes places, but never with the prominent one. */
	@Test
	void whatReadsBadlyChangesPlacesButNeverWithTheProminentOne() {
		List<Stamp> stamps = List.of(stamp("POLJSKA", "Prva"), stamp("RIM", "Druga"), stamp("NIŠ", "Treća"),
				stamp("BEČ", "Četvrta"));
		List<StampPlace> places = new ArrayList<>(List.of(BANNER, LARGE, SMALL, SMALL_CIRCLE));
		Stamp awkward = stamps.get(2);

		Map<StampPlace, Stamp> placed = WhereEachStampGoes.of(stamps, places,
				(stamp, place) -> stamp == awkward && place != SMALL ? place == BANNER ? 0 : 50 : 1);

		assertThat(placed).containsEntry(BANNER, stamps.getFirst()).containsEntry(SMALL, awkward);
	}

	/** It stops only when no two of them would do better in each other's place: 200 pages of costs drawn by lot. */
	@Test
	void nothingIsLeftThatOneMoreExchangeWouldMend() {
		Random lot = new Random(26122026);
		List<Stamp> stamps = stamps(9);
		List<StampPlace> places = StampPlace.of(Format.FEED, 9);

		for (int page = 0; page < 200; page++) {
			Map<List<Object>, Integer> costs = new HashMap<>();
			ToDoubleBiFunction<Stamp, StampPlace> cost = (stamp, place) -> costs
					.computeIfAbsent(List.of(stamp, place), one -> lot.nextInt(100));
			Map<StampPlace, Stamp> placed = WhereEachStampGoes.of(stamps, places, cost);

			for (StampPlace one : places) {
				for (StampPlace other : places) {
					if (one.form() != Form.BANNER && other.form() != Form.BANNER) {
						assertThat(cost.applyAsDouble(placed.get(one), one) + cost.applyAsDouble(placed.get(other), other))
								.as("page %d", page).isLessThanOrEqualTo(cost.applyAsDouble(placed.get(one), other)
										+ cost.applyAsDouble(placed.get(other), one));
					}
				}
			}
		}
	}

	/** Among real places: a race that has no room in a circle does not stand in one while a short one does not. */
	@Test
	void aLongRaceIsNotLeftInACircle() {
		List<Stamp> stamps = List.of(stamp("POLJSKA", "Szlak"), stamp("RIM", "Langenzersdorfer Weihnachtsmarathonski"),
				stamp("AUSTRIJA", "Beč"), stamp("GRČKA", "Atina"));

		assertThat(WhereEachStampGoes.of(stamps, Format.FEED).entrySet().stream()
				.filter(one -> one.getKey().form() == Form.CIRCLE).map(one -> one.getValue().heading()))
				.containsExactlyInAnyOrder("AUSTRIJA", "GRČKA");
	}
}
