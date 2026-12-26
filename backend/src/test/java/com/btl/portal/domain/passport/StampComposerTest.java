package com.btl.portal.domain.passport;

import com.btl.portal.domain.card.WhatACardSays;
import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.StampPlace.Form;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.awt.Shape;
import java.awt.geom.Area;
import java.awt.geom.Ellipse2D;
import java.awt.geom.PathIterator;
import java.awt.geom.Rectangle2D;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE WORDS OF A STAMP STAY INSIDE ITS FRAME, in every place of every layout, whatever the race and the country are
 * called. What is measured is the outline of the letters against the inner side of the outer frame, and not a width
 * somebody computed.
 */
class StampComposerTest {

	/** From the shortest to what no race and no country is called, and names of the portal between them. */
	private static final List<Stamp> STAMPS = List.of(
			stamp("RIM", "5K"),
			stamp("ŠPANIJA", "Valencia marathon"),
			stamp("BOSNA I HERCEGOVINA", "Međunarodna ulična trka Bijeljina"),
			stamp("UJEDINJENI ARAPSKI EMIRATI", "Marathon des Alpes-Maritimes Nice-Cannes"),
			stamp("AUSTRIJA", "Langenzersdorfer Weihnachtsmarathon"),
			stamp("DEMOKRATSKA REPUBLIKA KONGO I SVE OSTALE ZEMLJE", "Jedna veoma dugačka trka čije ime ne staje nigde"),
			stamp("WWWWWWWWWWWWWWWWWWWWWWWWWWWW", "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW"));

	private static Stamp stamp(String heading, String race) {
		return new Stamp(heading, race, "28. 12. 2026.", "ultra");
	}

	private static List<StampPlace> places(Format format) {
		return IntStream.rangeClosed(1, 9).boxed().flatMap(so -> StampPlace.of(format, so).stream()).toList();
	}

	@ParameterizedTest
	@EnumSource(Format.class)
	void noLetterCrossesItsFrame(Format format) {
		List<String> crossed = new ArrayList<>();

		for (StampPlace place : places(format)) {
			Shape inside = insideOf(place);

			for (Stamp stamp : STAMPS) {
				StampedInk ink = StampComposer.composed(stamp, place);
				List<Shape> letters = new ArrayList<>(place.form() == Form.BANNER
						? ink.filled().subList(0, ink.filled().size() - 2) : ink.filled());

				letters.addAll(ink.cut());

				if (letters.stream().anyMatch(one -> !within(one, inside))) {
					crossed.add(place.form() + " " + place.width() + "x" + place.height() + " " + stamp.heading() + " / "
							+ stamp.race());
				}
			}
		}

		assertThat(crossed).isEmpty();
	}

	/** Inside the outer line of the frame, whose far side is what a letter may not reach. */
	private static Shape insideOf(StampPlace place) {
		double w = place.width() - 12;
		double h = place.height() - 12;

		return place.form() == Form.CIRCLE || place.form() == Form.OVAL ? new Ellipse2D.Double(-w / 2, -h / 2, w, h)
				: new Rectangle2D.Double(-w / 2, -h / 2, w, h);
	}

	private static boolean within(Shape letters, Shape inside) {
		double[] point = new double[6];

		for (PathIterator at = letters.getPathIterator(null, 0.5); !at.isDone(); at.next()) {
			if (at.currentSegment(point) != PathIterator.SEG_CLOSE && !inside.contains(point[0], point[1])) {
				return false;
			}
		}

		return true;
	}

	/** The heading, the race and the day never run into one another. */
	@ParameterizedTest
	@EnumSource(Format.class)
	void noLineRunsIntoAnother(Format format) {
		List<String> crossed = new ArrayList<>();

		for (StampPlace place : places(format)) {
			for (Stamp stamp : STAMPS) {
				List<Shape> filled = StampComposer.composed(stamp, place).filled();
				List<Shape> lines = place.form() == Form.BANNER ? filled.subList(0, filled.size() - 2) : filled;

				for (int one = 0; one < lines.size(); one++) {
					for (int other = one + 1; other < lines.size(); other++) {
						Area both = new Area(lines.get(one));
						both.intersect(new Area(lines.get(other)));

						if (!both.isEmpty()) {
							crossed.add(place.form() + " " + place.width() + "x" + place.height() + " " + stamp.heading()
									+ " / " + stamp.race() + " " + one + "x" + other);
						}
					}
				}
			}
		}

		assertThat(crossed).isEmpty();
	}

	/** One wide enough for three lines. */
	private static final StampPlace LARGE_CIRCLE = StampPlace.of(Format.FEED, 8).get(3);

	private static StampPlace place(Form form, int stamps) {
		return StampPlace.of(Format.FEED, stamps).stream().filter(one -> one.form() == form).findFirst().orElseThrow();
	}

	/** The kinds are the portal's own list, so a kind added to it without an ink fails here. */
	@Test
	void everyKindOfRaceHasAnInkOfItsOwn() {
		assertThat(StampComposer.INKS.keySet()).containsExactlyInAnyOrderElementsOf(WhatACardSays.KINDS);
		assertThat(StampComposer.INKS.values()).doesNotHaveDuplicates();
		assertThat(WhatACardSays.KINDS).allSatisfy(kind -> assertThat(StampComposer
				.composed(new Stamp("RIM", "5K", "1. 1. 2026.", kind), place(Form.OVAL, 9)).colour())
				.isEqualTo(StampComposer.INKS.get(kind)));
	}

	/** The heading of a banner is what is left of the paper in a solid band; no other form leaves any. */
	@Test
	void onlyABannerHasItsHeadingCutOutOfTheInk() {
		for (StampPlace place : StampPlace.of(Format.FEED, 9)) {
			assertThat(StampComposer.composed(STAMPS.get(1), place).cut()).hasSize(place.form() == Form.BANNER ? 1 : 0);
		}
	}

	/** Heading, race and day, with three stars; the stars give their place to a third line of the race. */
	@Test
	void theStarsOfACircleGiveWayToAThirdLine() {
		assertThat(StampComposer.composed(stamp("RIM", "5K"), place(Form.CIRCLE, 9)).filled()).hasSize(6);
		assertThat(StampComposer.composed(stamp("ŠPANIJA", "Valencia marathon"), place(Form.CIRCLE, 9)).filled())
				.hasSize(7);
		assertThat(StampComposer.composed(stamp("FRANCUSKA", "Marathon des Alpes-Maritimes Nice-Cannes"),
				LARGE_CIRCLE).filled()).as("three lines, the day and the heading").hasSize(5);
	}

	/**
	 * HOW BADLY A STAMP READS, IN THE ORDER IT IS WORSE: whole and on one line is nought; three lines in a circle, a race
	 * that is cut, and a country that is cut, which is the worst of all.
	 */
	@Test
	void aCountryThatIsCutIsWorseThanARaceThatIs() {
		StampPlace circle = LARGE_CIRCLE;
		StampPlace oval = place(Form.OVAL, 9);
		StampPlace low = place(Form.DOUBLE, 9);

		assertThat(StampComposer.cost(stamp("RIM", "5K"), circle)).isZero();
		assertThat(StampComposer.cost(stamp("RIM", "5K"), oval)).isZero();
		assertThat(StampComposer.cost(stamp("FRANCUSKA", "Marathon des Alpes-Maritimes Nice-Cannes"), circle))
				.as("on three lines").isEqualTo(3);
		assertThat(StampComposer.cost(stamp("VELIKA BRITANIJA", "5K"), circle)).as("far down the sides").isEqualTo(4);
		assertThat(StampComposer.cost(stamp("RIM", "Langenzersdorfer Weihnachtsmarathon"), low))
				.as("two lines in a low frame").isEqualTo(5);
		assertThat(StampComposer.cost(stamp("RIM", "Langenzersdorfer Weihnachtsmarathon"), place(Form.OVAL, 6)))
				.as("and in a high one").isZero();
		assertThat(StampComposer.cost(stamp("RIM", "W".repeat(60)), oval)).isEqualTo(60);
		assertThat(StampComposer.cost(stamp("RIM", "W".repeat(60)), circle)).as("one word, no lines to make of it")
				.isEqualTo(60);
		assertThat(StampComposer.cost(stamp("RIM", "Trka " + "W".repeat(40) + " Rim"), circle))
				.as("three lines of which one has no room").isEqualTo(60);
		assertThat(StampComposer.cost(stamp("W".repeat(60), "5K"), oval)).isEqualTo(100);
		assertThat(StampComposer.cost(stamp("W".repeat(60), "W".repeat(60)), circle)).isEqualTo(164);
	}
}
