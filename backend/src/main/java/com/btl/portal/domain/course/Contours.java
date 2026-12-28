package com.btl.portal.domain.course;

import java.awt.geom.Path2D;
import java.util.Arrays;

/**
 * THE LINES OF ONE HEIGHT OVER A FIELD, by the method of marching squares: where the ground crosses the height on the side
 * of a square of the grid there is a point, and the points of one square are joined.
 *
 * <p>A side belongs to two squares and each joins it once, so from every point there are at most two ways to go, and a line
 * is followed by going.
 */
final class Contours {

	/** A line shorter than this many sides is a bump and not the shape of the ground. */
	private static final int SHORTEST = 15;

	/** Of a square: its upper side, its right, its lower and its left. */
	private static final int UP = 0;

	private static final int RIGHT = 1;

	private static final int DOWN = 2;

	private static final int LEFT = 3;

	/** Which sides are joined, by which corners are over the height: upper left 8, upper right 4, lower right 2, lower left 1. */
	private static final int[][] JOINED = {{}, {LEFT, DOWN}, {DOWN, RIGHT}, {LEFT, RIGHT}, {UP, RIGHT},
			{LEFT, UP, DOWN, RIGHT}, {UP, DOWN}, {LEFT, UP}, {LEFT, UP}, {UP, DOWN}, {UP, RIGHT, LEFT, DOWN}, {UP, RIGHT},
			{LEFT, RIGHT}, {DOWN, RIGHT}, {LEFT, DOWN}, {}};

	private static final int NOWHERE = -1;

	private final Field ground;

	private final double level;

	/** By a side, numbered twice its corner and one more where it goes down: the two sides the line goes on to. */
	private final int[] oneWay;

	private final int[] theOther;

	private Contours(Field ground, double level) {
		this.ground = ground;
		this.level = level;
		this.oneWay = new int[2 * ground.width * ground.height];
		this.theOther = new int[oneWay.length];
		Arrays.fill(oneWay, NOWHERE);
		Arrays.fill(theOther, NOWHERE);
	}

	/**
	 * The lines at this height, as one path.
	 *
	 * @param step  how far apart two places of the field are in what is drawn
	 * @param first where the first of them is
	 */
	static Path2D at(Field ground, double level, double step, double first) {
		Contours lines = new Contours(ground, level);
		lines.joinEverySquare();

		return lines.followed(step, first);
	}

	private boolean isOver(int x, int y) {
		return ground.get(x, y) >= level;
	}

	private void joinEverySquare() {
		for (int y = 0; y < ground.height - 1; y++) {
			for (int x = 0; x < ground.width - 1; x++) {
				int[] sides = JOINED[(isOver(x, y) ? 8 : 0) + (isOver(x + 1, y) ? 4 : 0) + (isOver(x + 1, y + 1) ? 2 : 0)
						+ (isOver(x, y + 1) ? 1 : 0)];

				for (int at = 0; at < sides.length; at += 2) {
					int one = side(x, y, sides[at]);
					int two = side(x, y, sides[at + 1]);
					join(one, two);
					join(two, one);
				}
			}
		}
	}

	private int side(int x, int y, int which) {
		return switch (which) {
			case UP -> 2 * (y * ground.width + x);
			case DOWN -> 2 * ((y + 1) * ground.width + x);
			case LEFT -> 2 * (y * ground.width + x) + 1;
			default -> 2 * (y * ground.width + x + 1) + 1;
		};
	}

	private void join(int from, int to) {
		if (oneWay[from] == NOWHERE) {
			oneWay[from] = to;
		}
		else {
			theOther[from] = to;
		}
	}

	/** First those that begin at an edge of the field, each from its end; then what is left, which are rings. */
	private Path2D followed(double step, double first) {
		Path2D all = new Path2D.Double();

		for (boolean ring : new boolean[] {false, true}) {
			for (int side = 0; side < oneWay.length; side++) {
				if (oneWay[side] != NOWHERE && (ring || theOther[side] == NOWHERE)) {
					follow(side, ring, all, step, first);
				}
			}
		}

		return all;
	}

	private void follow(int from, boolean ring, Path2D all, double step, double first) {
		Path2D line = new Path2D.Double();
		int sides = 0;
		int at = from;

		while (at != NOWHERE) {
			double[] point = crossing(at);
			double x = first + point[0] * step;
			double y = first + point[1] * step;

			if (sides++ == 0) {
				line.moveTo(x, y);
			}
			else {
				line.lineTo(x, y);
			}

			at = goneFrom(at);
		}

		if (sides >= SHORTEST) {
			if (ring) {
				line.closePath();
			}

			all.append(line, false);
		}
	}

	/** Takes this side out of the lines and answers where the line goes on, or nowhere. */
	private int goneFrom(int side) {
		int one = oneWay[side];
		int two = theOther[side];
		oneWay[side] = NOWHERE;
		theOther[side] = NOWHERE;

		return oneWay[one] != NOWHERE ? one : two != NOWHERE && oneWay[two] != NOWHERE ? two : NOWHERE;
	}

	/** Where on the side the height is, in places of the field. */
	private double[] crossing(int side) {
		int corner = side / 2;
		int x = corner % ground.width;
		int y = corner / ground.width;
		boolean down = side % 2 == 1;
		double here = ground.get(x, y);
		double there = down ? ground.get(x, y + 1) : ground.get(x + 1, y);
		double part = (level - here) / (there - here);

		return down ? new double[] {x, y + part} : new double[] {x + part, y};
	}
}
