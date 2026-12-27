package com.btl.portal.domain.course;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.BitSet;
import java.util.Deque;
import java.util.List;

/**
 * WHAT IS READ OFF A COURSE: how long it is, how much it climbs, its one longest climb, the line a screen draws, and where
 * along it each named point stands.
 *
 * <p>The numbers are the ones the accepted drawing was measured with ({@code kako-se-meri.py}): the length on the ellipsoid
 * and over the ground, and a climb counted once it passes two metres, which is what brings the five files of the first
 * race within a percent of what its organiser says. They are told to the administration and never written over what it
 * typed: a race's length and climb are entered by hand and the points are counted from those.
 *
 * @param climb  the longest climb without a real descent in it, or null where the course has none
 * @param apartM how far the finish is from the start, as the crow flies
 */
public record CourseMeasured(double lengthM, Integer ascentM, Integer descentM, Climb climb, int apartM, Line line,
		List<Placed> points) {

	/** @param fromM and {@code toM}, metres from the start along the course */
	public record Climb(int gainM, int fromM, int toM) {
	}

	/**
	 * The line as it is kept, one place in the four for one point: hundred thousandths of a degree, whole metres of height
	 * and whole metres from the start.
	 *
	 * @param ele null on a course whose file does not say how high all of it is
	 */
	public record Line(int[] lat, int[] lon, int[] ele, int[] along) {
	}

	/** A named point put on the course. */
	public record Placed(String name, PointKind kind, double lat, double lon, int alongM) {
	}

	/** A climb of less than this is the noise of the measurement. */
	private static final double A_RISE = 2;

	/** A descent of less than this does not end a climb. */
	private static final double A_DESCENT = 12;

	/** The kept line is nowhere farther than this from the file's. */
	private static final double OFF_THE_LINE = 4;

	private static final double OFF_THE_HEIGHT = 2;

	/** A point nearer than this stands on the course, and the first time the course passes it is where it stands. */
	private static final double ON_THE_COURSE = 60;

	/** One pass by a point ends when the course has been away from it for this long. */
	private static final double ANOTHER_PASS = 300;

	/** A point farther than this is not beside the course: a car park in the next town, a hotel. */
	static final double BESIDE_THE_COURSE = 1000;

	/** The course laid flat: east and north in metres, the height, and metres from the start. */
	private record Laid(double[] x, double[] y, double[] z, double[] d, double lat0, double lon0) {

		int last() {
			return d.length - 1;
		}

		double x(double lon) {
			return (lon - lon0) * OnTheEllipsoid.metresOfADegreeEast(lat0);
		}

		double y(double lat) {
			return (lat - lat0) * OnTheEllipsoid.metresOfADegreeNorth(lat0);
		}
	}

	public static CourseMeasured of(CourseFile file) {
		boolean known = file.hasHeights();
		Laid laid = laid(file.track(), known);
		double[] rises = rises(laid.z);
		CoursePoint start = file.track().getFirst();
		CoursePoint finish = file.track().getLast();

		return new CourseMeasured(laid.d[laid.last()], known ? (int) Math.round(rises[0]) : null,
				known ? (int) Math.round(rises[1]) : null, climb(laid),
				(int) Math.round(OnTheEllipsoid.flat(start.lat(), start.lon(), finish.lat(), finish.lon())),
				line(file.track(), laid, known), placed(file.beside(), laid));
	}

	/** @param known whether the heights are; a course of unknown ones is laid as level, which it neither is nor is said to be */
	private static Laid laid(List<CoursePoint> track, boolean known) {
		Box reach = Box.around(track);
		int many = track.size();
		Laid laid = new Laid(new double[many], new double[many], new double[many], new double[many], reach.middleLat(),
				reach.middleLon());

		for (int at = 0; at < many; at++) {
			CoursePoint point = track.get(at);
			laid.x[at] = laid.x(point.lon());
			laid.y[at] = laid.y(point.lat());
			laid.z[at] = known ? point.ele() : 0;
			laid.d[at] = at == 0 ? 0 : laid.d[at - 1] + OnTheEllipsoid.between(track.get(at - 1), point);
		}

		return laid;
	}

	private static double[] rises(double[] heights) {
		double up = 0;
		double down = 0;
		double from = heights[0];

		for (double height : heights) {
			if (height - from >= A_RISE) {
				up += height - from;
				from = height;
			}
			else if (from - height >= A_RISE) {
				down += from - height;
				from = height;
			}
		}

		return new double[] {up, down};
	}

	/** The highest of the rises between two turns, a turn being where the course goes {@link #A_DESCENT} the other way. */
	private static Climb climb(Laid laid) {
		double[] z = laid.z;
		int low = 0;
		int high = 0;
		boolean rising = false;
		Climb longest = null;

		for (int at = 1; at <= laid.last(); at++) {
			if (rising) {
				if (z[at] > z[high]) {
					high = at;
				}
				else if (z[high] - z[at] >= A_DESCENT) {
					longest = higher(longest, laid, low, high);
					rising = false;
					low = at;
				}
			}
			else if (z[at] <= z[low]) {
				low = at;
			}
			else if (z[at] - z[low] >= A_DESCENT) {
				rising = true;
				high = at;
			}
		}

		return rising ? higher(longest, laid, low, high) : longest;
	}

	private static Climb higher(Climb than, Laid laid, int low, int high) {
		int gain = (int) Math.round(laid.z[high] - laid.z[low]);

		return than != null && than.gainM >= gain ? than
				: new Climb(gain, (int) Math.round(laid.d[low]), (int) Math.round(laid.d[high]));
	}

	/**
	 * The points the line cannot do without: Douglas and Peucker's way, asked of two things at once, how far the line would
	 * be off on the ground and how far off its height would be at the same place along the course.
	 */
	private static Line line(List<CoursePoint> track, Laid laid, boolean known) {
		BitSet kept = new BitSet();
		Deque<int[]> open = new ArrayDeque<>();
		kept.set(0);
		kept.set(laid.last());
		open.push(new int[] {0, laid.last()});

		while (!open.isEmpty()) {
			int[] ends = open.pop();
			int worst = -1;
			double off = 1;

			for (int at = ends[0] + 1; at < ends[1]; at++) {
				double here = Math.max(fromTheSegment(laid, ends[0], ends[1], laid.x[at], laid.y[at]) / OFF_THE_LINE,
						Math.abs(laid.z[at] - heightBetween(laid, ends[0], ends[1], laid.d[at])) / OFF_THE_HEIGHT);

				if (here > off) {
					off = here;
					worst = at;
				}
			}

			if (worst > 0) {
				kept.set(worst);
				open.push(new int[] {ends[0], worst});
				open.push(new int[] {worst, ends[1]});
			}
		}

		int[] places = kept.stream().toArray();

		return new Line(Arrays.stream(places).map(at -> hundredThousandths(track.get(at).lat())).toArray(),
				Arrays.stream(places).map(at -> hundredThousandths(track.get(at).lon())).toArray(),
				known ? Arrays.stream(places).map(at -> (int) Math.round(laid.z[at])).toArray() : null,
				Arrays.stream(places).map(at -> (int) Math.round(laid.d[at])).toArray());
	}

	private static int hundredThousandths(double degrees) {
		return (int) Math.round(degrees * 100_000);
	}

	/** Between two points at one place it is no number, and no point is farther from the line than that. */
	private static double heightBetween(Laid laid, int from, int to, double along) {
		return laid.z[from] + (laid.z[to] - laid.z[from]) * (along - laid.d[from]) / (laid.d[to] - laid.d[from]);
	}

	/** How far along the segment, nought to one, the point of it nearest to this one is. */
	private static double nearestOnTheSegment(Laid laid, int from, int to, double x, double y) {
		double east = laid.x[to] - laid.x[from];
		double north = laid.y[to] - laid.y[from];
		double square = east * east + north * north;

		return square == 0 ? 0
				: Math.clamp(((x - laid.x[from]) * east + (y - laid.y[from]) * north) / square, 0, 1);
	}

	private static double fromTheSegment(Laid laid, int from, int to, double x, double y) {
		double part = nearestOnTheSegment(laid, from, to, x, y);

		return Math.hypot(x - laid.x[from] - part * (laid.x[to] - laid.x[from]),
				y - laid.y[from] - part * (laid.y[to] - laid.y[from]));
	}

	/**
	 * Each point where the course comes by it, in the order of the file: a course that passes one place twice has the
	 * organiser's own order to say which pass is meant, so a point is looked for from the one before it on.
	 */
	private static List<Placed> placed(List<CourseFile.Beside> beside, Laid laid) {
		List<Placed> placed = new ArrayList<>();
		double from = 0;

		for (CourseFile.Beside one : beside) {
			double x = laid.x(one.lon());
			double y = laid.y(one.lat());
			int segment = theFirstPass(laid, x, y, from);

			if (fromTheSegment(laid, segment, segment + 1, x, y) > BESIDE_THE_COURSE) {
				continue;
			}

			double along = laid.d[segment] + nearestOnTheSegment(laid, segment, segment + 1, x, y)
					* (laid.d[segment + 1] - laid.d[segment]);
			from = laid.d[segment];
			placed.add(new Placed(one.name(), PointKind.guessedFrom(one.words()), one.lat(), one.lon(),
					(int) Math.round(along)));
		}

		return List.copyOf(placed);
	}

	/** The nearest segment of the first pass after {@code from}, or the nearest of all where the course never comes by. */
	private static int theFirstPass(Laid laid, double x, double y, double from) {
		int nearest = 0;
		double nearestOff = Double.POSITIVE_INFINITY;
		int ofThePass = -1;
		double ofThePassOff = 0;
		double lastSeen = 0;

		for (int at = 0; at < laid.last(); at++) {
			double off = fromTheSegment(laid, at, at + 1, x, y);

			if (off < nearestOff) {
				nearestOff = off;
				nearest = at;
			}

			if (off >= ON_THE_COURSE || laid.d[at] < from) {
				continue;
			}

			if (ofThePass >= 0 && laid.d[at] - lastSeen >= ANOTHER_PASS) {
				break;
			}

			lastSeen = laid.d[at];

			if (ofThePass < 0 || off < ofThePassOff) {
				ofThePass = at;
				ofThePassOff = off;
			}
		}

		return ofThePass < 0 ? nearest : ofThePass;
	}
}
