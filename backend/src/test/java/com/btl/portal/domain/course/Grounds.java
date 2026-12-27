package com.btl.portal.domain.course;

import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.DoubleBinaryOperator;

/**
 * The ground for the cases, so none of them asks anybody: a piece of a real answer of the Overpass API and one real tile of
 * heights, both of 27.12.2026 and of the hills over Szekszárd, and grounds made up out of a few lines.
 */
public final class Grounds {

	private Grounds() {
	}

	/** © OpenStreetMap contributors, ODbL. */
	public static byte[] real() {
		return read("/courses/ground.json");
	}

	/** Terrain Tiles, 13/4520/2902: produced using Copernicus data and information funded by the European Union - EU-DEM. */
	static byte[] realTile() {
		return read("/courses/heights-13-4520-2902.png");
	}

	private static byte[] read(String name) {
		try (InputStream file = Grounds.class.getResourceAsStream(name)) {
			return file.readAllBytes();
		}
		catch (IOException unreadable) {
			throw new IllegalStateException(unreadable);
		}
	}

	public static String answer(String... elements) {
		return "{\"version\":0.6,\"elements\":[" + String.join(",", elements) + "]}";
	}

	static Ground ground(String... elements) throws IOException {
		return Ground.of(new ByteArrayInputStream(answer(elements).getBytes(StandardCharsets.UTF_8)), new ObjectMapper());
	}

	/** @param tag as {@code highway=track} */
	static String way(String tag, double... line) {
		return "{\"type\":\"way\",\"tags\":" + tags(tag) + ",\"geometry\":" + geometry(line) + "}";
	}

	/** An area in pieces, as a relation of the kind multipolygon is answered. */
	static String area(String tag, double[]... pieces) {
		StringBuilder members = new StringBuilder("{\"type\":\"node\",\"ref\":1}");

		for (double[] piece : pieces) {
			members.append(",{\"type\":\"way\",\"geometry\":").append(geometry(piece)).append('}');
		}

		return "{\"type\":\"relation\",\"members\":[" + members + "],\"tags\":" + tags(tag) + "}";
	}

	public static String node(double lat, double lon, String... tags) {
		return "{\"type\":\"node\",\"lat\":" + lat + ",\"lon\":" + lon + ",\"tags\":" + tags(tags) + "}";
	}

	/** Corners of a box, back to the first. */
	static double[] around(double south, double west, double north, double east) {
		return new double[] {south, west, south, east, north, east, north, west, south, west};
	}

	private static String tags(String... tags) {
		StringBuilder all = new StringBuilder();

		for (String tag : tags) {
			String[] parts = tag.split("=", 2);
			all.append(all.isEmpty() ? "" : ",").append('"').append(parts[0]).append("\":\"").append(parts[1]).append('"');
		}

		return "{" + all + "}";
	}

	private static String geometry(double... line) {
		StringBuilder points = new StringBuilder();

		for (int at = 0; at < line.length; at += 2) {
			points.append(at == 0 ? "" : ",").append(String.format(Locale.ROOT, "{\"lat\":%.7f,\"lon\":%.7f}", line[at],
					line[at + 1]));
		}

		return "[" + points + "]";
	}

	/** A tile as Terrarium writes it, of a ground as high as {@code height} says for a latitude and a longitude. */
	static BufferedImage tile(int zoom, int x, int y, DoubleBinaryOperator height) {
		BufferedImage tile = new BufferedImage(Heights.SIDE, Heights.SIDE, BufferedImage.TYPE_INT_RGB);

		for (int down = 0; down < Heights.SIDE; down++) {
			double lat = Math.toDegrees(Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + (down + .5) / Heights.SIDE) / (1 << zoom)))));

			for (int across = 0; across < Heights.SIDE; across++) {
				double lon = (x + (across + .5) / Heights.SIDE) / (1 << zoom) * 360 - 180;
				tile.setRGB(across, down, (int) Math.round((height.applyAsDouble(lat, lon) + 32768) * 256));
			}
		}

		return tile;
	}

	/** The same as a file, which is what is answered for its address. */
	public static byte[] png(int zoom, int x, int y, DoubleBinaryOperator height) {
		ByteArrayOutputStream bytes = new ByteArrayOutputStream();

		try {
			ImageIO.write(tile(zoom, x, y, height), "png", bytes);
		}
		catch (IOException unwritten) {
			throw new IllegalStateException(unwritten);
		}

		return bytes.toByteArray();
	}

	static Heights heights(Box over, DoubleBinaryOperator height) throws Exception {
		return Heights.of(over, tile -> tile(tile.zoom(), tile.x(), tile.y(), height));
	}
}
