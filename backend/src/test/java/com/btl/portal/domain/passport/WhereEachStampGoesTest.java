package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.StampPlace.Form;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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
