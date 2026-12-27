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
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Random;
import java.util.stream.IntStream;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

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

	/**
	 * THE HEADINGS THE REVIEW OF PR 1068 FOUND LYING OVER THE NAME OF THE RACE, with the towns and countries of the
	 * portal in both languages, against names of races short and long.
	 */
	private static final List<String> HEADINGS = List.of("KRAGUJEVAC", "BANJA LUKA", "PODGORICA", "LJUBLJANA",
			"ZRENJANIN", "ČORTANOVCI", "SAN MARINO", "ARGENTINA", "SWITZERLAND", "NEW ZEALAND", "CRNA GORA", "RIM",
			"ŠPANIJA", "ČEŠKA", "BOSNA I HERCEGOVINA", "UNITED ARAB EMIRATES", "NOVI SAD");

	private static final List<String> RACES = List.of("Kragujevački polumaraton", "Banjaluka night half-marathon",
			"Podgorički maraton", "Ljubljanski maraton", "Zrenjaninski noćni polumaraton", "Fruškogorski maraton",
			"Međunarodna ulična trka Bijeljina", "Marathon des Alpes-Maritimes Nice-Cannes",
			"Langenzersdorfer Weihnachtsmarathon", "San Marino Marathon", "Valencia marathon", "5K",
			"Trka oko Šumaričkog jezera - Đurđevdanska", "Ironman 70.3, St. Pölten");

	private static List<StampPlace> circles(Format format) {
		return places(format).stream().filter(one -> one.form() == Form.CIRCLE).distinct().toList();
	}

	/** Every pair of the above in every circle: nothing runs together, nothing leaves the frame, the name is whole. */
	@ParameterizedTest
	@EnumSource(Format.class)
	void theHeadingOfACircleNeverComesDownOverTheRace(Format format) {
		List<String> wrong = new ArrayList<>();

		for (StampPlace place : circles(format)) {
			for (String heading : HEADINGS) {
				for (String race : RACES) {
					Stamp stamp = stamp(heading, race);
					StampComposer.Set set = StampComposer.laid(stamp, place);
					List<StampComposer.Text> lines = set.texts().subList(0, set.texts().size() - 1);
					String written = lines.stream().map(StampComposer.Text::text)
							.reduce((one, other) -> one + (one.matches(".*\\S-") ? "" : " ") + other).orElseThrow();
					List<Shape> letters = StampComposer.composed(stamp, place).filled();
					String what = place.width() + " " + heading + " / " + race;

					if (runTogether(letters)) {
						wrong.add(what + " run together");
					}
					if (letters.stream().anyMatch(one -> !within(one, insideOf(place)))) {
						wrong.add(what + " out of the frame");
					}
					/* A name the circle of the accepted drawing cuts, with nothing running into it, stays as it
					   was; no other is cut. */
					if (!written.replace(" ", "").equals(race.replace(" ", "")) && StampComposer.cost(stamp, place) < 60) {
						wrong.add(what + " written as " + written);
					}
					if (lines.getFirst().size() < StampComposer.SMALLEST) {
						wrong.add(what + " too small");
					}
				}
			}
		}

		assertThat(wrong).isEmpty();
	}

	/**
	 * A NAME WITH A WORD NO CIRCLE HOLDS IS CUT TO THE ROOM THERE IS, under a heading that comes far down, and still
	 * nothing runs together.
	 */
	@ParameterizedTest
	@EnumSource(Format.class)
	void aNameNoCircleHoldsIsCutClearOfTheHeading(Format format) {
		for (StampPlace place : circles(format)) {
			for (String race : List.of("W".repeat(60), "Trka " + "W".repeat(40) + " Rim",
					"Trka " + "W".repeat(20) + " pa " + "W".repeat(20) + " pa " + "W".repeat(20) + " kraj")) {
				List<Shape> letters = StampComposer.composed(stamp("KRAGUJEVAC", race), place).filled();

				assertThat(runTogether(letters)).as("%s %s", place.width(), race).isFalse();
			}
		}
	}

	/**
	 * A CIRCLE IN WHICH NOTHING TOUCHES STAYS THE CIRCLE OF THE ACCEPTED DRAWING, letter for letter: only one that runs
	 * together is set again.
	 */
	@ParameterizedTest
	@EnumSource(Format.class)
	void aCircleInWhichNothingTouchesStaysAsItWasDrawn(Format format) {
		List<String> moved = new ArrayList<>();
		int clean = 0;

		for (StampPlace place : circles(format)) {
			for (String heading : HEADINGS) {
				for (String race : RACES) {
					Stamp stamp = stamp(heading, race);
					StampComposer.Set drawn = StampComposer.set(stamp, place);
					List<Shape> letters = new ArrayList<>(drawn.texts().stream().map(StampComposer.Text::drawn).toList());

					letters.add(Lettering.HEADING.drawnAlongACircle(drawn.heading().text(), drawn.heading().size(),
							drawn.heading().spacing(), -drawn.heading().y()));

					if (!runTogether(letters)) {
						clean++;

						if (!StampComposer.laid(stamp, place).equals(drawn)) {
							moved.add(place.width() + " " + heading + " / " + race);
						}
					}
				}
			}
		}

		assertThat(clean).isGreaterThan(100);
		assertThat(moved).isEmpty();
	}

	/** The tail of a letter of one line over the mark of a letter of the next, under a heading that is nowhere near. */
	@ParameterizedTest
	@EnumSource(Format.class)
	void theTwoLinesOfANameDoNotTouchOneAnother(Format format) {
		List<String> touched = new ArrayList<>();
		int twoLines = 0;

		for (StampPlace place : circles(format)) {
			for (String race : List.of("Kragujevački / Šabac", "Kragujevački Šabački", "jgyjgyjgy ŠŽĆŠŽĆŠŽ")) {
				List<Shape> letters = StampComposer.composed(stamp("RIM", race), place).filled();
				twoLines += StampComposer.laid(stamp("RIM", race), place).texts().size() > 2 ? 1 : 0;

				if (runTogether(letters)) {
					touched.add(place.width() + " " + race);
				}
			}
		}

		assertThat(twoLines).isPositive();
		assertThat(touched).isEmpty();
	}

	/**
	 * A NAME WHOSE LINES TOUCH AND HAVE NO ROOM TO GO APART, at any size, distance or height, STAYS AS IT WAS SET:
	 * every letter where the drawing has it. No name of the portal is like this one; it was found by drawing names at
	 * random.
	 */
	@Test
	void aCircleWithNoRoomToPartItsLinesStaysAsItWasSet() {
		StampPlace place = circles(Format.FEED).stream().filter(one -> one.width() == 222).findFirst().orElseThrow();
		Stamp stamp = stamp("KRAGUJEVAC", "W y\u017d((yqq qJ\u017dWgJ yg (j(/qW");
		StampComposer.Set laid = StampComposer.laid(stamp, place);

		assertThat(runTogether(laid.texts().stream().map(StampComposer.Text::drawn).toList()))
				.as("the lines still touch, so there was no room").isTrue();
		assertThat(laid).isEqualTo(StampComposer.set(stamp, place));
	}

	/** A name of thousands of letters is cut before it is set, and reads the same as one just too long. */
	@Test
	void aNameOfThousandsOfLettersCostsNoMoreThanOneThatJustFails() {
		String long1 = "Trka ".repeat(200);
		String long2 = "Trka ".repeat(300);

		for (StampPlace place : StampPlace.of(Format.FEED, 9)) {
			assertThat(StampComposer.laid(stamp("RIM", long2), place))
					.isEqualTo(StampComposer.laid(stamp("RIM", long1), place));
		}
		assertThat(StampComposer.cost(stamp("RIM", long2), LARGE_CIRCLE))
				.isEqualTo(StampComposer.cost(stamp("RIM", long1), LARGE_CIRCLE));
		assertTimeoutPreemptively(Duration.ofSeconds(5), () -> {
			for (StampPlace place : StampPlace.of(Format.FEED, 9)) {
				StampComposer.cost(stamp("RIM", "Trka ".repeat(400_000)), place);
				StampComposer.composed(stamp("RIM", "Trka ".repeat(400_000)), place);
			}
		});
	}

	/**
	 * Pages as members have them, one to nine stamps in the places the portal gives them: no circle has letters that
	 * run together. The same pages every time.
	 */
	@ParameterizedTest
	@EnumSource(Format.class)
	void noCircleOfAThousandPagesHasLettersThatRunTogether(Format format) {
		Random draw = new Random(1068);
		List<String> wrong = new ArrayList<>();

		for (int page = 0; page < 1100; page++) {
			List<Stamp> stamps = IntStream.range(0, 1 + draw.nextInt(9))
					.mapToObj(one -> stamp(HEADINGS.get(draw.nextInt(HEADINGS.size())),
							RACES.get(draw.nextInt(RACES.size()))))
					.toList();

			WhereEachStampGoes.of(stamps, format).forEach((place, stamp) -> {
				if (place.form() == Form.CIRCLE && runTogether(StampComposer.composed(stamp, place).filled())) {
					wrong.add(place.width() + " " + stamp.heading() + " / " + stamp.race());
				}
			});
		}

		assertThat(wrong).isEmpty();
	}

	/**
	 * LINES PARTED STAY IN THE ROOM THERE IS: lower or higher lines that no longer touch one another are not taken where
	 * they would come down on the heading, on a star or over the inner line. The names were drawn at random.
	 */
	@Test
	void linesPartedStayClearOfTheHeadingAndInsideTheFrame() {
		List<StampPlace> circles = Arrays.stream(Format.values()).flatMap(format -> circles(format).stream())
				.filter(one -> one.width() == 220 || one.width() == 222).distinct().toList();
		List<String> wrong = new ArrayList<>();

		for (String race : List.of("Joqap\u0110\u015eq| /g} JgQJ)\u010c( |/ }\u017d j\u0122\u00c7-Q)q",
				"\u0106/-\u010c{p\u0122\u0110\u0218 (p\u0106y |M\u0136-pQ \u017d\u015ea\u017d\u010c/ y-a{]j",
				"\u0122\u00c7[\u021a-]\u017d |M}\u021a\u0106Q }gjoj\u0122 \u010cq/\u017do\u010cp/](p]J",
				"\u0160a qM {/\u010c-g\u015e{)j \u021a}J\u0106\u0218{j| /\u017d\u0136j",
				"|\u010c\u00c7g\u00c7\u010c|\u00c7\u010c }op][WWq\u0160 \u0218\u0106\u0106(|go\u017d\u0136\u015e( {|")) {
			for (StampPlace place : circles) {
				StampComposer.Set set = StampComposer.laid(stamp("RIM", race), place);
				Shape heading = Lettering.HEADING.drawnAlongACircle(set.heading().text(), set.heading().size(),
						set.heading().spacing(), -set.heading().y());
				double inner = place.width() / 2 - 13 * place.scale();

				for (StampComposer.Text text : set.texts()) {
					Rectangle2D letters = text.drawn().getBounds2D();
					/* A pixel round the letters of a line, and the four corners they reach. */
					boolean onTheHeading = heading.intersects(letters.getX() - 1, letters.getY() - 1,
							letters.getWidth() + 2, letters.getHeight() + 2);
					boolean outside = Stream.of(letters.getMinX(), letters.getMaxX())
							.anyMatch(x -> Math.hypot(x, letters.getMinY()) > inner || Math.hypot(x, letters.getMaxY()) > inner);

					if (onTheHeading || outside) {
						wrong.add(place.width() + " " + race + " / " + text.text() + (outside ? " outside" : " on the heading"));
					}
				}
			}
		}

		assertThat(wrong).isEmpty();
	}

	private static boolean runTogether(List<Shape> letters) {
		for (int one = 0; one < letters.size(); one++) {
			for (int other = one + 1; other < letters.size(); other++) {
				if (letters.get(one).getBounds2D().intersects(letters.get(other).getBounds2D())) {
					Area both = new Area(letters.get(one));
					both.intersect(new Area(letters.get(other)));

					if (!both.isEmpty()) {
						return true;
					}
				}
			}
		}

		return false;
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
