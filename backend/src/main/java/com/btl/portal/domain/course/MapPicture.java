package com.btl.portal.domain.course;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.TexturePaint;
import java.awt.geom.AffineTransform;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Path2D;
import java.awt.geom.Rectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;

/**
 * THE GROUND UNDER A COURSE, DRAWN: its shape in the light, its woods, waters and roads, in the colours of the portal at
 * night (owner, 27.12.2026: „Hocu ovaj tvoj predlog sa mapom, prebrutalan je"). Every number here is of the drawing he chose
 * ({@code btl-produkt/predlozi/gpx-staze/izvor}); what that drawing did for one town is done here for any ground: a plain
 * and a mountain are each given the light and the lines that show their shape.
 *
 * <p>No course, no name and no signature is drawn: those the page writes over it.
 */
public final class MapPicture {

	/** Dots of the file for one pixel of the page. */
	static final int DENSITY = 2;

	/** How well the picture is kept; the sizes it comes to are in the report of 27.12.2026. */
	private static final float QUALITY = .6f;

	/** The heights know nothing finer, so the light is worked out no finer than this many metres. */
	private static final double FINEST = 14;

	/** Places of the grid past the edge of the picture, so the softening of the lines has something to lean on. */
	private static final int MARGIN = 8;

	/** Metres to a pixel under which there is room for the small things. */
	private static final double NEAR = 14;

	private static final double TOO_FAR_FOR_TRACKS = 45;

	private static final double TOO_FAR_FOR_STREAMS = 90;

	private static final Color NIGHT = new Color(0x0a1324);

	private static final int[] LOW = {13, 24, 43};

	private static final int[] HIGH = {31, 52, 88};

	private static final Color WATER = new Color(0x2a68ad);

	private static final int[] SEA = {WATER.getRed(), WATER.getGreen(), WATER.getBlue()};

	/** What the light adds of itself. */
	private static final int[] LIGHT = {14, 20, 30};

	/** Fewer metres than this between the lowest and the highest are not the whole way from dark to bright. */
	private static final double A_WHOLE_RISE = 215;

	/** The ground is drawn this many times steeper, or a hill of a hundred metres would throw no shadow at all... */
	private static final double STEEPER = 5;

	/** ...but no steeper than comes to this on the average, or a mountain would be a black hole. */
	private static final double STEEP_ENOUGH = .6;

	private static final int[] STEPS = {10, 20, 50, 100, 200};

	/** Every fifth line is stronger. */
	private static final int STRONG = 5;

	private static final int LINES_AT_MOST = 30;

	private final Frame frame;

	private final double scale;

	/** Metres between two places of the grid, and pixels. */
	private final double metres;

	private final double step;

	private final Field heights;

	private double lowest = Double.POSITIVE_INFINITY;

	private double highest = Double.NEGATIVE_INFINITY;

	private MapPicture(Frame frame, Heights heights) {
		this.frame = frame;
		this.scale = frame.metresPerPixel();
		this.metres = Math.max(FINEST, scale);
		this.step = metres / scale;
		this.heights = new Field((int) Math.ceil(frame.size().width / step) + 1 + 2 * MARGIN,
				(int) Math.ceil(frame.size().height / step) + 1 + 2 * MARGIN);

		for (int y = 0; y < this.heights.height; y++) {
			for (int x = 0; x < this.heights.width; x++) {
				/* the tiles know how deep the sea is, and nobody runs there */
				float height = Math.max(0, heights.at(frame.lat((y - MARGIN) * step), frame.lon((x - MARGIN) * step)));
				lowest = Math.min(lowest, height);
				highest = Math.max(highest, height);
				this.heights.set(x, y, height);
			}
		}
	}

	/** The picture, {@link #DENSITY} times the size of the frame each way. */
	public static BufferedImage of(Frame frame, Ground ground, Heights heights) {
		return new MapPicture(frame, heights).drawn(ground);
	}

	/** As a JPEG: the picture is one soft shade into another, and it is what every browser opens. */
	public static byte[] written(BufferedImage picture) throws IOException {
		ImageWriter jpeg = ImageIO.getImageWritersByFormatName("jpeg").next();
		ImageWriteParam squeeze = jpeg.getDefaultWriteParam();
		squeeze.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
		squeeze.setCompressionQuality(QUALITY);
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();

		try (ImageOutputStream out = new MemoryCacheImageOutputStream(bytes)) {
			jpeg.setOutput(out);
			jpeg.write(null, new IIOImage(picture, null, null), squeeze);
		}
		finally {
			jpeg.dispose();
		}

		return bytes.toByteArray();
	}

	private BufferedImage drawn(Ground ground) {
		BufferedImage picture = new BufferedImage(frame.size().width * DENSITY, frame.size().height * DENSITY,
				BufferedImage.TYPE_INT_RGB);
		Graphics2D pen = picture.createGraphics();
		pen.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
		pen.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
		pen.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
		pen.scale(DENSITY, DENSITY);
		pen.drawImage(relief(), new AffineTransform(step, 0, 0, step, -(MARGIN + .5) * step, -(MARGIN + .5) * step), null);

		areas(pen, ground, Ground.Kind.WOOD, new Color(0x1f, 0x6b, 0x52, alpha(.25)));
		vineyards(pen, ground);
		areas(pen, ground, Ground.Kind.TOWN, new Color(0x8f, 0xa6, 0xcf, alpha(.13)));
		contours(pen);
		areas(pen, ground, Ground.Kind.WATER, WATER);
		lines(pen, ground);
		pen.dispose();

		return picture;
	}

	private static int alpha(double part) {
		return (int) Math.round(part * 255);
	}

	/** The ground in the light of the evening: from the north-west, and a little from the north, so no slope is lost. */
	private BufferedImage relief() {
		BufferedImage relief = new BufferedImage(heights.width, heights.height, BufferedImage.TYPE_INT_RGB);
		double steeper = Math.min(STEEPER, STEEP_ENOUGH / Math.max(1e-6, steepness()));
		double rise = Math.max(A_WHOLE_RISE, highest - lowest);

		for (int y = 0; y < heights.height; y++) {
			for (int x = 0; x < heights.width; x++) {
				double east = -slopeEast(x, y) * steeper;
				double south = -slopeSouth(x, y) * steeper;
				double lit = .7 * light(east, south, 315, 45) + .3 * light(east, south, 0, 55) - .72;
				double up = (heights.get(x, y) - lowest) / rise;
				double sea = Math.max(0, 1 - 4 * heights.get(x, y));
				int colour = 0;

				for (int part = 0; part < LOW.length; part++) {
					double ground = LOW[part] + (HIGH[part] - LOW[part]) * up;
					double shown = ground * (1 + (lit < 0 ? .75 : 1.15) * lit) + LIGHT[part] * Math.max(lit, 0);

					colour = colour << 8 | Math.clamp(Math.round(shown + (SEA[part] - shown) * sea), 0, 255);
				}

				relief.setRGB(x, y, colour);
			}
		}

		return relief;
	}

	private double slopeEast(int x, int y) {
		int from = Math.max(0, x - 1);
		int to = Math.min(heights.width - 1, x + 1);

		return (heights.get(to, y) - heights.get(from, y)) / (to - from) / metres;
	}

	private double slopeSouth(int x, int y) {
		int from = Math.max(0, y - 1);
		int to = Math.min(heights.height - 1, y + 1);

		return (heights.get(x, to) - heights.get(x, from)) / (to - from) / metres;
	}

	private double steepness() {
		double sum = 0;

		for (int y = 0; y < heights.height; y++) {
			for (int x = 0; x < heights.width; x++) {
				sum += Math.hypot(slopeEast(x, y), slopeSouth(x, y));
			}
		}

		return sum / heights.width / heights.height;
	}

	/** How much of a light standing there a slope catches; {@code from} is counted from the north, {@code high} from the ground. */
	private static double light(double east, double south, double from, double high) {
		double round = Math.toRadians(from);
		double up = Math.toRadians(high);

		return ((east * Math.sin(round) - south * Math.cos(round)) * Math.cos(up) + Math.sin(up))
				/ Math.sqrt(east * east + south * south + 1);
	}

	private void contours(Graphics2D pen) {
		Field soft = heights.softened(2.5).halved();
		double rise = highest - lowest;
		int fine = java.util.Arrays.stream(STEPS).filter(one -> rise / one <= LINES_AT_MOST).findFirst()
				.orElse(STEPS[STEPS.length - 1]);

		/* none at the lowest itself, which by the sea would be a second shore out in the water */
		for (int level = ((int) (lowest / fine) + 1) * fine; level <= highest; level += fine) {
			boolean strong = level % (STRONG * fine) == 0;

			if (strong || scale < NEAR || level % (2 * fine) == 0) {
				pen.setColor(strong ? new Color(0x9c, 0xc0, 0xf5, alpha(.34)) : new Color(0x86, 0xac, 0xea, alpha(.17)));
				pen.setStroke(line(strong ? 1 : .7));
				/* a hair over the round number, which whole fields may stand at */
				pen.draw(Contours.at(soft, level + .01, 2 * step, -MARGIN * step));
			}
		}
	}

	/** Each by itself, so two that lie over each other are not cut out of one another. */
	private void areas(Graphics2D pen, Ground ground, Ground.Kind kind, java.awt.Paint colour) {
		pen.setPaint(colour);

		for (Ground.Shape shape : ground.shapes) {
			if (shape.kind() == kind && shape.around().meets(frame.ground())) {
				pen.fill(Ground.drawn(shape, frame));
			}
		}
	}

	/** Rows of vines: a dot in every square of seven. */
	private void vineyards(Graphics2D pen, Ground ground) {
		int side = 7;
		BufferedImage dot = new BufferedImage(side * DENSITY, side * DENSITY, BufferedImage.TYPE_INT_ARGB);
		Graphics2D drop = dot.createGraphics();
		drop.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
		drop.scale(DENSITY, DENSITY);
		drop.setColor(new Color(0xb9, 0x8a, 0xe0, alpha(.3)));
		drop.fill(new Ellipse2D.Double(1.2, 1.2, 1.6, 1.6));
		drop.dispose();

		areas(pen, ground, Ground.Kind.VINEYARD, new TexturePaint(dot, new Rectangle2D.Double(0, 0, side, side)));
	}

	private void lines(Graphics2D pen, Ground ground) {
		boolean near = scale < NEAR;

		if (scale < TOO_FAR_FOR_STREAMS) {
			lines(pen, ground, Ground.Kind.STREAM, new Color(0x2f, 0x6f, 0xb5, alpha(.55)), line(.8));
		}

		lines(pen, ground, Ground.Kind.RIVER, new Color(0x2f6fb5), line(1.8));

		if (scale < TOO_FAR_FOR_TRACKS) {
			lines(pen, ground, Ground.Kind.TRACK, new Color(0x8a, 0x9b, 0xb8, alpha(near ? .38 : .2)), line(.8, 3, 2.6));
			lines(pen, ground, Ground.Kind.SMALL_ROAD, new Color(0x7f, 0x90, 0xad, alpha(near ? .42 : .34)),
					line(near ? 1.3 : .7));
		}

		lines(pen, ground, Ground.Kind.RAILWAY, new Color(0x8a, 0x9b, 0xb8, alpha(.6)), line(1, 5, 3));
		lines(pen, ground, Ground.Kind.ROAD, NIGHT, line(near ? 4 : 3));
		lines(pen, ground, Ground.Kind.ROAD, new Color(0x5f7193), line(near ? 2.4 : 1.4));
		lines(pen, ground, Ground.Kind.MAIN_ROAD, NIGHT, line(3.8));
		lines(pen, ground, Ground.Kind.MAIN_ROAD, new Color(0x7083a6), line(2.2));
	}

	/** All of one kind as one line, so where two meet the colour is not laid twice. */
	private void lines(Graphics2D pen, Ground ground, Ground.Kind kind, Color colour, BasicStroke stroke) {
		Path2D all = new Path2D.Double();

		for (Ground.Shape shape : ground.shapes) {
			if (shape.kind() == kind && shape.around().meets(frame.ground())) {
				all.append(Ground.drawn(shape, frame), false);
			}
		}

		pen.setColor(colour);
		pen.setStroke(stroke);
		pen.draw(all);
	}

	private static BasicStroke line(double width, double... dashes) {
		float[] pattern = new float[dashes.length];

		for (int at = 0; at < dashes.length; at++) {
			pattern[at] = (float) dashes[at];
		}

		return new BasicStroke((float) width, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND, 10,
				pattern.length == 0 ? null : pattern, 0);
	}
}
