package com.btl.portal.domain.course;

/**
 * THE PIECE OF GROUND ONE PICTURE SHOWS, and the one rule by which a place on it is a place in the picture: straight in
 * degrees along both sides, so the page can put a line over the picture with two multiplications and no projection.
 *
 * <p>A metre is as long across as it is down, by the ellipsoid at the middle of the frame.
 *
 * @param metresPerPixel one of the pixels of {@link Size}, which are the page's and not the file's
 */
public record Frame(Size size, Box ground, double metresPerPixel) {

	/** The two sizes of the accepted drawing: the empty edge keeps the marks of a course off the edge of the picture. */
	public enum Size {

		WIDE(700, 470, 46, 40),
		NARROW(326, 300, 24, 26);

		public final int width;

		public final int height;

		private final int edgeX;

		private final int edgeY;

		Size(int width, int height, int edgeX, int edgeY) {
			this.width = width;
			this.height = height;
			this.edgeX = edgeX;
			this.edgeY = edgeY;
		}

		public String code() {
			return name().toLowerCase(java.util.Locale.ROOT);
		}
	}

	/** A course round one field would else be drawn from nearer than anything the ground is known by. */
	private static final double NEAREST = 1.5;

	/** The nearest frame that holds all of this with the empty edge round it, in the middle. */
	public static Frame around(Box courses, Size size) {
		double east = OnTheEllipsoid.metresOfADegreeEast(courses.middleLat());
		double north = OnTheEllipsoid.metresOfADegreeNorth(courses.middleLat());
		double scale = Math.max(NEAREST,
				Math.max((courses.east() - courses.west()) * east / (size.width - 2 * size.edgeX),
						(courses.north() - courses.south()) * north / (size.height - 2 * size.edgeY)));
		double halfEast = size.width * scale / 2 / east;
		double halfNorth = size.height * scale / 2 / north;

		return new Frame(size, new Box(courses.middleLon() - halfEast, courses.middleLat() - halfNorth,
				courses.middleLon() + halfEast, courses.middleLat() + halfNorth), scale);
	}

	double x(double lon) {
		return (lon - ground.west()) / (ground.east() - ground.west()) * size.width;
	}

	double y(double lat) {
		return (ground.north() - lat) / (ground.north() - ground.south()) * size.height;
	}

	double lon(double x) {
		return ground.west() + x / size.width * (ground.east() - ground.west());
	}

	double lat(double y) {
		return ground.north() - y / size.height * (ground.north() - ground.south());
	}
}
