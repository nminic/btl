package com.btl.portal.domain.passport;

import com.btl.portal.domain.card.CompetitorCard;
import com.btl.portal.domain.passport.Lettering.Anchor;
import com.btl.portal.domain.passport.PassportPage.Figure;
import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Row;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;

import javax.imageio.ImageIO;
import java.awt.AlphaComposite;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.LinearGradientPaint;
import java.awt.Paint;
import java.awt.RenderingHints;
import java.awt.Shape;
import java.awt.TexturePaint;
import java.awt.geom.AffineTransform;
import java.awt.geom.Line2D;
import java.awt.geom.Path2D;
import java.awt.geom.Rectangle2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static com.btl.portal.domain.passport.Lettering.HEADING;
import static com.btl.portal.domain.passport.Lettering.PLAIN;
import static com.btl.portal.domain.passport.Lettering.VALUE;

/**
 * THE RUNNING PASSPORT OF A MEMBER, DRAWN AS A JPEG: 1080 by 1350 for a post and 1080 by 1920 for a story.
 *
 * <p>Owner, PDL, 26.12.2026, „trkački pasoš, izgled": „Ovo mi deluje predobro" and „Kreni sa izradom pasoša.
 * odlično!" of the drawing in {@code btl-produkt/predlozi/pasos/ui}, which this repeats coordinate for coordinate.
 * An open passport: above the fold the stamps of the races, below it his picture, his name and data, the code that
 * opens his profile, and the bar of three figures.
 *
 * <p><b>What every passport shares is not drawn here</b>: the cover, the paper, the pattern, the thread, the mark and
 * the bar are two pictures in {@code resources/passport}, written by {@code tools/passport_ground.mjs} from the same
 * drawing. They carry no word.
 *
 * <p><b>Pure, and with no Spring in it</b>, as {@link CompetitorCard} is: what is shown is a {@link PassportPage}, and
 * the picture arrives already cut to the square around the circle he chose.
 *
 * <p>Every text that is somebody's own is made smaller, then broken, then cut, so nothing runs past its frame; the
 * name is the one that is never cut.
 */
public final class RunningPassport {

	/** The version of this drawing, which is part of the digest of every passport: a changed layout raises it. */
	static final int DESIGN = 1;

	public static final int WIDTH = 1080;

	private static final Color DARK = new Color(0x0b2450);
	private static final Color LABEL = new Color(0x46597d);
	private static final Color BLUE = new Color(0x17386f);
	private static final Color GOLD = new Color(0xf3cb5c);

	/** The bar of figures: its top, and where its figures and words stand. */
	private static final int BAR = 1122;

	/**
	 * Where everything stands in one measure. The data page is drawn for the post, and in a story it is moved up whole
	 * ({@code moved}), because there it is the upper one.
	 *
	 * @param left       the left edge of what is written, and {@code right} the right one: a story keeps clear of what
	 *                   the application draws over it
	 * @param pictureTop of the picture, and {@code picture} its side with the white frame
	 * @param module     what the white square is 41 of
	 * @param quiet      how many modules of white stand around the code inside its square: the four of the standard in
	 *                   a post, and one in a story, where the page around the square is as light for three more and the
	 *                   code is a sixth larger by it
	 * @param stampsLine the baseline of the words over the stamps, and {@code visitedTo} where they end
	 * @param codeLabel  how far above the foot of the picture the words under the code stand
	 */
	private record Layout(String ground, int height, int left, int right, int moved, int pictureTop, int picture,
			int module, int quiet, int stampsLine, int visitedTo, int addressAt, int codeLabel) {

		int wide() {
			return right - left;
		}

		/** The white square of the code. */
		int code() {
			return 41 * module;
		}

		int textFrom() {
			return left + picture + 24;
		}

		int textWide() {
			return right - code() - 24 - textFrom();
		}

		int foot() {
			return pictureTop + picture;
		}
	}

	private static final Layout FEED =
			new Layout("/passport/ground-feed.jpg", 1350, 64, 1016, 0, 762, 330, 7, 4, 80, 1016, 540, 8);

	private static final Layout STORY =
			new Layout("/passport/ground-story.jpg", 1920, 120, 960, -396, 788, 282, 6, 1, 1000, 900, 510, 1);

	private RunningPassport() {
	}

	/** The side of the picture inside its frame. */
	public static int portraitSide(Format format) {
		return of(format).picture() - 14;
	}

	private static Layout of(Format format) {
		return format == Format.FEED ? FEED : STORY;
	}

	/** @param portrait his square, upright, or null for the initials */
	public static byte[] jpeg(PassportPage page, BufferedImage portrait) throws IOException {
		Layout at = of(page.format());
		BufferedImage picture = new BufferedImage(WIDTH, at.height(), BufferedImage.TYPE_INT_RGB);
		Graphics2D pen = picture.createGraphics();

		try {
			pen.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
			pen.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE);
			pen.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
			pen.drawImage(resource(at.ground()), 0, 0, null);

			write(pen, VALUE, page.heading(), 33, 3, at.left(), at.stampsLine(), Anchor.START, BLUE);
			write(pen, VALUE, page.visited(), 33, 0.5, at.visitedTo(), at.stampsLine(), Anchor.END, BLUE);
			stamps(picture, page);

			pen.translate(0, at.moved());
			head(pen, page, at);
			data(pen, page, at);
			picture(pen, page, at, portrait);
			bar(pen, page.figures(), at);
			foot(pen, page.address(), at);
		} finally {
			pen.dispose();
		}

		return CompetitorCard.written(picture);
	}

	private static void write(Graphics2D pen, Lettering letters, String text, double size, double spacing, double x,
			double y, Anchor anchor, Paint colour) {
		pen.setPaint(colour);
		pen.fill(letters.drawn(text, size, spacing, x, y, anchor));
	}

	private static void stamps(BufferedImage picture, PassportPage page) {
		int[] seeds = {4, 17, 31};
		int[] at = {0};

		WhereEachStampGoes.of(page.stamps(), page.format()).forEach((place, stamp) ->
				InkOnPaper.pressed(picture, StampComposer.composed(stamp, place), place, seeds[at[0]++ % 3]));
	}

	private static void head(Graphics2D pen, PassportPage page, Layout at) {
		write(pen, VALUE, page.league(), 29, 2.2, at.left() + 102, 676, Anchor.START, LABEL);
		write(pen, HEADING, page.title(), 56, 2, at.left() + 101, 731, Anchor.START, DARK);
		write(pen, PLAIN, page.numberLabel(), 29, 0, at.right(), 676, Anchor.END, LABEL);
		write(pen, HEADING, page.number(), 56, 3, at.right() + 3, 731, Anchor.END, DARK);
	}

	/** The outline behind, the code, the name and the lines under it. */
	private static void data(Graphics2D pen, PassportPage page, Layout at) {
		CountryOnTheMap.of(page.country()).filter(country -> country.width() > 0)
				.ifPresent(country -> outline(pen, country, at));
		code(pen, page, at);

		List<Written> rows = page.rows().stream().map(row -> written(row, at.textWide())).toList();
		int high = rows.size() < 3 ? 52 : 45;
		double y = at.foot() - rows.stream().mapToDouble(row -> row.high(high)).sum();

		name(pen, page, at, y - at.pictureTop() - 14);

		for (int one = 0; one < rows.size(); one++) {
			Written row = rows.get(one);
			double line = y + high - (high - 27) / 2.0 + 1;

			pen.setPaint(new Color(0x8fabd2));
			pen.setStroke(new BasicStroke(1.5f));
			pen.draw(new Line2D.Double(at.textFrom(), y, at.textFrom() + at.textWide(), y));
			write(pen, PLAIN, page.rows().get(one).label(), 29, 0, at.textFrom(), line, Anchor.START, LABEL);

			for (int under = 0; under < row.value().texts().size(); under++) {
				write(pen, VALUE, row.value().texts().get(under), row.value().size(), 0,
						at.textFrom() + at.textWide(), line + under * Written.UNDER, Anchor.END, DARK);
			}

			y += row.high(high);
		}
	}

	/** The value of one row: on one line, or on two when it is a long team. */
	record Written(Lettering.Lines value) {

		static final int UNDER = 32;

		double high(int one) {
			return one + (value.texts().size() - 1) * UNDER;
		}
	}

	/**
	 * The value beside its label. Where it does not fit it goes on in a second line, which has the whole width; the
	 * break is the one that keeps the letters largest, and what fits in neither is cut.
	 */
	static Written written(Row row, double wide) {
		double beside = wide - PLAIN.width(row.label(), 29, 0) - 16;
		double size = VALUE.fit(row.value(), 38, 30, beside, 0);

		if (VALUE.width(row.value(), size, 0) <= beside) {
			return new Written(new Lettering.Lines(List.of(row.value()), size));
		}

		Lettering.Lines best = new Lettering.Lines(List.of(VALUE.cut(row.value(), 28, beside, 0)), 0);

		for (int at = row.value().indexOf(' '); at >= 0; at = row.value().indexOf(' ', at + 1)) {
			String first = row.value().substring(0, at);
			String second = row.value().substring(at + 1);
			double both = Math.min(VALUE.fit(first, 34, 28, beside, 0), VALUE.fit(second, 34, 28, wide, 0));

			if (VALUE.width(first, both, 0) <= beside && both >= best.size()) {
				best = new Lettering.Lines(List.of(first, VALUE.cut(second, both, wide, 0)), both);
			}
		}

		return new Written(new Lettering.Lines(best.texts(), Math.max(28, best.size())));
	}

	private static void name(Graphics2D pen, PassportPage page, Layout at, double high) {
		Lettering.Lines name = name(List.of(page.firstName(), page.lastName()), at.textWide(), high);

		for (int line = 0; line < name.texts().size(); line++) {
			write(pen, HEADING, name.texts().get(line), name.size(), 0, at.textFrom() - 2,
					at.pictureTop() + name.size() * 0.72 + line * name.size() * 0.95, Anchor.START, DARK);
		}
	}

	/**
	 * THE NAME, WHICH NOBODY'S IS LONG ENOUGH TO BE CUT: the first on one line and the last on the next, as large as they fit. Where that
	 * would be under 52 pixels, they are broken at their spaces and hyphens too, and one word that still does not fit
	 * is divided between two of its letters. What fits in no number of lines at 30 pixels, some sixty wide letters, is
	 * two small lines and is cut at the edge of the column.
	 */
	static Lettering.Lines name(List<String> names, double wide, double high) {
		Lettering.Lines best = new Lettering.Lines(names, largest(names, wide, high));

		for (double size = 60; size >= 30 && best.size() < 52 && size > best.size(); size -= 0.5) {
			List<String> lines = new ArrayList<>();

			for (String one : names) {
				List<String> words = new ArrayList<>();

				for (String word : one.split(" |(?<=-)")) {
					words.addAll(divided(word, wide));
				}

				lines.addAll(HEADING.filled(words, size, wide));
			}

			if (largest(lines, wide, high) >= size) {
				return new Lettering.Lines(lines, size);
			}
		}

		return new Lettering.Lines(best.texts().stream().map(line -> HEADING.cut(line, best.size(), wide, 0)).toList(),
				best.size());
	}

	/** The largest size these lines fit at, both ways, and never under 20. */
	private static double largest(List<String> lines, double wide, double high) {
		double lowest = lines.getLast().matches(".*[gjpqy].*") ? 0.13 : 0;
		double most = Math.clamp((high - 4) / (0.76 + 0.95 * (lines.size() - 1) + lowest), 20, 104);

		return lines.stream().mapToDouble(line -> HEADING.fit(line, most, 20, wide, 0)).min().orElseThrow();
	}

	/** A word too wide even at 32 pixels, in halves with a hyphen, each ending after a vowel where there is one. */
	private static List<String> divided(String word, double wide) {
		if (HEADING.width(word, 32, 0) <= wide) {
			return List.of(word);
		}

		int half = Math.ceilDiv(word.length(), 2);

		while (half < word.length() - 3 && !word.substring(half - 1, half + 1).matches("(?i)[aeiou][^aeiou]")) {
			half++;
		}

		List<String> parts = new ArrayList<>(divided(word.substring(0, half) + "-", wide));
		parts.addAll(divided(word.substring(half), wide));
		return parts;
	}

	/** His country, behind his data: a thin line and the level hatching of a banknote. */
	private static void outline(Graphics2D pen, CountryOnTheMap country, Layout at) {
		double high = at.picture() - 24.0;
		double scale = Math.min(250.0 / country.width(), high / country.height());
		AffineTransform there = AffineTransform.getTranslateInstance(
				at.textFrom() + at.textWide() / 2.0 - country.width() * scale / 2,
				at.pictureTop() + at.picture() / 2.0 - country.height() * scale / 2);
		there.scale(scale, scale);
		Shape outline = there.createTransformedShape(shape(country.outline()));
		Graphics2D behind = (Graphics2D) pen.create();

		behind.setComposite(AlphaComposite.SrcOver.derive(0.24f));
		behind.setPaint(new Color(0xa9, 0xc4, 0xe8, 115));
		behind.fill(outline);
		behind.setPaint(new Color(0x2f66b5));
		behind.setStroke(new BasicStroke(2, BasicStroke.CAP_BUTT, BasicStroke.JOIN_ROUND));
		behind.draw(outline);
		behind.clip(outline);
		behind.setPaint(new Color(0x6f9ad4));
		Rectangle2D over = outline.getBounds2D();

		for (double y = over.getY(); y < over.getMaxY(); y += 3.38) {
			behind.fill(new Rectangle2D.Double(over.getX(), y, over.getWidth(), 0.95));
		}

		behind.dispose();
	}

	/** {@code M x y L x y … Z}, as {@code countries.tsv} writes it. */
	private static Shape shape(String outline) {
		Path2D path = new Path2D.Double(Path2D.WIND_NON_ZERO);

		for (String ring : outline.substring(1, outline.length() - 1).split("ZM")) {
			String[] points = ring.split("L");

			for (int at = 0; at < points.length; at++) {
				String[] point = points[at].split(" ");
				double x = Double.parseDouble(point[0]);
				double y = Double.parseDouble(point[1]);

				if (at == 0) {
					path.moveTo(x, y);
				} else {
					path.lineTo(x, y);
				}
			}

			path.closePath();
		}

		return path;
	}

	/**
	 * THE CODE THAT OPENS HIS PROFILE. The white square is one size whatever address the portal stands at: a longer
	 * one has more modules and they are smaller, never less than a whole pixel each.
	 */
	private static void code(Graphics2D pen, PassportPage page, Layout at) {
		BitMatrix code = encoded(page.link());
		int module = at.code() / (code.getWidth() + 2 * at.quiet());
		int from = at.right() - at.code() + (at.code() - code.getWidth() * module) / 2;
		int top = at.pictureTop() + (at.code() - code.getHeight() * module) / 2;

		pen.setPaint(DARK);

		for (int y = 0; y < code.getHeight(); y++) {
			for (int x = 0; x < code.getWidth(); x++) {
				if (code.get(x, y)) {
					pen.fillRect(from + x * module, top + y * module, module, module);
				}
			}
		}

		/* „Možda bolje Elektronska verzija, smanji font da stane" (owner, 26.12.2026). */
		write(pen, PLAIN, page.codeLabel(), PLAIN.fit(page.codeLabel(), 31, 26, at.code(), 0), 0,
				at.right() - at.code() / 2.0, at.foot() - at.codeLabel(), Anchor.MIDDLE, BLUE);
	}

	/** @throws IllegalArgumentException for an address no code holds, which no address of the portal is */
	static BitMatrix encoded(String link) {
		try {
			return new QRCodeWriter().encode(link, BarcodeFormat.QR_CODE, 0, 0,
					Map.of(EncodeHintType.ERROR_CORRECTION, ErrorCorrectionLevel.M, EncodeHintType.MARGIN, 0));
		} catch (WriterException tooLong) {
			throw new IllegalArgumentException("an address too long for a code", tooLong);
		}
	}

	private static void picture(Graphics2D pen, PassportPage page, Layout at, BufferedImage portrait)
			throws IOException {
		int side = at.picture() - 14;
		Shape inside = new RoundRectangle2D.Double(at.left() + 7, at.pictureTop() + 7, side, side, 10, 10);
		BufferedImage shown = portrait == null ? resource("/passport/no-portrait.jpg") : portrait;

		pen.setPaint(new TexturePaint(shown, new Rectangle2D.Double(at.left() + 7, at.pictureTop() + 7, side, side)));
		pen.fill(inside);

		if (portrait == null) {
			write(pen, HEADING, page.initials(), 144, 0, at.left() + at.picture() / 2.0,
					at.pictureTop() + at.picture() / 2.0 + 50, Anchor.MIDDLE, DARK);
		}

		/* The light that falls over a laminated picture. */
		pen.setPaint(new LinearGradientPaint(at.left() + 7, at.pictureTop() + 7, at.left() + 7 + side,
				at.pictureTop() + 7 + side, new float[] {0, 0.34f, 0.35f},
				new Color[] {new Color(255, 255, 255, 56), new Color(255, 255, 255, 13), new Color(255, 255, 255, 0)}));
		pen.fill(inside);
	}

	/** The three figures, all of one size: the largest at which the widest of them fits its third. */
	private static void bar(Graphics2D pen, List<Figure> figures, Layout at) {
		double third = at.wide() / 3.0;
		double size = 88;

		while (size > 40 && widest(figures, size) > third - 34) {
			size--;
		}

		for (int one = 0; one < figures.size(); one++) {
			Figure figure = figures.get(one);
			double middle = at.left() + third * (one + 0.5);
			double from = middle - wide(figure, size) / 2;
			Paint foil = new LinearGradientPaint(0, (float) (BAR + 79 - size * 0.72), 0, BAR + 79,
					new float[] {0.05f, 0.5f, 0.95f},
					new Color[] {new Color(0xffe9a6), new Color(0xf3c74f), new Color(0xe2ae33)});

			write(pen, HEADING, figure.number(), size, 0, from, BAR + 79, Anchor.START, foil);
			write(pen, VALUE, figure.unit(), size / 2, 0, from + wide(figure, size), BAR + 79, Anchor.END, GOLD);
			write(pen, PLAIN, figure.word(), 31, 0, middle, BAR + 113, Anchor.MIDDLE, new Color(0xe6eefb));
		}
	}

	private static double widest(List<Figure> figures, double size) {
		return figures.stream().mapToDouble(figure -> wide(figure, size)).max().orElseThrow();
	}

	private static double wide(Figure figure, double size) {
		return HEADING.width(figure.number(), size, 0)
				+ (figure.unit().isEmpty() ? 0 : 9 + VALUE.width(figure.unit(), size / 2, 0));
	}

	/** The address of his profile, between two thin lines that run to the edges. */
	private static void foot(Graphics2D pen, String address, Layout at) {
		double size = PLAIN.fit(address, 33, 20, at.wide() - 60, 0);
		double half = PLAIN.width(address, size, 0) / 2 + 22;

		write(pen, PLAIN, address, size, 0, at.addressAt(), 1296, Anchor.MIDDLE, BLUE);
		pen.setPaint(new Color(0x6d8fc4));
		pen.setStroke(new BasicStroke(2));
		pen.draw(new Line2D.Double(at.left(), 1285, at.addressAt() - half, 1285));
		pen.draw(new Line2D.Double(at.addressAt() + half, 1285, at.right(), 1285));
	}

	/** @throws IllegalArgumentException when it is not there, which is a portal built wrong */
	static BufferedImage resource(String name) throws IOException {
		try (InputStream in = RunningPassport.class.getResourceAsStream(name)) {
			return ImageIO.read(in);
		}
	}
}
