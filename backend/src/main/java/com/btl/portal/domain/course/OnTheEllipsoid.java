package com.btl.portal.domain.course;

/** Metres on the ellipsoid of WGS84, which is what every GPS measures on. */
final class OnTheEllipsoid {

	private static final double EQUATOR = 6_378_137;

	private static final double E2 = 0.00669438;

	private OnTheEllipsoid() {
	}

	/** How many metres one degree of latitude is, at this latitude. */
	static double metresOfADegreeNorth(double lat) {
		double w = 1 - E2 * Math.pow(Math.sin(Math.toRadians(lat)), 2);

		return Math.toRadians(1) * EQUATOR * (1 - E2) / Math.pow(w, 1.5);
	}

	/** And one of longitude. */
	static double metresOfADegreeEast(double lat) {
		double w = 1 - E2 * Math.pow(Math.sin(Math.toRadians(lat)), 2);

		return Math.toRadians(1) * EQUATOR / Math.sqrt(w) * Math.cos(Math.toRadians(lat));
	}

	/** Between two points near each other, over the ground as it rises; as over level ground where that is not known. */
	static double between(CoursePoint one, CoursePoint two) {
		double rise = two.ele() - one.ele();

		return Math.hypot(flat(one.lat(), one.lon(), two.lat(), two.lon()), Double.isNaN(rise) ? 0 : rise);
	}

	static double flat(double lat, double lon, double toLat, double toLon) {
		double middle = (lat + toLat) / 2;

		return Math.hypot(metresOfADegreeNorth(middle) * (toLat - lat), metresOfADegreeEast(middle) * (toLon - lon));
	}
}
