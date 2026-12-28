package com.btl.portal.domain.course;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * HOW HIGH THE GROUND IS, from the tiles of „Terrain Tiles” in the encoding called Terrarium: a PNG of 256 by 256 whose
 * three colours are one number, {@code red * 256 + green + blue / 256 - 32768} metres
 * (https://github.com/tilezen/joerd/blob/master/docs/formats.md).
 *
 * <p>The tiles lie in the square world of web maps; the heights are asked for by degrees.
 */
public final class Heights {

	static final int SIDE = 256;

	/** The nearest there is use for: a dot every 13 metres at our latitude, of heights measured every 25. */
	private static final int NEAREST = 13;

	/** One map asks for no more of them than this, and takes them from farther where it would. */
	static final int TILES_AT_MOST = 48;

	/** In dots of a tile: the heights carry a step wherever two measurements met. */
	private static final double SOFTENED_BY = 2.2;

	public record Tile(int zoom, int x, int y) {
	}

	/** One tile as it was brought. */
	public interface Brought {

		BufferedImage of(Tile tile) throws IOException, InterruptedException;
	}

	private final Field heights;

	/** The one in the upper left corner. */
	private final Tile first;

	private Heights(Field heights, Tile first) {
		this.heights = heights;
		this.first = first;
	}

	/** The tiles over this ground, row by row from the north. */
	static List<Tile> over(Box ground) {
		for (int zoom = NEAREST;; zoom--) {
			int west = (int) across(ground.west(), zoom);
			int east = (int) across(ground.east(), zoom);
			int north = (int) down(ground.north(), zoom);
			int south = (int) down(ground.south(), zoom);

			if ((east - west + 1L) * (south - north + 1L) <= TILES_AT_MOST) {
				List<Tile> tiles = new ArrayList<>();

				for (int y = north; y <= south; y++) {
					for (int x = west; x <= east; x++) {
						tiles.add(new Tile(zoom, x, y));
					}
				}

				return tiles;
			}
		}
	}

	private static double across(double lon, int zoom) {
		return (lon + 180) / 360 * (1 << zoom);
	}

	private static double down(double lat, int zoom) {
		double phi = Math.toRadians(lat);

		return (1 - Math.log(Math.tan(phi) + 1 / Math.cos(phi)) / Math.PI) / 2 * (1 << zoom);
	}

	/** Brings them one after another: whoever gives them away for nothing is not asked for forty at once. */
	public static Heights of(Box ground, Brought brought) throws IOException, InterruptedException {
		List<Tile> tiles = over(ground);
		Tile first = tiles.getFirst();
		Tile last = tiles.getLast();
		Field all = new Field((last.x() - first.x() + 1) * SIDE, (last.y() - first.y() + 1) * SIDE);

		for (Tile tile : tiles) {
			BufferedImage one = brought.of(tile);

			if (one.getWidth() != SIDE || one.getHeight() != SIDE) {
				throw new IOException("a tile of " + one.getWidth() + " by " + one.getHeight());
			}

			int[] dots = one.getRGB(0, 0, SIDE, SIDE, null, 0, SIDE);

			for (int at = 0; at < dots.length; at++) {
				int colour = dots[at];

				all.set((tile.x() - first.x()) * SIDE + at % SIDE, (tile.y() - first.y()) * SIDE + at / SIDE,
						(float) ((colour >> 8 & 0xFFFF) + (colour & 0xFF) / 256.0 - 32768));
			}
		}

		return new Heights(all.softened(SOFTENED_BY), first);
	}

	/** At this place, between the four dots round it. */
	public float at(double lat, double lon) {
		return heights.between((across(lon, first.zoom()) - first.x()) * SIDE - .5,
				(down(lat, first.zoom()) - first.y()) * SIDE - .5);
	}
}
