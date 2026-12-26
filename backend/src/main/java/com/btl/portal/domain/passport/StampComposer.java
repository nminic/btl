package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.Lettering.Anchor;
import com.btl.portal.domain.passport.Lettering.Lines;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.StampPlace.Form;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Shape;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.geom.Rectangle2D;
import java.awt.geom.RoundRectangle2D;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.DoubleStream;

import static com.btl.portal.domain.passport.Lettering.HEADING;
import static com.btl.portal.domain.passport.Lettering.PLAIN;
import static com.btl.portal.domain.passport.Lettering.VALUE;

/**
 * HOW THE WORDS OF ONE STAMP ARE SET IN ITS FRAME, coordinate for coordinate as the accepted drawing sets them.
 *
 * <p>Nothing in a stamp is smaller than {@value #SMALLEST} pixels, which is what a telephone still shows, so a text
 * too long for its frame is first made smaller, then broken into two lines (three in a circle), and only then cut.
 * {@link #cost} says how badly one stamp reads in one place, and that is what the places are given out by.
 */
final class StampComposer {

	static final double SMALLEST = 28;

	/** The ink says the kind of race: the colours of the drawing, dark enough to read on the page. */
	static final Map<String, Color> INKS = Map.of(
			"short", new Color(0x1a55ad),
			"half", new Color(0x136b3e),
			"long", new Color(0x7a5b00),
			"marathon", new Color(0xa34708),
			"ultra", new Color(0xb32823),
			"unscored", new Color(0x4a5870));

	private static final double HEADING_SPACED = 1.5;
	private static final double DAY_SPACED = 0.5;

	/** One text on its baseline. */
	private record Text(Lettering letters, String text, double size, double spacing, double y) {

		Shape drawn() {
			return letters.drawn(text, size, spacing, 0, y, Anchor.MIDDLE);
		}
	}

	/** What a stamp of any form is made of, and how badly it reads. */
	private record Set(Text heading, List<Text> texts, double band, double cost) {
	}

	private StampComposer() {
	}

	/** How badly this stamp reads in this place: nought when everything is whole and on one line. */
	static double cost(Stamp stamp, StampPlace place) {
		return set(stamp, place).cost();
	}

	static StampedInk composed(Stamp stamp, StampPlace place) {
		Set set = set(stamp, place);
		List<Shape> filled = new ArrayList<>(set.texts().stream().map(Text::drawn).toList());
		List<Shape> cut = new ArrayList<>();
		Text heading = set.heading();

		switch (place.form()) {
			case CIRCLE -> {
				filled.add(HEADING.drawnAlongACircle(heading.text(), heading.size(), heading.spacing(), -heading.y()));

				if (set.texts().size() < 4) {
					filled.addAll(stars(place));
				}
			}
			case BANNER -> {
				filled.addAll(band(place, set.band()));
				cut.add(heading.drawn());
			}
			default -> filled.add(heading.drawn());
		}

		return new StampedInk(frame(place), filled, cut, INKS.get(stamp.kind()));
	}

	private static Set set(Stamp stamp, StampPlace place) {
		return switch (place.form()) {
			case CIRCLE -> circle(stamp, place);
			case BANNER -> straight(stamp, place, 0.84, 0.88);
			case OVAL -> straight(stamp, place, 0.72 * 0.86, 0.8);
			case OCTAGON -> straight(stamp, place, 0.86, 0.88);
			case DOUBLE -> straight(stamp, place, 0.84, 0.85);
			case ROUNDED -> straight(stamp, place, 0.84, 0.83);
		};
	}

	private static Set circle(Stamp stamp, StampPlace place) {
		double k = place.scale();
		double radius = place.width() / 2;
		/* A heading that goes far down the sides of the circle, where wide or many lines would run into it. */
		boolean far = HEADING.width(stamp.heading(), 34 * k, 2 * k) > radius * 1.9;
		Lines race = PLAIN.wrapped(stamp.race(), (place.width() > 400 ? 40 : 34) * k, SMALLEST, radius * 1.24,
				radius * (far ? 1.15 : 1.36));
		double cost = far ? 4 : 0;

		if (race.cut() && !far) {
			List<String> three = PLAIN.filled(Arrays.asList(stamp.race().split(" ")), SMALLEST, radius * 1.5);
			Lines asThree = new Lines(three, SMALLEST);

			if (three.size() == 3 && PLAIN.widest(asThree) <= radius * 1.5) {
				race = asThree;
				cost += 3;
			}
		}

		double heading = (race.texts().size() > 2 ? 34 : 40) * k;

		while (heading > SMALLEST && HEADING.width(stamp.heading(), heading, 2 * k) > alongTheTop(place, heading)) {
			heading -= 0.5;
		}

		String shown = HEADING.cut(stamp.heading(), heading, alongTheTop(place, heading), 2 * k);
		double line = race.size() * 1.02;
		int lines = race.texts().size();
		double first = race.size() * (lines > 2 ? -0.42 : lines > 1 ? -0.12 : 0.22);
		double day = Math.max(SMALLEST, 30 * k);
		List<Text> texts = new ArrayList<>(under(race, first, line));

		texts.add(new Text(VALUE, stamp.day(), day, DAY_SPACED,
				first + (lines - 1) * line + day * 1.1 + (lines > 1 ? 0 : 4 * k)));
		cost += (shown.equals(stamp.heading()) ? 0 : 100) + (race.cut() ? 60 : 0);

		return new Set(new Text(HEADING, shown, heading, 2 * k, -(radius - 19 * k - heading * 0.7)), texts, 0, cost);
	}

	/** How much of the circle its heading may take. */
	private static double alongTheTop(StampPlace place, double size) {
		return (place.width() / 2 - 16 * place.scale() - size * 0.74) * 2.75;
	}

	private static List<Text> under(Lines race, double first, double line) {
		List<Text> texts = new ArrayList<>();

		for (int at = 0; at < race.texts().size(); at++) {
			texts.add(new Text(PLAIN, race.texts().get(at), race.size(), 0, first + at * line));
		}

		return texts;
	}

	/** @param forTheHeading how much of the width the heading may take, and {@code forTheRace} the race */
	private static Set straight(Stamp stamp, StampPlace place, double forTheHeading,
			double forTheRace) {
		double k = place.scale();
		double high = place.height();
		double wide = place.width() * forTheHeading;
		double heading = HEADING.fit(stamp.heading(), Math.min(50 * k, high * 0.3), SMALLEST, wide, HEADING_SPACED);
		String shown = HEADING.cut(stamp.heading(), heading, wide, HEADING_SPACED);
		Lines race = PLAIN.wrapped(stamp.race(), Math.min(37 * k, high * 0.235), SMALLEST,
				place.width() * forTheRace, place.width() * forTheRace);
		double day = Math.max(SMALLEST, Math.min(32 * k, high * 0.2));
		int lines = race.texts().size();
		double name = race.size();
		boolean oval = place.form() == Form.OVAL;
		double cost = (shown.equals(stamp.heading()) ? 0 : 100) + (race.cut() ? 60 : 0)
				+ (lines > 1 && high < (oval ? 200 : 170) * Math.max(1, k * 0.9) ? 5 : 0);

		if (lines > 1) {
			heading = Math.min(heading, high * 0.24);
		}

		if (place.form() == Form.BANNER) {
			double band = heading * 0.72 + 26 * k;
			double left = high - band - 8;

			while (name > SMALLEST && inABanner(name, lines, day) > left - 22) {
				name -= 0.5;
			}

			/* In the middle of the band by its capitals, and lower where one has a mark that would reach the frame. */
			double top = HEADING.drawn(shown, heading, HEADING_SPACED, 0, 0, Anchor.MIDDLE).getBounds2D().getMinY();
			double first = -high / 2 + band + (left - inABanner(name, lines, day)) / 2 + name * 0.72 + 2 * k;

			return new Set(new Text(HEADING, shown, heading, HEADING_SPACED,
					-high / 2 + Math.max(band / 2 + heading * 0.37, 8 - top)),
					withTheDay(stamp, race, name, first, day * 1.06, day), band, cost);
		}

		while (heading * 0.72 + lines * name * 1.02 + day * 1.04 > high - (oval ? 52 : 38) * k
				&& (heading > SMALLEST || name > SMALLEST)) {
			if (heading > SMALLEST) {
				heading = Math.max(SMALLEST, heading - 0.5);
			} else {
				name = Math.max(SMALLEST, name - 0.5);
			}
		}

		double line = name * 1.02;
		double highest = -(heading * 0.72 + lines * line + day * 1.04) / 2 + heading * 0.72;

		return new Set(new Text(HEADING, shown, heading, HEADING_SPACED, highest),
				withTheDay(stamp, race, name, highest + line * 1.02, day * 1.04, day), 0, cost);
	}

	private static double inABanner(double name, int lines, double day) {
		return name * 0.72 + (lines - 1) * name * 1.02 + day * 1.06;
	}

	private static List<Text> withTheDay(Stamp stamp, Lines race, double name, double first, double under,
			double day) {
		List<Text> texts = under(new Lines(race.texts(), name), first, name * 1.02);

		texts.add(new Text(VALUE, stamp.day(), day, DAY_SPACED, texts.getLast().y() + under));
		return texts;
	}

	private static List<Shape> frame(StampPlace place) {
		double w = place.width();
		double h = place.height();
		double k = place.scale();

		return switch (place.form()) {
			case CIRCLE -> List.of(stroked(oval(w, h, 3 * k), 5.5 * k), stroked(oval(w, h, 12 * k), 2 * k));
			case OVAL -> List.of(stroked(oval(w, h, 3), 5), stroked(oval(w, h, 12), 2));
			case OCTAGON -> List.of(stroked(octagon(w, h, 3, 26), 5), stroked(octagon(w, h, 12, 22), 2));
			case DOUBLE -> List.of(stroked(box(w, h, 3, 5), 6), stroked(box(w, h, 12, 1), 2));
			case ROUNDED -> List.of(stroked(box(w, h, 3, 34), 3), stroked(box(w, h, 11, 26), 5));
			case BANNER -> List.of(stroked(box(w, h, 3, 10), 5));
		};
	}

	private static Shape stroked(Shape line, double wide) {
		return new BasicStroke((float) wide).createStrokedShape(line);
	}

	private static Shape oval(double w, double h, double inside) {
		return new Ellipse2D.Double(inside - w / 2, inside - h / 2, w - 2 * inside, h - 2 * inside);
	}

	private static Shape box(double w, double h, double inside, double round) {
		return new RoundRectangle2D.Double(inside - w / 2, inside - h / 2, w - 2 * inside, h - 2 * inside, 2 * round,
				2 * round);
	}

	private static Shape octagon(double w, double h, double inside, double corner) {
		double x = w / 2 - inside;
		double y = h / 2 - inside;

		return closed(-x + corner, -y, x - corner, -y, x, -y + corner, x, y - corner, x - corner, y, -x + corner, y,
				-x, y - corner, -x, -y + corner);
	}

	/** The solid band at the head of a banner: round at its upper corners and square at the lower. */
	private static List<Shape> band(StampPlace place, double high) {
		double left = -place.width() / 2 + 4;
		double top = -place.height() / 2 + 4;
		double wide = place.width() - 8;

		return List.of(new RoundRectangle2D.Double(left, top, wide, high - 4, 20, 20),
				new Rectangle2D.Double(left, top + 10, wide, high - 14));
	}

	/** Three at the foot of a circle, the middle one larger. */
	private static List<Shape> stars(StampPlace place) {
		double k = place.scale();
		double from = place.width() / 2 - 28 * k;

		return DoubleStream.of(-22, 0, 22).mapToObj(turned -> {
			double angle = Math.toRadians(90 + turned);
			return star(from * Math.cos(angle), from * Math.sin(angle), (turned == 0 ? 8 : 6) * k);
		}).toList();
	}

	private static Shape star(double x, double y, double radius) {
		double[] points = new double[20];

		for (int at = 0; at < 10; at++) {
			double angle = -Math.PI / 2 + at * Math.PI / 5;
			double from = at % 2 == 0 ? radius : radius * 0.42;
			points[2 * at] = x + from * Math.cos(angle);
			points[2 * at + 1] = y + from * Math.sin(angle);
		}

		return closed(points);
	}

	private static Shape closed(double... points) {
		Path2D path = new Path2D.Double();
		path.moveTo(points[0], points[1]);

		for (int at = 2; at < points.length; at += 2) {
			path.lineTo(points[at], points[at + 1]);
		}

		path.closePath();
		return path;
	}
}
