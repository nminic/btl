package com.btl.portal.domain.passport;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.Rectangle;
import java.awt.RenderingHints;
import java.awt.Shape;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.awt.image.DataBufferByte;
import java.awt.image.DataBufferInt;
import java.util.List;
import java.util.Random;

/**
 * A STAMP PRESSED ON THE PAGE: the frame a little uneven and faded in patches, the letters almost whole.
 *
 * <p>The accepted drawing does this with SVG filters; these are the same steps over the same numbers. Where the ink
 * lies is drawn as one grey mask for the frame and one for the letters, each is moved by a slow noise and thinned by a
 * fast one, and what comes out darkens the page the way ink does, so the pattern under it stays visible. The letters
 * are moved half as far and thinned less, because they are what is read.
 *
 * <p>The noise is counted from fixed seeds and the place on the page, so one passport is the same picture each time.
 */
final class InkOnPaper {

	/** How the ink of one mask behaves; {@code stays} is what is left of it where it is thinnest. */
	private record Press(double moved, double slow, double thinned, double from, double fast, double stays) {
	}

	private static final Press OF_A_FRAME = new Press(3.4, 0.04, 4.2, 3.15, 0.42, 0.2);
	private static final Press OF_LETTERS = new Press(1.8, 0.06, 3.4, 3.05, 0.5, 0);

	/** The large patches in which a frame is paler. */
	private static final double PATCHES = 0.012;

	private static final int ROOM = 8;

	private InkOnPaper() {
	}

	/** @param page a picture of {@code TYPE_INT_RGB} */
	static void pressed(BufferedImage page, StampedInk stamp, StampPlace place, int seed) {
		AffineTransform there = AffineTransform.getTranslateInstance(place.x(), place.y());
		there.rotate(Math.toRadians(place.angle()));

		Rectangle on = there.createTransformedShape(new Rectangle((int) (-place.width() / 2),
				(int) (-place.height() / 2), (int) place.width(), (int) place.height())).getBounds();
		on.grow(ROOM, ROOM);
		on = on.intersection(new Rectangle(page.getWidth(), page.getHeight()));

		float[] frame = thinned(mask(on, there, stamp.lines(), List.of()), on, OF_A_FRAME, seed);
		float[] letters = thinned(mask(on, there, stamp.filled(), stamp.cut()), on, OF_LETTERS, 8);
		Noise patches = new Noise(seed + 9);
		int[] paper = ((DataBufferInt) page.getRaster().getDataBuffer()).getData();

		for (int y = 0; y < on.height; y++) {
			for (int x = 0; x < on.width; x++) {
				int at = y * on.width + x;
				double line = frame[at] == 0 ? 0 : frame[at]
						* between(2.75 - 3 * patches.at((on.x + x) * PATCHES, (on.y + y) * PATCHES));
				double ink = letters[at] + line * (1 - letters[at]);

				if (ink > 0) {
					int point = (on.y + y) * page.getWidth() + on.x + x;
					paper[point] = darkened(paper[point], stamp.colour(), ink);
				}
			}
		}
	}

	private static int darkened(int paper, Color ink, double much) {
		return darkened(paper >> 16 & 0xFF, ink.getRed(), much) << 16
				| darkened(paper >> 8 & 0xFF, ink.getGreen(), much) << 8
				| darkened(paper & 0xFF, ink.getBlue(), much);
	}

	private static int darkened(int paper, int ink, double much) {
		return (int) Math.round(paper * (1 - much + much * ink / 255));
	}

	private static byte[] mask(Rectangle on, AffineTransform there, List<Shape> inked, List<Shape> cut) {
		BufferedImage mask = new BufferedImage(on.width, on.height, BufferedImage.TYPE_BYTE_GRAY);
		Graphics2D pen = mask.createGraphics();

		pen.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
		pen.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
		pen.translate(-on.x, -on.y);
		pen.transform(there);
		pen.setColor(Color.WHITE);
		inked.forEach(pen::fill);
		pen.setColor(Color.BLACK);
		cut.forEach(pen::fill);
		pen.dispose();

		return ((DataBufferByte) mask.getRaster().getDataBuffer()).getData();
	}

	/** The mask moved by the slow noise and thinned by the fast one: how much ink lies on each point, 0 to 1. */
	private static float[] thinned(byte[] mask, Rectangle on, Press press, int seed) {
		Noise slow = new Noise(seed);
		Noise fast = new Noise(seed + 5);
		float[] ink = new float[mask.length];

		for (int y = 2; y < on.height - 3; y++) {
			for (int x = 2; x < on.width - 3; x++) {
				int at = y * on.width + x;

				if (blank(mask, at, on.width)) {
					continue;
				}

				double moved = press.moved() * (slow.twice((on.x + x) * press.slow(), (on.y + y) * press.slow()) - 0.5);
				double lies = read(mask, on.width, x + moved, y + moved);

				if (lies > 0) {
					double left = between(press.from() - press.thinned()
							* fast.twice((on.x + x) * press.fast(), (on.y + y) * press.fast()));
					ink[at] = (float) (lies * (press.stays() + (1 - press.stays()) * left));
				}
			}
		}

		return ink;
	}

	/** No ink on this point or two away from it in any direction, which is as far as the noise can bring any. */
	private static boolean blank(byte[] mask, int at, int wide) {
		return (mask[at] | mask[at - 2] | mask[at + 2] | mask[at - 2 * wide] | mask[at + 2 * wide]
				| mask[at - 2 * wide - 2] | mask[at - 2 * wide + 2] | mask[at + 2 * wide - 2]
				| mask[at + 2 * wide + 2]) == 0;
	}

	private static double read(byte[] mask, int wide, double x, double y) {
		int left = (int) x;
		int top = (int) y;
		double across = x - left;
		double down = y - top;
		int at = top * wide + left;

		return ((1 - down) * ((1 - across) * (mask[at] & 0xFF) + across * (mask[at + 1] & 0xFF))
				+ down * ((1 - across) * (mask[at + wide] & 0xFF) + across * (mask[at + wide + 1] & 0xFF))) / 255;
	}

	private static double between(double value) {
		return Math.clamp(value, 0, 1);
	}

	/** Gradient noise over the plane, 0 to 1 around a half. */
	private static final class Noise {

		private final double[] across = new double[256];
		private final double[] down = new double[256];
		private final int[] order = new int[512];

		Noise(int seed) {
			Random random = new Random(seed);

			for (int at = 0; at < 256; at++) {
				double angle = random.nextDouble() * 2 * Math.PI;
				across[at] = Math.cos(angle);
				down[at] = Math.sin(angle);
				order[at] = at;
			}

			for (int at = 255; at > 0; at--) {
				int other = random.nextInt(at + 1);
				int held = order[at];
				order[at] = order[other];
				order[other] = held;
			}

			System.arraycopy(order, 0, order, 256, 256);
		}

		double at(double x, double y) {
			return (one(x, y) + 1) / 2;
		}

		/** With a second, twice as fine and half as strong. */
		double twice(double x, double y) {
			return (one(x, y) + one(2 * x, 2 * y) / 2 + 1) / 2;
		}

		private double one(double x, double y) {
			int left = (int) x;
			int top = (int) y;
			double fromLeft = x - left;
			double fromTop = y - top;
			double curve = fromLeft * fromLeft * (3 - 2 * fromLeft);
			double upper = blended(curve, corner(left, top, fromLeft, fromTop), corner(left + 1, top, fromLeft - 1, fromTop));
			double lower = blended(curve, corner(left, top + 1, fromLeft, fromTop - 1),
					corner(left + 1, top + 1, fromLeft - 1, fromTop - 1));

			return blended(fromTop * fromTop * (3 - 2 * fromTop), upper, lower);
		}

		private double corner(int x, int y, double fromX, double fromY) {
			int which = order[order[x & 255] + (y & 255)];
			return across[which] * fromX + down[which] * fromY;
		}

		private static double blended(double much, double from, double to) {
			return from + much * (to - from);
		}
	}
}
