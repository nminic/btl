package com.btl.portal.domain.passport;

import com.btl.portal.domain.card.CompetitorCard;

import java.awt.Font;
import java.awt.Shape;
import java.awt.font.FontRenderContext;
import java.awt.font.GlyphVector;
import java.awt.font.TextAttribute;
import java.awt.geom.AffineTransform;
import java.awt.geom.Path2D;
import java.awt.geom.Point2D;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.IntPredicate;
import java.util.stream.Stream;

/**
 * THE LETTERS OF THE PASSPORT: THE ONE PLACE A FONT IS CHOSEN, and every measuring, shrinking, breaking and cutting.
 *
 * <p>The accepted drawing is set in Barlow Condensed ExtraBold and Bold and Barlow Semi Condensed SemiBold. Which
 * file each of the three is read from stands on its own line below and nowhere else. What one of them has no letter
 * for is written in the Roboto of the profile card, which has both alphabets.
 *
 * <p>A text is measured once, at one size, and every other size is that width times the ratio: the letters are drawn
 * as outlines with fractional widths, so they grow in proportion.
 */
enum Lettering {

	/** The name, the headings of the stamps and the large figures. */
	HEADING("/fonts/BarlowCondensed-ExtraBold.ttf", "/fonts/Roboto-Bold.ttf"),

	/** What is written beside a label, the days and the units. */
	VALUE("/fonts/BarlowCondensed-Bold.ttf", "/fonts/Roboto-Bold.ttf"),

	/** The labels, the names of the races and the address. */
	PLAIN("/fonts/BarlowSemiCondensed-SemiBold.ttf", "/fonts/Roboto-Regular.ttf");

	/** The size everything is measured at. */
	private static final float MEASURED_AT = 100;

	private static final String ELLIPSIS = "…";

	private static final FontRenderContext EXACTLY = new FontRenderContext(null, true, true);

	private final List<Font> fonts;

	Lettering(String file, String forWhatItLacks) {
		this.fonts = Stream.of(file, forWhatItLacks).map(one -> CompetitorCard.fontAt(one)
				.deriveFont(Map.of(TextAttribute.SIZE, MEASURED_AT, TextAttribute.KERNING, TextAttribute.KERNING_ON)))
				.toList();
	}

	enum Anchor { START, MIDDLE, END }

	/** Lines that stand under one another, and their size. */
	record Lines(List<String> texts, double size) {

		boolean cut() {
			return texts.stream().anyMatch(text -> text.endsWith(ELLIPSIS));
		}
	}

	/**
	 * WHAT OF A TEXT SOMEBODY TYPED IS DRAWN, by the rule of the profile card, and always with one font whole. A letter
	 * the font lacks is drawn without its mark where it is one of ours with a mark (ḥ as h; there are 139 such towns in
	 * the codebook); a text the font would lose more of than the other, which is what Cyrillic is, is kept for the
	 * other.
	 */
	static String printable(String text) {
		String ours = kept(text, 0);
		String other = kept(text, 1);

		return other.length() > ours.length() ? other : ours;
	}

	private static String kept(String text, int font) {
		IntPredicate has = point -> Stream.of(values()).allMatch(one -> one.fonts.get(font).canDisplay(point));
		String withoutMarks = text.codePoints()
				.map(point -> has.test(point) ? point
						: Normalizer.normalize(Character.toString(point), Normalizer.Form.NFD).codePointAt(0))
				.collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append).toString();

		return CompetitorCard.printable(withoutMarks, has);
	}

	private GlyphVector glyphs(String text) {
		Font font = fonts.stream().filter(one -> one.canDisplayUpTo(text) < 0).findFirst().orElse(fonts.getLast());

		return font.layoutGlyphVector(EXACTLY, text.toCharArray(), 0, text.length(), Font.LAYOUT_LEFT_TO_RIGHT);
	}

	/** @param spacing how much is added after every letter */
	double width(String text, double size, double spacing) {
		return glyphs(text).getLogicalBounds().getWidth() * size / MEASURED_AT + spacing * text.length();
	}

	/** The largest size from {@code most} down to {@code least} at which the text is no wider than it may be. */
	double fit(String text, double most, double least, double wide, double spacing) {
		double at = Math.clamp((wide - spacing * text.length()) / width(text, 1, 0), least, most);

		return Math.max(least, Math.floor(at * 2) / 2);
	}

	/** The text, or its longest beginning that fits with an ellipsis after it. */
	String cut(String text, double size, double wide, double spacing) {
		String shown = text;
		int kept = text.length();

		while (kept > 0 && width(shown, size, spacing) > wide) {
			kept = text.offsetByCodePoints(kept, -1);
			shown = text.substring(0, kept).stripTrailing() + ELLIPSIS;
		}

		return shown;
	}

	/** The letters as one outline, at a point on their baseline. */
	Shape drawn(String text, double size, double spacing, double x, double y, Anchor anchor) {
		double from = x - switch (anchor) {
			case START -> 0;
			case MIDDLE -> width(text, size, spacing) / 2;
			case END -> width(text, size, spacing);
		};
		AffineTransform place = AffineTransform.getTranslateInstance(from, y);
		place.scale(size / MEASURED_AT, size / MEASURED_AT);

		return place.createTransformedShape(spaced(glyphs(text), spacing * MEASURED_AT / size).getOutline());
	}

	/** The letters along the top of a circle around the origin, the middle of them at its highest point. */
	Shape drawnAlongACircle(String text, double size, double spacing, double radius) {
		double scale = size / MEASURED_AT;
		GlyphVector glyphs = spaced(glyphs(text), spacing / scale);
		double half = width(text, size, spacing) / 2;
		Path2D letters = new Path2D.Double();

		for (int at = 0; at < glyphs.getNumGlyphs(); at++) {
			Point2D stands = glyphs.getGlyphPosition(at);
			double middle = stands.getX() + glyphs.getGlyphMetrics(at).getAdvanceX() / 2;
			AffineTransform turned = AffineTransform.getRotateInstance((middle * scale - half) / radius);

			turned.translate(0, -radius);
			turned.scale(scale, scale);
			turned.translate(-middle, 0);
			letters.append(turned.createTransformedShape(glyphs.getGlyphOutline(at)), false);
		}

		return letters;
	}

	private static GlyphVector spaced(GlyphVector glyphs, double by) {
		for (int at = 1; at < glyphs.getNumGlyphs(); at++) {
			Point2D stands = glyphs.getGlyphPosition(at);
			glyphs.setGlyphPosition(at, new Point2D.Double(stands.getX() + at * by, stands.getY()));
		}

		return glyphs;
	}

	/**
	 * THE NAME OF A RACE: whole on one line if that takes no more than a fifth off its size, on two if that keeps it
	 * larger, and cut only when it fits on neither at the smallest size.
	 *
	 * @param wide      how wide one line may be
	 * @param eachOfTwo how wide each of two may be, which in a circle is more
	 */
	Lines wrapped(String text, double most, double least, double wide, double eachOfTwo) {
		double one = fit(text, most, least, wide, 0);
		boolean fits = width(text, one, 0) <= wide;
		Lines onOne = new Lines(List.of(cut(text, one, wide, 0)), one);

		if (fits && one >= most * 0.8) {
			return onOne;
		}

		return broken(text, most, least, eachOfTwo)
				.filter(two -> two.size() > one || !fits)
				.map(two -> new Lines(two.texts().stream().map(line -> cut(line, two.size(), eachOfTwo, 0)).toList(),
						two.size()))
				.orElse(onOne);
	}

	/** The break into two that keeps the letters largest, and of equals the one whose longer line is shorter. */
	private Optional<Lines> broken(String text, double most, double least, double wide) {
		List<Lines> ways = new ArrayList<>();

		for (int at = text.indexOf(' '); at >= 0; at = text.indexOf(' ', at + 1)) {
			String first = text.substring(0, at);
			String second = text.substring(at + 1);

			ways.add(new Lines(List.of(first, second),
					Math.min(fit(first, most, least, wide, 0), fit(second, most, least, wide, 0))));
		}

		return ways.stream().max(Comparator.comparingDouble(Lines::size)
				.thenComparing(Comparator.comparingDouble(this::widest).reversed()));
	}

	double widest(Lines lines) {
		return lines.texts().stream().mapToDouble(line -> width(line, lines.size(), 0)).max().orElseThrow();
	}

	/** Words put into as few lines as hold them, each no wider than it may be unless one word alone is. */
	List<String> filled(List<String> words, double size, double wide) {
		List<String> lines = new ArrayList<>(words.subList(0, 1));

		for (String word : words.subList(1, words.size())) {
			String longer = lines.getLast() + (lines.getLast().endsWith("-") ? "" : " ") + word;

			if (width(longer, size, 0) <= wide) {
				lines.set(lines.size() - 1, longer);
			} else {
				lines.add(word);
			}
		}

		return lines;
	}
}
