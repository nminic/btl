package com.btl.portal.domain.course;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.IntToDoubleFunction;

/** Files of courses for the cases: three as an organiser's planner writes them, and small ones. */
public final class Courses {

	private Courses() {
	}

	/**
	 * {@code light} (for a race of 8,4 km), {@code thirty} (32,5) and {@code marathon} (42,7): made up by
	 * {@code backend/tools/generate_made_up_courses.py}, with all that is hard about real ones, in the middle of the Black Sea.
	 */
	public static byte[] planned(String name) {
		try (InputStream file = Courses.class.getResourceAsStream("/courses/" + name + ".gpx")) {
			return file.readAllBytes();
		}
		catch (IOException unreadable) {
			throw new IllegalStateException(unreadable);
		}
	}

	public static byte[] gpx(String inside) {
		return ("<?xml version=\"1.0\"?><gpx xmlns=\"http://www.topografix.com/GPX/1/1\">" + inside + "</gpx>")
				.getBytes(StandardCharsets.UTF_8);
	}

	/** Due north from 45 by 20, a point every hundredth of a kilometre or so, as high as {@code height} says. */
	public static String north(int points, IntToDoubleFunction height) {
		StringBuilder track = new StringBuilder("<trk><trkseg>");

		for (int at = 0; at < points; at++) {
			track.append(point("trkpt", 45 + at * 0.0001, 20, height.applyAsDouble(at)));
		}

		return track.append("</trkseg></trk>").toString();
	}

	public static String point(String element, double lat, double lon, double height) {
		return String.format(Locale.ROOT, "<%s lat=\"%.6f\" lon=\"%.6f\"><ele>%.2f</ele></%s>", element, lat, lon, height,
				element);
	}

	public static String beside(double lat, double lon, String name, String words) {
		return String.format(Locale.ROOT, "<wpt lat=\"%.6f\" lon=\"%.6f\"><name>%s</name><cmt>%s</cmt></wpt>", lat, lon,
				name, words);
	}
}
