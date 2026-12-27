package com.btl.portal.domain.course;

import java.util.Collection;

/** A piece of the earth between two parallels and two meridians, in degrees. */
public record Box(double west, double south, double east, double north) {

	/** Of one place, which is where every larger one begins. */
	public static Box at(double lat, double lon) {
		return new Box(lon, lat, lon, lat);
	}

	static Box around(Collection<CoursePoint> points) {
		return points.stream().map(point -> at(point.lat(), point.lon())).reduce(Box::and).orElseThrow();
	}

	public Box and(Box other) {
		return new Box(Math.min(west, other.west), Math.min(south, other.south), Math.max(east, other.east),
				Math.max(north, other.north));
	}

	boolean holds(double lat, double lon) {
		return lat >= south && lat <= north && lon >= west && lon <= east;
	}

	boolean meets(Box other) {
		return other.west <= east && other.east >= west && other.south <= north && other.north >= south;
	}

	double middleLat() {
		return (south + north) / 2;
	}

	double middleLon() {
		return (west + east) / 2;
	}
}
