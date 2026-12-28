package com.btl.portal.domain.card;

import com.btl.portal.domain.card.CompetitorCard.Anchor;
import com.btl.portal.domain.photo.WhatAPictureIs;

import javax.imageio.ImageIO;
import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.geom.Ellipse2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * THE CARD AN EVENT, A TEAM AND A LEAGUE ARE SHARED WITH, 1200 BY 630, DRAWN AS A JPEG BY THE HAND THAT DRAWS THE CARD OF A
 * PROFILE.
 *
 * <p>Owner, 27.12.2026, of the draft in {@code btl-produkt/predlozi/seo/kartica}: „Prihvatam logo kao znak lige, kreni sa
 * izradom”. It is variant B of that draft, coordinate for coordinate: the ring of the card of a profile with one slice for
 * each race and the logo of the League in it, and beside it the days, the name, the town and the races. The letters, the
 * colours, the ring and the pen are {@link CompetitorCard}'s own, so the two are one family and not two that look alike.
 *
 * <p><b>A team and a league have the same card</b> (owner, 27.12.2026: „Kartica za deljenje za tim i ligu, u istom izgledu kao
 * kartica trke”), so there is one drawing and not three. What theirs says is {@link WhatATeamOrALeagueSays}'s. Where one of
 * them has a mark of its own the mark stands in the ring, and the logo of the League where it has none.
 *
 * <p>No sponsor stands on it (owner), and nothing of who is going or of what was commented: {@link EventFacts} has neither.
 */
public final class EventCard {

	/** The version of this drawing, part of every address: raised when the card changes and its words do not. */
	public static final int DESIGN = 1;

	private static final Map<String, Color> COLOURS = coloursOfTheRing();

	/** The logo, cut to its circle once and kept: the card of every event carries the same one. */
	private static final BufferedImage LOGO = CompetitorCard.rounded(picture("/card/btl-logo-640.jpg"), 368);

	/** Where the column stands and between which heights it is centred. */
	private static final double LEFT = CompetitorCard.LEFT;
	private static final double COLUMN = CompetitorCard.COLUMN;
	private static final double MIDDLE = 298;

	/** How tall a line of Roboto is in a browser, where the draft was drawn, and how far down in it the letters stand,
	 *  both to a size of one. */
	private static final double LINE = 1.318359375;
	private static final double ASCENT = 1.0478515625;

	private static final int NAME_ON_ONE_LINE = 72;
	private static final int NAME_ON_TWO = 62;
	private static final int NAME_AT_LEAST = 44;
	private static final double NAME_LINE = 1.06;

	private static final double CELL = 50 + 5 + 33;
	private static final double CELL_GAP = 20;

	/** One figure over one word: what a race is, how many there are alike, and what is written of it. */
	public record Cell(String kind, long count, String figure, String word) {
	}

	/**
	 * Everything drawn, word for word. The ring is told apart from the cells: it carries every race, they at most four.
	 *
	 * @param days what the golden pill says: the days of an event, and what a team and a league say in it
	 * @param mark which picture stands in the ring and which circle of it, or null for the logo of the League
	 */
	public record Face(String days, String name, String place, List<String> ring, List<Cell> cells, String address,
			String mark) {

		public Face {
			ring = List.copyOf(ring);
			cells = List.copyOf(cells);
		}

		/** Under the logo of the League, as every event is. */
		public Face(String days, String name, String place, List<String> ring, List<Cell> cells, String address) {
			this(days, name, place, ring, cells, address, null);
		}

		/** A digest of everything drawn and of the version of the drawing, as {@link CompetitorCard.Face#digest} is. */
		public String digest() {
			StringBuilder text = new StringBuilder("event design ").append(DESIGN);

			put(text, days, name, place, address);
			ring.forEach(kind -> put(text, kind));
			cells.forEach(cell -> put(text, "cell " + cell.kind(), cell.figure(), cell.word()));

			if (mark != null) {
				put(text, "mark " + mark);
			}

			return WhatAPictureIs.digestOf(text.toString().getBytes(StandardCharsets.UTF_8));
		}

		private static void put(StringBuilder text, String... fields) {
			for (String field : fields) {
				text.append('\n').append(field.length()).append(':').append(field);
			}
		}
	}

	private EventCard() {
	}

	private static Map<String, Color> coloursOfTheRing() {
		Map<String, Color> colours = new HashMap<>(CompetitorCard.KIND_COLOURS);

		colours.put(WhatAnEventSays.TIMED, CompetitorCard.TEXT);
		colours.put(WhatAnEventSays.FREE, CompetitorCard.MUTED);
		colours.put(WhatAnEventSays.REST, CompetitorCard.MUTED);
		colours.put(WhatAnEventSays.WHOLE, CompetitorCard.GOLD);

		return colours;
	}

	static BufferedImage picture(String resource) {
		try (InputStream in = Objects.requireNonNull(EventCard.class.getResourceAsStream(resource), resource)) {
			return ImageIO.read(in);
		} catch (IOException broken) {
			throw new UncheckedIOException(broken);
		}
	}

	/** The card under the logo of the League. */
	public static byte[] jpeg(Face face) throws IOException {
		return jpeg(face, null);
	}

	/** @param mark the square of the mark, or null for the logo of the League */
	public static byte[] jpeg(Face face, BufferedImage mark) throws IOException {
		BufferedImage card = new BufferedImage(CompetitorCard.WIDTH, CompetitorCard.HEIGHT, BufferedImage.TYPE_INT_RGB);
		Graphics2D pen = CompetitorCard.penOn(card);

		try {
			ring(pen, face.ring());
			sign(pen, mark);
			column(pen, face);
			CompetitorCard.line(pen, face.address(), CompetitorCard.RIGHT, 598, CompetitorCard.REGULAR, 26, 18,
					CompetitorCard.MUTED, COLUMN, Anchor.END);
		} finally {
			pen.dispose();
		}

		return CompetitorCard.written(card);
	}

	/** What stands in the ring. A mark with holes in it has the ground the page of its team gives it ({@code TeamMark.css}). */
	private static void sign(Graphics2D pen, BufferedImage mark) {
		int left = CompetitorCard.CENTRE_X - CompetitorCard.PORTRAIT / 2;
		int top = CompetitorCard.CENTRE_Y - CompetitorCard.PORTRAIT / 2;

		if (mark == null) {
			pen.drawImage(LOGO, left, top, null);
			return;
		}

		pen.setColor(CompetitorCard.SURFACE);
		pen.fill(new Ellipse2D.Double(left, top, CompetitorCard.PORTRAIT, CompetitorCard.PORTRAIT));
		pen.drawImage(CompetitorCard.rounded(mark, CompetitorCard.PORTRAIT), left, top, null);
	}

	/** One slice for each race, all of them alike in length; the whole ring for one, and in gold where there is none. */
	private static void ring(Graphics2D pen, List<String> kinds) {
		int radius = CompetitorCard.RING_RADIUS;

		pen.setStroke(new BasicStroke(CompetitorCard.RING_BAND, BasicStroke.CAP_BUTT, BasicStroke.JOIN_MITER));

		if (kinds.size() < 2) {
			pen.setColor(COLOURS.get(kinds.isEmpty() ? WhatAnEventSays.WHOLE : kinds.getFirst()));
			pen.draw(new Ellipse2D.Double(CompetitorCard.CENTRE_X - radius, CompetitorCard.CENTRE_Y - radius,
					2.0 * radius, 2.0 * radius));
			return;
		}

		double slice = 2 * Math.PI / kinds.size();

		for (int at = 0; at < kinds.size(); at++) {
			CompetitorCard.arc(pen, COLOURS.get(kinds.get(at)), at * slice + CompetitorCard.GAP / 2,
					(at + 1) * slice - CompetitorCard.GAP / 2);
		}
	}

	/** The days, the name, the town and the races, one under another and together in the middle of the column. */
	private static void column(Graphics2D pen, Face face) {
		Name name = nameOf(pen, CompetitorCard.printable(face.name()));
		int rows = (face.cells().size() + 1) / 2;
		double cells = rows == 0 ? 0 : 32 + rows * CELL + (rows - 1) * CELL_GAP;
		double pill = 7 + 42 * LINE + 8;
		/* A league is in no town, so its line takes no room. */
		double place = face.place().isEmpty() ? 0 : 10 + 37 * LINE;
		double at = MIDDLE - (pill + 20 + name.lines().size() * name.size() * NAME_LINE + place + cells) / 2;

		Font day = CompetitorCard.BOLD.deriveFont(42f);
		double width = Math.min(COLUMN, CompetitorCard.widthOf(pen, face.days(), day) + 52);

		pen.setColor(CompetitorCard.GOLD);
		pen.fill(new RoundRectangle2D.Double(LEFT, at, width, pill, pill, pill));
		CompetitorCard.line(pen, face.days(), LEFT + width / 2, at + 7 + 42 * ASCENT, CompetitorCard.BOLD, 42, 24,
				CompetitorCard.INK, width - 52 + 0.01, Anchor.MIDDLE);
		at += pill + 20;

		for (String line : name.lines()) {
			CompetitorCard.line(pen, line, LEFT, at + name.size() * ((NAME_LINE - LINE) / 2 + ASCENT),
					CompetitorCard.BOLD, name.size(), name.size(), CompetitorCard.HEAD, COLUMN, Anchor.START);
			at += name.size() * NAME_LINE;
		}

		CompetitorCard.line(pen, face.place(), LEFT, at + 10 + 37 * ASCENT, CompetitorCard.REGULAR, 37, 20,
				CompetitorCard.MUTED, COLUMN, Anchor.START);
		cells(pen, face.cells(), at + place + 32);
	}

	private static void cells(Graphics2D pen, List<Cell> cells, double top) {
		double width = cells.size() == 1 ? COLUMN : (COLUMN - 16) / 2;

		for (int at = 0; at < cells.size(); at++) {
			Cell cell = cells.get(at);
			double x = LEFT + at % 2 * (width + 16);
			double y = top + at / 2 * (CELL + CELL_GAP);

			pen.setColor(COLOURS.get(cell.kind()));
			pen.fill(new Ellipse2D.Double(x, y + 14, 22, 22));
			CompetitorCard.line(pen, cell.figure(), x + 36, y + 50 * ((1 - LINE) / 2 + ASCENT), CompetitorCard.BOLD, 50, 30,
					CompetitorCard.TEXT, width - 36, Anchor.START);
			CompetitorCard.line(pen, cell.word(), x + 36, y + 55 + 30 * ((1.1 - LINE) / 2 + ASCENT), CompetitorCard.REGULAR,
					30, 20, CompetitorCard.MUTED, width - 36, Anchor.START);
		}
	}

	// ------------------------------------------------------------------------------------- the name

	/** The lines a name is written in and the size of its letters. */
	record Name(List<String> lines, int size) {
	}

	/**
	 * The largest letters a name fits in: on one line down to {@value #NAME_ON_TWO}, then on two down to
	 * {@value #NAME_AT_LEAST}, and after that two lines of which the second ends in three dots.
	 */
	static Name nameOf(Graphics2D pen, String name) {
		for (int size = NAME_ON_ONE_LINE; size >= NAME_ON_TWO; size--) {
			if (widthAt(pen, name, size) <= COLUMN) {
				return new Name(List.of(name), size);
			}
		}

		String[] words = name.split(" ");

		for (int size = NAME_ON_TWO; size >= NAME_AT_LEAST; size--) {
			int broken = evenly(pen, words, size);

			if (broken > 0) {
				return new Name(linesOf(words, broken), size);
			}
		}

		int first = 1;

		while (first < words.length && widthAt(pen, joined(words, 0, first + 1), NAME_AT_LEAST) <= COLUMN) {
			first++;
		}

		/* A word wider than the column by itself is cut where it stands, and what follows it goes on the second line. */
		return new Name(linesOf(words, first), NAME_AT_LEAST);
	}

	private static List<String> linesOf(String[] words, int broken) {
		return broken == words.length ? List.of(joined(words, 0, broken))
				: List.of(joined(words, 0, broken), joined(words, broken, words.length));
	}

	/** After which word a name breaks into two lines as even as they can be, or nought where no break fits. After the
	 *  last one is the whole name on one line, which only a name of one word is left with. */
	private static int evenly(Graphics2D pen, String[] words, int size) {
		double narrowest = COLUMN;
		int broken = 0;

		for (int at = 1; at <= words.length; at++) {
			double wide = Math.max(widthAt(pen, joined(words, 0, at), size), widthAt(pen, joined(words, at, words.length), size));

			if (wide <= narrowest) {
				narrowest = wide;
				broken = at;
			}
		}

		return broken;
	}

	private static String joined(String[] words, int from, int to) {
		return String.join(" ", List.of(words).subList(from, to));
	}

	private static double widthAt(Graphics2D pen, String text, int size) {
		return CompetitorCard.widthOf(pen, text, CompetitorCard.BOLD.deriveFont((float) size));
	}
}
