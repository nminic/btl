package com.btl.portal.domain.photo;

import com.btl.portal.domain.photo.SmallPicture.Cut;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.util.EnumMap;
import java.util.Map;

/**
 * A SPONSOR'S LOGO MADE FIT FOR EACH PLACE THE FRONT PAGE DRAWS IT IN: ITS EMPTY RIM CUT AWAY, AND MADE SMALL.
 *
 * <p>Owner, PDL 19.12.2026, „Sponzor čuva sliku pogodnu za boks „Sponzor dana” i sliku pogodnu za traku na dnu”,
 * chosen between offered outcomes: „Jedno otpremanje, portal seče. […] Administrator otprema jedan logo, a portal
 * sam pravi obe verzije (opseca prazan prostor i smanjuje za svako mesto) i čuva ih uz sponzora.” So this makes
 * the two versions out of one picture, and {@code SponsorLogoApi} keeps them beside the original.
 *
 * <p><b>THE EMPTY RIM IS WHAT IS SEE-THROUGH, OR WHAT IS THE ONE COLOUR OF ALL FOUR CORNERS.</b> A logo for a dark
 * page is a mark on nothing („Logo stoji providno na tamnoj pozadini, bez svetle pločice”, PDL 24.11.2026), so
 * its rim is the pixels nobody can see ({@link #EMPTY_ALPHA}). A logo that came on a plain colour has a rim of
 * that colour, and four corners of one colour are the sign of it ({@link #ONE_COLOUR}); a picture whose corners
 * disagree has no rim this can name, and is not cut. Only the rim goes: nothing inside the mark is made
 * see-through or recoloured, which would be a change of the sponsor's sign and not a cut of it.
 *
 * <p><b>MADE SMALL TO THE MEASURE OF THE PLACE, AND NEVER LARGER THAN IT WAS</b> ({@link Place}): the most the
 * place draws, in CSS pixels, at a density of two, which is the measure {@link SmallPicture#SIDE} takes for a
 * circle and for its reason. A logo smaller than that is cut and not enlarged: enlarging adds no detail and only
 * bytes.
 *
 * <p><b>Decoded once, by {@link SmallPicture#whole}</b>, so the ceilings of what the portal decodes have one home.
 */
public final class SponsorLogoCut {

	/**
	 * Below this, a pixel is nothing: an edge a drawing program softened is one or two steps of alpha over
	 * nought, and a shadow nobody sees on a dark page is a few more. My reasoning, not a recorded decision.
	 */
	static final int EMPTY_ALPHA = 16;

	/**
	 * How far, on any of the three colours, a pixel may be from the corners and still be their colour: the noise
	 * a JPEG leaves around a flat colour. My reasoning, not a recorded decision.
	 */
	static final int ONE_COLOUR = 24;

	/**
	 * The most pixels a logo is decoded at before it is cut: four million, the ceiling of a WebP
	 * ({@link SmallPicture#AT_MOST_WEBP_PIXELS}), and over twenty times the largest place below.
	 */
	static final long WORKING_PIXELS = 4_000_000L;

	/**
	 * THE TWO PLACES OF THE FRONT PAGE THAT DRAW A LOGO, AND THE MOST EACH DRAWS, IN PIXELS OF A SCREEN OF DOUBLE
	 * DENSITY. The measure of each is written at its constant, with where it was measured.
	 */
	public enum Place {

		/**
		 * The box „Sponzor dana” ({@code .sponsor-day__logo}, {@code frontend/src/pages/Home.css}): the logo is 64
		 * CSS pixels tall and as wide as it comes, but never wider than the box. Measured in Chrome on 19.12.2026,
		 * the box's inner width is 279 at 360, 687 at 768 and 315 at 1280 (the right column, the same up to 2560),
		 * and at its widest 769, at 850, the last width before the page takes two columns at 860 (a sweep from 320
		 * to 2560 in steps of ten). So the logo is drawn at most 769 by 64 CSS pixels, 1538 by 128 at a density
		 * of two; it is drawn wider than 128 only by a logo more than twelve times as wide as it is tall.
		 */
		BOX("box", 1538, 128),

		/**
		 * A tile of the strip ({@code .sponsor-strip__tile}): 120 by 48 CSS pixels with a border of one, so the
		 * logo inside is drawn at most 118 by 46 at every width of the screen (measured in Chrome on 19.12.2026 at
		 * 360, 768 and 1280), and the cut at most 236 by 92.
		 */
		STRIP("strip", 236, 92);

		private final String code;

		private final int width;

		private final int height;

		Place(String code, int width, int height) {
			this.code = code;
			this.width = width;
			this.height = height;
		}

		/** As the database spells it ({@code sponsor_logo_cut.place}, V123). */
		public String code() {
			return code;
		}

		/** The widest the cut may be, in pixels. */
		public int width() {
			return width;
		}

		/** The tallest the cut may be, in pixels. */
		public int height() {
			return height;
		}
	}

	private SponsorLogoCut() {
	}

	/**
	 * The logo for each place, its rim cut away and made small to the place.
	 *
	 * @param original  the bytes as they are kept, after {@link WithoutMetadata}
	 * @param mediaType what {@link WhatAPictureIs#sniff} said they are
	 * @throws IOException when the bytes are not a picture this can read, or one larger than the ceilings of
	 *                     {@link SmallPicture}
	 */
	public static Map<Place, Cut> of(byte[] original, String mediaType) throws IOException {
		BufferedImage mark = withoutItsRim(SmallPicture.whole(original, mediaType, WORKING_PIXELS));
		boolean drawing = !"image/jpeg".equals(mediaType);
		Map<Place, Cut> cuts = new EnumMap<>(Place.class);

		for (Place place : Place.values()) {
			cuts.put(place, SmallPicture.written(fittedTo(mark, place), drawing));
		}

		return cuts;
	}

	/** The picture made small enough for the place and never larger, its shape kept. */
	static BufferedImage fittedTo(BufferedImage mark, Place place) {
		double scale = Math.min(1, Math.min((double) place.width() / mark.getWidth(),
				(double) place.height() / mark.getHeight()));

		if (scale == 1) {
			return mark;
		}

		return SmallPicture.scaled(mark, Math.max(1, (int) Math.round(mark.getWidth() * scale)),
				Math.max(1, (int) Math.round(mark.getHeight() * scale)));
	}

	/**
	 * The smallest rectangle that holds everything that is not the empty rim, and the whole picture where the rim
	 * cannot be named or where nothing but the rim is there.
	 */
	static BufferedImage withoutItsRim(BufferedImage picture) {
		int width = picture.getWidth();
		int height = picture.getHeight();
		int[] pixels = picture.getRGB(0, 0, width, height, null, 0, width);
		int[] corners = {pixels[0], pixels[width - 1], pixels[(height - 1) * width], pixels[height * width - 1]};
		Rim rim = rimOf(corners);

		if (rim == null) {
			return picture;
		}

		int left = width;
		int top = height;
		int right = -1;
		int bottom = -1;

		for (int down = 0; down < height; down++) {
			for (int across = 0; across < width; across++) {
				if (!rim.is(pixels[down * width + across])) {
					left = Math.min(left, across);
					right = Math.max(right, across);
					top = Math.min(top, down);
					bottom = Math.max(bottom, down);
				}
			}
		}

		if (right < 0) {
			return picture;
		}

		return picture.getSubimage(left, top, right - left + 1, bottom - top + 1);
	}

	/** What the rim of this picture is, read off its four corners, or null where they name none. */
	private static Rim rimOf(int[] corners) {
		for (int corner : corners) {
			if (alpha(corner) < EMPTY_ALPHA) {
				return pixel -> alpha(pixel) < EMPTY_ALPHA;
			}
		}

		int colour = corners[0];

		for (int corner : corners) {
			if (!near(corner, colour)) {
				return null;
			}
		}

		return pixel -> alpha(pixel) < EMPTY_ALPHA || near(pixel, colour);
	}

	private interface Rim {
		boolean is(int pixel);
	}

	private static int alpha(int pixel) {
		return pixel >>> 24;
	}

	/** Whether two pixels that can both be seen are the same colour, within {@link #ONE_COLOUR}. */
	private static boolean near(int one, int other) {
		return alpha(one) >= 256 - EMPTY_ALPHA && alpha(other) >= 256 - EMPTY_ALPHA
				&& Math.abs((one >> 16 & 0xFF) - (other >> 16 & 0xFF)) <= ONE_COLOUR
				&& Math.abs((one >> 8 & 0xFF) - (other >> 8 & 0xFF)) <= ONE_COLOUR
				&& Math.abs((one & 0xFF) - (other & 0xFF)) <= ONE_COLOUR;
	}
}
