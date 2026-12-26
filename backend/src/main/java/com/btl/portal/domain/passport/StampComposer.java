package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.Lettering.Anchor;
import com.btl.portal.domain.passport.Lettering.Lines;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.StampPlace.Form;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Shape;
import java.awt.geom.Area;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.geom.PathIterator;
import java.awt.geom.Rectangle2D;
import java.awt.geom.RoundRectangle2D;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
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
 *
 * <p><b>The heading of a circle comes down its sides, over where the race stands.</b> A circle is first set by the
 * widths of the accepted drawing; where the letters of that really touch those of the heading, the race is set again in
 * the room the drawn heading leaves at the height of each line ({@link #clearOfItsHeading}).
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
	record Text(Lettering letters, String text, double size, double spacing, double y) {

		Shape drawn() {
			return letters.drawn(text, size, spacing, 0, y, Anchor.MIDDLE);
		}
	}

	/** What a stamp of any form is made of, and how badly it reads. */
	record Set(Text heading, List<Text> texts, double band, double cost) {
	}

	private StampComposer() {
	}

	/** How badly this stamp reads in this place: nought when everything is whole and on one line. */
	static double cost(Stamp stamp, StampPlace place) {
		return set(bounded(stamp), place).cost();
	}

	/** Longer than three lines of the smallest letters of any frame hold, several times over. */
	private static final int THE_MOST_OF_A_NAME_SET = 400;

	/** The stamp with a name no longer than that, so that one of thousands of letters takes no seconds to set. */
	private static Stamp bounded(Stamp stamp) {
		String race = stamp.race();

		if (race.length() <= THE_MOST_OF_A_NAME_SET) {
			return stamp;
		}

		int end = race.offsetByCodePoints(0, Math.min(THE_MOST_OF_A_NAME_SET, race.codePointCount(0, race.length())));

		return new Stamp(stamp.heading(), race.substring(0, end), stamp.day(), stamp.kind());
	}

	static StampedInk composed(Stamp stamp, StampPlace place) {
		Set set = laid(stamp, place);
		List<Shape> filled = new ArrayList<>(set.texts().stream().map(Text::drawn).toList());
		List<Shape> cut = new ArrayList<>();
		Text heading = set.heading();

		switch (place.form()) {
			case CIRCLE -> {
				filled.add(alongTheCircle(heading));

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

	/** What is written on this stamp in this place, and at what sizes. */
	static Set laid(Stamp whole, StampPlace place) {
		Stamp stamp = bounded(whole);

		return place.form() == Form.CIRCLE
				? withItsLinesApart(stamp, place, clearOfItsHeading(stamp, place, set(stamp, place)))
				: set(stamp, place);
	}

	/** The words as the accepted drawing sets them, before anything that runs together is set again. */
	static Set set(Stamp stamp, StampPlace place) {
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

		double size = (race.texts().size() > 2 ? 34 : 40) * k;

		while (size > SMALLEST && HEADING.width(stamp.heading(), size, 2 * k) > alongTheTop(place, size)) {
			size -= 0.5;
		}

		Text heading = curved(stamp, place, size);
		cost += (heading.text().equals(stamp.heading()) ? 0 : 100) + (race.cut() ? 60 : 0);

		return new Set(heading, ofACircle(stamp, place, race, 0), 0, cost);
	}

	/** The heading at a size, on its circle. */
	private static Text curved(Stamp stamp, StampPlace place, double size) {
		double k = place.scale();

		return new Text(HEADING, HEADING.cut(stamp.heading(), size, alongTheTop(place, size), 2 * k), size, 2 * k,
				-(place.width() / 2 - 19 * k - size * 0.7));
	}

	/** The same heading with nothing between its letters but what the letters themselves leave. */
	private static Text closed(Text heading) {
		return new Text(heading.letters(), heading.text(), heading.size(), 0, heading.y());
	}

	private static Shape alongTheCircle(Text heading) {
		return HEADING.drawnAlongACircle(heading.text(), heading.size(), heading.spacing(), -heading.y());
	}

	/** How far one line of a race stands under the other in the drawing, in the size of its letters. */
	private static final double LEADING = 1.02;

	/** The race and the day under a heading, the whole of them {@code down} from where the drawing has them. */
	private static List<Text> ofACircle(Stamp stamp, StampPlace place, Lines race, double down) {
		return ofACircle(stamp, place, race, down, LEADING);
	}

	/** The same with another distance between the lines of the race, which stay about where they stood. */
	private static List<Text> ofACircle(Stamp stamp, StampPlace place, Lines race, double down, double leading) {
		double k = place.scale();
		double line = race.size() * leading;
		int lines = race.texts().size();
		double first = down + race.size() * (lines > 2 ? -0.42 : lines > 1 ? -0.12 : 0.22)
				- (lines - 1) * race.size() * (leading - LEADING) / 2;
		double day = Math.max(SMALLEST, 30 * k);
		List<Text> texts = new ArrayList<>(under(race, first, line));

		texts.add(new Text(VALUE, stamp.day(), day, DAY_SPACED,
				first + (lines - 1) * line + day * 1.1 + (lines > 1 ? 0 : 4 * k)));
		return texts;
	}

	/**
	 * Between the letters of a circle that is set again and its heading: first clear of it, and only for a name that
	 * has no room so, as near as may be. They stay inside the inner line either way.
	 */
	private static final int[] APART = {3, 1};

	/** The distances tried between the lines where those of the drawing let two letters touch. */
	private static final double[] FURTHER_APART = {1.06, 1.1, 1.14, 1.18, 1.22, 1.26, 1.3};

	/**
	 * A CIRCLE WHOSE LINES TOUCH, the tail of a letter the mark over one under it, with its lines further apart: at the
	 * size it has if there is room, else in smaller letters. Any other circle stays as it is, and so does one with no
	 * room anywhere.
	 */
	private static Set withItsLinesApart(Stamp stamp, StampPlace place, Set set) {
		if (!touching(set.texts())) {
			return set;
		}

		List<String> lines = set.texts().subList(0, set.texts().size() - 1).stream().map(Text::text).toList();
		Shape heading = alongTheCircle(set.heading());

		for (int apart : APART) {
			Room room = new Room(place, heading, apart);

			for (double size = set.texts().getFirst().size(); size >= SMALLEST; size -= 0.5) {
				for (double leading : FURTHER_APART) {
					for (double down : DOWN_THEN_UP) {
						List<Text> texts = ofACircle(stamp, place, new Lines(lines, size), down, leading);

						if (room.holds(texts) && !touching(texts)) {
							return new Set(set.heading(), texts, set.band(), set.cost());
						}
					}
				}
			}
		}

		return set;
	}

	/** Whether any letter of one text lies over a letter of another. */
	private static boolean touching(List<Text> texts) {
		List<Shape> drawn = texts.stream().map(Text::drawn).toList();

		for (int one = 0; one < drawn.size(); one++) {
			for (int other = one + 1; other < drawn.size(); other++) {
				if (overlap(drawn.get(one), drawn.get(other))) {
					return true;
				}
			}
		}

		return false;
	}

	private static boolean overlap(Shape one, Shape other) {
		if (!one.getBounds2D().intersects(other.getBounds2D())) {
			return false;
		}

		Area both = new Area(one);
		both.intersect(new Area(other));
		return !both.isEmpty();
	}

	/**
	 * THE CIRCLE AS IT WAS SET, or, where letters of it run into one another, set again. The heading keeps its size for
	 * as long as the race can give way: a smaller letter first, a third line, and lower in the circle. Only then is the
	 * heading made smaller, and only for a race no circle of that size holds whole is a line cut.
	 */
	private static Set clearOfItsHeading(Stamp stamp, StampPlace place, Set set) {
		if (!overTheRace(alongTheCircle(set.heading()), set.texts())) {
			return set;
		}

		/* A word ends at its space, and one of two joined by a hyphen at the hyphen; a dash that stands alone stays with
		   the word before it, so that no line begins with one. */
		List<String> words = Arrays.asList(stamp.race().split("(?<= )(?![-–] )|(?<=-)(?! )"));
		double most = set.texts().getFirst().size();
		List<String> held = thatThreeLinesCouldHold(words, 3 * place.width());

		if (held.size() < words.size()) {
			return cutToTheRoom(stamp, place, set, held, curved(stamp, place, SMALLEST));
		}

		Ways ways = new Ways(words);

		for (int apart : APART) {
			for (double size = set.heading().size(); size >= SMALLEST; size -= 0.5) {
				Text heading = curved(stamp, place, size);
				List<Text> texts = fitted(stamp, place, heading, ways, most, apart);

				if (texts != null) {
					return new Set(heading, texts, 0, set.cost());
				}
			}
		}

		/* The last give of the heading before a letter of the race is lost: its own letters stand closer. */
		Text close = closed(curved(stamp, place, SMALLEST));
		List<Text> texts = fitted(stamp, place, close, ways, SMALLEST, APART[APART.length - 1]);

		return texts == null ? cutToTheRoom(stamp, place, set, words, close) : new Set(close, texts, 0, set.cost());
	}

	/**
	 * The words of a name as far as three lines of the smallest letter could ever hold them, and one more where there
	 * are more: a name of any length costs no more to set than one that just fails.
	 */
	private static List<String> thatThreeLinesCouldHold(List<String> words, double wide) {
		int count = 1;

		while (count < words.size() && PLAIN.width(joined(words.subList(0, count)), SMALLEST, 0) <= wide) {
			count++;
		}

		return words.subList(0, count);
	}

	/** Where the block of the race and the day is tried: where the drawing has it, then lower, then higher. */
	private static final double[] DOWN_THEN_UP =
			DoubleStream.concat(DoubleStream.iterate(0, down -> down <= 60, down -> down + 4),
					DoubleStream.iterate(-4, up -> up >= -16, up -> up - 4)).toArray();

	/** The race whole under this heading, in the largest letters and the fewest lines, or null where it has no room. */
	private static List<Text> fitted(Stamp stamp, StampPlace place, Text heading, Ways ways, double most, int apart) {
		Shape drawn = alongTheCircle(heading);
		Room room = new Room(place, drawn, apart);

		for (double size = most; size >= SMALLEST; size -= 0.5) {
			for (int way = 0; way < ways.widest.length; way++) {
				if (ways.widest[way] * size > room.across()) {
					continue;
				}

				Lines race = new Lines(ways.lines.get(way), size);

				for (double down : DOWN_THEN_UP) {
					List<Text> texts = ofACircle(stamp, place, race, down);

					if (room.holds(texts)) {
						return texts;
					}
				}
			}
		}

		return null;
	}

	/** Every way of breaking a name, and how wide the widest line of each is at size one. */
	private static final class Ways {

		private final List<List<String>> lines;
		/* So that a way no circle holds is passed over at once. */
		private final double[] widest;

		Ways(List<String> words) {
			lines = breaks(words);
			widest = lines.stream().mapToDouble(one -> PLAIN.widest(new Lines(one, 1))).toArray();
		}
	}

	/** The words on one line, on two and on three, every way of it. */
	private static List<List<String>> breaks(List<String> words) {
		int count = words.size();
		List<List<String>> ways = new ArrayList<>();

		ways.add(List.of(joined(words)));

		for (int first = 1; first < count; first++) {
			ways.add(List.of(joined(words.subList(0, first)), joined(words.subList(first, count))));
		}

		for (int first = 1; first < count; first++) {
			for (int second = first + 1; second < count; second++) {
				ways.add(List.of(joined(words.subList(0, first)), joined(words.subList(first, second)),
						joined(words.subList(second, count))));
			}
		}

		return ways;
	}

	/** A word that ends in a hyphen takes the next one without a space. */
	private static String joined(List<String> words) {
		return String.join("", words).strip();
	}

	/**
	 * A name no circle of this size holds whole: at the smallest size, the words filled into as many as three lines at
	 * every height, each as wide as the room there, and the height that keeps the most of it. What does not fit a line
	 * is cut.
	 */
	private static Set cutToTheRoom(Stamp stamp, StampPlace place, Set set, List<String> words, Text heading) {
		Room room = new Room(place, alongTheCircle(heading), APART[APART.length - 1]);
		int count = Math.min(3, words.size());
		List<Text> best = null;
		int kept = -1;

		for (double down : DOWN_THEN_UP) {
			/* Letters that stand as high and hang as low as any, to ask the room of each line by. */
			List<Text> probe = ofACircle(stamp, place, new Lines(Collections.nCopies(count, "Ćj"), SMALLEST), down);
			List<String> lines = new ArrayList<>();
			int next = 0;

			for (int line = 0; line < count; line++) {
				double wide = 2 * room.halfAt(probe.get(line));
				int last = words.size() - (count - 1 - line);
				int end = line == count - 1 ? last : next + 1;

				while (end < last && PLAIN.width(joined(words.subList(next, end + 1)), SMALLEST, 0) <= wide) {
					end++;
				}

				lines.add(PLAIN.cut(joined(words.subList(next, end)), SMALLEST, wide, 0));
				next = end;
			}

			List<Text> texts = ofACircle(stamp, place, new Lines(lines, SMALLEST), down);
			int letters = lines.stream().mapToInt(one -> one.replace("…", "").length()).sum();

			if (letters > kept && room.holds(texts)) {
				best = texts;
				kept = letters;
			}
		}

		return new Set(heading, best, 0, set.cost());
	}

	/** Whether any letter of the heading lies over a letter of the race or of the day. */
	private static boolean overTheRace(Shape heading, List<Text> texts) {
		return texts.stream().map(Text::drawn).anyMatch(one -> overlap(heading, one));
	}

	/**
	 * THE ROOM A CIRCLE HAS AT EACH HEIGHT: from its middle to the inner line or to the nearest letter of the drawn
	 * heading, whichever is nearer, and the three stars at its foot.
	 */
	private static final class Room {

		private final double inner;
		private final double[] half;
		private final List<Shape> stars;
		/** The letters of each text at size one, which every other size and place is made of. */
		private final Map<String, Rectangle2D> letters = new HashMap<>();

		private final int apart;

		Room(StampPlace place, Shape heading, int apart) {
			inner = place.width() / 2 - 13 * place.scale();
			this.apart = apart;
			/* A row for every height a letter could stand at, and none left in the ones outside the circle. */
			half = new double[(int) place.width() * 2];
			stars = stars(place);

			for (int row = 0; row < half.length; row++) {
				double far = Math.max(Math.abs(row - half.length / 2.0), Math.abs(row + 1 - half.length / 2.0));
				half[row] = Math.sqrt(Math.max(0, inner * inner - far * far));
			}

			double[] point = new double[6];
			double x = 0;
			double y = 0;
			double fromX = 0;
			double fromY = 0;

			for (PathIterator at = heading.getPathIterator(null, 0.5); !at.isDone(); at.next()) {
				int kind = at.currentSegment(point);
				double toX = kind == PathIterator.SEG_CLOSE ? fromX : point[0];
				double toY = kind == PathIterator.SEG_CLOSE ? fromY : point[1];

				if (kind == PathIterator.SEG_MOVETO) {
					fromX = toX;
					fromY = toY;
				} else {
					taken(x, y, toX, toY);
				}

				x = toX;
				y = toY;
			}
		}

		/** A piece of the outline of the heading takes its place from every row it passes. */
		private void taken(double x, double y, double toX, double toY) {
			int steps = (int) Math.max(1, Math.hypot(toX - x, toY - y));

			for (int step = 0; step <= steps; step++) {
				double across = Math.abs(x + (toX - x) * step / steps) - apart;
				int row = (int) Math.floor(y + (toY - y) * step / steps + half.length / 2.0);

				for (int near = row - apart; near <= row + apart; near++) {
					half[near] = Math.min(half[near], Math.max(0, across));
				}
			}
		}

		/** The widest any line could be. */
		double across() {
			return 2 * inner;
		}

		/** Where the letters of a text stand, with its spacing left as it was measured at the first size asked. */
		private Rectangle2D boundsOf(Text text) {
			Rectangle2D one = letters.computeIfAbsent(text.text(), asked -> new Text(text.letters(), asked, 100,
					text.spacing() * 100 / text.size(), 0).drawn().getBounds2D());
			double scale = text.size() / 100;

			return new Rectangle2D.Double(one.getX() * scale, one.getY() * scale + text.y(), one.getWidth() * scale,
					one.getHeight() * scale);
		}

		/** How far from the middle a line may reach over the whole of its height. */
		double halfAt(Text text) {
			Rectangle2D letters = boundsOf(text);
			int from = (int) Math.floor(letters.getMinY() + half.length / 2.0);
			int to = (int) Math.ceil(letters.getMaxY() + half.length / 2.0);

			return Arrays.stream(half, from, to).min().orElse(0);
		}

		boolean holds(List<Text> texts) {
			return texts.stream().allMatch(one -> {
				Rectangle2D letters = boundsOf(one);

				return Math.max(-letters.getMinX(), letters.getMaxX()) <= halfAt(one)
						&& (texts.size() > 3 || stars.stream().noneMatch(star -> star.intersects(letters)));
			});
		}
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
