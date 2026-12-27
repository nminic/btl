package com.btl.portal.domain.course;

import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.ObjectReader;

import java.awt.geom.Path2D;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * WHAT IS ON THE GROUND ROUND A COURSE, as OpenStreetMap knows it: woods, water, roads, and the names of places. Asked for
 * and read here, so what is asked and what is read stand side by side.
 */
public final class Ground {

	/** In the order they are drawn, the first at the bottom. */
	enum Kind {

		WOOD(true), VINEYARD(true), TOWN(true), WATER(true), STREAM(false), RIVER(false), TRACK(false), SMALL_ROAD(false),
		RAILWAY(false), ROAD(false), MAIN_ROAD(false);

		final boolean isFilled;

		Kind(boolean isFilled) {
			this.isFilled = isFilled;
		}
	}

	/**
	 * How much is asked for. A course through a wood is found by its tracks; under one across a county they would be a grey
	 * veil, and the answer would be larger than anybody should ask a free service for.
	 */
	public enum Detail {

		EVERYTHING("highway~\"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|track|path)$\"",
				"river|canal|stream", "city|town|village|suburb|neighbourhood|quarter|hamlet|isolated_dwelling|locality", 0, 1_500),
		NO_TRACKS("highway~\"^(motorway|trunk|primary|secondary|tertiary|unclassified)$\"", "river|canal",
				"city|town|village|suburb|hamlet", 1_000, 3_000),
		THE_LEAST("highway~\"^(motorway|trunk|primary|secondary)$\"", "river", "city|town|village", 12_000, 40_000);

		private final String roads;

		private final String waters;

		private final String places;

		/** Woods and vineyards less than this many metres round are left out: the forests of Istria alone are 90 MB. */
		private final int metresRound;

		/** The most ground it is asked for, in square kilometres. */
		private final int squareKm;

		Detail(String roads, String waters, String places, int metresRound, int squareKm) {
			this.roads = roads;
			this.waters = waters;
			this.places = places;
			this.metresRound = metresRound;
			this.squareKm = squareKm;
		}

		/** The details in which this ground may be asked for, the fullest first; none where no one map can hold it. */
		public static List<Detail> of(Box ground) {
			double km2 = (ground.east() - ground.west()) * OnTheEllipsoid.metresOfADegreeEast(ground.middleLat())
					* (ground.north() - ground.south()) * OnTheEllipsoid.metresOfADegreeNorth(ground.middleLat()) / 1e6;

			return java.util.Arrays.stream(values()).filter(one -> km2 <= one.squareKm).toList();
		}
	}

	/** Lines, or the rings of one area: latitude and longitude one after the other. */
	record Shape(Kind kind, List<double[]> lines, Box around) {
	}

	/** A place with a name: {@code kind} is a word of OpenStreetMap, of {@code place} or {@code peak}. */
	record Named(String kind, String name, double lat, double lon, Integer ele) {
	}

	final List<Shape> shapes = new ArrayList<>();

	final List<Named> named = new ArrayList<>();

	private Ground() {
	}

	/** In the language of the Overpass API. The ground is rounded outward, so courses put side by side ask the same. */
	public static String asked(Box ground, Detail detail) {
		String box = String.format(java.util.Locale.ROOT, "%.2f,%.2f,%.2f,%.2f", Math.floor(ground.south() * 100) / 100,
				Math.floor(ground.west() * 100) / 100, Math.ceil(ground.north() * 100) / 100, Math.ceil(ground.east() * 100) / 100);

		String large = "(if:length()>" + detail.metresRound + ")";

		/* an area of several pieces is answered with its pieces only where they are asked for too, which „tags" leaves out */
		return "[out:json][timeout:60][maxsize:268435456][bbox:" + box + "];(way[" + detail.roads + "];way[waterway~\"^("
				+ detail.waters + ")$\"];way[railway=rail];way[natural=water];way[landuse=residential];"
				+ "way[natural=wood]" + large + ";way[landuse~\"^(forest|vineyard)$\"]" + large + ";"
				+ "node[natural=peak][name];node[place~\"^(" + detail.places + ")$\"][name];);out tags geom qt;"
				+ "(relation[type=multipolygon][natural=water];relation[type=multipolygon][landuse=residential];"
				+ "relation[type=multipolygon][natural=wood]" + large + ";"
				+ "relation[type=multipolygon][landuse~\"^(forest|vineyard)$\"]" + large + ";);out geom qt;";
	}

	/**
	 * Reads the answer, one thing at a time: it is megabytes, and only what is drawn of it is kept.
	 *
	 * @throws IOException when it is not an answer, or says at its end that it was broken off
	 */
	public static Ground of(InputStream answer, ObjectMapper json) throws IOException {
		Ground ground = new Ground();
		boolean isWhole = false;
		ObjectReader oneOfMany = json.reader().without(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);

		try (JsonParser reading = oneOfMany.createParser(answer)) {
			for (JsonToken token = reading.nextToken(); token != null; token = reading.nextToken()) {
				if (token == JsonToken.PROPERTY_NAME && reading.currentName().equals("elements")) {
					isWhole = reading.nextToken() == JsonToken.START_ARRAY;

					while (isWhole && reading.nextToken() == JsonToken.START_OBJECT) {
						ground.take(oneOfMany.readTree(reading));
					}
				}
				else if (token == JsonToken.PROPERTY_NAME && reading.currentName().equals("remark")) {
					/* the service says so when its time or its memory ran out, under a status that says it went well */
					throw new IOException("the ground is not whole");
				}
			}
		}
		catch (tools.jackson.core.JacksonException broken) {
			throw new IOException("the ground is not JSON", broken);
		}

		if (!isWhole) {
			throw new IOException("the answer holds no ground");
		}

		return ground;
	}

	private void take(JsonNode element) {
		JsonNode tags = element.path("tags");

		if (element.path("type").asString().equals("node")) {
			LatinName.of(tags).ifPresent(name -> named.add(new Named(
					tags.path("place").asString("peak"), name, element.path("lat").asDouble(), element.path("lon").asDouble(),
					heightIn(tags.path("ele").asString("")))));
			return;
		}

		kindOf(tags).ifPresent(kind -> {
			List<double[]> lines = element.has("members") ? ringsOf(element.path("members"))
					: List.of(lineOf(element.path("geometry")));

			shapes.add(new Shape(kind, lines, aroundThem(lines)));
		});
	}

	private static Integer heightIn(String written) {
		return written.matches("\\d{1,4}([.,]\\d+)?( ?m)?") ? Integer.valueOf(written.replaceAll("\\D.*", "")) : null;
	}

	private static Optional<Kind> kindOf(JsonNode tags) {
		String use = tags.path("landuse").asString("");
		String natural = tags.path("natural").asString("");
		String road = tags.path("highway").asString("");
		String water = tags.path("waterway").asString("");

		if (use.equals("forest") || natural.equals("wood")) {
			return Optional.of(Kind.WOOD);
		}

		if (natural.equals("water")) {
			return Optional.of(Kind.WATER);
		}

		if (use.equals("vineyard")) {
			return Optional.of(Kind.VINEYARD);
		}

		if (use.equals("residential")) {
			return Optional.of(Kind.TOWN);
		}

		if (!road.isEmpty()) {
			return Optional.of(switch (road) {
				case "motorway", "trunk", "primary" -> Kind.MAIN_ROAD;
				case "secondary", "tertiary" -> Kind.ROAD;
				case "track", "path" -> Kind.TRACK;
				default -> Kind.SMALL_ROAD;
			});
		}

		if (!water.isEmpty()) {
			return Optional.of(water.equals("stream") ? Kind.STREAM : Kind.RIVER);
		}

		return tags.has("railway") ? Optional.of(Kind.RAILWAY) : Optional.empty();
	}

	private static double[] lineOf(JsonNode geometry) {
		double[] line = new double[2 * geometry.size()];
		int at = 0;

		for (JsonNode point : geometry) {
			line[at++] = point.path("lat").asDouble();
			line[at++] = point.path("lon").asDouble();
		}

		return line;
	}

	/** The pieces an area is written in, put end to end until each closes; one that never does is left as far as it goes. */
	private static List<double[]> ringsOf(JsonNode members) {
		List<double[]> pieces = new ArrayList<>();

		for (JsonNode member : members) {
			if (member.path("geometry").size() > 1) {
				pieces.add(lineOf(member.path("geometry")));
			}
		}

		List<double[]> rings = new ArrayList<>();

		while (!pieces.isEmpty()) {
			double[] ring = pieces.removeLast();

			for (int next = theNextAfter(ring, pieces); next >= 0; next = theNextAfter(ring, pieces)) {
				ring = joined(ring, pieces.remove(next));
			}

			rings.add(ring);
		}

		return rings;
	}

	private static int theNextAfter(double[] ring, List<double[]> pieces) {
		int end = ring.length - 2;

		if (isTheSamePlace(ring, 0, ring, end)) {
			return -1;
		}

		for (int at = 0; at < pieces.size(); at++) {
			double[] piece = pieces.get(at);

			if (isTheSamePlace(ring, end, piece, 0) || isTheSamePlace(ring, end, piece, piece.length - 2)) {
				return at;
			}
		}

		return -1;
	}

	private static boolean isTheSamePlace(double[] one, int at, double[] two, int there) {
		return one[at] == two[there] && one[at + 1] == two[there + 1];
	}

	/** The piece goes on from the end of the ring, turned round where it is written the other way. */
	private static double[] joined(double[] ring, double[] piece) {
		boolean asWritten = isTheSamePlace(ring, ring.length - 2, piece, 0);
		double[] longer = java.util.Arrays.copyOf(ring, ring.length + piece.length - 2);

		for (int at = 2; at < piece.length; at += 2) {
			int from = asWritten ? at : piece.length - 2 - at;
			longer[ring.length + at - 2] = piece[from];
			longer[ring.length + at - 1] = piece[from + 1];
		}

		return longer;
	}

	private static Box aroundThem(List<double[]> lines) {
		double west = 180;
		double south = 90;
		double east = -180;
		double north = -90;

		for (double[] line : lines) {
			for (int at = 0; at < line.length; at += 2) {
				south = Math.min(south, line[at]);
				north = Math.max(north, line[at]);
				west = Math.min(west, line[at + 1]);
				east = Math.max(east, line[at + 1]);
			}
		}

		return new Box(west, south, east, north);
	}

	/** The shape as it lies in this frame. */
	static Path2D drawn(Shape shape, Frame frame) {
		Path2D path = new Path2D.Double(Path2D.WIND_EVEN_ODD);

		for (double[] line : shape.lines()) {
			for (int at = 0; at < line.length; at += 2) {
				double x = frame.x(line[at + 1]);
				double y = frame.y(line[at]);

				if (at == 0) {
					path.moveTo(x, y);
				}
				else {
					path.lineTo(x, y);
				}
			}
		}

		return path;
	}
}
